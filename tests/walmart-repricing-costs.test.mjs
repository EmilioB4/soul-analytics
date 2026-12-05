import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import ts from 'typescript';import vm from 'node:vm';
import {calculateWfs} from '../lib/walmart-wfs-calculator.ts';import {parseInventoryCsv} from '../lib/walmart-inventory.ts';import {repricingEconomics,repricingBreakEven} from '../lib/walmart-repricing.ts';
const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../lib/walmart-repricing-costs.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:id=>({'./walmart-wfs-calculator':{calculateWfs},'./walmart-inventory':{parseInventoryCsv}}[id]),Map,Set,Date,JSON,Number,Math,Error});
const {observedFulfillment,storageReportMeasurements,measuredWfsCosts}=exports;
const sale={sku:'owned',order_id:'order',line_id:'1',fulfillment:'WFS',quantity:2,revenue:103.88,order_date:'2026-11-01'},fee={sku:'owned',order_id:'order',line_id:'1',quantity:2,amount:9.90,fee_type:'WFS fulfillment fee',fee_date:'2026-11-04'};
test('uses only exact line and quantity matched WFS fulfillment charges; no pooled storage or ambiguous quantities',()=>{
 assert.equal(observedFulfillment('owned',[sale],[fee]).value,4.95);
 for(const wrong of [{...fee,sku:'foreign'},{...fee,line_id:null},{...fee,quantity:1},{...fee,quantity:null},{...fee,amount:-9.90},{...fee,fee_type:'WFS return fulfillment fee'},{...fee,fee_type:'Storage Fee'},{...fee,fee_type:'Storage Fee · Walmart Fulfillment Services'},{...fee,fee_type:'WFS fulfillment discount'}])assert.equal(observedFulfillment('owned',[sale],[wrong]),null);
 assert.equal(observedFulfillment('owned',[{...sale,revenue:12}],[fee]),null);
 assert.equal(observedFulfillment('owned',[{...sale,fulfillment:'SF'}],[fee]),null);
});
test('uses the largest recent matched rate rather than a discounted sale',()=>{assert.equal(observedFulfillment('owned',[sale,{...sale,order_id:'second'}],[fee,{...fee,order_id:'second',amount:8}]).value,4.95);});
test('storage CSV ignores report summaries, matches exact seller SKU and rejects conflicting or missing package measures',()=>{
 const text='Total storage fees,99\nSKU,Length (in),Width (in),Height (in),Weight (lb)\nother,50,50,50,50\nowned,10,8,3,1.5\n';
 assert.equal(storageReportMeasurements(text,'owned').length,10);assert.throws(()=>storageReportMeasurements(text,'own'),/no exact match/);assert.throws(()=>storageReportMeasurements(text+'owned,12,8,3,1.5\n','owned'),/conflicting/);assert.throws(()=>storageReportMeasurements(text.replace('owned,10,8,3,1.5','owned,,8,3,1.5'),'owned'),/invalid/);
});
test('packaged measures reproduce 2lb fulfillment and storage, with peak and long-term rates',()=>{
 const m={length:10,width:8,height:2.88,weight:1.5};const normal=measuredWfsCosts(m,1,0,1,false,false);assert.equal(normal.fulfillment,4.95);assert.equal(normal.storage,.10);
 assert.equal(measuredWfsCosts(m,2,0,10,false,false).storage,.40);
 assert.equal(measuredWfsCosts(m,1,400,1,false,false).storage,.30);
 assert.equal(measuredWfsCosts(m,1,451,1,false,false).storage,1);
 assert.equal(measuredWfsCosts(m,1,0,1,true,true).fulfillment,5.95);
 assert.throws(()=>measuredWfsCosts({...m,weight:0},1,0,1,false,false));assert.throws(()=>measuredWfsCosts(m,0,0,1,false,false));
});
test('profit matches the supplied example and shows extra allowances separately',()=>{
 const costs={cogs:29.54,referralPct:15,referralMin:0,fulfillment:4.95,storage:.10,inbound:0,prep:0,other:0,bufferPct:0};const e=repricingEconomics(51.94,costs);assert.equal(e.fees.referral,7.79);assert.equal(e.profit,9.56);assert.equal(e.roi.toFixed(2),'32.36');
 const floor=repricingBreakEven(costs);assert.equal(floor,40.69);assert.ok(repricingEconomics(floor,costs).profit>=0);assert.ok(repricingEconomics(floor-.01,costs).profit<0);
 assert.equal(repricingEconomics(51.94,{...costs,prep:.45,inbound:.6}).profit,8.51);
 assert.equal(repricingEconomics(9.99,costs).fees.fulfillment,5.95);assert.equal(repricingEconomics(10,costs).fees.fulfillment,4.95);
});
