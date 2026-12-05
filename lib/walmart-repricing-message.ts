import {walmartProductLabel} from './walmart-product-label';
import {saleImage} from './walmart-sale-message';
export type PriceChange={sku:string;name:string;previousPrice:number;newPrice:number;confirmedAt:string;image?:string|null};
export function repricingMessage(event:PriceChange,siteUrl:string|null){
 const usd=(n:number)=>n.toLocaleString('en-US',{style:'currency',currency:'USD'}),clean=(s:string,n=200)=>String(s).replace(/[\u0000-\u001f`]/g,' ').slice(0,n);
 if(!Number.isFinite(event.previousPrice)||!Number.isFinite(event.newPrice)||event.previousPrice<=0||event.newPrice<=0||Math.round(event.previousPrice*100)===Math.round(event.newPrice*100))throw Error('A confirmed price change is required.');
 const difference=Math.round((event.newPrice-event.previousPrice)*100)/100,percent=difference/event.previousPrice*100;
 const image=saleImage(event.image)||(/^https:\/\/images\.brickset\.com\/sets\/images\/\d{5,6}-1\.jpg$/.test(event.image||'')?event.image:null);
 const base=siteUrl||'https://soul-analytics.vercel.app';
 return {username:'SOUL · WFS Repricing',avatar_url:base+'/soul-iridescent-logo.jpg',allowed_mentions:{parse:[]},embeds:[{author:{name:'Walmart · Price updated'},title:clean(walmartProductLabel({name:event.name}),180),description:'Walmart confirmed your new selling price.',color:difference>0?0x2dd4bf:0xa78bfa,...(image?{thumbnail:{url:image}}:{}),fields:[{name:'Previous price',value:usd(event.previousPrice),inline:true},{name:'New price',value:'**'+usd(event.newPrice)+'**',inline:true},{name:'Change',value:(difference>0?'+':'−')+usd(Math.abs(difference))+' ('+(percent>0?'+':'')+percent.toFixed(1)+'%)',inline:true},{name:'Product SKU',value:'`'+clean(event.sku)+'`',inline:false},{name:'Manage pricing',value:'[Walmart Seller Center](https://seller.walmart.com/) · [Open SOUL]('+base+')',inline:false}],footer:{text:'SOUL · WFS Repricing · Confirmed change'},timestamp:event.confirmedAt}]};
}
