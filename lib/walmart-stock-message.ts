import {saleImage} from './walmart-sale-message';
import {walmartProductLabel} from './walmart-product-label';
import type {WfsItem} from './walmart-wfs';
export function walmartStockMessage(item:WfsItem,image:string|null,productUrl:string|null,observedAt:string,siteUrl:string|null){
 const base=siteUrl||'https://soul-analytics.vercel.app',clean=(s:string)=>String(s).replace(/[\u0000-\u001f`]/g,' ').slice(0,180),name=clean(walmartProductLabel({name:item.name})).replace(/([\\*_~|<>\[\]()])/g,'\\$1');
 const url=productUrl&&/^https:\/\/www\.walmart\.com\/ip\/\d{1,30}$/.test(productUrl)?productUrl:null,photo=saleImage(image);
 return {username:'SOUL · Walmart stock',avatar_url:base+'/soul-iridescent-logo.jpg',allowed_mentions:{parse:[]},embeds:[{author:{name:'Walmart · Out of stock'},description:`**${url?'['+name+']('+url+')':name}**\nWFS available stock dropped to **0**.`,color:0xf59e0b,...(photo?{thumbnail:{url:photo}}:{}),fields:[{name:'Available',value:'0',inline:true},{name:'Reserved',value:String(item.reserved),inline:true},{name:'Inbound',value:String(item.inbound),inline:true},{name:'Fulfillment',value:'WFS',inline:true},{name:'SKU',value:'`'+clean(item.sku)+'`',inline:true},{name:'Manage stock',value:'[Walmart Seller Center](https://seller.walmart.com/) · [WFS stock]('+base+'/#wfs)',inline:false}],footer:{text:'SOUL · Walmart-reported available units · May include reservations'},timestamp:observedAt}]};
}
