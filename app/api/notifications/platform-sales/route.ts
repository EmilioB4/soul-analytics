import {NextRequest,NextResponse} from 'next/server';
import {owner,db,encrypt} from '../../../../lib/tiktok';
import {decrypt} from '../../../../lib/tiktok-orders';
import {discordWebhookUrl,maskedDiscordWebhook} from '../../../../lib/payout-events';
import {automationConfig} from '../../../../lib/automation';
import {platformSaleSourceStatus} from '../../../../lib/platform-sale-sources';
const platforms=['tiktok','ebay','amazon','whatnot'] as const;
type Platform=typeof platforms[number];
const valid=(value:unknown):value is Platform=>typeof value==='string'&&platforms.includes(value as Platform);
export const runtime='nodejs';
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const platform=req.nextUrl.searchParams.get('platform');if(!valid(platform))return NextResponse.json({error:'Choose TikTok, eBay, Amazon or Whatnot.'},{status:400});
 const client=db();const settings=await client.from('platform_sale_alert_settings').select('enabled,enabled_at,last_checked_at,last_source_sync_at,last_error,webhook_encrypted').eq('owner_id',user.id).eq('platform',platform).maybeSingle();
 let status:{ready:boolean;note?:string};try{status=await platformSaleSourceStatus(user.id,platform);}catch{status={ready:false,note:'Imported order data is unavailable. Review this platform connection or import settings.'};}
 if(settings.error){if(['42P01','PGRST205'].includes(settings.error.code||''))return NextResponse.json({setupRequired:true,configured:false,settings:{enabled:false},webhookDisplay:'',history:[],sourceReady:status.ready,sourceNote:status.note});throw Error('settings');}
 const history=await client.from('platform_sale_alert_events').select('source_id,state,payload,updated_at').eq('owner_id',user.id).eq('platform',platform).neq('state','baseline').order('updated_at',{ascending:false}).limit(10);if(history.error)throw Error('history');
 let webhookDisplay='';if(settings.data?.webhook_encrypted){try{webhookDisplay=maskedDiscordWebhook(decrypt(settings.data.webhook_encrypted));}catch{webhookDisplay='Saved webhook · token hidden';}}
 const stored=settings.data;
 return NextResponse.json({setupRequired:false,configured:Boolean(stored),settings:stored?{enabled:stored.enabled,enabled_at:stored.enabled_at,last_checked_at:stored.last_checked_at,last_source_sync_at:stored.last_source_sync_at,last_error:stored.last_error}:{enabled:false},webhookDisplay,history:history.data||[],sourceReady:status.ready,sourceNote:status.note});
 }catch{return NextResponse.json({error:'Could not load platform sale notifications. Refresh or run supabase/platform_sale_alerts.sql.'},{status:503});}}
export async function POST(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const input=await req.json().catch(()=>null);const queryPlatform=req.nextUrl.searchParams.get('platform'),platform=queryPlatform??input?.platform;
 if(!input||!valid(platform)||input.platform!=null&&input.platform!==platform||typeof input.enabled!=='boolean')return NextResponse.json({error:'Choose a valid platform and whether sale alerts are enabled.'},{status:400});
 const client=db(),previous=await client.from('platform_sale_alert_settings').select('webhook_encrypted').eq('owner_id',user.id).eq('platform',platform).maybeSingle();if(previous.error)return NextResponse.json({error:'Run supabase/platform_sale_alerts.sql once to enable these notification settings.'},{status:503});
 let encrypted=previous.data?.webhook_encrypted;
 if(input.webhook!==undefined){if(typeof input.webhook!=='string')return NextResponse.json({error:'Enter a valid Discord webhook URL.'},{status:400});if(input.webhook.trim()){let normalized;try{normalized=discordWebhookUrl(input.webhook);}catch{return NextResponse.json({error:'Enter a valid Discord webhook URL.'},{status:400});}encrypted=encrypt(normalized);}}
 if(!encrypted)return NextResponse.json({error:'Paste the Discord webhook for this platform first.'},{status:400});
 if(input.enabled){const {origin,secret}=automationConfig(),schedule=await client.rpc('configure_platform_sale_alerts',{p_origin:origin,p_secret:secret,p_bypass:process.env.VERCEL_AUTOMATION_BYPASS_SECRET||null});if(schedule.error)return NextResponse.json({error:'Could not configure background checks. Run supabase/platform_sale_alerts.sql and retry.'},{status:503});}
 const saved=await client.rpc('save_platform_sale_alerts',{p_owner:user.id,p_platform:platform,p_webhook:encrypted,p_enabled:input.enabled});if(saved.error)return NextResponse.json({error:'Could not save this platform’s sale alert settings.'},{status:503});
 if(input.enabled){const queued=await client.rpc('invoke_platform_sale_alerts');if(queued.error)return NextResponse.json({saved:true,warning:'Destination saved, but the first background check could not be queued. Review automatic updates.'});}
 return NextResponse.json({saved:true,message:input.enabled?'Saved. Only new sales after activation alert in this channel. Checks wait for available imported order data; older imports stay silent.':'Destination saved. Sale alerts are off for this platform.'});
 }catch{return NextResponse.json({error:'Could not save platform sale notifications. Review the server notification setup and retry.'},{status:503});}}
