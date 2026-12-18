import {NextRequest,NextResponse} from 'next/server';
import {owner,db,encrypt} from '../../../../../lib/tiktok';
import {decrypt} from '../../../../../lib/tiktok-orders';
import {discordWebhookUrl,maskedDiscordWebhook} from '../../../../../lib/payout-events';
import {payoutPlatform,resolvePayoutDestination,destinationSetupMissing,type PayoutPreferences} from '../../../../../lib/payout-destinations';
import {walmartPayoutOwnerMatches} from '../../../../../lib/payout-ownership';
import {configureAutomation,queueAutomation} from '../../../../../lib/automation';
export const runtime='nodejs';
const empty:PayoutPreferences={enabled:false,tiktok_enabled:false,walmart_enabled:false,webhook_encrypted:''};
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});const platform=req.nextUrl.searchParams.get('platform');if(!payoutPlatform(platform))return NextResponse.json({error:'Choose TikTok Shop or Walmart payout alerts.'},{status:400});
 const client=db(),settings=await client.from('payout_alert_settings').select('enabled,tiktok_enabled,walmart_enabled,webhook_encrypted,last_checked_at,last_error').eq('owner_id',user.id).maybeSingle();if(settings.error)throw Error('Payout notification setup is unavailable.');
 const override=await client.from('platform_payout_destinations').select('enabled,webhook_encrypted,updated_at').eq('owner_id',user.id).eq('platform',platform).maybeSingle();if(override.error&&!destinationSetupMissing(override.error))throw Error('Platform payout preferences are unavailable.');
 const destination=await resolvePayoutDestination(client,user.id,platform,settings.data||empty);let webhookDisplay='';if(destination.encrypted){try{webhookDisplay=maskedDiscordWebhook(decrypt(destination.encrypted));}catch{webhookDisplay='Saved Discord webhook · token hidden';}}
 const recent=await client.from('payout_alert_events').select('platform,stage,state,amount,event_date,updated_at').eq('owner_id',user.id).eq('platform',platform).order('updated_at',{ascending:false}).limit(5);if(recent.error)throw Error('Payout delivery history is unavailable.');
 return NextResponse.json({platform,configured:Boolean(destination.encrypted),enabled:destination.enabled,source:destination.source,webhookDisplay,setupRequired:destinationSetupMissing(override.error),lastCheckedAt:settings.data?.last_checked_at||null,lastError:settings.data?.last_error||null,ready:platform==='tiktok'||await walmartPayoutOwnerMatches(user.id),history:recent.data||[]});
}catch{return NextResponse.json({error:'Could not load platform payout alerts. Check payout notification setup.'},{status:503});}}
export async function POST(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});const input=await req.json().catch(()=>null);if(!input||!payoutPlatform(input.platform)||typeof input.enabled!=='boolean'||input.webhook!==undefined&&typeof input.webhook!=='string')return NextResponse.json({error:'Choose valid platform payout preferences.'},{status:400});
 let encrypted:string|null=null;if(input.webhook?.trim()){try{encrypted=encrypt(discordWebhookUrl(input.webhook.trim()));}catch{return NextResponse.json({error:'Enter a valid Discord webhook URL.'},{status:400});}}
 if(input.enabled&&input.platform==='walmart'&&!await walmartPayoutOwnerMatches(user.id))return NextResponse.json({error:'Connect your own Walmart seller account before enabling Walmart payout alerts.'},{status:409});
 if(input.enabled)await configureAutomation();
 const saved=await db().rpc('save_platform_payout_destination',{p_owner:user.id,p_platform:input.platform,p_enabled:input.enabled,p_webhook:encrypted});if(saved.error)return NextResponse.json({error:['42883','PGRST202','42P01'].includes(saved.error.code||'')?'Run supabase/platform_payout_destinations.sql once to enable separate payout channels.':'Payout preferences could not be saved. Add a webhook before enabling alerts.'},{status:503});
 let warning:string|undefined;if(input.enabled){try{await queueAutomation('payouts');}catch{warning='Saved, but the first check could not be queued. Review Automatic updates.';}}
 return NextResponse.json({saved:true,platform:input.platform,enabled:input.enabled,...(warning?{warning}:{}),message:input.enabled?'Saved. This platform uses its own payout channel. Existing payouts keep their previous delivery baseline.':'Payout alerts disabled for this platform.'});
}catch{return NextResponse.json({error:'Payout preferences could not be saved. Check notification setup and automation settings.'},{status:503});}}
