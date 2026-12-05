import test from 'node:test';import assert from 'node:assert/strict';
import {unclassifiedWalmartTransactions,walmartUnitCosts} from '../lib/walmart-finance.ts';
const sales=[{sku:'wfs',order_id:'current',line_id:'1',fulfillment:'WFS',order_date:'2026-12-01'},{sku:'sf',order_id:'seller',line_id:'1',fulfillment:'SF',order_date:'2026-12-01'},{sku:'old',order_id:'older',line_id:'1',fulfillment:'WFS',order_date:'2026-10-01'}];
const row={kind:'unknown',posted_date:'2026-12-02',report_date:'2026-12-03',row_index:1,sku:null,order_id:null,line_id:null,fee_type:'Unrecognized fee',amount:-5,currency:'USD',raw:{}};
test('unknown historical or other-fulfillment activity cannot blank current WFS profit',()=>{
 const outside=[{...row,posted_date:'2026-10-01'},{...row,order_id:'seller',sku:'sf'},{...row,order_id:'older',sku:'old'},row];
 assert.equal(unclassifiedWalmartTransactions(sales,outside,'2026-11-30','WFS','2026-12-04').length,0);
 const relevant={...row,order_id:'current',sku:'wfs'};assert.equal(unclassifiedWalmartTransactions(sales,[...outside,relevant],'2026-11-30','WFS','2026-12-04').length,1);
 // Like order fees, a later settlement still applies to its selected sale.
 assert.equal(unclassifiedWalmartTransactions(sales,[{...relevant,posted_date:'2027-01-01'}],'2026-11-30','WFS','2026-12-04').length,1);
 assert.equal(unclassifiedWalmartTransactions(sales,[row],'2026-11-30','All','2026-12-04').length,1);
 assert.equal(unclassifiedWalmartTransactions(sales,[{...relevant,amount:0}],'2026-11-30','WFS','2026-12-04').length,0);
});
test('blank/null costs remain missing while a deliberately saved zero is valid',()=>{const map=walmartUnitCosts([{sku:'null',unit_cogs:null},{sku:'blank',unit_cogs:''},{sku:'nan',unit_cogs:NaN},{sku:'negative',unit_cogs:-1},{sku:'boolean',unit_cogs:true},{sku:'zero',unit_cogs:0},{sku:'valid',unit_cogs:'29.54'}]);assert.equal(map.size,2);assert.equal(map.get('zero'),0);assert.equal(map.get('valid'),29.54);});
test('funding transaction scope follows selected fulfillment and sale dates, including later postings',async()=>{const {scopedWalmartTransactions}=await import('../lib/walmart-finance.ts');const funded={...row,kind:'fee',fee_type:'Adjustment',raw:{'Amount Type':'Walmart funded incentive'}};const candidates=[{...funded,order_id:'seller',sku:'sf'},{...funded,order_id:'older',sku:'old'},{...funded,posted_date:'2025-01-01'}, {...funded,order_id:'current',sku:'wfs',posted_date:'2027-01-01'}];const scoped=scopedWalmartTransactions(sales,candidates,'2026-11-30','WFS','2026-12-04');assert.equal(scoped.length,1);assert.equal(scoped[0].order_id,'current');});
