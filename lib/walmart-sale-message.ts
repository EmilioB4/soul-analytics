export type WalmartSaleEvent={order_id:string;line_id:string;sku:string;product_name:string;quantity:number;revenue:number;fulfillment:string;sold_at:string|null;order_profit?:{amount:number|null;notes:string[]};product_url?:string|null;image?:string|null;image_source?:'order_primary'};
const usd=(value:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value);
export function saleTimestamp(value:unknown){if(typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value))return null;const n=typeof value==='string'&&/^\d+$/.test(value)?Number(value):value;const date=new Date(n as string|number);return value!=null&&Number.isFinite(date.getTime())?date.toISOString():null;}
export function saleImage(value:unknown){if(typeof value!=='string')return null;try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&(/(^|\.)walmartimages\.com$/.test(url.hostname)||url.hostname==='i5.walmartimages.com')?url.toString():null;}catch{return null;}}
export function walmartSaleMessage(sale:WalmartSaleEvent,siteUrl:string|null){
 const clean=(v:string,max=200)=>String(v).replace(/[\u0000-\u001f`]/g,' ').slice(0,max);
 const image=saleImage(sale.image);
 const logo=siteUrl?`${siteUrl}/soul-iridescent-logo.jpg`:null;
 const markdown=(value:string,max=1200)=>clean(value,max).replace(/([\\*_~|<>\[\]()])/g,'\\$1');
 const productUrl=typeof sale.product_url==='string'&&/^https:\/\/www\.walmart\.com\/ip\/\d{1,30}$/.test(sale.product_url)?sale.product_url:null;
 const name=markdown(sale.product_name),order=markdown(sale.order_id,200);
 const estimate=sale.order_profit,hasProfit=estimate?.amount!=null&&Number.isFinite(estimate.amount);
 const profitValue=(hasProfit?`**${usd(estimate!.amount!)}**`:'Unavailable')+(estimate?.notes.length?'\n'+estimate.notes.slice(0,4).map(note=>markdown(note,160)).join('\n'):hasProfit?'':'\nProfit data unavailable');
 const price=sale.quantity>1?`**${usd(sale.revenue)}**\n${usd(sale.revenue/sale.quantity)} each`:`**${usd(sale.revenue)}**`;
 return {username:'Sale alert',...(logo?{avatar_url:logo}:{}),allowed_mentions:{parse:[]},embeds:[{
  author:{name:'🛒 New Walmart Sale'},
  description:`**${productUrl?`[${name}](${productUrl})`:name}**\nOrder ||${order}|| from **Walmart** just sold.`,
  color:0x22c55e,...(image?{thumbnail:{url:image}}:{}),
  fields:[
   {name:'Price',value:price,inline:true},
   {name:'Quantity',value:String(sale.quantity),inline:true},
   {name:'Fulfillment',value:clean(sale.fulfillment)==='SF'?'Seller fulfilled':clean(sale.fulfillment),inline:true},
   {name:'Est. order profit',value:profitValue,inline:false},
   {name:'SKU',value:`\`${clean(sale.sku)||'Unavailable'}\``,inline:false},
   {name:'Manage order',value:`[Open Walmart Seller Center](https://seller.walmart.com/)${siteUrl?` · [Dashboard](${siteUrl})`:''}`,inline:false}
  ],footer:{text:'Soul · Price before tax/shipping · Profit excludes unassigned costs'},timestamp:sale.sold_at||new Date().toISOString()
 }]};
}
