import {db} from './tiktok';
import {accessToken,tikTokCall} from './tiktok-orders';
export const costPlatforms=['walmart','ebay','tiktok','amazon','whatnot'] as const;
export type CostPlatform=typeof costPlatforms[number];
export const validCost=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1000000&&Math.abs(value*100-Math.round(value*100))<0.00001;
export async function costScope(ownerId:string,platform:CostPlatform){
 const client=db();
 if(platform==='ebay'){const r=await client.from('ebay_connections').select('account_id').eq('owner_id',ownerId).maybeSingle();if(r.error)throw Error('Could not read your eBay connection.');return {accountId:r.data?.account_id||null,shops:[] as string[]};}
 if(platform==='tiktok'){
  const c=await client.from('tiktok_connections').select('owner_id,access_token_encrypted,refresh_token_encrypted,access_expires_at,refresh_expires_at').eq('owner_id',ownerId).maybeSingle();if(c.error)throw Error('Could not read your TikTok connection.');
  if(!c.data)return {accountId:null,shops:[] as string[]};
  const token=await accessToken(c.data),result=await tikTokCall('/authorization/202309/shops',token);if(!Array.isArray(result?.shops))throw Error('Could not verify your authorized TikTok shops.');return {accountId:null,shops:result.shops.filter((s:any)=>s.id).map((s:any)=>String(s.id)) as string[]};
 }
 return {accountId:null,shops:[] as string[]};
}
const tables={walmart:'walmart_product_costs',ebay:'ebay_product_costs',tiktok:'tiktok_product_costs',amazon:'amazon_product_costs',whatnot:'whatnot_product_costs'};
export async function readProductCosts(ownerId:string,platform:CostPlatform){
 const scope=await costScope(ownerId,platform),client=db();if(platform==='ebay'&&!scope.accountId||platform==='tiktok'&&!scope.shops.length)return {costs:[],scope,connectionRequired:true,limited:false};
 const rows:any[]=[];let limited=false;for(let offset=0;offset<10000;offset+=1000){let q=client.from(tables[platform]).select('*').eq('owner_id',ownerId);if(platform==='ebay')q=q.eq('account_id',scope.accountId);q=platform==='tiktok'?q.order('shop_id').order('sku_id'):platform==='whatnot'?q.order('identifier_type').order('identifier'):q.order('sku');const r=await q.range(offset,offset+999);if(r.error)throw Error(platform==='whatnot'?'Run supabase/whatnot_product_costs.sql to enable per-item Whatnot costs.':'Product costs could not be loaded. Check the platform database setup.');rows.push(...r.data||[]);if((r.data||[]).length<1000)break;if(offset===9000)limited=true;}
 return {costs:rows.filter(r=>platform!=='tiktok'||scope.shops.includes(r.shop_id)).map(r=>({identifier:r.identifier||r.sku_id||r.sku,identifierType:r.identifier_type||'sku',unitCost:Number(r.unit_cogs??r.unit_cost),shopId:r.shop_id||''})),scope,connectionRequired:false,limited};
}
export async function saveProductCost(ownerId:string,platform:CostPlatform,input:{identifier:string;identifierType?:string;shopId?:string;unitCost:number}){
 if(!validCost(input.unitCost)||!input.identifier||input.identifier.length>200)throw Error('Enter a valid per-item cost and identifier.');
 const scope=await costScope(ownerId,platform);if(platform==='ebay'&&!scope.accountId)throw Error('Connect your eBay account first.');if(platform==='tiktok'&&(!input.shopId||!scope.shops.includes(input.shopId)))throw Error('Choose one of your authorized TikTok shops.');
 const base={owner_id:ownerId},value=input.unitCost;
 const row:Record<string,unknown>=platform==='ebay'?{...base,account_id:scope.accountId,sku:input.identifier,unit_cost:value}:platform==='tiktok'?{...base,shop_id:input.shopId,sku_id:input.identifier,unit_cogs:value,updated_at:new Date().toISOString()}:platform==='whatnot'?{...base,identifier_type:input.identifierType||'sku',identifier:input.identifier,unit_cogs:value,updated_at:new Date().toISOString()}:{...base,sku:input.identifier,unit_cogs:value};
 const conflict=platform==='ebay'?'owner_id,account_id,sku':platform==='tiktok'?'owner_id,shop_id,sku_id':platform==='whatnot'?'owner_id,identifier_type,identifier':'owner_id,sku';const r=await db().from(tables[platform]).upsert(row,{onConflict:conflict});if(r.error)throw Error('Product cost was not saved. Check this platform’s database setup.');
}
