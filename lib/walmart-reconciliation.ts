import {previousReferralRuleComparison,type FeeProfile,type ReserveSale} from './walmart-fee-reserves';
import type {WalmartFee} from './walmart-finance';
const cents=(v:number)=>Math.round((v+Number.EPSILON)*100),dollars=(v:number)=>v/100;
export type ReconciliationAmounts={grossSales:number;shippingIncome:number;productRefunds:number;shippingRefunds:number;grossCogs:number;recoveredCost:number;actualFees:number;estimatedFees:number;reportedProfit:number|null;returnsReady:boolean;financeReady:boolean;missingCosts:number;unknown:number;unallocatedFees:number;excludedSharedFees?:number;manualCsvFees?:number;settlementFees?:number};
export function reconcileWalmartProfit(input:ReconciliationAmounts,previousEstimates:number){
 for(const [key,value] of Object.entries(input))if(typeof value==='number'&&!Number.isFinite(value))throw Error(`Invalid reconciliation amount: ${key}.`);
 if(!Number.isFinite(previousEstimates)||previousEstimates<0)throw Error('Invalid previous-rule estimate.');
 const netRevenue=cents(input.grossSales)+cents(input.shippingIncome)-cents(input.productRefunds)-cents(input.shippingRefunds),netCogs=cents(input.grossCogs)-cents(input.recoveredCost);
 const current=netRevenue-netCogs-cents(input.actualFees)-cents(input.estimatedFees),previous=netRevenue-netCogs-cents(input.actualFees)-cents(previousEstimates);
 const difference=input.reportedProfit===null?null:cents(input.reportedProfit)-current;
 return {netRevenue:dollars(netRevenue),netCogs:dollars(netCogs),calculatedProfit:input.reportedProfit===null?null:dollars(current),reportedProfit:input.reportedProfit,difference:difference===null?null:dollars(difference),balanced:difference!==null&&Math.abs(difference)<=1,previousEstimatedFees:previousEstimates,currentEstimatedFees:input.estimatedFees,estimateIncrease:dollars(cents(input.estimatedFees)-cents(previousEstimates)),previousRuleProfit:input.reportedProfit===null?null:dollars(previous),provisional:!input.returnsReady||!input.financeReady||input.missingCosts>0||input.unknown>0||input.estimatedFees!==0||input.reportedProfit===null};
}
export function compareWalmartEstimates(input:{sales:ReserveSale[];actual:WalmartFee[];profiles:FeeProfile[];allSales:ReserveSale[];historyFees:WalmartFee[];currentFees:WalmartFee[]}){
 const previous=previousReferralRuleComparison(input.sales,input.actual,input.profiles,input.allSales,input.historyFees);
 const rows=new Map<string,{sku:string;fulfillment:string;sales:number;previousEstimate:number;currentEstimate:number;increase:number}>();
 for(const sale of input.sales){const key=JSON.stringify([sale.sku,sale.fulfillment]),row=rows.get(key)||{sku:sale.sku,fulfillment:sale.fulfillment,sales:0,previousEstimate:0,currentEstimate:0,increase:0};row.sales+=Number(sale.revenue);rows.set(key,row);}
 const byOrder=new Map<string,ReserveSale[]>();for(const sale of input.sales){const list=byOrder.get(sale.order_id)||[];list.push(sale);byOrder.set(sale.order_id,list);}
 for(const [fees,field] of [[previous.fees,'previousEstimate'],[input.currentFees,'currentEstimate']] as const)for(const fee of fees){const sale=(byOrder.get(fee.order_id||'')||[]).find(s=>s.line_id===fee.line_id&&s.sku===fee.sku);if(sale){const row=rows.get(JSON.stringify([sale.sku,sale.fulfillment]))!;row[field]+=cents(fee.amount);}}
 return {previousEstimatedFees:previous.total,rows:[...rows.values()].map(row=>({...row,sales:dollars(cents(row.sales)),increase:dollars(row.currentEstimate-row.previousEstimate),previousEstimate:dollars(row.previousEstimate),currentEstimate:dollars(row.currentEstimate)})).sort((a,b)=>Math.abs(b.increase)-Math.abs(a.increase)||a.sku.localeCompare(b.sku))};
}

export function summarizeRecordedWalmartFees(fees:WalmartFee[]){
 const types=new Map<string,number>(),dates=new Map<string,number>();let charges=0,credits=0;
 for(const fee of fees){const value=cents(Number(fee.amount));if(value>=0)charges+=value;else credits-=value;types.set(fee.fee_type,(types.get(fee.fee_type)||0)+value);dates.set(fee.fee_date,(dates.get(fee.fee_date)||0)+value);}
 return {charges:dollars(charges),credits:dollars(credits),net:dollars(charges-credits),byType:[...types].map(([type,value])=>({type,amount:dollars(value)})).sort((a,b)=>Math.abs(b.amount)-Math.abs(a.amount)),latestPostingDates:[...dates].map(([date,value])=>({date,amount:dollars(value)})).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,10)};
}
