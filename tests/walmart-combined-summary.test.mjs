import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
const cache=new Map();function load(name){if(cache.has(name))return cache.get(name);const exports={};cache.set(name,exports);vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:path=>load(path.replace('./','')),Map,Set,Date,Intl,Number,Math,Error,JSON});return exports;}
const {walmartSummary}=load('walmart-summary');
const sale={order_id:'order',line_id:'1',order_date:'2026-11-30',sku:'sku',fulfillment:'WFS',quantity:1,revenue:179.99};
const base={sales:[sale],costs:[{sku:'sku',unit_cogs:100}],fees:[],settlements:[],profiles:[],returns:[],recoveries:[],financeReady:true,returnsReady:true,start:'2026-11-30',end:'2026-11-30'};
test('Walmart preserves funded seller revenue and estimates missing fees using the overview fee model',()=>{const summary=walmartSummary(base);assert.equal(summary.sales,179.99);assert.equal(summary.cogs,100);assert.equal(summary.deductions,32.75);assert.equal(summary.profit,47.24);assert.equal(summary.orders,1);assert.equal(summary.partial,true);});
test('Walmart actual fees replace estimates; transfers and tax are never extra income or costs',()=>{const transaction=(kind,fee_type,amount)=>({report_date:'2026-11-30',row_index:1,posted_date:'2026-11-30',order_id:'order',line_id:'1',sku:'sku',fee_type,kind,amount,currency:'USD',raw:{}});const summary=walmartSummary({...base,settlements:[transaction('fee','Referral commission',-27),transaction('fee','WFS fulfillment',-6),transaction('transfer','Payout',900),transaction('tax','Tax',10)]});assert.equal(summary.sales,179.99);assert.equal(summary.deductions,33);assert.equal(summary.profit,46.99);assert.equal(summary.partial,false);});
test('Walmart missing COGS, funding review or unknown transactions withhold profit; missing refunds stay partial',()=>{assert.equal(walmartSummary({...base,costs:[]}).profit,null);assert.equal(walmartSummary({...base,financeReady:false}).profit,null);assert.equal(walmartSummary({...base,sales:[{...sale,pricing:{status:'review'}}]}).profit,null);assert.equal(walmartSummary({...base,returnsReady:false}).partial,true);});
test('Walmart includes confirmed refunds once, recovered inventory and reported shipping',()=>{const refund={return_id:'r',return_line_id:'1',order_id:'order',line_id:'1',sku:'sku',refunded_qty:1,refund_product:20,refund_shipping:0,event_date:'2026-11-30',is_keep_it:false};const settlement={report_date:'2026-11-30',row_index:1,posted_date:'2026-11-30',order_id:'order',line_id:'1',sku:'sku',fee_type:'Product price',kind:'refund',amount:-20,currency:'USD',raw:{}};const summary=walmartSummary({...base,returns:[refund],recoveries:[{return_id:'r',return_line_id:'1',quantity:1,unit_cost:10}],settlements:[settlement,{...settlement,kind:'sale',fee_type:'Shipping',amount:5}]});assert.equal(summary.sales,164.99);assert.equal(summary.cogs,90);assert.equal(summary.profit,42.24);});
test('old unrelated unknowns do not hide selected profit; relevant unknowns and null COGS still do',()=>{const unknown={report_date:'2026-10-01',row_index:1,posted_date:'2026-10-01',order_id:null,line_id:null,sku:null,fee_type:'Unrecognized activity',kind:'unknown',amount:-3,currency:'USD',raw:{}};assert.equal(walmartSummary({...base,settlements:[unknown]}).profit,47.24);assert.equal(walmartSummary({...base,settlements:[{...unknown,order_id:'order',line_id:'1',sku:'sku'}]}).profit,null);assert.equal(walmartSummary({...base,costs:[{sku:'sku',unit_cogs:null}]}).profit,null);});
test('YTD funding review excludes prior-year and unrelated order activity but retains current-year funding safeguards',()=>{
 const old={report_date:'2025-12-31',row_index:1,posted_date:'2025-12-31',order_id:null,line_id:null,sku:null,fee_type:'Adjustment',kind:'fee',amount:-3,currency:'USD',raw:{'Amount Type':'Walmart funded incentive'}};
 const year={...base,start:'2026-01-01',end:'2026-12-04'};
 assert.equal(walmartSummary({...year,settlements:[old]}).profit,47.24);
 const oldSale={...sale,order_id:'prior-year',order_date:'2025-12-01'};
 assert.equal(walmartSummary({...year,sales:[sale,oldSale],settlements:[{...old,order_id:'prior-year',line_id:'1',sku:'sku',posted_date:'2026-01-03'}]}).profit,47.24);
 assert.equal(walmartSummary({...year,settlements:[{...old,order_id:'order',line_id:'1',sku:'sku',posted_date:'2026-12-01'}]}).profit,null);
 const missing=walmartSummary({...year,costs:[]});assert.match(missing.notes.join(' '),/Product costs missing for 1 SKU\(s\): sku/);
});
test('daily summaries share the same scoped funding check',()=>{const {calculateDailySummary}=load('walmart-daily-summary');const input={...base,day:'2026-11-30',costsReady:true,recoveriesReady:true,settlements:[{report_date:'2025-12-31',row_index:1,posted_date:'2025-12-31',order_id:null,line_id:null,sku:null,fee_type:'Adjustment',kind:'fee',amount:-3,currency:'USD',raw:{'Amount Type':'Walmart funded incentive'}}]};assert.equal(calculateDailySummary(input).profit,47.24);});
test('funded savings clears legacy unknowns and counts a credit only when absent from order revenue',()=>{
 const transaction=(fee_type,amount,kind='fee')=>({report_date:'2026-11-30',row_index:1,posted_date:'2026-11-30',order_id:'order',line_id:'1',sku:'sku',fee_type,kind,amount,currency:'USD',raw:{'Amount Type':fee_type,'Transaction Type':'Sale'}});
 const rows=[transaction('Product Price',159.99,'sale'),transaction('Total Walmart Funded Savings',20,'unknown'),transaction('Referral commission',-27),transaction('WFS fulfillment',-6)];
 const restored=walmartSummary({...base,settlements:rows});assert.equal(restored.profit,46.99);
 const buyerOnly=walmartSummary({...base,sales:[{...sale,revenue:159.99}],settlements:rows});assert.equal(buyerOnly.profit,46.99);assert.equal(buyerOnly.deductions,13);
});
test('SF labels and WFS fees produce one combined PNL; a late imported label replaces the manual cost',()=>{const sf={...sale,order_id:'sf-order',fulfillment:'SF',revenue:100};const label={transaction_id:'soul-sf-label:sf-order:1',order_id:'sf-order',sku:'sku',fee_date:'2026-11-30',fee_type:'Seller shipping label',amount:8};const input={...base,sales:[sale,sf],costs:[{sku:'sku',unit_cogs:40}],fees:[label]};const result=walmartSummary(input);assert.equal(result.sales,279.99);assert.equal(result.cogs,80);assert.equal(result.deductions,55.75);assert.equal(result.profit,144.24);const posted={report_date:'2026-11-30',row_index:1,posted_date:'2026-11-30',order_id:'sf-order',line_id:'1',sku:'sku',fee_type:'Shipping label purchase',kind:'fee',amount:-7,currency:'USD',raw:{}};assert.equal(walmartSummary({...input,settlements:[posted]}).profit,145.24);});
test('YTD and daily profit recover from stale order pricing review when actual settlement proves the funding',()=>{
 const reviewed={...sale,pricing:{version:1,status:'review',buyerProduct:159.99,buyerTotal:171.59,walmartFunded:0,originalProduct:null,customerOrderId:'customer',reviewReason:'invalid_incentive_amount'}};
 const transaction=(fee_type,amount,kind='fee')=>({report_date:'2026-11-30',row_index:1,posted_date:'2026-11-30',order_id:'order',line_id:'1',sku:'sku',fee_type,kind,amount,currency:'USD',raw:{'Amount Type':fee_type,'Transaction Type':'Sale'}});
 const rows=[transaction('Product Price',159.99,'sale'),transaction('Total Walmart Funded Savings',20,'unknown'),transaction('Referral commission',-27),transaction('WFS fulfillment',-6)];
 const input={...base,sales:[reviewed],settlements:rows,start:'2026-01-01',end:'2026-12-04'};
 assert.equal(walmartSummary(input).profit,46.99);
 const {calculateDailySummary}=load('walmart-daily-summary');assert.equal(calculateDailySummary({...input,day:'2026-11-30',costsReady:true,recoveriesReady:true}).profit,46.99);
 assert.equal(walmartSummary({...input,settlements:rows.map(r=>r.fee_type==='Total Walmart Funded Savings'?{...r,amount:19}:r)}).profit,null);
});
test('captured line-number mismatch restores combined YTD and daily profit with actual fees and no duplicate funding',()=>{
 const fixture=JSON.parse(fs.readFileSync(new URL('./fixtures/walmart-funding-line-review.json',import.meta.url),'utf8'));
 const sales=fixture.orders.flatMap(o=>o.sales.map(s=>({...s,order_id:o.order_id})));
 const settlements=fixture.settlements.map(({source,funding_status,funding_reason,...row})=>({...row,raw:source}));
 const input={...base,sales,settlements,costs:[{sku:sales[0].sku,unit_cogs:118.71}],start:'2026-01-01',end:'2026-12-05'};
 const summary=walmartSummary(input);
 assert.equal(summary.sales,529.97);assert.equal(summary.deductions,54.86);assert.equal(summary.cogs,356.13);assert.equal(summary.profit,118.98);assert.equal(summary.partial,false);
 const {calculateDailySummary}=load('walmart-daily-summary');
 const daily=calculateDailySummary({...input,day:'2026-11-21',costsReady:true,recoveriesReady:true});
 assert.equal(daily.profit,76.20);
});
