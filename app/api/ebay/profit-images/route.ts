import {NextRequest,NextResponse} from 'next/server';
import {owner,db} from '../../../../lib/tiktok';
import {ebayAccessToken} from '../../../../lib/ebay-api';
import {fetchSaleImage} from '../../../../lib/ebay-sale-images';
import type {EbayOrder} from '../../../../lib/ebay-orders';
export const runtime='nodejs';export const maxDuration=60;
export async function POST(req:NextRequest){try{
 const user=await owner(req.headers.get('authorization'));if(!user)return NextResponse.json({error:'Unauthorized'},{status:401});
 const text=await req.text();if(text.length>5000)return NextResponse.json({error:'Too many orders.'},{status:400});
 let body;try{body=JSON.parse(text);}catch{return NextResponse.json({error:'Invalid order list.'},{status:400});}
 const ids=body?.orderIds;if(!Array.isArray(ids)||ids.length>25||!ids.length||ids.some(id=>typeof id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(id)))return NextResponse.json({error:'Choose up to 25 orders.'},{status:400});
 const client=db(),connection=await client.from('ebay_connections').select('account_id').eq('owner_id',user.id).maybeSingle();if(connection.error)throw Error('Could not read eBay connection.');
 if(!connection.data)return NextResponse.json({images:{}},{headers:{'Cache-Control':'private, no-store'}});
 const result=await client.from('ebay_orders').select('data').eq('owner_id',user.id).eq('account_id',connection.data.account_id).in('order_id',ids);
 if(result.error)throw Error('Could not read order images.');
 const listingIds=[...new Set((result.data||[]).flatMap((row:{data:EbayOrder})=>row.data.lines.map(line=>line.listingId||/^item:(\d{1,30})$/.exec(line.sku)?.[1])).filter((id:unknown):id is string=>typeof id==='string'&&/^\d{1,30}$/.test(id)))].slice(0,50);
 const images:Record<string,string|null>={};if(listingIds.length){
  const access=await ebayAccessToken(user.id);if(access.accountId!==connection.data.account_id)throw Error('Connection changed.');
  const deadline=Date.now()+35000;let index=0;
  await Promise.all(Array.from({length:Math.min(4,listingIds.length)},async()=>{while(index<listingIds.length){const id=listingIds[index++];if(Date.now()>=deadline)break;images[id]=await fetchSaleImage(id,access.token,Math.min(5000,deadline-Date.now()));}}));
 }
 return NextResponse.json({images},{headers:{'Cache-Control':'private, no-store'}});
}catch{return NextResponse.json({error:'Product images are temporarily unavailable.'},{status:503,headers:{'Cache-Control':'no-store'}});}}
