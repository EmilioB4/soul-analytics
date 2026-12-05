import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {alignWalmartSettlementLines,reconcileWalmartFundedSavings} from '../lib/walmart-funded-savings.ts';
import {allocateWalmartFees,settlementFees,scopedWalmartTransactions} from '../lib/walmart-finance.ts';
import {walmartPricingReview} from '../lib/walmart-order-pricing.ts';
const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/walmart-funding-line-review.json',import.meta.url)));
const sales=fixture.orders.flatMap(o=>o.sales.map(s=>({...s,order_id:o.order_id})));
const rows=fixture.settlements.map(({source,funding_status,funding_reason,...row})=>({...row,raw:source}));
test('uploaded three-order evidence: settlement lines 2/2/3 match unique saved PO/SKU line 1; funding is already in revenue',()=>{
 const original=JSON.stringify({sales,rows}),aligned=reconcileWalmartFundedSavings(sales,rows);
 assert.equal(walmartPricingReview(sales,aligned),false);
 assert.deepEqual(aligned.filter(r=>r.funding_status).map(r=>r.funding_status),['included','included','included']);
 assert.equal(settlementFees(aligned).length,6);
 assert.equal(Math.round(settlementFees(aligned).reduce((n,r)=>n+r.amount,0)*100),5486);
 assert.ok(aligned.every(r=>r.line_id==='1'));
 assert.deepEqual([...new Set(aligned.map(r=>r.source_line_id))],['2','3']);
 assert.equal(JSON.stringify({sales,rows}),original);
 // All now attributes the same actual fees as WFS, instead of retaining them as
 // unmatched account expenses while also estimating those costs on the sales.
 for(const filter of ['All','WFS']){
  assert.equal(walmartPricingReview(sales,scopedWalmartTransactions(sales,aligned,'2026-01-01',filter,'2026-12-05')),false);
  const fees=allocateWalmartFees(sales,settlementFees(aligned),'2026-01-01',filter,'2026-12-05');
  assert.equal(Math.round(fees.total*100),5486);assert.equal(fees.unallocated,0);assert.equal(fees.byGroup.size,1);
 }
 const again=reconcileWalmartFundedSavings(sales,aligned);assert.deepEqual(again,aligned);
});
test('fallback never crosses purchase orders or SKUs, guesses repeated SKUs, merges split settlement lines or steals an existing line',()=>{
 const sale=sales[0],row=rows[0];
 const cases=[
  [[sale],{...row,order_id:'other-order'}],
  [[sale],{...row,sku:'other-sku'}],
  [[sale,{...sale,line_id:'4'}],row],
  [[sale,{...sale,line_id:row.line_id,sku:'other-sku'}],row],
  [[],row],
  [[sale],{...row,sku:null}],
 ];
 for(const [ss,r] of cases)assert.equal(alignWalmartSettlementLines(ss,[r])[0].line_id,r.line_id);
 assert.equal(alignWalmartSettlementLines([sale],[row,{...row,line_id:'3'}])[0].line_id,row.line_id);
 assert.equal(alignWalmartSettlementLines([sale],[{...row,line_id:'1'}])[0].source_line_id,undefined);
});
