import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
import * as inventory from '../lib/walmart-inventory.ts';
import * as locations from '../lib/inventory-locations.ts';
const lot=inventory.validateInventoryLot({id:'one',sku:'76917',name:'Synthetic LEGO set',stage:'received',qty:'4',sold:'1',left:'3',unit_cost:'20'});
function setup({authorized=true,error=null}={}){const writes=[];const exports={};const mocks={'next/server':{NextResponse:{json:(body,options={})=>({body,status:options.status||200})}},'../../../../lib/tiktok':{owner:async()=>authorized?{id:'owner-1'}:null,db:()=>({rpc:async(name,args)=>{writes.push({name,args});return {error};}})},'../../../../lib/inventory-locations':locations,'../../../../lib/walmart-inventory':inventory};const code=ts.transpileModule(fs.readFileSync(new URL('../app/api/walmart/inventory/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2021}}).outputText;vm.runInNewContext(code,{exports,require:id=>mocks[id],Error,Number,JSON,Set});return {writes,run:(body)=>exports.POST({headers:new Headers({authorization:'Bearer user'}),text:async()=>JSON.stringify(body)})};}
test('inventory import derives owner from session and passes one atomic batch to the database',async()=>{const s=setup();const r=await s.run({mode:'import',owner_id:'attacker',lots:[lot]});assert.equal(r.status,200);assert.equal(s.writes.length,1);assert.equal(s.writes[0].args.p_owner,'owner-1');assert.equal(s.writes[0].args.p_expected_version,null);});
test('duplicate IDs, bad stock balances and unknown users cannot write inventory',async()=>{for(const lots of [[lot,lot],[{...lot,left:'99'}]]){const s=setup();assert.equal((await s.run({lots})).status,400);assert.equal(s.writes.length,0);}const s=setup({authorized:false});assert.equal((await s.run({lots:[lot]})).status,401);assert.equal(s.writes.length,0);});
test('lot edits require a version and report stale conflicts visibly',async()=>{const s=setup();assert.equal((await s.run({mode:'edit',lots:[lot]})).status,400);const stale=setup({error:{message:'Inventory changed in another session'}});const r=await stale.run({mode:'edit',lots:[lot],version:'old'});assert.equal(r.status,409);assert.match(r.body.error,/Refresh/);});
test('database failures are not presented as successful imports',async()=>{const s=setup({error:{message:'missing function'}});const r=await s.run({lots:[lot]});assert.equal(r.status,502);assert.match(r.body.error,/walmart_inventory.sql/);});

test('stock transfers derive owner from the session, use one atomic RPC, and reject invalid quantities',async()=>{
 const body={mode:'transfer',id:'one',quantity:2,shipment:'S1',version:'2026-12-04T12:00:00Z',owner_id:'attacker'};
 const s=setup();assert.equal((await s.run(body)).status,200);assert.equal(s.writes[0].name,'transfer_walmart_inventory');assert.equal(s.writes[0].args.p_owner,'owner-1');
 const bad=setup();assert.equal((await bad.run({...body,quantity:0})).status,400);assert.equal(bad.writes.length,0);
 const stale=setup({error:{message:'Inventory changed'}});assert.equal((await stale.run(body)).status,409);
 const denied=setup({authorized:false});assert.equal((await denied.run(body)).status,401);assert.equal(denied.writes.length,0);
});
