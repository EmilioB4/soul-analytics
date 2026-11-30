import test from 'node:test';import assert from 'node:assert/strict';
import {parseEbayTransaction,summarizeFinances} from '../lib/ebay-finances.ts';
import {reportedSaleFees} from '../lib/ebay-sale-fees.ts';
import {resolveEbaySchedule,scheduleFee} from '../lib/ebay-fee-schedules.ts';
const usd=value=>({currency:'USD',value:String(value)});
const sale=(id,fee)=>parseEbayTransaction({transactionId:id,transactionType:'SALE',transactionDate:'2026-11-28T12:00:00Z',bookingEntry:'CREDIT',orderId:id,amount:usd((100-fee).toFixed(2)),totalFeeAmount:usd(fee),totalFeeBasisAmount:usd(107),orderLineItems:[{marketplaceFees:[{feeType:'FINAL_VALUE_FEE',amount:usd((fee-.4).toFixed(2))},{feeType:'FINAL_VALUE_FEE_FIXED_PER_ORDER',amount:usd('.40'.replace(/^\./,'0.'))}]}]});
test('each sale preserves its own actual fee and percentage despite calculator Store changes',()=>{
 const tx=[sale('before',14.95),sale('after',13.99)],original=JSON.stringify(tx),fees=reportedSaleFees(tx);
 assert.equal(fees.before.amount,14.95);assert.equal(fees.after.amount,13.99);assert.equal(fees.before.basis,107);assert.equal(fees.before.effectivePercent,14.95/107*100);
 assert.equal(fees.after.breakdown[1].amount,.4);
 const orders=tx.map(t=>({order_id:t.orderId,data:{createdAt:t.date,revenue:100,cancelled:false,status:'PAID',lines:[{sku:'sku',quantity:1}]},shipping_mode:'manual',shipping_cost:5,packaging_cost:0}));
 const report=()=>summarizeFinances(tx,orders,[{sku:'sku',unit_cost:20}],'2026-11-28','2026-11-28',true);
 const profit=report().profit;assert.equal(profit,121.06);
 for(const plan of ['none','starter','basic','premium','anchor','enterprise']){scheduleFee(107,resolveEbaySchedule(plan,'toys',107));assert.equal(report().profit,profit);assert.deepEqual(reportedSaleFees(tx),fees);}
 assert.equal(JSON.stringify(tx),original);
});
test('refunds do not rewrite original fees; missing basis and split payments have no invented percentage',()=>{
 const t=sale('a',14.95),refund={...t,id:'refund',type:'REFUND',feeCents:2};
 assert.equal(reportedSaleFees([t,refund]).a.amount,14.95);
 assert.equal(reportedSaleFees([{...t,feeBasisCents:undefined}]).a.effectivePercent,null);
 assert.equal(reportedSaleFees([{...t,feeCents:null}]).a.amount,null);
 const split=reportedSaleFees([t,{...t,id:'split'}]).a;assert.equal(split.amount,29.9);assert.equal(split.effectivePercent,null);
 assert.equal(reportedSaleFees([{...t,feeBasisCents:0}]).a.effectivePercent,null);
});
test('fee basis parsing validates currency and accepts old payloads without basis',()=>{
 assert.equal(sale('a',14.95).feeBasisCents,10700);
 const raw={transactionId:'x',transactionType:'SALE',transactionDate:'2026-11-28',bookingEntry:'CREDIT',amount:usd(80)};
 assert.equal(parseEbayTransaction(raw).feeBasisCents,null);
 assert.throws(()=>parseEbayTransaction({...raw,totalFeeBasisAmount:{currency:'EUR',value:'100'}}));
 assert.throws(()=>parseEbayTransaction({...raw,totalFeeBasisAmount:usd('NaN')}));
});
