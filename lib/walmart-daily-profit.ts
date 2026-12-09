import type {DailyInput} from './walmart-daily-summary';
import {allocateWalmartFees,settlementFees,scopedWalmartTransactions,walmartUnitCosts} from './walmart-finance';
import {effectiveManualWalmartFees,missingSfLabels} from './walmart-sf-labels';
import {reconcileWalmartFundedSavings} from './walmart-funded-savings';
import {feeReserves} from './walmart-fee-reserves';
import {walmartRefundAccounting} from './walmart-refund-accounting';
import {walmartPricingReview} from './walmart-order-pricing';
export type DailyOrderProfit={profit:number|null;revenue:number;cogs:number|null;actualFees:number;estimatedFees:number;refunds:number;shipping:number;recovered:number;notes:string[]};
export function walmartDailyProfit(input:DailyInput&{fulfillment:string;returnsStart?:string}){
 const {sales,day,fulfillment}=input,settlements=reconcileWalmartFundedSavings(sales,input.settlements),posted=settlementFees(settlements),fees=[...effectiveManualWalmartFees(input.fees,posted),...posted];
 const selected=sales.filter(s=>s.order_date===day&&(fulfillment==='All'||s.fulfillment===fulfillment)),costs=walmartUnitCosts(input.costs);
 const actual=allocateWalmartFees(sales,fees,day,fulfillment,day),reserves=feeReserves(selected,actual.included,input.profiles,sales,fees),expected=allocateWalmartFees(sales,reserves.fees,day,fulfillment,day);
 const refunds=walmartRefundAccounting(input.returns,settlements,sales,input.recoveries,day,day,fulfillment);
 const refundAllocation=allocateWalmartFees(sales,refunds.events,day,fulfillment,day),recovery=allocateWalmartFees(sales,refunds.recoveryEvents,day,fulfillment,day);
 const shipping=settlements.filter(t=>t.kind==='sale'&&/shipping/i.test(t.fee_type)&&t.posted_date===day).map(t=>({order_id:t.order_id,line_id:t.line_id,sku:t.sku,fee_date:t.posted_date,fee_type:t.fee_type,amount:-Number(t.amount)}));
 const shippingAllocation=allocateWalmartFees(sales,shipping,day,fulfillment,day),scoped=scopedWalmartTransactions(sales,settlements,day,fulfillment,day),ids=new Set(selected.map(s=>s.order_id)),result=new Map<string,DailyOrderProfit>();
 const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
 for(const id of ids){
  const lines=selected.filter(s=>s.order_id===id),rows=scoped.filter(t=>t.order_id===id),missing=lines.some(s=>!costs.has(s.sku)),invalid=lines.some(s=>!Number.isSafeInteger(Number(s.quantity))||Number(s.quantity)<=0||!Number.isFinite(Number(s.revenue))),review=walmartPricingReview(lines,rows),unknown=rows.some(t=>t.kind==='unknown'&&Number(t.amount)!==0),notes:string[]=[];
  if(missing||!input.costsReady)notes.push('Product costs missing');if(invalid)notes.push('Invalid order amounts');if(!input.financeReady)notes.push('Fee data unavailable');if(review)notes.push('Funding needs review');if(unknown)notes.push('Unclassified order transactions');
  const actualFees=actual.byOrder.get(id)||0,estimatedFees=expected.byOrder.get(id)||0,refund=refundAllocation.byOrder.get(id)||0,received=input.recoveriesReady?recovery.byOrder.get(id)||0:0,buyerShipping=-(shippingAllocation.byOrder.get(id)||0);
  const cogs=missing?null:lines.reduce((n,s)=>n+Number(s.quantity)*costs.get(s.sku)!,0)-received,revenue=lines.reduce((n,s)=>n+Number(s.revenue),0)-refund+buyerShipping;
  const profit=missing||invalid||!input.costsReady||!input.financeReady||review||unknown?null:round(revenue-cogs!-actualFees-estimatedFees);
  if(estimatedFees>0)notes.push('Includes estimated fees');if(missingSfLabels(lines,actual.included))notes.push('SF label cost missing; shipping excluded');
  if(!input.returnsReady||input.returnsStart&&day<input.returnsStart)notes.push('Refund lookup incomplete for this day');if(!input.recoveriesReady)notes.push('Return credits unavailable; original costs retained');
  result.set(id,{profit,revenue:round(revenue),cogs:cogs===null?null:round(cogs),actualFees:round(actualFees),estimatedFees:round(estimatedFees),refunds:round(refund),shipping:round(buyerShipping),recovered:round(received),notes});
 }
 return result;
}
