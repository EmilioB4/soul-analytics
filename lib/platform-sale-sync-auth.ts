import type {NextRequest} from 'next/server';
import {db} from './tiktok';
// Internal order imports require the current server-owned platform check lease.
// A browser-supplied owner id alone never grants access to another seller.
export async function platformSaleSyncOwner(req:NextRequest,platform:'tiktok'|'ebay'){
 const id=req.headers.get('x-soul-sync-owner'),token=req.headers.get('x-soul-platform-sale-lease');
 if(!id||!token||!/^[-a-f0-9]{36}$/i.test(id)||!/^[-a-f0-9]{36}$/i.test(token)||!process.env.CRON_SECRET||req.headers.get('authorization')!==`Bearer ${process.env.CRON_SECRET}`)return null;
 const client=db(),settings=await client.from('platform_sale_alert_settings').select('enabled,check_token,locked_until').eq('owner_id',id).eq('platform',platform).maybeSingle();
 if(settings.error||!settings.data?.enabled||settings.data.check_token!==token||!settings.data.locked_until||Date.parse(settings.data.locked_until)<=Date.now())return null;
 const profile=await client.from('profiles').select('user_id').eq('user_id',id).maybeSingle();if(profile.error||!profile.data)return null;
 return {id};
}
