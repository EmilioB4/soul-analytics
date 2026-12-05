import {NextRequest,NextResponse} from 'next/server';
import {owner,db,encrypt} from '../../../../../lib/tiktok';
import {decrypt} from '../../../../../lib/tiktok-orders';
import {discordWebhookUrl,maskedDiscordWebhook} from '../../../../../lib/payout-events';
const setup='Run supabase/walmart_repricing_alerts.sql after the repricing setup.';
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const client=db(),[settings,sale,history]=await Promise.all([client.from('walmart_repricing_alert_settings').select('*').eq('owner_id',user.id).maybeSingle(),client.from('walmart_sale_alert_settings').select('webhook_encrypted').eq('owner_id',user.id).maybeSingle(),client.from('walmart_repricing_alert_events').select('history_id,sku,payload,state,last_error,created_at').eq('owner_id',user.id).order('created_at',{ascending:false}).limit(5)]);
 if(settings.error||history.error){const errors=[settings.error,history.error].filter(Boolean);if(errors.every(e=>['42P01','PGRST205','PGRST204'].includes(e!.code)))return NextResponse.json({setupRequired:true,configured:false,hasSaleWebhook:Boolean(sale.data?.webhook_encrypted),history:[]});throw Error('Price alert settings are unavailable.');}
 const s=settings.data,encrypted=s?.use_sale_webhook?sale.data?.webhook_encrypted:s?.webhook_encrypted;let display='';if(encrypted)try{display=maskedDiscordWebhook(decrypt(encrypted));}catch{display='Saved webhook · token hidden';}
 return NextResponse.json({setupRequired:false,configured:Boolean(encrypted),hasSaleWebhook:Boolean(sale.data?.webhook_encrypted),settings:{enabled:s?.enabled||false,useSaleWebhook:s?.use_sale_webhook??true},webhookDisplay:display,history:history.data||[]},{headers:{'Cache-Control':'private, no-store'}});
}catch{return NextResponse.json({error:'Price alert settings could not be loaded.'},{status:503});}}
export async function POST(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const text=await req.text();if(text.length>4000)return NextResponse.json({error:'Request too large.'},{status:413});const input=JSON.parse(text);
 if(typeof input.enabled!=='boolean'||typeof input.useSaleWebhook!=='boolean')return NextResponse.json({error:'Choose your alert settings.'},{status:400});
 const client=db(),prior=await client.from('walmart_repricing_alert_settings').select('webhook_encrypted').eq('owner_id',user.id).maybeSingle();if(prior.error)throw Error(setup);
 let encrypted=prior.data?.webhook_encrypted||null;
 if(input.webhook!==undefined){if(typeof input.webhook!=='string')return NextResponse.json({error:'Enter a Discord webhook URL.'},{status:400});if(input.webhook.trim())encrypted=encrypt(discordWebhookUrl(input.webhook));}
 if(input.enabled){if(input.useSaleWebhook){const sale=await client.from('walmart_sale_alert_settings').select('webhook_encrypted').eq('owner_id',user.id).maybeSingle();if(sale.error||!sale.data?.webhook_encrypted)return NextResponse.json({error:'Save a Walmart sale webhook first, or paste a separate price-alert webhook.'},{status:400});}else if(!encrypted)return NextResponse.json({error:'Paste a Discord webhook URL first.'},{status:400});}
 const result=await client.rpc('save_walmart_repricing_alerts',{p_owner:user.id,p_enabled:input.enabled,p_reuse:input.useSaleWebhook,p_webhook:encrypted});if(result.error)throw Error(setup);
 return NextResponse.json({saved:true,message:input.enabled?'Alerts enabled for future confirmed SOUL price changes.':'Price change alerts disabled.'});
}catch(e){return NextResponse.json({error:e instanceof Error&&e.message===setup?setup:'Could not save price alerts. Check the webhook URL and encryption setup.'},{status:400});}}
