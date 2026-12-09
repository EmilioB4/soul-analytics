import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
const cache=new Map();function load(name){if(cache.has(name))return cache.get(name);const exports={};cache.set(name,exports);vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:p=>load(p.replace('./','')),Map,Set,Date,Intl,Number,Math,Error,JSON});return exports;}
const {walmartDailyProfit}=load('walmart-daily-profit'),{calculateDailySummary}=load('walmart-daily-summary');
const sale={order_id:'order',line_id:'1',order_date:'2026-12-09',sku:'shrek',product_name:'Shrek',quantity:2,revenue:69,fulfillment:'WFS',pricing:{status:'walmart_funded',buyerProduct:59.88,walmartFunded:9.12,originalProduct:69}};
const tx=(type,amount,index=0,order='order')=>({order_id:order,line_id:'1',sku:'shrek',kind:'fee',fee_type:type,amount,report_date:'12102026',row_index:index,posted_date:'2026-12-10',currency:'USD',raw:{'Amount Type':type,'Transaction Type':'Sale','Ship Qty':'2'}});
const base={day:'2026-12-09',fulfillment:'All',sales:[sale],fees:[],settlements:[tx('Commission on Product',-10.35),tx('WFS fulfillment',-9.9,1)],costs:[{sku:'shrek',unit_cogs:20}],profiles:[{sku:'*',data:{referral_pct:15,fulfillment_unit:4.95,prep_unit:0,inbound_unit:0,storage_unit:0,buffer_pct:0}}],returns:[],recoveries:[],financeReady:true,returnsReady:true,costsReady:true,recoveriesReady:true};
test('quantity, seller-funded proceeds and later posted actual fees agree with shared daily accounting',()=>{
 const rows=walmartDailyProfit(base),r=rows.get('order');assert.equal(r.revenue,69);assert.equal(r.cogs,40);assert.equal(r.actualFees,20.25);assert.equal(r.estimatedFees,0);assert.equal(r.profit,8.75);assert.equal(r.profit,calculateDailySummary(base).profit);
 const credit={...tx('Total Walmart Funded Savings',9.12,2),kind:'unknown'};
 assert.equal(walmartDailyProfit({...base,settlements:[...base.settlements,credit]}).get('order').profit,8.75);
});
test('pending fees use the same full sales history/profile model and become actuals once, not another expense',()=>{
 const estimated=walmartDailyProfit({...base,settlements:[]}).get('order');assert.equal(estimated.profit,8.75);assert.equal(estimated.estimatedFees,20.25);assert.ok(estimated.notes.includes('Includes estimated fees'));
 const actual=walmartDailyProfit(base).get('order');assert.equal(actual.actualFees,20.25);assert.equal(actual.estimatedFees,0);
});
test('SF postage is included once, WFS estimates are excluded, and missing costs affect only their order',()=>{
 const sf={...sale,order_id:'sf',quantity:1,revenue:50,fulfillment:'SF',pricing:null};const fees=[{order_id:'sf',line_id:'1',sku:'shrek',fee_type:'Seller shipping label',fee_date:base.day,amount:8}];
 const result=walmartDailyProfit({...base,sales:[sale,sf,{...sale,order_id:'missing',sku:'missing'}],fees,settlements:[...base.settlements,{...tx('Commission on Product',-5,3,'sf')}]} );
 assert.equal(result.get('sf').profit,17);assert.equal(result.get('sf').estimatedFees,0);assert.equal(result.get('order').profit,8.75);assert.equal(result.get('missing').profit,null);
 const filtered=walmartDailyProfit({...base,sales:[sale,sf],fees,fulfillment:'WFS'});assert.equal(filtered.size,1);assert.ok(filtered.has('order'));
});
test('unclassified/funding failures remain blocked and unassigned account costs are not invented as order allocations',()=>{
 assert.equal(walmartDailyProfit({...base,costsReady:false}).get('order').profit,null);
 assert.equal(walmartDailyProfit({...base,sales:[{...sale,pricing:{status:'review'}}]}).get('order').profit,null);
 assert.equal(walmartDailyProfit({...base,settlements:[...base.settlements,{...tx('Unknown',-12,3),kind:'unknown',posted_date:base.day}]}).get('order').profit,null);
 const row=walmartDailyProfit({...base,fees:[{order_id:null,sku:null,fee_type:'Account charge',amount:12,fee_date:base.day}],returnsStart:'2026-12-10'}).get('order');assert.equal(row.profit,8.75);assert.ok(row.notes.includes('Refund lookup incomplete for this day'));
});
test('known refunds, reported buyer shipping and confirmed returned-product cost use the shared accounting formula',()=>{
 const row=walmartDailyProfit({...base,settlements:[...base.settlements,{...tx('Shipping',5,3),kind:'sale',posted_date:base.day}],returns:[{return_id:'r',return_line_id:'1',order_id:'order',line_id:'1',sku:'shrek',refunded_qty:1,refund_product:10,refund_shipping:0,event_date:base.day,is_keep_it:false}],recoveries:[{return_id:'r',return_line_id:'1',quantity:1,unit_cost:20}]}).get('order');
 assert.equal(row.revenue,64);assert.equal(row.cogs,20);assert.equal(row.refunds,10);assert.equal(row.shipping,5);assert.equal(row.recovered,20);assert.equal(row.profit,23.75);
});
