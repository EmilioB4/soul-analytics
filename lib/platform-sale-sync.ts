import {NextRequest} from 'next/server';
import {db} from './tiktok';
import {POST as tiktokOrders} from '../app/api/tiktok/orders/sync/route';
import {POST as ebayOrders} from '../app/api/ebay/orders/sync/route';
import {importWhatnot} from './whatnot';
type Platform='tiktok'|'ebay'|'amazon'|'whatnot';
export async function syncPlatformSaleOrders(ownerId:string,platform:Platform,token:string){
 if(platform==='amazon')return {synced:false,note:'Amazon API connection is pending.'};
 const client=db(),settings=await client.from('platform_sale_alert_settings').select('enabled,check_token,locked_until,last_source_sync_at').eq('owner_id',ownerId).eq('platform',platform).maybeSingle();
 if(settings.error||!settings.data?.enabled||settings.data.check_token!==token||!settings.data.locked_until||Date.parse(settings.data.locked_until)<=Date.now())throw Error('Sale source check lease changed.');
 if(settings.data.last_source_sync_at&&Date.now()-Date.parse(settings.data.last_source_sync_at)<5*60000)return {synced:false};
 const attempt=await client.from('platform_sale_alert_settings').update({last_source_sync_at:new Date().toISOString()}).eq('owner_id',ownerId).eq('platform',platform).eq('check_token',token).eq('enabled',true).select('owner_id').maybeSingle();if(attempt.error||!attempt.data)throw Error('Could not reserve the sale source refresh.');
 if(platform==='whatnot'){const result=await importWhatnot(ownerId);if(result.incomplete)throw Error('Whatnot order import was incomplete; saved orders remain available.');return {synced:true};}
 const secret=process.env.CRON_SECRET;if(!secret)throw Error('Background order check is not configured.');
 const request=new NextRequest('https://internal.invalid/platform-order-check',{method:'POST',headers:{Authorization:`Bearer ${secret}`,'x-soul-sync-owner':ownerId,'x-soul-platform-sale-lease':token,'Content-Type':'application/json'},body:JSON.stringify(platform==='ebay'?{period:'7'}:{})});
 const result=await (platform==='tiktok'?tiktokOrders(request):ebayOrders(request)),body=await result.json();
 if(!result.ok||body.complete===false)throw Error(`${platform==='tiktok'?'TikTok':'eBay'} order refresh did not complete; check the account connection and order-read permissions.`);
 return {synced:true};
}
