import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../lib/tiktok';
import {walmartAccessToken} from '../../../../lib/walmart-api';
import {parsePricingInsight,pricingTrend,recommendWalmartPrice,validateRepricingRule,type RepricingRule,type PricingInsight} from '../../../../lib/walmart-repricing';
export const runtime='nodejs';export const maxDuration=60;
const setup='Run supabase/walmart_repricing.sql after the existing WFS inventory setup.';
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),since=new Date(Date.parse(today+'T12:00:00Z')-29*86400000).toISOString().slice(0,10);
 const client=db(),[stock,rules,insights,costs,fees,history,sales]=await Promise.all([
 client.from('walmart_wfs_inventory').select('sku,data,last_seen_at,stale').eq('owner_id',user.id).order('sku').limit(2000),
 client.from('walmart_repricing_rules').select('sku,data,updated_at').eq('owner_id',user.id).limit(2000),
 client.from('walmart_repricing_insights').select('sku,data,seen_at').eq('owner_id',user.id).limit(2000),
 client.from('walmart_product_costs').select('sku,unit_cogs').eq('owner_id',user.id).limit(2000),
 client.from('walmart_fee_assumptions').select('sku,data').eq('owner_id',user.id).limit(2000),
 client.from('walmart_repricing_history').select('id,sku,kind,data,created_at').eq('owner_id',user.id).order('created_at',{ascending:false}).limit(20),
 client.from('walmart_sales').select('sku,quantity,order_date').eq('owner_id',user.id).gte('order_date',since).lte('order_date',today).limit(5000)]);
 if(stock.error)throw Error('Sync WFS inventory before using repricing recommendations.');
 const storageErrors=[rules.error,insights.error,history.error].filter(Boolean);
 const setupRequired=storageErrors.length>0&&storageErrors.every(e=>['42P01','42703','PGRST205','PGRST204'].includes(e!.code));
 if(storageErrors.length&&!setupRequired)throw Error('Repricing storage could not be verified. Refresh or check database access; saved rules were not changed.');
 if([stock,rules,insights,costs,fees].some(result=>(result.data||[]).length>=2000))throw Error('This preview supports fewer than 2,000 records per source; no partial catalog was returned.');
 const items=(stock.data||[]).map(row=>{
 const rule=(rules.data||[]).find(r=>r.sku===row.sku),insight=(insights.data||[]).find(r=>r.sku===row.sku),cost=(costs.error?[]:costs.data||[]).find(r=>r.sku===row.sku),profile=(fees.error?[]:fees.data||[]).find(r=>r.sku===row.sku);
 const context={available:row.data.available,stale:row.stale,seenAt:row.last_seen_at,condition:row.data.condition||'',daysSupply:row.data.days_supply??null,agingUnits:row.data.aging_units??null,units30Days:sales.error||(sales.data||[]).length>=5000?null:(sales.data||[]).filter(s=>s.sku===row.sku).reduce((n,s)=>n+Number(s.quantity||0),0)};
 return {sku:row.sku,name:row.data.name||row.sku,available:row.data.available,condition:row.data.condition,rule:rule?.data||null,version:rule?.updated_at||null,insight:insight?.data||null,seed:{cogs:cost?.unit_cogs??null,profile:profile?.data||null},stock:context,
 decision:recommendWalmartPrice(rule?.data as RepricingRule||null,insight?.data as PricingInsight||null,context)};
 });
 return NextResponse.json({items,setupRequired,setupMessage:setupRequired?setup:null,history:history.data||[],sourceWarnings:[...(sales.error||(sales.data||[]).length>=5000?['Sales pace is unavailable or incomplete; no sell-through forecast is inferred.']:[]),...(costs.error?['Saved product costs unavailable; enter and confirm costs per SKU.']:[]),...(fees.error?['Saved fee profiles unavailable; confirm fees per SKU.']:[])]},{headers:{'Cache-Control':'private, no-store'}});
}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Could not load repricing recommendations.'},{status:503});}}
export async function POST(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const raw=await req.text();if(raw.length>16000)return NextResponse.json({error:'Request too large.'},{status:413});
 let input;try{input=JSON.parse(raw);}catch{return NextResponse.json({error:'Invalid request.'},{status:400});}
 if(!input||!['save','refresh'].includes(input.action)||typeof input.sku!=='string'||!input.sku||input.sku.length>200)return NextResponse.json({error:'Choose a saved WFS SKU and action.'},{status:400});
 const client=db(),stock=await client.from('walmart_wfs_inventory').select('sku,data,last_seen_at,stale').eq('owner_id',user.id).eq('sku',input.sku).maybeSingle();
 if(stock.error||!stock.data)return NextResponse.json({error:'Import this WFS SKU first.'},{status:404});
 if(input.action==='save'){
 if(input.costsConfirmed!==true)return NextResponse.json({error:'Confirm that all product costs and fee estimates have been reviewed.'},{status:400});
 let data;try{data=validateRepricingRule(input.data,new Date().toISOString());}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Invalid rule.'},{status:400});}
 if(input.version!==null&&typeof input.version!=='string')return NextResponse.json({error:'Refresh the current rule before saving.'},{status:400});
 const result=await client.rpc('save_walmart_repricing_rule',{p_owner:user.id,p_sku:input.sku,p_data:data,p_version:input.version});
 if(result.error)return NextResponse.json({error:result.error.message.includes('Rule changed')?'Rule changed. Refresh before saving again.':setup},{status:result.error.message.includes('Rule changed')?409:503});
 return NextResponse.json({saved:true});
 }
 const lease=await client.rpc('claim_walmart_repricing_check',{p_owner:user.id});
 if(lease.error)return NextResponse.json({error:setup},{status:503});
 if(!lease.data)return NextResponse.json({error:'Wait at least 32 seconds between pricing checks across your account.'},{status:429,headers:{'Retry-After':'32'}});
 const token=await walmartAccessToken(user.id,10000);
 // This POST only retrieves insights. Never call /price or /repricerFeeds here.
 const response=await fetch('https://marketplace.walmartapis.com/v3/price/getPricingInsights',{method:'POST',redirect:'error',cache:'no-store',headers:{'WM_SEC.ACCESS_TOKEN':token,'WM_SVC.NAME':'Walmart Marketplace','WM_QOS.CORRELATION_ID':crypto.randomUUID(),Accept:'application/json','Content-Type':'application/json'},body:JSON.stringify({pageNumber:0,searchCriteria:{searchField:'SKU',searchValue:[input.sku]}}),signal:AbortSignal.timeout(20000)});
 if(!response.ok)return NextResponse.json({error:response.status===429?'Walmart rate-limited Pricing Insights; try again later.':response.status===403?'Your Walmart key needs Pricing Insights access. Check its permissions.':'Walmart pricing insights are unavailable; the previous snapshot was kept.'},{status:response.status===429?429:502});
 const rawInsight=await response.json();if(rawInsight.errors?.length||rawInsight.warnings?.length)throw Error('Walmart returned incomplete pricing insights. Previous data was kept.');
 const prior=await client.from('walmart_repricing_insights').select('data').eq('owner_id',user.id).eq('sku',input.sku).maybeSingle();
 const data=pricingTrend(parsePricingInsight(rawInsight,input.sku,new Date().toISOString()),prior.error?null:prior.data?.data||null);
 const savedRule=await client.from('walmart_repricing_rules').select('data').eq('owner_id',user.id).eq('sku',input.sku).maybeSingle();
 if(savedRule.error)throw Error('Could not save recommendation history.');
 const decision=recommendWalmartPrice(savedRule.data?.data||null,data,{available:stock.data.data.available,stale:stock.data.stale,seenAt:stock.data.last_seen_at,condition:stock.data.data.condition||'',daysSupply:stock.data.data.days_supply??null,agingUnits:stock.data.data.aging_units??null});
 const result=await client.rpc('record_walmart_repricing_insight',{p_owner:user.id,p_sku:input.sku,p_data:{...data,recommendationAtCheck:decision}});
 if(result.error)throw Error('Could not save pricing insights. Previous snapshot was kept.');
 return NextResponse.json({saved:true});
}catch(e){return NextResponse.json({error:e instanceof Error&&/^(Unrecognized|Walmart returned no exact|Only Walmart|Walmart returned incomplete|Could not save)/.test(e.message)?e.message:'Pricing check failed. Check Walmart access and try again; no listing price was changed.'},{status:502});}}
