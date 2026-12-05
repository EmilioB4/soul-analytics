import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
function route({authorized=true,available=2,stale=false,missing=false,partial=false}={}){
 const exports={},filters=[],reads=[];
 const response=table=>table==='walmart_wfs_inventory'?{data:missing?null:{sku:'owned',data:{available},stale}}:table==='walmart_fee_assumptions'?{data:{data:{storage_unit:0,inbound_unit:.4,prep_unit:.45}}}:{data:partial?Array(500).fill({}):[]};
 const mocks={'next/server':{NextResponse:{json:(body,options={})=>({body,status:options.status||200})}},'../../../../../lib/tiktok':{owner:async()=>authorized?{id:'owner'}:null,db:()=>({from:table=>{reads.push(table);const query={select:()=>query,eq:(key,value)=>{filters.push([table,key,value]);return query;},gte:()=>query,order:()=>query,limit:async()=>response(table),maybeSingle:async()=>response(table)};return query;}})},'../../../../../lib/walmart-finance':{settlementFees:()=>[]},'../../../../../lib/walmart-repricing-costs':{observedFulfillment:()=>({value:4.95,source:'Matched charges',asOf:'2026-12-01'})}};
 const code=ts.transpileModule(fs.readFileSync(new URL('../app/api/walmart/repricing/costs/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{exports,require:id=>mocks[id],Date,Number,Promise,Error});return {filters,reads,get:(sku='owned')=>exports.GET({headers:new Headers(),nextUrl:new URL('https://example.test?sku='+sku)})};
}
test('fee lookup authenticates, requires saved available stock and scopes every query to owner and exact SKU',async()=>{
 const r=route(),result=await r.get();assert.equal(result.status,200);assert.equal(result.body.fulfillment.value,4.95);assert.equal(result.body.storage.value,0);assert.equal(result.body.prep.value,.45);
 for(const table of r.reads){assert.ok(r.filters.some(f=>f[0]===table&&f[1]==='owner_id'&&f[2]==='owner'));assert.ok(r.filters.some(f=>f[0]===table&&f[1]==='sku'&&f[2]==='owned'));}
 const unsigned=route({authorized:false});assert.equal((await unsigned.get()).status,401);assert.equal(unsigned.reads.length,0);
 for(const config of [{missing:true},{available:0},{stale:true}]){const blocked=route(config);assert.equal((await blocked.get()).status,404);assert.equal(blocked.reads.length,1);}
});
test('partial history never supplies a guessed fulfillment fee',async()=>{const result=await route({partial:true}).get();assert.equal(result.body.fulfillment,null);assert.match(result.body.warnings[0],/incomplete/);});
