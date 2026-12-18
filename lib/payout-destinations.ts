export type PayoutPlatform='tiktok'|'walmart';
export type PayoutPreferences={enabled:boolean;tiktok_enabled:boolean;walmart_enabled:boolean;webhook_encrypted:string};
export type PayoutDestination={enabled:boolean;encrypted:string|null;source:'platform'|'legacy'|'none';revision:string};
export const payoutPlatform=(value:unknown):value is PayoutPlatform=>value==='tiktok'||value==='walmart';
export function destinationSetupMissing(error:{code?:string}|null|undefined){return !!error&&['42P01','PGRST205'].includes(error.code||'');}
// A disabled platform override is an explicit stop; never spill it into the legacy channel.
export async function resolvePayoutDestination(client:any,ownerId:string,platform:PayoutPlatform,legacy:PayoutPreferences):Promise<PayoutDestination>{
 const result=await client.from('platform_payout_destinations').select('enabled,webhook_encrypted,updated_at').eq('owner_id',ownerId).eq('platform',platform).maybeSingle();
 if(result.error&&!destinationSetupMissing(result.error))throw Error('Platform payout destination could not be read.');
 const override=result.error?null:result.data,source=override?'platform':legacy.webhook_encrypted?'legacy':'none',encrypted=override?override.webhook_encrypted:legacy.webhook_encrypted||null;
 const enabled=Boolean(legacy.enabled&&legacy[`${platform}_enabled`]&&(override?override.enabled:true));
 if(enabled&&!encrypted)throw Error('Platform payout destination is missing.');
 return {enabled,encrypted,source,revision:[source,override?.updated_at||'',encrypted||'',enabled?'on':'off'].join('|')};
}
