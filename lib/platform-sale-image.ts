import {ebayAccessToken} from './ebay-api';
import {fetchSaleImage} from './ebay-sale-images';
import {safePlatformImage,safePlatformProductUrl,type PlatformSale,type PlatformName} from './platform-sale-message';
// eBay's normalized order rows do not include a picture. Reuse the existing
// exact-listing lookup, with this seller's token, only for the claimed alert.
export async function enrichPlatformSaleImage(ownerId:string,platform:PlatformName,event:PlatformSale,deadline:number):Promise<PlatformSale>{
 if(platform!=='ebay'||safePlatformImage(platform,event.image)||deadline-Date.now()<15000)return event;
 const url=safePlatformProductUrl('ebay',event.productUrl),id=url?new URL(url).pathname.match(/^\/itm\/(\d{1,30})$/)?.[1]:null;if(!id)return event;
 try{const access=await ebayAccessToken(ownerId);if(Date.now()>=deadline)return event;const image=await fetchSaleImage(id,access.token,Math.max(1,Math.min(2500,deadline-Date.now())));return image?{...event,image}:event;}catch{return event;}
}
