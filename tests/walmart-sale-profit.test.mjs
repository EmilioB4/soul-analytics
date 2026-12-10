import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
const day='2026-12-10';
const first={order_id:'order',line_id:'1',order_date:day,sku:'shrek',product_name:'Shrek',quantity:1,revenue:38.5,fulfillment:'WFS'};
const second={...first,line_id:'2',quantity:2,revenue:69};
const input={day,sales:[first,second],fees:[],settlements:[],costs:[{sku:'shrek',unit_cogs:20}],profiles:[{sku:'*',data:{referral_pct:15,fulfillment_unit:5,prep_unit:0,inbound_unit:0,storage_unit:0,buffer_pct:0}}],returns:[],recoveries:[],financeReady:true,returnsReady:true,costsReady:true,recoveriesReady:true};
const event={...first,sold_at:'2026-12-10T15:00:00Z'};
function setup({data=input,fail=false}={}){
 const calls=[],cache=new Map();
 function load(name){
  if(name==='walmart-daily-data')return {loadDailySummaryInput:async(owner,day)=>{calls.push({owner,day});if(fail)throw Error('Source down');return data;}};
  if(cache.has(name))return cache.get(name);
  const exports={};cache.set(name,exports);
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../lib/'+name+'.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:path=>load(path.replace('./','')),Map,Set,Date,Intl,Number,Math,Error,JSON,Promise});
  return exports;
 }
 return {...load('walmart-sale-profit'),calls};
}
test('owner-bound sale alerts use whole-order profit, correct quantities and one cached financial snapshot',async()=>{
 const api=setup(),resolve=api.saleProfitResolver('alice',Date.now()+30000);
 const a=await resolve(event),b=await resolve({...event,line_id:'2',quantity:2,revenue:69});
 assert.equal(a.order_profit.amount,16.37);assert.equal(b.order_profit.amount,16.37);assert.ok(a.order_profit.notes.includes('Whole order · 2 item lines'));assert.ok(a.order_profit.notes.includes('Includes estimated fees'));assert.equal(api.calls.length,1);assert.equal(api.calls[0].owner,'alice');
 await api.saleProfitResolver('bob',Date.now()+30000)(event);assert.equal(api.calls[1].owner,'bob');
});
test('missing costs, changed source amounts and unavailable data never become fake profits or prevent returning the sale',async()=>{
 const missing=setup({data:{...input,costs:[]}});
 const a=await missing.saleProfitResolver('alice',Date.now()+30000)(event);
 assert.equal(a.order_profit.amount,null);assert.ok(a.order_profit.notes.includes('Product costs missing'));assert.equal(a.product_name,'Shrek');
 const stale=await setup().saleProfitResolver('alice',Date.now()+30000)({...event,revenue:999});assert.equal(stale.order_profit.amount,null);assert.ok(stale.order_profit.notes[0].includes('Order changed'));
 const unavailable=await setup({fail:true}).saleProfitResolver('alice',Date.now()+30000)(event);assert.equal(unavailable.order_profit.amount,null);
 const expired=setup();assert.equal((await expired.saleProfitResolver('alice',Date.now()-1)(event)).order_profit.amount,null);assert.equal(expired.calls.length,0);
});
