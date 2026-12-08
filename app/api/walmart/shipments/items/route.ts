import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../../lib/tiktok';
import {walmartAccessToken,walmartReport} from '../../../../../lib/walmart-api';
import {downloadWfsShipmentItems} from '../../../../../lib/wfs-shipments';
import {saleImageResolver} from '../../../../../lib/walmart-sale-image';
export const runtime='nodejs';export const maxDuration=60;
export async function GET(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const id=req.nextUrl.searchParams.get('shipmentId');if(!id||id.length>180)return NextResponse.json({error:'Choose a shipment.'},{status:400});
 const saved=await db().from('wfs_shipments').select('shipment_id').eq('owner_id',user.id).eq('shipment_id',id).maybeSingle();
 if(saved.error)throw Error('Could not verify your shipment.');if(!saved.data)return NextResponse.json({error:'Shipment not found.'},{status:404});
 const token=await walmartAccessToken(user.id,8000),deadline=Date.now()+25000;
 const items=await downloadWfsShipmentItems(path=>{if(Date.now()>deadline)throw Error('Shipment items timed out.');return walmartReport(path,token,'WFS shipment items',Math.max(1,Math.min(8000,deadline-Date.now())));},id);
 const resolve=saleImageResolver(user.id,Date.now()+10000);
 // Bound optional photo enrichment; missing catalog access never hides units.
 for(let i=0;i<Math.min(items.length,8);i+=2)await Promise.all(items.slice(i,i+2).map(async item=>{try{item.image=(await resolve({sku:item.sku,product_name:item.name,order_id:'',line_id:'',quantity:0,revenue:0,fulfillment:'WFS',sold_at:null})).image||null;}catch{item.image=null;}}));
 return NextResponse.json({shipmentId:id,items},{headers:{'Cache-Control':'private, no-store'}});
}catch(e){return NextResponse.json({error:e instanceof Error?e.message:'Could not load shipment items.'},{status:503,headers:{'Cache-Control':'no-store'}});}}
