import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../../lib/tiktok';
import {saleImageResolver} from '../../../../../lib/walmart-sale-image';
import {inventorySetImage,inventorySetNumber} from '../../../../../lib/inventory-product-images';
import type {WfsItem} from '../../../../../lib/walmart-wfs';
export const runtime='nodejs';export const maxDuration=60;
const cache=new Map<string,{image:string|null;expires:number}>();
export async function POST(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const body=await req.json();if(!Array.isArray(body?.skus)||body.skus.length<1||body.skus.length>8||body.skus.some((id:unknown)=>typeof id!=='string'||!id||id.length>120))return NextResponse.json({error:'Choose 1–8 saved products.'},{status:400});
 const result=await db().from('walmart_wfs_inventory').select('sku,data,stale').eq('owner_id',user.id).in('sku',body.skus);if(result.error)throw Error('Could not read saved products.');
 const resolve=saleImageResolver(user.id,Date.now()+22000),images:Record<string,string|null>={};
 const rows=(result.data||[]).filter(row=>Number(row.data.available)>0&&!row.stale);
 // Bounded batches and a shared deadline avoid an unbounded catalog crawl.
 for(let i=0;i<rows.length;i+=2)await Promise.all(rows.slice(i,i+2).map(async(row:{sku:string;data:WfsItem})=>{
  const lot=row.data,key=JSON.stringify([user.id,row.sku,lot.sku,lot.name]);let saved=cache.get(key);
  if(!saved||saved.expires<Date.now()){
   const fallback=inventorySetImage(lot);
   const listing=row.sku?await resolve({sku:row.sku,product_name:lot.name,order_id:'',line_id:'',quantity:0,revenue:0,fulfillment:'',sold_at:null},inventorySetNumber(lot)??undefined):null;
   saved={image:listing?.image||fallback,expires:Date.now()+(listing?.image?86400000:3600000)};
   if(cache.size>=1000)cache.delete(cache.keys().next().value!);cache.set(key,saved);
  }
  images[row.sku]=saved.image;
 }));
 return NextResponse.json({images},{headers:{'Cache-Control':'private, no-store'}});
}catch{return NextResponse.json({error:'Product photos could not be refreshed. Inventory is still available.'},{status:503});}}
