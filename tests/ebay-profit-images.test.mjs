import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
function setup({authorized=true,changed=false,image=null}={}){
 const filters=[],calls=[];
 const connection={select:()=>connection,eq:(k,v)=>{filters.push([k,v]);return connection;},maybeSingle:async()=>({data:{account_id:'alice-shop'}})};
 const orders={select:()=>orders,eq:(k,v)=>{filters.push([k,v]);return orders;},in:async(k,v)=>{filters.push([k,v]);return {data:[{data:{lines:[{id:'a',sku:'custom',listingId:'123'},{id:'b',sku:'item:123'},{id:'c',sku:'unknown'}]}}]};}};
 const mocks={'next/server':{NextResponse:{json:(data,o={})=>({data,status:o.status||200})}},'../../../../lib/tiktok':{owner:async()=>authorized?{id:'alice'}:null,db:()=>({from:t=>t==='ebay_connections'?connection:orders})},'../../../../lib/ebay-api':{ebayAccessToken:async()=>({token:'private-token',accountId:changed?'other-shop':'alice-shop'})},'../../../../lib/ebay-sale-images':{fetchSaleImage:async(id,token)=>{calls.push({id,token});return image;}}};
 const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../app/api/ebay/profit-images/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:id=>mocks[id],Date,Set,Promise});return {...exports,filters,calls};
}
const req=body=>({headers:{get:()=>null},text:async()=>JSON.stringify(body)});
test('profit photos use saved owner/account orders and exact listing IDs, deduplicate requests and omit credentials',async()=>{
 const api=setup({image:'https://i.ebayimg.com/123.jpg'}),r=await api.POST(req({orderIds:['order-1'],owner_id:'bob'}));
 assert.equal(r.status,200);assert.equal(r.data.images['123'],'https://i.ebayimg.com/123.jpg');assert.equal(api.calls.length,1);assert.equal(api.calls[0].id,'123');
 assert.ok(api.filters.some(([k,v])=>k==='owner_id'&&v==='alice'));assert.ok(api.filters.some(([k,v])=>k==='account_id'&&v==='alice-shop'));assert.ok(api.filters.some(([k,v])=>k==='order_id'&&v[0]==='order-1'));assert.equal(JSON.stringify(r).includes('private-token'),false);
});
test('missing images return a harmless placeholder result; unsigned, invalid and switched-account lookups do not fetch photos',async()=>{
 const missing=await setup().POST(req({orderIds:['order-1']}));assert.equal(missing.data.images['123'],null);
 const unsigned=setup({authorized:false});assert.equal((await unsigned.POST(req({orderIds:['order-1']}))).status,401);assert.equal(unsigned.filters.length,0);
 for(const body of [{orderIds:[]},{orderIds:['bad/id']},{orderIds:Array(26).fill('order')},{}]){const api=setup();assert.equal((await api.POST(req(body))).status,400);assert.equal(api.calls.length,0);assert.equal(api.filters.length,0);}
 const changed=setup({changed:true});assert.equal((await changed.POST(req({orderIds:['order-1']}))).status,503);assert.equal(changed.calls.length,0);
});
