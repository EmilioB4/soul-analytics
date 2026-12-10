import {lineKey,type SaleLine,type SaleOrder,type Allocation} from './fifo';
export type TikTokFinance={shop_id:string;order_id:string;currency:string;revenue_amount:number|null;fee_and_tax_amount:number|null;shipping_cost_amount:number|null;settlement_amount:number|null};
const cents=(n:number)=>Math.round(n*100),round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
const valid=(v:unknown):v is number=>(typeof v==='number'||typeof v==='string'&&v.trim()!=='')&&Number.isFinite(Number(v));
export function parseTikTokStatement(data:Record<string,unknown>){
 if(data.settlement_amount==null||data.settlement_amount==='')return null;
 if(data.currency!=='USD')throw Error('TikTok order statement must report USD currency.');
 if(['revenue_amount','fee_and_tax_amount','shipping_cost_amount','settlement_amount'].some(k=>!valid(data[k])))throw Error('TikTok order statement is missing its revenue, fees, shipping or settlement amount.');
 if(data.next_page_token||data.nextPageToken)throw Error('TikTok returned incomplete order statement pagination; previous finance was kept.');
 return {currency:'USD',revenue_amount:Number(data.revenue_amount),fee_and_tax_amount:Number(data.fee_and_tax_amount),shipping_cost_amount:Number(data.shipping_cost_amount),settlement_amount:Number(data.settlement_amount)};
}
function split(total:number,weights:number[]){let left=total,remaining=weights.reduce((n,w)=>n+w,0);return weights.map((w,i)=>{const n=i===weights.length-1?left:Math.round(left*w/remaining);left-=n;remaining-=w;return n;});}
export function actualTikTokFinance(lines:SaleLine[],orders:SaleOrder[],finances:TikTokFinance[],costs:Map<string,Allocation>){
 const byOrder=new Map(orders.filter(o=>!['UNPAID','CANCELLED','CANCELED'].includes(o.status.toUpperCase())).map(o=>[o.shop_id+':'+o.order_id,o]));
 const groups=new Map<string,SaleLine[]>();for(const line of lines){const key=line.shop_id+':'+line.order_id;if(!byOrder.has(key))continue;const group=groups.get(key)||[];group.push(line);groups.set(key,group);}
 const financial=new Map(finances.map(f=>[f.shop_id+':'+f.order_id,f]));
 type Line={sales:number|null;cogs:number|null;fees:number|null;shipping:number|null;net:number|null;adjustments:number|null;feeBasis:number|null;feePercent:number|null;profit:number|null;allocated:boolean;status:'settled'|'awaiting'|'review'};
 const result=new Map<string,Line>();let coveredSales=0,coveredCogs=0,coveredFees=0,coveredShipping=0,coveredNet=0,coveredAdjustments=0,coveredLines=0,pendingOrders=0;
 for(const [key,source] of groups){
  const rows=[...source].sort((a,b)=>a.line_id.localeCompare(b.line_id)),f=financial.get(key);
  const priced=rows.every(l=>l.currency==='USD'&&valid(l.unit_sale_price)&&Number.isSafeInteger(Number(l.quantity))&&Number(l.quantity)>0);
  const complete=!!f&&f.currency==='USD'&&[f.revenue_amount,f.fee_and_tax_amount,f.shipping_cost_amount,f.settlement_amount].every(valid);
  const sales=rows.map(l=>priced?cents(Number(l.unit_sale_price)*Number(l.quantity)):0),weights=sales.some(v=>v>0)?sales:rows.map(l=>Number(l.quantity));
  if(!complete)pendingOrders++;
  const fees=complete&&priced?split(-cents(Number(f!.fee_and_tax_amount)),weights):[],shipping=complete&&priced?split(-cents(Number(f!.shipping_cost_amount)),weights):[],net=complete&&priced?split(cents(Number(f!.settlement_amount)),weights):[],basis=complete&&priced?split(cents(Number(f!.revenue_amount)),weights):[];
  rows.forEach((line,i)=>{
   const cost=costs.get(lineKey(line))?.cost??null,ready=complete&&priced;
   const value:Line={sales:priced?sales[i]/100:null,cogs:cost,fees:ready?fees[i]/100:null,shipping:ready?shipping[i]/100:null,net:ready?net[i]/100:null,adjustments:ready?(net[i]-sales[i]+fees[i]+shipping[i])/100:null,feeBasis:ready?basis[i]/100:null,feePercent:ready&&basis[i]>0?fees[i]/basis[i]*100:null,profit:ready&&cost!==null?(net[i]-cents(cost))/100:null,allocated:rows.length>1,status:!complete?'awaiting':!priced?'review':'settled'};
   result.set(lineKey(line),value);
   if(value.profit!==null){coveredLines++;coveredSales+=sales[i];coveredCogs+=cents(cost!);coveredFees+=fees[i];coveredShipping+=shipping[i];coveredNet+=net[i];coveredAdjustments+=cents(value.adjustments!);}
  });
 }
 return {lines:result,summary:{sales:coveredSales/100,cogs:coveredCogs/100,fees:coveredFees/100,shipping:coveredShipping/100,net:coveredNet/100,adjustments:coveredAdjustments/100,profit:coveredLines?round((coveredNet-coveredCogs)/100):null,coveredLines,pendingOrders,partial:coveredLines!==result.size}};
}
