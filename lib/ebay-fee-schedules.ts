// US domestic published schedules checked 2026-11-30. These are calculator presets,
// never a source for accounting or retroactive order fees.
export const EBAY_STORE_FEE_SOURCE='https://www.ebay.com/help/selling/fees-credits-invoices/store-subscription-fees?id=4809';
export const EBAY_STANDARD_FEE_SOURCE='https://www.ebay.com/help/selling/fees-credits-invoices/selling-fees?id=4822';
export const EBAY_RATE_CHECKED='2026-11-30';
export const storePlans=[
 {id:'none',label:'No Store subscription',monthly:0,yearly:0,fixedInsertion:.35,auctionInsertion:.35},
 {id:'starter',label:'Starter',monthly:7.95,yearly:4.95,fixedInsertion:.30,auctionInsertion:.30},
 {id:'basic',label:'Basic',monthly:27.95,yearly:21.95,fixedInsertion:.25,auctionInsertion:.25},
 {id:'premium',label:'Premium',monthly:74.95,yearly:59.95,fixedInsertion:.10,auctionInsertion:.15},
 {id:'anchor',label:'Anchor',monthly:349.95,yearly:299.95,fixedInsertion:.05,auctionInsertion:.10},
 {id:'enterprise',label:'Enterprise',monthly:null,yearly:2999.95,fixedInsertion:.05,auctionInsertion:.10}
] as const;
export type StorePlan=typeof storePlans[number]['id'];
type Rule='general'|'media'|'cards'|'coins'|'bullion'|'jewelry'|'watches'|'handbags'|'sneakers'|'guitars'|'heavy'|'nft'|'electronics'|'computer-core'|'instruments'|'stamps'|'motors'|'tires'|'motor-apparel'|'motor-tech';
export type FeeCategory={id:string;label:string;keywords:string;rule?:Rule;unsupported?:boolean};
const c=(id:string,label:string,rule:Rule,keywords=''):FeeCategory=>({id,label,rule,keywords});
export const feeCategories:FeeCategory[]=[
 c('general','Most categories / other merchandise','general','default general other'),
 c('toys','Toys & hobbies — general (not trading cards)','general','lego bricks model figures board games puzzles'),
 c('ccg','Trading card games','cards','pokemon pokémon magic mtg yugioh yu-gi-oh tcg ccg'),
 c('sports-cards','Sports trading cards','cards','baseball basketball football cards'),
 c('non-sport-cards','Non-sport trading cards','cards','collectible cards entertainment'),
 c('comics','Comics & memorabilia','cards','comic books manga memorabilia'),
 c('antiques','Antiques','general'),c('art','Art — general (not NFTs)','general'),
 c('baby','Baby items','general'),c('business','Business & industrial — general','general'),
 c('heavy','Heavy equipment, commercial presses & food trucks','heavy','industrial machinery printing press food trailer carts'),
 c('cameras','Cameras, lenses & drones','electronics','camera photo lens drone photography memory cards'),
 c('camera-accessories','Camera accessories, tripods & replacement parts','general','tripod camera case tools support'),
 c('phones','Cell phones & smartphones','electronics','iphone android samsung mobile phone'),
 c('phone-accessories','Cell phone accessories (not memory cards)','general','phone cases chargers cell accessories'),
 c('clothing','Clothing, shoes & accessories — general','general','apparel jackets shirts dress clothing'),
 c('sneakers','Athletic shoes / sneakers','sneakers','mens womens running shoes trainers jordan nike adidas'),
 c('handbags','Women’s handbags & bags','handbags','purse designer bag luxury bag'),
 c('coins','Coins & paper currency (not bullion)','coins','banknotes numismatic money'),
 c('bullion','Bullion','bullion','gold silver platinum bars precious metal'),
 c('collectibles','Collectibles — general (not cards/comics/NFTs)','general','memorabilia collecting'),
 c('computers','Computers & networking — other core categories','electronics','computer networking gpu graphics video card router 3d printer memory card usb adapter'),
 c('desktops','Computers › Desktops & all-in-one PCs','computer-core','desktop pc imac all in one'),
 c('laptops','Computers › Laptops & netbooks','computer-core','laptop notebook macbook chromebook'),
 c('tablets','Computers › Tablets & e-readers','computer-core','tablet ipad kindle ebook'),
 c('cpu','Computers › Processors / CPUs','computer-core','cpu processor ryzen intel amd'),
 c('ram','Computers › RAM / memory modules','computer-core','ram ddr memory module'),
 c('motherboards','Computers › Motherboards','computer-core','motherboard mainboard'),
 c('cpu-combos','Computers › Motherboard + CPU bundles','computer-core','motherboard cpu combo'),
 c('drives','Computers › Hard drives, SSDs & NAS','computer-core','hdd ssd nas hard drive storage'),
 c('monitors','Computers › Monitors','computer-core','display monitor screen'),
 c('printers','Computers › Printers','computer-core','printer laser inkjet'),
 c('computer-accessories','Computers › Cables, keyboards, mice & accessories','general','keyboard mouse mice cable connector laptop accessory power protection 3d printer parts consumables tablet case'),
 c('consumer-electronics','Consumer electronics — core equipment','electronics','television tv headphones speakers audio electronics vr headset'),
 c('electronics-accessories','Electronics accessories, batteries & replacement parts','general','battery portable audio accessories car electronics accessories gps accessory vr cases covers skins parts'),
 c('crafts','Craft supplies','general'),c('dolls','Dolls & bears','general'),
 c('entertainment','Entertainment memorabilia','general'),c('health','Health & beauty','general'),
 c('home','Home & garden','general','kitchen furniture house home garden'),
 c('jewelry','Jewelry — excluding watches','jewelry','rings necklaces earrings gemstones jewelry jewellery'),
 c('watches','Watches, watch parts & accessories','watches','watch wristwatch rolex watch band'),
 c('motor-parts','Motors › Parts, tools & safety equipment','motors','auto car truck automotive motorcycle parts tools safety'),
 c('tires','Motors › Tires & eligible wheels/tires','tires','tire tyre wheels tires golf cart aircraft'),
 c('motor-apparel','Motors › Apparel & protective gear','motor-apparel','motorcycle jacket helmet protective apparel'),
 c('motor-tech','Motors › In-car electronics, GPS & security','motor-tech','car stereo gps in car technology security'),
 c('books','Books & magazines','media','book magazine'),
 c('movies','Movies & TV — physical media','media','movie dvd bluray blu-ray television video disc'),
 c('music','Music — excluding vinyl','media','cd cassette music'),
 c('vinyl','Music › Vinyl records','general','record vinyl lp'),
 c('instruments','Musical instruments — general','instruments','musical instrument piano keyboard drums flute'),
 c('pro-audio','Musical instruments › DJ & pro audio','electronics','dj professional audio mixer amplifier'),
 c('guitars','Musical instruments › Guitars & basses','guitars','guitar bass ukulele'),
 c('pets','Pet supplies','general'),c('pottery','Pottery & glass','general'),
 c('services','Specialty services','general'),c('sporting','Sporting goods','general','sports equipment bicycle fitness'),
 c('sports-memorabilia','Sports memorabilia — excluding trading cards','general'),
 c('stamps','Stamps','stamps','postage philately'),
 c('video-consoles','Video games › Consoles','computer-core','console ps5 playstation xbox nintendo switch'),
 c('video-games','Video games, accessories & replacement parts','general','video game games controllers game accessories'),
 c('gaming-other','Gaming › Other core categories','electronics','video games consoles other'),
 c('nft','Eligible NFT categories','nft','art ccg sports nft digital token'),
 {id:'vehicles',label:'Vehicles — specialized fee schedule',keywords:'car truck motorcycle automobile vehicle',unsupported:true},
 {id:'real-estate',label:'Real estate — specialized fee schedule',keywords:'property land house real estate',unsupported:true},
 {id:'live',label:'eBay Live — specialized fee schedule',keywords:'ebay live live stream auction',unsupported:true},
 {id:'custom',label:'Custom / manual fee rates',keywords:'custom manual special discount top rated promotion'}
];
export type FeeBand={upTo:number|null;rate:number};
export type FeeSchedule={mode:'progressive'|'whole';bands:FeeBand[];orderFee:number|null;automaticInsertion:number;description:string};
const progressive=(rate:number,limit:number,excess=2.35):FeeSchedule=>({mode:'progressive',bands:[{upTo:limit,rate},{upTo:null,rate:excess}],orderFee:null,automaticInsertion:0,description:`${rate}% through $${limit.toLocaleString('en-US')}; ${excess}% on the excess`});
const whole=(bands:FeeBand[]):FeeSchedule=>({mode:'whole',bands,orderFee:null,automaticInsertion:0,description:bands.map(b=>`${b.rate}% of the entire fee basis ${b.upTo===null?'above the previous threshold':'when at or below $'+b.upTo.toLocaleString('en-US')}`).join('; ')});
export function resolveEbaySchedule(plan:StorePlan,categoryId:string,feeBase:number):FeeSchedule|null{
 if(!storePlans.some(p=>p.id===plan))throw Error('Choose a supported Store subscription.');
 const category=feeCategories.find(c=>c.id===categoryId);if(!category)throw Error('Select a matching fee category or choose custom rates.');
 if(category.unsupported)throw Error('This category uses a specialized eBay fee schedule. Use its published schedule and custom rates.');
 if(category.id==='custom')return null;
 const discounted=plan!=='none'&&plan!=='starter',limit=discounted?2500:7500,base=discounted?12.7:13.6;
 switch(category.rule){
 case 'media':return progressive(15.3,limit);
 case 'cards':return progressive(discounted?12.35:13.25,limit);
 case 'coins':return progressive(discounted?9:13.25,discounted?4000:7500);
 case 'bullion':return whole(discounted?[{upTo:1500,rate:7.5},{upTo:10000,rate:5},{upTo:null,rate:4.5}]:[{upTo:7500,rate:13.6},{upTo:null,rate:7}]);
 case 'jewelry':return whole([{upTo:5000,rate:discounted?13:15},{upTo:null,rate:discounted?7:9}]);
 case 'handbags':return whole([{upTo:2000,rate:discounted?13:15},{upTo:null,rate:discounted?7:9}]);
 case 'watches':return {mode:'progressive',bands:[{upTo:1000,rate:discounted?12.5:15},{upTo:discounted?5000:7500,rate:discounted?4:6.5},{upTo:null,rate:3}],orderFee:null,automaticInsertion:0,description:discounted?'12.5% through $1,000; 4% through $5,000; 3% above':'15% through $1,000; 6.5% through $7,500; 3% above'};
 case 'sneakers':{const rate=feeBase>=150?(discounted?7:8):base;return {mode:'whole',bands:[{upTo:null,rate}],orderFee:feeBase>=150?0:null,automaticInsertion:0,description:`${rate}% of total sale${feeBase>=150?'; no per-order fee at $150 or more':''}`};}
 case 'guitars':return progressive(6.7,limit);
 case 'heavy':return {...progressive(discounted?2.5:3,15000,.5),automaticInsertion:20};
 case 'nft':return {mode:'whole',bands:[{upTo:null,rate:5}],orderFee:null,automaticInsertion:0,description:'5% of total sale'};
 case 'electronics':return progressive(discounted?9.35:13.6,limit);
 case 'computer-core':return progressive(discounted?7.35:13.6,limit);
 case 'instruments':return progressive(discounted?10.35:13.6,limit);
 case 'stamps':return progressive(discounted?9.7:13.6,limit);
 case 'motors':return progressive(discounted?11.5:13.6,discounted?1000:7500);
 case 'tires':return progressive(discounted?9.5:13.6,discounted?1000:7500);
 case 'motor-apparel':return progressive(discounted?12.7:13.6,discounted?1000:7500);
 case 'motor-tech':return progressive(discounted?9.35:13.6,discounted?1000:7500);
 default:return progressive(base,limit);
 }
}
export function scheduleFee(base:number,schedule:FeeSchedule){if(!Number.isFinite(base)||base<0)throw Error('Enter a valid fee basis.');if(schedule.mode==='whole')return base*(schedule.bands.find(b=>b.upTo===null||base<=b.upTo)?.rate??0)/100;let previous=0,total=0;for(const band of schedule.bands){const ceiling=band.upTo??base;total+=Math.max(0,Math.min(base,ceiling)-previous)*band.rate/100;if(base<=ceiling)break;previous=ceiling;}return total;}
export function findFeeCategories(query:string){const tokens=query.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').split(/[^a-z0-9]+/).filter(Boolean);return feeCategories.filter(c=>tokens.every(t=>(c.label+' '+c.keywords).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(t)));}
