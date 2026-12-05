import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import ts from 'typescript';
import {validateRepricingRule,parsePricingInsight,pricingTrend,repricingEconomics,recommendWalmartPrice} from '../lib/walmart-repricing.ts';
const now=Date.parse('2026-12-04T17:00:00Z'),at=new Date(now).toISOString();
const rule=(extra={})=>validateRepricingRule({cogs:40,referralPct:15,referralMin:.3,fulfillment:5,storage:.2,inbound:.9,prep:.1,other:.2,bufferPct:10,minMargin:20,minProfit:5,minROI:20,premiumPct:2,minPrice:1,maxPrice:250,undercut:0,maxChangePct:5,strategy:'compete',eventStart:'',eventEnd:'',eventLabel:'',...extra},at);
const insight=(extra={})=>({sku:'sku',current:100,buyBoxBase:90,buyBoxTotal:90,external:85,suggested:89,available:8,fulfillment:'WALMART_FULFILLED',promotion:false,nativeRepricer:false,seenAt:at,...extra});
const stock=(extra={})=>({available:8,stale:false,condition:'NEW',seenAt:at,daysSupply:20,agingUnits:0,...extra});
test('a recommendation obeys cost, margin, ROI, bounds and change limits without following external or suggested prices',()=>{
 const r=rule(),d=recommendWalmartPrice(r,insight(),stock(),now);assert.equal(d.status,'lower');assert.equal(d.price,95);assert.ok(d.profit>=r.minProfit);assert.ok(d.margin>=r.minMargin);assert.ok(d.roi>=r.minROI);assert.ok(d.price>=d.floor);assert.equal(d.price,Math.round(d.price*100)/100);
});
test('missing or stale costs, stock, market data, promotions and existing repricers fail closed',()=>{
 const cases=[[null,insight(),stock()],[rule(),null,stock()],[rule(),insight(),null],[{...rule(),confirmedAt:'2026-10-01'},insight(),stock()],[rule(),insight({seenAt:'2026-12-04T15:00:00Z'}),stock()],[rule(),insight({seenAt:'2027-01-01'}),stock()],[rule(),insight(),stock({stale:true})],[rule(),insight(),stock({seenAt:'2026-12-01'})],[rule(),insight(),stock({available:0})],[rule(),insight(),stock({condition:'USED'})],[rule(),insight({promotion:true}),stock()],[rule(),insight({nativeRepricer:true}),stock()],[rule(),insight({fulfillment:'SELLER_FULFILLED'}),stock()],[rule(),insight({available:null}),stock()],[rule(),insight({buyBoxTotal:92}),stock()]];
 for(const args of cases){const d=recommendWalmartPrice(...args,now);assert.equal(d.status,'hold');assert.equal(d.price,null);}
});
test('below-floor competitors are not chased and matching the Buy Box does not undercut oneself',()=>{
 assert.equal(recommendWalmartPrice(rule(),insight({buyBoxBase:20,buyBoxTotal:20}),stock(),now).price,null);
 const same=recommendWalmartPrice(rule(),insight({buyBoxBase:100,buyBoxTotal:100}),stock(),now);assert.equal(same.status,'keep');assert.equal(same.price,100);
 const tooLow=recommendWalmartPrice(rule({cogs:80}),insight(),stock(),now);assert.equal(tooLow.status,'hold');
});
test('referral minimums, the under-$10 WFS surcharge and fee buffer are counted once',()=>{
 const r=rule({cogs:1,fulfillment:3.45,storage:0,inbound:0,prep:0,other:0,bufferPct:0,minROI:0});
 assert.equal(repricingEconomics(9.99,r).fees.fulfillment,4.45);assert.equal(repricingEconomics(10,r).fees.fulfillment,3.45);
 assert.equal(repricingEconomics(1,r).fees.referral,.3);
 const buffered=repricingEconomics(100,rule());assert.ok(Math.abs(buffered.profit-(100-40-Object.values(buffered.fees).reduce((n,v)=>n+v,0)))<.00001);
});
test('patient and event premiums are bounded scenarios, never competitor sellout predictions',()=>{
 const patient=recommendWalmartPrice(rule({strategy:'patient'}),insight({buyBoxBase:101,buyBoxTotal:101}),stock(),now);assert.equal(patient.status,'raise');assert.ok(patient.price<=105);assert.match(patient.reason,/not verified/);
 const event=rule({strategy:'event',eventStart:'2026-10-01',eventEnd:'2026-12-31',eventLabel:'Q4'});
 const active=recommendWalmartPrice(event,insight({buyBoxBase:99,buyBoxTotal:99}),stock(),now);assert.ok(active.price>=100&&active.price<=100.98);assert.match(active.reason,/Q4/);
 const expired=recommendWalmartPrice({...event,eventEnd:'2026-12-03'},insight(),stock(),now);assert.equal(expired.status,'lower');
 assert.equal(recommendWalmartPrice(event,insight(),stock({daysSupply:90}),now).status,'hold');assert.equal(recommendWalmartPrice(event,insight(),stock({agingUnits:2}),now).status,'hold');
});
test('invalid policy amounts and impossible event dates are rejected',()=>{
 for(const change of [{cogs:null},{maxChangePct:100},{minMargin:99},{cogs:0,minROI:20},{maxPrice:.5},{undercut:20},{premiumPct:15},{strategy:'invented'},{strategy:'event',eventStart:'2026-02-30',eventEnd:'2026-12-31',eventLabel:'Bad date'}])assert.throws(()=>rule(change));
});
test('documented Pricing Insights shape matches an exact SKU; inventory is the seller inventory',()=>{
 const raw={data:{pricingInsightsResponseList:[{sku:'sku',currentPrice:100,buyBoxBasePrice:95,buyBoxTotalPrice:95,inventoryCount:8,fulfillment:'WALMART_FULFILLED',promoDetails:{},reducedReferralStatus:'ELIGIBLE'}]}};
 const d=parsePricingInsight(raw,'sku',at);assert.equal(d.available,8);assert.equal(d.promotion,false);assert.equal(d.current,100);
 assert.throws(()=>parsePricingInsight(raw,'different',at));assert.throws(()=>parsePricingInsight({data:{pricingInsightsResponseList:[raw.data.pricingInsightsResponseList[0],raw.data.pricingInsightsResponseList[0]]}},'sku',at));
 assert.throws(()=>parsePricingInsight({data:{pricingInsightsResponseList:[{...raw.data.pricingInsightsResponseList[0],currency:'EUR'}]}},'sku',at));
});
test('many price/cost combinations never return a suggestion outside a stated guardrail',()=>{
 for(let n=0;n<120;n++){const r=rule({cogs:20+n%45,minMargin:10+n%20,minROI:n%80,maxChangePct:1+n%20});const i=insight({current:80+n%40,buyBoxBase:50+n%100,buyBoxTotal:50+n%100});const d=recommendWalmartPrice(r,i,stock(),now);if(d.price!==null){const e=repricingEconomics(d.price,r);assert.ok(e.profit+.001>=r.minProfit);assert.ok(e.margin+.001>=r.minMargin);assert.ok(e.roi+.001>=r.minROI);assert.ok(d.price>=d.floor);assert.ok(d.price>=r.minPrice&&d.price<=r.maxPrice);assert.ok(d.price>=i.current*(1-r.maxChangePct/100)-.001&&d.price<=i.current*(1+r.maxChangePct/100)+.001);}}
});
function route({authorized=true,lease=true,apiStatus=200,conflict=false}={}){
 const exports={},calls={rpc:[],fetch:[],owner:[],filters:[]},row={sku:'sku',data:{available:8,condition:'NEW'},last_seen_at:at,stale:false};
 const mocks={'next/server':{NextResponse:{json:(body,options={})=>({body,status:options.status||200})}},'../../../../lib/tiktok':{owner:async()=>authorized?{id:'owner'}:null,db:()=>({from:table=>{const chain={select:()=>chain,eq:(key,value)=>{calls.filters.push([table,key,value]);return chain;},maybeSingle:async()=>({data:table==='walmart_wfs_inventory'?row:{data:rule()}})};return chain;},rpc:async(name,args)=>{calls.rpc.push({name,args});return name==='claim_walmart_repricing_check'?{data:lease}:conflict?{error:{message:'Rule changed'}}:{data:true};}})},'../../../../lib/walmart-api':{walmartAccessToken:async owner=>{calls.owner.push(owner);return 'synthetic-token';}},'../../../../lib/walmart-repricing':{validateRepricingRule,parsePricingInsight,pricingTrend,recommendWalmartPrice}};
 const code=ts.transpileModule(fs.readFileSync(new URL('../app/api/walmart/repricing/route.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(code,{exports,require:id=>mocks[id],Date,Intl,JSON,Error,Promise,AbortSignal,crypto:{randomUUID:()=> 'synthetic-correlation-id'},fetch:async(url,options)=>{calls.fetch.push({url,options});return {ok:apiStatus===200,status:apiStatus,json:async()=>({data:{pricingInsightsResponseList:[{sku:'sku',currentPrice:100,buyBoxBasePrice:90,buyBoxTotalPrice:90,inventoryCount:8,fulfillment:'WALMART_FULFILLED',promoDetails:{}}]}})};}});
 return {calls,post:body=>exports.POST({headers:new Headers(),text:async()=>JSON.stringify(body)}),get:()=>exports.GET({headers:new Headers()})};
}
test('only the documented read-only insights endpoint is called; no price update or repricer feed can be published',async()=>{
 const s=route();assert.equal((await s.post({action:'refresh',sku:'sku',owner_id:'attacker'})).status,200);assert.equal(s.calls.fetch.length,1);assert.equal(s.calls.fetch[0].url,'https://marketplace.walmartapis.com/v3/price/getPricingInsights');assert.deepEqual(JSON.parse(s.calls.fetch[0].options.body),{pageNumber:0,searchCriteria:{searchField:'SKU',searchValue:['sku']}});assert.equal(s.calls.owner[0],'owner');assert.ok(s.calls.rpc.every(c=>c.args.p_owner==='owner'));assert.ok(!JSON.stringify(s.calls.rpc).includes('synthetic-token'));
});
test('unsigned requests, a rate limit, unsupported actions and stale edits never publish anything',async()=>{
 const unsigned=route({authorized:false});assert.equal((await unsigned.post({action:'refresh',sku:'sku'})).status,401);assert.equal((await unsigned.get()).status,401);assert.equal(unsigned.calls.fetch.length,0);
 const limited=route({lease:false});assert.equal((await limited.post({action:'refresh',sku:'sku'})).status,429);assert.equal(limited.calls.fetch.length,0);
 const unsupported=route();assert.equal((await unsupported.post({action:'publish',sku:'sku'})).status,400);assert.equal(unsupported.calls.fetch.length,0);
 const stale=route({conflict:true});assert.equal((await stale.post({action:'save',sku:'sku',data:rule(),costsConfirmed:true,version:null})).status,409);assert.equal(stale.calls.fetch.length,0);
 const forbidden=route({apiStatus:403});assert.equal((await forbidden.post({action:'refresh',sku:'sku'})).status,502);assert.equal(forbidden.calls.rpc.filter(c=>c.name==='record_walmart_repricing_insight').length,0);
});

test('adaptive premiums require observed rising prices and limited own supply, not imagined competitor quantities',()=>{
 const older=insight({buyBoxBase:98,buyBoxTotal:98,seenAt:new Date(now-1800000).toISOString()});const fresh=pricingTrend(insight({buyBoxBase:101,buyBoxTotal:101}),older);assert.equal(fresh.trend,'rising');
 const r=rule({strategy:'adaptive'}),s=stock({daysSupply:10,units30Days:15});const premium=recommendWalmartPrice(r,fresh,s,now);assert.equal(premium.status,'raise');assert.match(premium.reason,/Adaptive/);
 const noEvidence=recommendWalmartPrice(r,insight(),stock({daysSupply:10,units30Days:null}),now);assert.equal(noEvidence.status,'lower');
 assert.equal(pricingTrend(insight(),null).trend,'unknown');
});
