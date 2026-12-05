import {effectiveManualWalmartFees,missingSfLabels} from './walmart-sf-labels';
import {reconcileWalmartFundedSavings} from './walmart-funded-savings';
import {allocateWalmartFees,settlementFees,unclassifiedWalmartTransactions,scopedWalmartTransactions,walmartUnitCosts,type WalmartFee,type WalmartTransaction} from './walmart-finance';
import {feeReserves,type ReserveSale,type FeeProfile} from './walmart-fee-reserves';
import {walmartRefundAccounting} from './walmart-refund-accounting';
import {walmartPricingReview,type WalmartOrderPricing} from './walmart-order-pricing';
import type {WalmartReturn,ReturnRecovery} from './walmart-returns';
import type {ChannelSummary} from './combined-analytics';
export function walmartSummary(input:{sales:(ReserveSale&{pricing?:WalmartOrderPricing|null})[];fees:WalmartFee[];costs:{sku:string;unit_cogs:number}[];settlements:WalmartTransaction[];profiles:FeeProfile[];returns:WalmartReturn[];recoveries:ReturnRecovery[];financeReady:boolean;returnsReady:boolean;start:string;end:string}):ChannelSummary{
 const {sales,fees,costs,settlements:rawSettlements,profiles,start,end}=input,settlements=reconcileWalmartFundedSavings(sales,rawSettlements),selected=sales.filter(s=>s.order_date>=start&&s.order_date<=end),allFees=[...effectiveManualWalmartFees(fees,settlementFees(settlements)),...settlementFees(settlements)];
 const allocation=allocateWalmartFees(sales,allFees,start,'All',end),reserves=feeReserves(selected,allocation.included,profiles,sales,allFees);
 const refunds=walmartRefundAccounting(input.returns,settlements,sales,input.recoveries,start,end),costMap=walmartUnitCosts(costs);
 const shipping=settlements.filter(t=>t.kind==='sale'&&/shipping/i.test(t.fee_type)&&t.posted_date>=start&&t.posted_date<=end).reduce((n,t)=>n+Number(t.amount),0);
 const revenue=selected.reduce((n,s)=>n+Number(s.revenue),0)-refunds.total+shipping,cogs=selected.reduce((n,s)=>n+(costMap.get(s.sku)||0)*Number(s.quantity),0)-refunds.recoveredCost;
 const missing=selected.some(s=>!costMap.has(s.sku)),review=walmartPricingReview(selected,scopedWalmartTransactions(sales,settlements,start,'All',end)),unknown=unclassifiedWalmartTransactions(sales,settlements,start,'All',end).length>0,deductions=allocation.total+reserves.total;
 const missingSkus=[...new Set(selected.filter(s=>!costMap.has(s.sku)).map(s=>s.sku))];
 const missingLabels=missingSfLabels(selected,allocation.included);
 const ready=input.financeReady&&!review&&!unknown&&!missing,dates=new Map<string,number>();for(const s of selected)dates.set(s.order_date,(dates.get(s.order_date)||0)+Number(s.revenue));
 const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
 return {id:'walmart',name:'Walmart',available:true,active:sales.length>0||fees.length>0||settlements.length>0,sales:round(revenue),orders:new Set(selected.map(s=>s.order_id)).size,cogs:missing?null:round(cogs),deductions:round(deductions),profit:ready?round(revenue-cogs-deductions):null,partial:!ready||!input.returnsReady||reserves.total!==0||missingLabels>0,notes:[...(missingLabels?[`${missingLabels} SF sale line(s) have no recorded label cost; profit excludes those unknown shipping costs. Enter costs in Walmart sale price history.`]:[]),...(!input.financeReady?['Settlement imports unavailable.']:[]),...(!input.returnsReady?['Refund lookup incomplete; known settlement refunds included.']:[]),...(missing?[`Product costs missing for ${missingSkus.length} SKU(s): ${missingSkus.slice(0,5).join(', ')}${missingSkus.length>5?'…':''}. Open Walmart Overview → Year to date → Manage product costs.`]:[]),...(review?['Walmart-funded pricing in this selection needs reconciliation. Open Walmart Overview to review the affected orders.']:[]),...(unknown?['Unclassified settlement activity needs review.']:[]),...(reserves.total!==0?['Includes estimated fees until actual charges arrive.']:[]),'Sales include known refunds and reported shipping; chart shows original merchandise sales.'],series:[...dates].map(([date,amount])=>({date,amount:round(amount)}))};
}
