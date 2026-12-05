import type {WalmartFee} from './walmart-finance';
export type PerformanceSale={order_id:string;line_id:string;order_date:string;sku:string;product_name:string;fulfillment:string;quantity:number;revenue:number};
export type PerformanceLine=PerformanceSale&{unitPrice:number;cogs:number|null;fees:number;estimatedFees:number;actualBreakdown:{type:string;amount:number}[];estimatedBreakdown:{type:string;amount:number}[];adjustments:number;recovery:number;profit:number|null;allocated:boolean};
export type PerformanceProduct={key:string;sku:string;name:string;fulfillment:string;units:number;revenue:number;average:number;highest:number;lowest:number;profit:number|null;margin:number|null;roi:number|null;priced:number;profitable:number;losing:number;breakEven:number;netCogs:number;netRevenue:number;unitCost:number|null;lines:PerformanceLine[]};
const isSellerLabel=(fee:WalmartFee)=>/shipping label|postage|ship with walmart/i.test(fee.fee_type)&&!/return|refund|tax|fulfill/i.test(fee.fee_type);
const cents=(n:number)=>Math.round(n*100);
const key=(s:PerformanceSale)=>JSON.stringify([s.order_id,s.line_id]);
// Apportion signed cents without losing or inventing a cent on multi-line orders.
function split(amount:number,weights:number[]){const total=weights.reduce((n,w)=>n+w,0),sign=amount<0?-1:1,budget=Math.abs(cents(amount));if(!total)return weights.map(()=>0);const exact=weights.map(w=>budget*w/total),parts=exact.map(Math.floor);let left=budget-parts.reduce((n,p)=>n+p,0);for(const i of exact.map((n,i)=>({i,remainder:n-parts[i]})).sort((a,b)=>b.remainder-a.remainder||a.i-b.i)){if(left--<=0)break;parts[i.i]++;}return parts.map(n=>sign*n/100);}
export function walmartProductPerformance(input:{sales:PerformanceSale[];allSales:PerformanceSale[];costs:{sku:string;unit_cogs:number}[];actual:WalmartFee[];expected:WalmartFee[];adjustments:WalmartFee[];recovered:WalmartFee[];ready:boolean}){
 const cost=new Map(input.costs.filter(c=>c.unit_cogs!=null&&String(c.unit_cogs).trim()!==''&&Number.isFinite(Number(c.unit_cogs))&&Number(c.unit_cogs)>=0).map(c=>[c.sku,Number(c.unit_cogs)]));
 const lines:PerformanceLine[]=input.sales.filter(s=>Number.isSafeInteger(Number(s.quantity))&&Number(s.quantity)>0&&Number.isFinite(Number(s.revenue))).map(s=>({...s,quantity:Number(s.quantity),revenue:Number(s.revenue),unitPrice:Number(s.revenue)/Number(s.quantity),cogs:cost.has(s.sku)?cents(cost.get(s.sku)!*Number(s.quantity))/100:null,fees:0,estimatedFees:0,actualBreakdown:[],estimatedBreakdown:[],adjustments:0,recovery:0,profit:null,allocated:false}));
 const selected=new Map(lines.map(l=>[key(l),l])),byOrder=new Map<string,PerformanceSale[]>();for(const sale of input.allSales){const group=byOrder.get(sale.order_id)||[];group.push(sale);byOrder.set(sale.order_id,group);}
 let excludedFees=0;
 function allocate(events:WalmartFee[],field:'fees'|'estimatedFees'|'adjustments'|'recovery'){
  for(const event of events){const matches=event.order_id?(byOrder.get(event.order_id)||[]).filter(s=>(!event.sku||s.sku===event.sku||isSellerLabel(event)&&!event.line_id)&&(!event.line_id||s.line_id===event.line_id)):[];
   const targets=matches.map(s=>selected.get(key(s))).filter((s):s is PerformanceLine=>!!s),groups=new Set(targets.map(s=>JSON.stringify([s.sku,s.fulfillment])));
   // Keep ambiguous multi-product/account charges outside product-line profit.
   if(!targets.length||groups.size!==1&&!(isSellerLabel(event)&&matches.every(s=>s.fulfillment==='SF'))){if(field==='fees'||field==='estimatedFees')excludedFees+=Number(event.amount);continue;}
   const proportionalRevenue=/referral|commission|refund|shipping price/i.test(event.fee_type);
   let weights=targets.map(s=>proportionalRevenue?Math.max(0,s.revenue):s.quantity);if(!weights.some(Boolean))weights=targets.map(s=>s.quantity);
   const amounts=split(Number(event.amount),weights);targets.forEach((line,i)=>{line[field]+=amounts[i];if(field==='fees'||field==='estimatedFees')line[field==='fees'?'actualBreakdown':'estimatedBreakdown'].push({type:event.fee_type,amount:amounts[i]});line.allocated||=targets.length>1;});
  }
 }
 allocate(input.actual,'fees');allocate(input.expected,'estimatedFees');allocate(input.adjustments,'adjustments');allocate(input.recovered,'recovery');
 const products=new Map<string,PerformanceProduct>();for(const line of lines){if(input.ready&&line.cogs!==null)line.profit=(cents(line.revenue)-cents(line.adjustments)-cents(line.cogs)+cents(line.recovery)-cents(line.fees)-cents(line.estimatedFees))/100;
  const id=JSON.stringify([line.sku,line.fulfillment]);let product=products.get(id);if(!product){product={key:id,sku:line.sku,name:line.product_name,fulfillment:line.fulfillment,units:0,revenue:0,average:0,highest:-Infinity,lowest:Infinity,profit:null,margin:null,roi:null,priced:0,profitable:0,losing:0,breakEven:0,netCogs:0,netRevenue:0,unitCost:cost.get(line.sku)??null,lines:[]};products.set(id,product);}product.units+=line.quantity;product.revenue+=line.revenue;product.highest=Math.max(product.highest,line.unitPrice);product.lowest=Math.min(product.lowest,line.unitPrice);product.lines.push(line);
  if(line.profit!==null){product.profit=(product.profit||0)+line.profit;product.priced++;product.netCogs+=(line.cogs||0)-line.recovery;product.netRevenue+=line.revenue-line.adjustments;if(line.profit>0)product.profitable++;else if(line.profit<0)product.losing++;else product.breakEven++;}
 }
 for(const product of products.values()){product.average=product.revenue/product.units;product.profit=product.profit===null?null:cents(product.profit)/100;product.margin=product.profit!==null&&product.netRevenue>0?product.profit/product.netRevenue*100:null;product.roi=product.profit!==null&&product.netCogs>0?product.profit/product.netCogs*100:null;product.lines.sort((a,b)=>b.order_date.localeCompare(a.order_date)||a.order_id.localeCompare(b.order_id)||a.line_id.localeCompare(b.line_id));}
 return {products:[...products.values()].sort((a,b)=>b.revenue-a.revenue||a.key.localeCompare(b.key)),excludedFees:cents(excludedFees)/100};
}
export function walmartTargetPrice(cost:number,shipping:number,fixedFees:number,referralPct:number,targetMargin:number){if([cost,shipping,fixedFees,referralPct,targetMargin].some(n=>!Number.isFinite(n)||n<0)||referralPct>=100||targetMargin>=100)return {breakEven:null,target:null};const total=cost+shipping+fixedFees,r=referralPct/100,m=targetMargin/100;return {breakEven:total/(1-r),target:r+m<1?total/(1-r-m):null};}
