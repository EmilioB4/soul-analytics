// US / USD planning rules checked 2026-12-02. Never used to rewrite historical fees.
export const TIKTOK_CATEGORY_SOURCE='https://seller-us.tiktok.com/university/essay?knowledge_id=5988482086864682';
export const TIKTOK_AUCTION_SOURCE='https://seller-us.tiktok.com/university/essay?knowledge_id=6219480922474258';
export const TIKTOK_SETTLEMENT_SOURCE='https://seller-us.tiktok.com/university/essay?knowledge_id=2163045977507636';
export type TikTokCategory={id:string;label:string;rate:number;tier?:number;auctionMinimum?:number};
export const tiktokCategories:TikTokCategory[]=[
 {id:'general',label:'Most categories',rate:6},
 {id:'toys',label:'Toys & hobbies · LEGO, games, figures',rate:6,tier:3000,auctionMinimum:500},
 {id:'cards',label:'Collectibles · new trading cards',rate:6,tier:3000},
 {id:'sports',label:'Sports collectibles',rate:6,tier:3000},
 {id:'coins',label:'Collectible coins & money',rate:6,tier:1500},
 {id:'electronics',label:'Phones, electronics & computers',rate:6,tier:3000,auctionMinimum:500},
 {id:'accessories',label:'Fashion accessories & new watches',rate:6,tier:3000,auctionMinimum:500},
 {id:'tools',label:'Tools & hardware',rate:6,tier:3000,auctionMinimum:500},
 {id:'bags',label:'New luggage & bags',rate:6,tier:3000,auctionMinimum:500},
 {id:'shoes',label:'New shoes & sports footwear',rate:6,tier:3000,auctionMinimum:500},
 {id:'jewelry',label:'Jewelry · silver, pearl, crystal & other 6% groups',rate:6,tier:4500,auctionMinimum:1500},
 {id:'fine-jewelry',label:'Fine jewelry · diamond, gold, jade, platinum, ruby/sapphire/emerald',rate:5,tier:4500,auctionMinimum:1500},
 {id:'preowned',label:'Pre-owned · other categories',rate:5},
 {id:'preowned-cards',label:'Pre-owned collectible trading cards',rate:5,tier:4500},
 {id:'preowned-watches',label:'Pre-owned watches',rate:5,tier:4500},
 {id:'preowned-bags',label:'Pre-owned luggage & bags',rate:5,tier:4500,auctionMinimum:500},
 {id:'preowned-electronics',label:'Pre-owned refurbished phones & electronics',rate:5,tier:4500},
 {id:'preowned-shoes',label:'Pre-owned footwear · excluding sneakers',rate:5,tier:4500,auctionMinimum:500},
 {id:'preowned-sneakers',label:'Pre-owned sneakers',rate:5,tier:3000}
];
export type TikTokFeeInputs={mode:'shop'|'live'|'auction';category:string;date:string;orders:number;price:number;sellerDiscount:number;platformDiscount:number;customerShipping:number;shippingCredit:number;unitCost:number;shippingCost:number;packaging:number;affiliateRate:number;partnerRate:number;feeTax:number;otherFees:number;returnReserve:number;campaignCost:number;liveHours:number;hourlyCost:number;auctionDiscount:'none'|'new'|'high';auctionConfirmed:boolean;remainingAuctionGmv:number;customRate:number|null;customKind:'discount'|'billing';customConfirmed:boolean};
const round=(n:number)=>Math.round((n+Number.EPSILON)*100)/100;
const validDate=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function calculateTikTokFees(i:TikTokFeeInputs){
 for(const [key,value] of Object.entries(i))if(typeof value==='number'&&(!Number.isFinite(value)||value<0||value>1e7))throw Error(`Enter a valid non-negative amount for ${key}.`);
 if(!['shop','live','auction'].includes(i.mode)||!['none','new','high'].includes(i.auctionDiscount))throw Error('Choose a supported sales channel and fee program.');
 if(!Number.isSafeInteger(i.orders)||i.orders<1||i.orders>100000)throw Error('Enter a whole number of orders from 1 to 100,000.');
 if(!validDate(i.date))throw Error('Choose a valid fee policy date.');
 if(i.price<=0||i.sellerDiscount>=i.price)throw Error('Sale price must exceed your seller-funded discount.');
 if([i.affiliateRate,i.partnerRate,i.customRate??0].some(v=>v>100))throw Error('Commission rates must be between 0 and 100%.');
 if(!['discount','billing'].includes(i.customKind))throw Error('Choose a supported custom fee rule.');
 if(i.liveHours>1000||i.hourlyCost>10000)throw Error('Enter realistic session hours (up to 1,000) and hourly cost (up to $10,000).');
 const category=tiktokCategories.find(c=>c.id===i.category);if(!category)throw Error('Choose a matching category.');
 const merchandise=round(i.price-i.sellerDiscount);if(i.platformDiscount>merchandise)throw Error('TikTok-funded discount cannot exceed the discounted item price.');
 const referralBase=round(merchandise+i.customerShipping),tierActive=!!category.tier&&i.date>='2026-10-30'&&i.date<='2026-12-31';
 const publishedReferral=round(tierActive?Math.min(referralBase,category.tier!)*category.rate/100+Math.max(0,referralBase-category.tier!)*.029:referralBase*category.rate/100);
 let referral=publishedReferral,program='Published category rate'+(tierActive?` · ${category.rate}% through $${category.tier!.toLocaleString('en-US')}; 2.9% on the excess`:` · ${category.rate}%`);
 if(i.customRate!==null){if(!i.customConfirmed)throw Error('Confirm your custom billing or discount rate in Seller Center before applying it.');const custom=round(referralBase*i.customRate/100);if(i.customKind==='billing'||custom<referral){referral=custom;program=`Confirmed ${i.customKind==='billing'?'custom billing':'referral discount'} · ${i.customRate}%`;}}
 if(i.auctionDiscount!=='none'){
  if(i.mode!=='auction'||!i.auctionConfirmed)throw Error('Auction discounts require Seller LIVE Auction and confirmed Seller Center eligibility.');
  if(i.date<'2026-10-01'||i.date>'2026-12-31')throw Error('The published Q4 auction reduction applies October–December 2026. Use standard fees or a confirmed custom rate.');
  if(i.remainingAuctionGmv>400000||i.price*i.orders>i.remainingAuctionGmv)throw Error('Projected auction GMV exceeds the confirmed remaining weekly allowance (maximum $400,000). Split the scenario by eligible orders.');
  if(i.auctionDiscount==='high'&&(!category.auctionMinimum||i.price<category.auctionMinimum))throw Error('This category / winning bid does not meet the published high-value auction threshold. Shipping does not qualify the bid.');
  const rate=i.auctionDiscount==='new'?4:3,discounted=round(referralBase*rate/100);
  if(discounted<referral){referral=discounted;program=`Confirmed Q4 Seller LIVE Auction · ${rate}%`;}
 }
 const affiliate=round(merchandise*i.affiliateRate/100),partner=round(merchandise*i.partnerRate/100);
 const revenue=round(merchandise+i.customerShipping+i.shippingCredit),fees=round(referral+affiliate+partner+i.feeTax+i.otherFees),expenses=round(fees+i.shippingCost+i.packaging+i.returnReserve),contribution=round(revenue-expenses-i.unitCost);
 const labor=i.mode==='shop'?0:round(i.liveHours*i.hourlyCost),overhead=round(i.campaignCost+labor),totalRevenue=round(revenue*i.orders),totalFees=round(fees*i.orders),totalExpenses=round(expenses*i.orders+overhead),totalCogs=round(i.unitCost*i.orders),profit=round(totalRevenue-totalExpenses-totalCogs);
 return {merchandise,buyerItemPaid:round(merchandise-i.platformDiscount),referralBase,publishedReferral,referral,program,tierActive,affiliate,partner,revenue,fees,expenses,contribution,labor,overhead,totalRevenue,totalFees,totalExpenses,totalCogs,profit,margin:profit/totalRevenue*100,roi:totalCogs?profit/totalCogs*100:null,profitPerOrder:profit/i.orders};
}
