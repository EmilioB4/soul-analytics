import {NextRequest,NextResponse} from 'next/server';
import {owner,db,encrypt} from '../../../../lib/tiktok';
import {decrypt} from '../../../../lib/tiktok-orders';
import {discordWebhookUrl,maskedDiscordWebhook} from '../../../../lib/payout-events';
import {walmartPayoutOwnerMatches} from '../../../../lib/payout-ownership';
import {automationConfig} from '../../../../lib/automation';
import {syncWfsShipments} from '../../../../lib/wfs-shipment-sync';
export const runtime='nodejs';export const maxDuration=60;
const setup='Run supabase/wfs_shipments.sql in Supabase SQL Editor to enable shipment tracking.';
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});const client=db();
 const [settings,shipments,history,health]=await Promise.all([
  client.from('wfs_shipment_settings').select('enabled,alerts_enabled,enabled_at,initialized_at,last_attempt_at,last_success_at,last_error,webhook_encrypted').eq('owner_id',user.id).maybeSingle(),
  client.from('wfs_shipments').select('shipment_id,data,milestones,last_seen_at').eq('owner_id',user.id).order('data->>createdAt',{ascending:false,nullsFirst:false}).order('last_seen_at',{ascending:false}).order('shipment_id').limit(200),
  client.from('wfs_shipment_events').select('shipment_id,milestone,state,attempts,updated_at').eq('owner_id',user.id).neq('state','baseline').order('updated_at',{ascending:false}).limit(20),client.rpc('wfs_shipment_schedule_status')]);
 if(settings.error||shipments.error||history.error)return NextResponse.json({error:setup,setupRequired:true},{status:503});
 const {webhook_encrypted:secret,...safe}=settings.data||{};let webhookDisplay='';if(secret)try{webhookDisplay=maskedDiscordWebhook(decrypt(secret));}catch{webhookDisplay='Saved webhook · token hidden';}
 return NextResponse.json({settings:safe,webhookDisplay,shipments:shipments.data||[],history:history.data||[],health:health.error?null:health.data});
}catch{return NextResponse.json({error:'Could not load your WFS shipments. Check the connection and setup.'},{status:503});}}
export async function POST(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});const input=await req.json();
 if(!input||!['sync','settings'].includes(input.action))return NextResponse.json({error:'Choose sync or settings.'},{status:400});
 if(input.action==='sync'){if(!await walmartPayoutOwnerMatches(user.id))return NextResponse.json({error:'Connect your own Walmart account first.'},{status:409});return NextResponse.json(await syncWfsShipments(user.id,true));}
 if(typeof input.enabled!=='boolean'||typeof input.alertsEnabled!=='boolean'||input.alertsEnabled&&!input.enabled)return NextResponse.json({error:'Choose tracking and notification settings. Notifications require tracking.'},{status:400});
 const client=db(),previous=await client.from('wfs_shipment_settings').select('webhook_encrypted').eq('owner_id',user.id).maybeSingle();if(previous.error)return NextResponse.json({error:setup,setupRequired:true},{status:503});
 let webhook=previous.data?.webhook_encrypted||null;
 if(input.useSaleWebhook===true){const saved=await client.from('walmart_sale_alert_settings').select('webhook_encrypted').eq('owner_id',user.id).maybeSingle();if(saved.error||!saved.data?.webhook_encrypted)return NextResponse.json({error:'No sale-alert webhook is saved for your account. Paste a Discord webhook instead.'},{status:409});webhook=encrypt(discordWebhookUrl(decrypt(saved.data.webhook_encrypted)));}
 if(input.webhook!==undefined){if(typeof input.webhook!=='string')return NextResponse.json({error:'Enter a Discord webhook URL.'},{status:400});if(input.webhook.trim())try{webhook=encrypt(discordWebhookUrl(input.webhook));}catch{return NextResponse.json({error:'Use a valid Discord webhook URL.'},{status:400});}}
 if(input.alertsEnabled&&!webhook)return NextResponse.json({error:'Add a Discord webhook or select your saved sale-alert webhook.'},{status:400});
 if(input.enabled){if(!await walmartPayoutOwnerMatches(user.id))return NextResponse.json({error:'Connect your own Walmart account first.'},{status:409});const {origin,secret}=automationConfig(),scheduled=await client.rpc('configure_wfs_shipment_checks',{p_origin:origin,p_secret:secret,p_bypass:process.env.VERCEL_AUTOMATION_BYPASS_SECRET||null});if(scheduled.error)return NextResponse.json({error:setup,setupRequired:true},{status:503});}
 const saved=await client.rpc('save_wfs_shipment_settings',{p_owner:user.id,p_enabled:input.enabled,p_alerts:input.alertsEnabled,p_webhook:webhook});if(saved.error)throw Error('Could not save shipment preferences.');
 if(input.enabled){const queued=await client.rpc('invoke_wfs_shipment_checks');if(queued.error)return NextResponse.json({saved:true,warning:'Settings saved, but the first check could not be queued. Inspect background check status.'});}
 return NextResponse.json({saved:true,message:input.enabled?'Background tracking enabled. The first successful sync records existing milestones silently; future milestones alert when Discord notifications are enabled.':'Background shipment tracking disabled.'});
}catch{return NextResponse.json({error:'Shipment setup or sync failed. Check Walmart access, WFS Fulfillment permissions and background configuration.'},{status:503});}}
