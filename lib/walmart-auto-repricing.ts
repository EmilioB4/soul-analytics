import {db} from './tiktok';
import {walmartAccessToken} from './walmart-api';
import {parsePricingInsight,pricingTrend,recommendWalmartPrice,validateRepricingRule,type RepricingRule,type PricingInsight,type RepricingStock} from './walmart-repricing';
export type AutoMode='off'|'sandbox'|'live';
export const repricingMode=():AutoMode=>process.env.WALMART_REPRICING_MODE==='live'?'live':process.env.WALMART_REPRICING_MODE==='sandbox'?'sandbox':'off';
export type AutoJob={owner_id:string;sku:string;mode:'sandbox'|'live';token:string;rule_version:string;approved_min:number;approved_max:number;expected_price:number;expires_at:string;state:string;pending_price:number|null;pending_at:string|null;market_data?:PricingInsight|null};
const cents=(n:number)=>Math.round(n*100);
export function automationBand(rule:RepricingRule,insight:PricingInsight,stock:RepricingStock,now=Date.now()){
 const r=validateRepricingRule(rule,rule.confirmedAt),d=recommendWalmartPrice(r,insight,stock,now),current=insight.current;
 if(r.undercut!==0)throw Error('Automatic pricing matches the market; remove the fixed undercut.');
 if(!Number.isFinite(Date.parse(insight.seenAt))||now-Date.parse(insight.seenAt)>120000||d.status==='hold'||current==null||d.floor==null)throw Error(d.reason||'Refresh pricing and review this SKU first.');
 const minimum=Math.max(cents(d.floor),cents(r.minPrice),Math.ceil(cents(current)*(1-r.maxChangePct/100)))/100,maximum=Math.min(cents(r.maxPrice),Math.floor(cents(current)*(1+r.maxChangePct/100)))/100;
 if(minimum>current||maximum<current)throw Error('Correct the current price to meet your cost floor and limits before enabling automation.');
 return {minimum,maximum,current,expiresAt:new Date(Math.min(now+7*86400000,Date.parse(r.confirmedAt)+30*86400000)).toISOString()};
}
export async function getLivePricing(sku:string,token:string,mode:'sandbox'|'live'){
 const response=await fetch('https://marketplace.walmartapis.com/v3/price/getPricingInsights',{method:'POST',redirect:'error',cache:'no-store',headers:{'WM_SEC.ACCESS_TOKEN':token,'WM_SVC.NAME':'Walmart Marketplace','WM_QOS.CORRELATION_ID':crypto.randomUUID(),Accept:'application/json','Content-Type':'application/json',...(mode==='sandbox'?{'WM_SANDBOX':'v2'}:{})},body:JSON.stringify({pageNumber:0,searchCriteria:{searchField:'SKU',searchValue:[sku]}}),signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Pricing Insights access failed or was rate limited.');
 const body=await response.json();if(body.errors?.length||body.warnings?.length)throw Error('Pricing Insights returned incomplete data.');
 return parsePricingInsight(body,sku,new Date().toISOString());
}
// Separate from the recommendation endpoint. Only the secret-protected worker calls this.
export async function runAutoRepricingJob(job:AutoJob){
 const mode=repricingMode();if(mode==='off'||mode!==job.mode)return {state:'off'};
 const client=db();let prepared=false,observed:PricingInsight|null=null;
 async function finish(outcome:string,reason:string,data:Record<string,unknown>={}){const result=await client.rpc('finish_walmart_repricing_job',{p_owner:job.owner_id,p_sku:job.sku,p_token:job.token,p_outcome:outcome,p_reason:reason,p_data:{...data,...(observed?{insight:observed}:{})}});if(result.error)throw Error('Could not record automation outcome.');return {state:outcome};}
 try{
  const admission=await client.from('profiles').select('user_id').eq('user_id',job.owner_id).maybeSingle();if(admission.error||!admission.data)return await finish('paused','Account access must be reviewed.');
  const token=await walmartAccessToken(job.owner_id,8000);let insight=await getLivePricing(job.sku,token,job.mode);observed=insight;
  if(job.state==='pending'){
   if(insight.current!=null&&job.pending_price!=null&&cents(insight.current)===cents(Number(job.pending_price)))return await finish('verified','Walmart pricing now reflects the accepted price.',{current:insight.current,previousPrice:Number(job.expected_price),newPrice:insight.current});
   if(!job.pending_at||Date.now()-Date.parse(job.pending_at)>15*60000)return await finish('uncertain','Walmart has not confirmed the accepted price. Automatic changes are paused; review in Seller Center.');
   return await finish('hold','Waiting for Walmart price propagation; no second update will be sent.');
  }
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),since=new Date(Date.parse(today+'T12:00:00Z')-29*86400000).toISOString().slice(0,10);
  const [rules,stock,sales]=await Promise.all([client.from('walmart_repricing_rules').select('data,updated_at').eq('owner_id',job.owner_id).eq('sku',job.sku).maybeSingle(),client.from('walmart_wfs_inventory').select('data,last_seen_at,stale').eq('owner_id',job.owner_id).eq('sku',job.sku).maybeSingle(),client.from('walmart_sales').select('quantity').eq('owner_id',job.owner_id).eq('sku',job.sku).gte('order_date',since).lte('order_date',today).limit(1000)]);
  if(rules.error||stock.error||!rules.data||!stock.data)return await finish('hold','Saved rules or WFS stock are unavailable.');
  if(Date.parse(rules.data.updated_at)!==Date.parse(job.rule_version))return await finish('paused','Cost or pricing rules changed. Review and rearm.');
  insight=pricingTrend(insight,job.market_data||null);observed=insight;
  const rule=validateRepricingRule(rules.data.data,rules.data.data.confirmedAt),wfs=stock.data;
  const decision=recommendWalmartPrice(rule,insight,{available:wfs.data.available,stale:wfs.stale,seenAt:wfs.last_seen_at,condition:wfs.data.condition||'',daysSupply:wfs.data.days_supply??null,agingUnits:wfs.data.aging_units??null,units30Days:sales.error||(sales.data||[]).length>=1000?null:(sales.data||[]).reduce((n,s)=>n+Number(s.quantity||0),0)});
  if(job.mode==='live'){const saved=await client.rpc('record_walmart_repricing_insight',{p_owner:job.owner_id,p_sku:job.sku,p_data:{...insight,recommendationAtCheck:decision}});if(saved.error)return await finish('hold','Pricing history could not be saved; no price update sent.');}
  if(insight.current==null||cents(insight.current)!==cents(Number(job.expected_price)))return await finish('paused','The seller price changed outside this automation. Review before rearming.',{current:insight.current});
  if(decision.status==='hold'||decision.price==null)return await finish('hold',decision.reason,{decision});
  if(decision.status==='keep'||cents(decision.price)===cents(insight.current))return await finish('hold',decision.reason,{decision});
  if(rule.undercut!==0||decision.price<Number(job.approved_min)||decision.price>Number(job.approved_max))return await finish('hold','The suggestion is outside the fixed approved band. Review rather than extending the range.',{decision});
  // Recheck admission, expiry, version, owner, lease and band atomically immediately before the request.
  const reservation=await client.rpc('prepare_walmart_repricing_write',{p_owner:job.owner_id,p_sku:job.sku,p_token:job.token,p_mode:job.mode,p_price:decision.price,p_data:{decision,previousPrice:insight.current}});
  if(reservation.error||!reservation.data)return await finish('paused','The automation lease, rule or approval changed before publishing.');
  prepared=true;
  if(repricingMode()!==job.mode)throw Error('Automation mode changed.');
  const response=await fetch('https://marketplace.walmartapis.com/v3/price',{method:'PUT',redirect:'error',cache:'no-store',headers:{'WM_SEC.ACCESS_TOKEN':token,'WM_SVC.NAME':'Walmart Marketplace','WM_QOS.CORRELATION_ID':job.token,Accept:'application/json','Content-Type':'application/json',...(job.mode==='sandbox'?{'WM_SANDBOX':'v2'}:{})},body:JSON.stringify({sku:job.sku,pricing:[{currentPriceType:'BASE',currentPrice:{currency:'USD',amount:decision.price}}]}),signal:AbortSignal.timeout(12000)});
  const body=await response.json();
  if(!response.ok||body.errors?.length||body.warnings?.length||body.ItemPriceResponse?.sku!==job.sku||body.ItemPriceResponse?.mart!=='WALMART_US')throw Error('Price acknowledgement is uncertain.');
  return await finish('accepted','Walmart accepted the price request. Verification is pending; no further change will be sent until confirmed.',{decision});
 }catch{
  // If the database is unavailable, a durable prepared marker remains; a later claim pauses it.
  try{return await finish(prepared||job.state==='pending'?'uncertain':'hold',prepared||job.state==='pending'?'Price outcome is uncertain. Automation is paused; review in Walmart.':'A pricing check failed. No price request was sent.');}catch{return {state:'review_required'};}
 }
}
