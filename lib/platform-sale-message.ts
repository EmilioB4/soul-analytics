export type PlatformName='tiktok'|'ebay'|'amazon'|'whatnot';
export type PlatformSale={id:string;orderId:string;sku:string;name:string;quantity:number;price:number;fulfillment:string;soldAt:string;image?:string|null;productUrl?:string|null;profit:number|null;profitNotes:string[];manageUrl?:string};
const platforms:Record<PlatformName,{label:string;color:number;page:string;manage:string}>={
 tiktok:{label:'TikTok Shop',color:0x7be9ef,page:'overview',manage:'https://seller-us.tiktok.com/order'},
 ebay:{label:'eBay',color:0x75a7ff,page:'ebay',manage:'https://www.ebay.com/sh/ord'},
 amazon:{label:'Amazon',color:0xffb347,page:'amazon',manage:'https://sellercentral.amazon.com/orders-v3'},
 whatnot:{label:'Whatnot',color:0xc39bff,page:'whatnot',manage:'https://www.whatnot.com/dashboard/orders'}
};
function https(value:unknown){if(typeof value!=='string'||value.length>2000)return null;try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password&&!url.port?url:null;}catch{return null;}}
const within=(host:string,domain:string)=>host===domain||host.endsWith('.'+domain);
export function safePlatformImage(platform:PlatformName,value:unknown){
 const url=https(value);if(!url)return null;const domains:Record<PlatformName,string[]>={amazon:['media-amazon.com','images-amazon.com','ssl-images-amazon.com'],ebay:['ebayimg.com'],tiktok:['tiktokcdn.com','tiktokcdn-us.com','tiktokcdn-eu.com','byteoversea.com','ibyteimg.com','ttsimg.com','ttosimg.com'],whatnot:['images.whatnot.com','product-images.whatnot.com','whatnotstatic.com','whatnotcdn.com']};
 return domains[platform]?.some(domain=>within(url.hostname,domain))?url.toString():null;
}
export function safePlatformProductUrl(platform:PlatformName,value:unknown){
 const url=https(value);if(!url)return null;const host=url.hostname,path=url.pathname;let valid=false;
 if(platform==='amazon')valid=['amazon.com','www.amazon.com'].includes(host)&&/^\/(?:dp|gp\/product)\/[A-Za-z0-9]{10}\/?$/.test(path);
 if(platform==='ebay')valid=['ebay.com','www.ebay.com'].includes(host)&&/^\/itm\/(?:[^/]+\/)?\d{1,25}\/?$/.test(path);
 if(platform==='tiktok')valid=(['www.tiktok.com','tiktok.com'].includes(host)&&/^\/shop\/pdp\/(?:[^/]+\/)?\d{1,30}\/?$/.test(path))||['shop.tiktok.com','www.tiktok.com','tiktok.com'].includes(host)&&/^\/view\/product\/\d{1,30}\/?$/.test(path);
 if(platform==='whatnot')valid=['whatnot.com','www.whatnot.com'].includes(host)&&/^\/(?:listing|listings|product|products)\/[A-Za-z0-9_-]{1,100}\/?$/.test(path);
 if(!valid)return null;url.search='';url.hash='';return url.toString();
}
function manageUrl(platform:PlatformName,value:unknown){
 const url=https(value);if(!url)return platforms[platform].manage;const host=url.hostname,path=url.pathname;let valid=false;
 if(platform==='amazon')valid=host==='sellercentral.amazon.com'&&/^\/(?:orders-v3|home)(?:\/|$)/.test(path);
 if(platform==='ebay')valid=['ebay.com','www.ebay.com'].includes(host)&&/^\/(?:sh\/ord|mesh\/ord)(?:\/|$)/.test(path);
 if(platform==='tiktok')valid=['seller-us.tiktok.com','seller.tiktok.com'].includes(host)&&/^\/(?:order|orders|homepage)(?:\/|$)/.test(path);
 if(platform==='whatnot')valid=(['whatnot.com','www.whatnot.com'].includes(host)&&/^\/dashboard\/orders(?:\/|$)/.test(path))||host==='seller.whatnot.com'&&/^\/orders(?:\/|$)/.test(path);
 if(!valid)return platforms[platform].manage;
 // Keep only a known order identifier; never copy provider redirect or tracking parameters.
 const orderId=url.searchParams.get('orderid')||url.searchParams.get('orderId');url.search='';url.hash='';if(orderId&&/^[A-Za-z0-9_-]{1,100}$/.test(orderId))url.searchParams.set('orderid',orderId);return url.toString();
}
function appOrigin(value:string|null){const url=https(value);return url&&url.pathname==='/'&&!url.search&&!url.hash?url.origin:'https://soul-analytics.vercel.app';}
const clean=(value:unknown,max:number)=>String(value??'').replace(/[\u0000-\u001f\u007f`]/g,' ').slice(0,max);
const markdown=(value:unknown,max:number)=>clean(value,max).replace(/([\\*_~|<>\[\]()])/g,'\\$1');
const usd=(value:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value===0?0:value);
export function platformSaleMessage(platform:PlatformName,event:PlatformSale,siteUrl:string|null){
 const config=platforms[platform];if(!config)throw Error('Unsupported sale platform.');
 if(!Number.isFinite(event.price)||event.price<0||event.price>1e12||!Number.isSafeInteger(event.quantity)||event.quantity<=0)throw Error('A sale requires a known nonnegative USD price and positive quantity.');
 if(typeof event.soldAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(event.soldAt)||!Number.isFinite(Date.parse(event.soldAt)))throw Error('A sale requires a recorded order timestamp.');
 const day=event.soldAt.slice(0,10);if(new Date(day+'T00:00:00Z').toISOString().slice(0,10)!==day||Number(event.soldAt.slice(11,13))>23)throw Error('A sale requires a valid calendar timestamp.');
 const origin=appOrigin(siteUrl),productUrl=safePlatformProductUrl(platform,event.productUrl),image=safePlatformImage(platform,event.image),name=markdown(event.name||'Order items',220),order=markdown(event.orderId,180),hasProfit=typeof event.profit==='number'&&Number.isFinite(event.profit)&&Math.abs(event.profit)<=1e12;
 const notes=(Array.isArray(event.profitNotes)?event.profitNotes:[]).slice(0,4).map(note=>markdown(note,180));
 const profit=(hasProfit?'**'+usd(event.profit!)+'**':'Unavailable')+(notes.length?'\n'+notes.join('\n'):hasProfit?'':'\nRecorded fees or product costs are incomplete.');
 return {username:'SOUL · Sales',avatar_url:origin+'/soul-iridescent-logo.jpg',allowed_mentions:{parse:[]},embeds:[{
  author:{name:platform==='amazon'?'Amazon order posted':platform==='whatnot'?'Whatnot order update':'🛒 New '+config.label+' Sale'},
  description:`**${productUrl?'['+name+']('+productUrl+')':name}**\nOrder ||${order}|| from **${config.label}** was recorded.`,
  color:config.color,...(image?{thumbnail:{url:image}}:{}),fields:[
   {name:'Price',value:'**'+usd(event.price)+'**',inline:true},
   {name:'Quantity',value:String(event.quantity),inline:true},
   {name:'Fulfillment',value:markdown(event.fulfillment||'Unknown',180),inline:true},
   {name:'Est. order profit',value:profit,inline:false},
   {name:'SKU',value:'`'+(clean(event.sku,950)||'Unavailable')+'`',inline:false},
   {name:'Manage order',value:'[Open '+config.label+' orders]('+manageUrl(platform,event.manageUrl)+') · [Dashboard]('+origin+'/#'+config.page+')',inline:false}
  ],footer:{text:'SOUL · '+(platform==='ebay'?'Price includes buyer shipping':'Price is the order item total')+' · Profit uses available recorded costs and fees'},timestamp:new Date(event.soldAt).toISOString()
 }]};
}
