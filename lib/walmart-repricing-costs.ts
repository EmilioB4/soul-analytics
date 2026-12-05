import {calculateWfs} from './walmart-wfs-calculator';
import {parseInventoryCsv} from './walmart-inventory';
import type {WalmartFee} from './walmart-finance';
export type PackagedMeasurements={length:number;width:number;height:number;weight:number};
export type CostEvidence={value:number;source:string;asOf:string|null};
export type CostLookup={fulfillment:CostEvidence|null;storage:CostEvidence|null;inbound:CostEvidence|null;prep:CostEvidence|null;warnings:string[]};
const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
// Exact SKU and order-line matches only. A storage bill is never divided by sales.
export function observedFulfillment(sku:string,sales:{sku:string;order_id:string;line_id:string;fulfillment:string;quantity:number;revenue:number;order_date:string}[],fees:WalmartFee[]):CostEvidence|null{
 const samples:{value:number;date:string}[]=[];
 for(const sale of sales){
  if(sale.sku!==sku||sale.fulfillment!=='WFS'||!Number.isSafeInteger(sale.quantity)||sale.quantity<=0||sale.revenue/sale.quantity<10)continue;
  const group=fees.filter(f=>f.sku===sku&&f.order_id===sale.order_id&&f.line_id===sale.line_id&&/fulfil(?:l)?ment fee/i.test(f.fee_type)&&!/return|refund|tax|discount|credit|reimburse|surcharge|storage|inbound|transport|prep|label|disposal|removal/i.test(f.fee_type));
  if(!group.length||group.some(f=>!Number.isFinite(f.amount)||f.amount<=0||!(f.quantity===sale.quantity||(sale.quantity===1&&f.quantity==null))))continue;
  const value=round(group.reduce((n,f)=>n+f.amount,0)/sale.quantity);
  if(value>0&&value<10000)samples.push({value,date:group.map(f=>f.fee_date).sort().at(-1)!});
 }
 if(!samples.length)return null;
 // Use the largest recent matched rate so a discounted order cannot lower the allowance.
 const highest=samples.sort((a,b)=>b.value-a.value||b.date.localeCompare(a.date))[0];
 return {value:highest.value,source:'Estimate from matched WFS fulfillment charges (largest recent per-unit rate)',asOf:highest.date};
}
export function storageReportMeasurements(text:string,sku:string):PackagedMeasurements{
 if(text.length>2_000_000)throw Error('Upload a storage CSV smaller than 2 MB.');
 const rows=parseInventoryCsv(text),norm=(s:string)=>s.trim().toLowerCase().replace(/[^a-z0-9]/g,'');
 const index=rows.findIndex(row=>['sku','lengthin','widthin','heightin','weightlb'].every(key=>row.map(norm).includes(key)));
 if(index<0)throw Error('Use the WFS Storage report CSV with SKU, Length (in), Width (in), Height (in) and Weight (lb).');
 const header=rows[index].map(norm),at=(row:string[],key:string)=>row[header.indexOf(key)]?.trim();
 const matches=rows.slice(index+1).filter(row=>at(row,'sku')===sku);
 if(!matches.length)throw Error('The storage report has no exact match for this seller SKU.');
 const parsed=matches.map(row=>Object.fromEntries(['length','width','height','weight'].map(key=>{const raw=at(row,key+(key==='weight'?'lb':'in'));const value=raw?Number(raw.replace(/,/g,'')):NaN;if(!Number.isFinite(value)||value<=0||value>10000)throw Error('The matched SKU has missing or invalid packaged measurements.');return [key,value];})) as PackagedMeasurements);
 if(parsed.some(row=>JSON.stringify(row)!==JSON.stringify(parsed[0])))throw Error('The report contains conflicting packaged measurements for this SKU.');
 return parsed[0];
}
export function measuredWfsCosts(m:PackagedMeasurements,months:number,storedDays:number,startMonth:number,apparel:boolean,hazmat:boolean){
 if(!Number.isInteger(months)||months<1||months>24||!Number.isInteger(storedDays)||storedDays<0||storedDays>10000||!Number.isInteger(startMonth)||startMonth<1||startMonth>12)throw Error('Choose valid storage months, age and start month.');
 const result=calculateWfs({...m,price:10,cost:0,referral:0,months:1,storageRate:0,inbound:0,inboundMode:'unit',freeInbound:true,prep:0,other:0,apparel,hazmat});
 let storage=0;
 // Walmart uses 30-day storage months. Price each projected day across peak and age bands.
 for(let day=0;day<months*30;day++){
  const month=(startMonth-1+Math.floor(day/30))%12+1,age=storedDays+day+1;
  const rate=age>450?7.5:age>365?2.25:month>=10&&age>30?2.25:.75;
  storage+=result.volume*rate/30;
 }
 return {fulfillment:result.fulfillment,storage:round(storage),shippingWeight:result.shippingWeight,volume:result.volume,months};
}
