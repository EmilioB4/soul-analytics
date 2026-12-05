import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../../lib/tiktok';
import {walmartAccessToken} from '../../../../../lib/walmart-api';
import {automationConfig} from '../../../../../lib/automation';
import {automationBand,getLivePricing,repricingMode} from '../../../../../lib/walmart-auto-repricing';
export const runtime='nodejs';export const maxDuration=60;
const setup='Run supabase/walmart_repricing_automation.sql after walmart_repricing.sql.';
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const {data,error}=await db().from('walmart_repricing_automation').select('sku,enabled,mode,approved_min,approved_max,expected_price,expires_at,state,pending_price,pending_at,last_reason,last_checked_at').eq('owner_id',user.id).limit(2000);
 if(error)return NextResponse.json({mode:repricingMode(),items:[],setupRequired:true,message:setup});
 const health=await db().rpc('walmart_repricing_schedule_status');
 return NextResponse.json({mode:repricingMode(),items:data||[],health:health.error?null:health.data},{headers:{'Cache-Control':'private, no-store'}});
 }catch{return NextResponse.json({error:'Could not load automation status.'},{status:503});}}
export async function POST(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const text=await req.text();if(text.length>4000)return NextResponse.json({error:'Request too large.'},{status:413});
 const input=JSON.parse(text),client=db();if(!input||!['preview','enable','stop','stop_all','review'].includes(input.action))return NextResponse.json({error:'Choose enable or stop.'},{status:400});
 if(input.action!=='stop_all'&&(typeof input.sku!=='string'||!input.sku||input.sku.length>200))return NextResponse.json({error:'Choose a valid WFS SKU.'},{status:400});
 if(input.action==='stop'||input.action==='stop_all'){
 const stopped=await client.rpc('stop_walmart_repricing',{p_owner:user.id,p_sku:input.action==='stop_all'?null:input.sku});
 if(stopped.error)return NextResponse.json({error:setup},{status:503});return NextResponse.json({stopped:true,message:'Future changes stopped. An already submitted request may still finish at Walmart.'});
 }
 if(input.action==='review'){
 if(input.reviewedInWalmart!==true)return NextResponse.json({error:'Confirm that you reviewed the current price in Walmart.'},{status:400});
 const saved=await client.from('walmart_repricing_automation').select('mode,state,pending_at,locked_until').eq('owner_id',user.id).eq('sku',input.sku).maybeSingle();
 if(saved.error||!saved.data||!['sandbox','live'].includes(saved.data.mode)||!saved.data.pending_at||Date.now()-Date.parse(saved.data.pending_at)<15*60000)return NextResponse.json({error:'Wait at least 15 minutes after a pending request before reviewing it.'},{status:409});
 const lease=await client.rpc('claim_walmart_repricing_check',{p_owner:user.id});if(lease.error||!lease.data)return NextResponse.json({error:'Wait 32 seconds between pricing checks.'},{status:429});
 const access=await walmartAccessToken(user.id,8000),live=await getLivePricing(input.sku,access,saved.data.mode);
 if(live.current==null||live.current<=0)throw Error('The current seller price could not be confirmed.');
 const reviewed=await client.rpc('review_walmart_repricing_outcome',{p_owner:user.id,p_sku:input.sku,p_mode:saved.data.mode,p_current:live.current});
 if(reviewed.error)return NextResponse.json({error:'The update is still locked or needs review. Wait and check Seller Center.'},{status:409});
 return NextResponse.json({reviewed:true,message:'Current seller price checked. Automation remains stopped; review and rearm separately.'});
 }
 const mode=repricingMode();if(input.action==='enable'&&input.mode!==mode)return NextResponse.json({error:'Execution mode changed. Review the automation limits again.'},{status:409});if(mode==='off')return NextResponse.json({error:'Automatic execution is off on this deployment. Test sandbox mode before enabling live execution.'},{status:409});
 if((input.action==='enable'&&input.acknowledgeLivePrices!==true)||typeof input.version!=='string')return NextResponse.json({error:'Review and approve this SKU’s fixed automation limits first.'},{status:400});
 const [rule,stock]=await Promise.all([client.from('walmart_repricing_rules').select('data,updated_at').eq('owner_id',user.id).eq('sku',input.sku).maybeSingle(),client.from('walmart_wfs_inventory').select('data,last_seen_at,stale').eq('owner_id',user.id).eq('sku',input.sku).maybeSingle()]);
 if(rule.error||stock.error||!rule.data||!stock.data)return NextResponse.json({error:'Save complete rules and sync WFS stock first.'},{status:400});
 if(Date.parse(input.version)!==Date.parse(rule.data.updated_at))return NextResponse.json({error:'Rules changed. Refresh before enabling.'},{status:409});
 const claim=await client.rpc('claim_walmart_repricing_check',{p_owner:user.id});if(claim.error)throw Error(setup);if(!claim.data)return NextResponse.json({error:'Wait 32 seconds after the last pricing check.'},{status:429});
 const token=await walmartAccessToken(user.id,8000),insight=await getLivePricing(input.sku,token,mode),wfs=stock.data;
 const band=automationBand(rule.data.data,insight,{available:wfs.data.available,stale:wfs.stale,seenAt:wfs.last_seen_at,condition:wfs.data.condition||'',daysSupply:wfs.data.days_supply??null,agingUnits:wfs.data.aging_units??null});
 if(input.action==='preview')return NextResponse.json({mode,band,version:rule.data.updated_at});
 // Prevent approving a changed band silently: the user must have reviewed these exact prices.
 if(typeof input.approvedMin!=='number'||typeof input.approvedMax!=='number'||Math.round(input.approvedMin*100)!==Math.round(band.minimum*100)||Math.round(input.approvedMax*100)!==Math.round(band.maximum*100))return NextResponse.json({error:'The current price or approved band changed. Refresh and review again.'},{status:409});
 const sources=await client.rpc('walmart_repricing_sources',{p_owner:user.id,p_sku:input.sku});if(sources.error)throw Error(setup);if(sources.data?.productCost!=null&&Math.abs(Number(sources.data.productCost)-Number(rule.data.data.cogs))>.005)throw Error('Saved product cost changed. Review the SKU rule before enabling.');
 const config=automationConfig(),scheduled=await client.rpc('configure_walmart_repricing_checks',{p_origin:config.origin,p_secret:config.secret,p_bypass:process.env.VERCEL_AUTOMATION_BYPASS_SECRET||null});if(scheduled.error)throw Error(setup);
 const armed=await client.rpc('arm_walmart_repricing',{p_owner:user.id,p_sku:input.sku,p_version:input.version,p_mode:mode,p_min:band.minimum,p_max:band.maximum,p_current:band.current,p_expires:band.expiresAt,p_sources:sources.data});
 if(armed.error)return NextResponse.json({error:'Could not enable automation. Review any pending/uncertain update, refresh the rules, or check database setup.'},{status:409});
 return NextResponse.json({enabled:true,mode,band,message:mode==='sandbox'?'Sandbox automation enabled. Production prices are unchanged.':'Live automation enabled within the approved fixed band for up to seven days.'});
 }catch(e){return NextResponse.json({error:e instanceof Error&&!/token|secret|Bearer/i.test(e.message)?e.message:'Could not change automation settings.'},{status:400});}}
