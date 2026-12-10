import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../../lib/tiktok';
import {parseTikTokStatement} from '../../../../../lib/tiktok-actual-finance';
import {accessToken,tikTokCall} from '../../../../../lib/tiktok-orders';
export const runtime='nodejs';
export const maxDuration=60;
// Deliberately bounded. A statement API returns ONLY settled orders; missing records
// must not be interpreted as zero fees or zero settlement.
export async function POST(req:NextRequest){
 try{
  const user=await owner(req.headers.get('authorization'));
  if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
  const input=await req.json().catch(()=>({}));const cursor=input.cursor??'';if(typeof cursor!=='string'||cursor.length>200)return NextResponse.json({error:'Invalid finance cursor.'},{status:400});
  const started=Date.now();const client=db();
  const {data:connection,error:connectionError}=await client.from('tiktok_connections').select('owner_id,access_token_encrypted,refresh_token_encrypted,access_expires_at,refresh_expires_at').eq('owner_id',user.id).maybeSingle();
  if(connectionError||!connection)return NextResponse.json({error:'TikTok authorization missing'},{status:409});
  const token=await accessToken(connection);
  const shops=await tikTokCall('/authorization/202309/shops',token);
  if(!Array.isArray(shops?.shops)||shops.shops.length!==1||(!shops.shops[0]?.cipher||!shops.shops[0]?.id))return NextResponse.json({error:'Expected one authorized shop'},{status:409});
  const shop=shops.shops[0];
  let query=client.from('tiktok_orders').select('order_id,shop_id,status,created_at').eq('owner_id',user.id).eq('shop_id',String(shop.id)).order('order_id',{ascending:true});
  if(cursor)query=query.gt('order_id',cursor);
  const {data:orders,error}=await query.limit(16);if(error)throw Error('Could not list imported orders');
  const candidates=(orders||[]).slice(0,15);let last=cursor,processed=0;
  let imported=0,notSettled=0;
  for(const o of candidates){
   if(Date.now()-started>40000)break;
   if(['UNPAID','CANCELLED','CANCELED'].includes(o.status)){last=o.order_id;processed++;continue;}
   let data:Record<string,unknown>;
   try{data=await tikTokCall(`/finance/202501/orders/${encodeURIComponent(o.order_id)}/statement_transactions`,token,undefined,{shop_cipher:String(shop.cipher)});}
   catch(e){
    // Distinguish a missing/not-yet-settled record from permission or API failures.
    const msg=e instanceof Error?e.message:'Finance API error';
    if(/not settled|not found|no (statement|transaction)/i.test(msg)){notSettled++;last=o.order_id;processed++;continue;}
    throw Error(`Finance API for order ${o.order_id}: ${msg}`);
   }
   if(data.order_id!=null&&String(data.order_id)!==String(o.order_id))throw Error('TikTok returned finance for a different order.');
   const statement=parseTikTokStatement(data);
   if(statement===null){notSettled++;last=o.order_id;processed++;continue;}
   const row={owner_id:user.id,shop_id:String(shop.id),order_id:o.order_id,...statement,settled_at:new Date().toISOString()};
   const {error:upsertError}=await client.from('tiktok_order_finance').upsert(row,{onConflict:'owner_id,shop_id,order_id'});
   if(upsertError)throw Error('Unable to save finance data. Run product_finance.sql');
   imported++;last=o.order_id;processed++;
  }
  const more=processed<candidates.length||(orders||[]).length>15;
  return NextResponse.json({processed,imported,notSettled,nextCursor:more?last:null,message:'Read posted per-order TikTok charges. Missing statements remain awaiting settlement; rerunning refreshes existing amounts too.'});
 }catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Finance sync failed'},{status:502});}
}
