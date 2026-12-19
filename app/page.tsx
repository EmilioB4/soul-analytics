'use client';
import {profitRatios,ratioPercent} from '../lib/profit-ratios';
import OverviewSummary from './OverviewSummary';
import useChartWidth from './useChartWidth';
import MobileAccountMenu from './MobileAccountMenu';
import CombinedAnalytics from './CombinedAnalytics';
import SidebarGroups from './SidebarGroups';
import MobilePlatformNav from './MobilePlatformNav';
import TikTokLiveEfficiency from './TikTokLiveEfficiency';
import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
import AutomationStatus from './AutomationStatus';
import WalmartConnection from './WalmartConnection';
import EbayConnection from './EbayConnection';
import WhatnotConnection from './WhatnotConnection';
import ConnectionCheck from './ConnectionCheck';
import EbayDashboard from './EbayDashboard';
import EbayFeeCalculator from './EbayFeeCalculator';
import TikTokProfitCalculator from './TikTokProfitCalculator';
import AuthNotice,{type AuthMessage} from './AuthNotice';
import WebhookCenter from './WebhookCenter';
import AccountLogin from './AccountLogin';
import {createAccessGuard} from '../lib/account-access';
import AutomaticOrderSync from './AutomaticOrderSync';
import WhatnotDashboard from './WhatnotDashboard';
import WalmartDashboard from './WalmartDashboard';
import WalmartPayouts from './WalmartPayouts';
import WalmartInventory from './WalmartInventory';
import WalmartWfsPage from './WalmartWfsPage';
import WfsShipments from './WfsShipments';
import WalmartWfsCalculator from './WalmartWfsCalculator';
import WalmartRepricing from './WalmartRepricing';
import TikTokFeeSync from './TikTokFeeSync';
import ProductFinance from './ProductFinance';
import StreamSummaryCard from './StreamSummaryCard';
import AmazonDashboard from './AmazonDashboard';
import ProductCostManager from './ProductCostManager';
import PlaidBank from './PlaidBank';
import TikTokOfficialPayouts from './TikTokOfficialPayouts';
type Period='day'|'week'|'month'|'ytd'|'custom';
type Tab='product-costs'|'amazon'|'amazon-orders'|'amazon-inventory'|'amazon-setup'|'walmart-payouts'|'walmart-repricing'|'wfs-shipments'|'tiktok-calculator'|'combined'|'overview'|'orders'|'products'|'finance'|'payouts'|'whatnot'|'walmart'|'walmart-refunds'|'inventory'|'wfs-calculator'|'wfs'|'settings'|'webhooks'|'ebay-calculator'|'ebay'|'connections';
type Analytics={payoutEstimate?:{expected:number|null;assumedFee:number|null;recordedShipping:number;missingShippingOrders:number;settledOrderAmount:number|null;settledOrderCount:number;unsettledOrderCount:number;actualBankPayout:number|null;partial:boolean};orderInsights?:{cancelledCount:number;cancelledSubtotal:number;refundedStatusCount:number;shippingTotal:number|null;shippingAverage:number|null;shippingOrderCount:number;shippingIncomplete:boolean};profitEstimate?:{profit:number|null;fees:number;cogs:number;pricedSales:number;pricedSkuCount:number;unpricedSkuCount:number;productLineCount:number;coveredLines?:number;pendingFinanceOrders?:number;adjustments?:number;feeRate:number|null;shipping:number;shippingCoveredOrders:number;shippingMissingOrders:number;shippingEstimated:boolean;partial:boolean};period:Period;start:string;end:string;total:number;importedOrders:number;paidOrders:number;unitsSold:number;cancelledOrUnpaid:number;averageOrder:number;bins:{key:string;label:string;value:number;orders:number}[];topSellers:{name:string;image:string|null;skuId:string;quantity:number;sales:number}[];limited:boolean;recent:{id:string;status:string;subtotal:number|null;currency:string;date:string|null;shippingCost:number|null}[];lastSync:string};
const money=(x:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(x);
const periodNames:Record<Period,string>={day:'Today',week:'This week',month:'This month',ytd:'Year to date',custom:'Custom range'};
const navGroups:{title:string;items:{id:Tab;label:string}[]}[]=[
 {title:'WORKSPACE',items:[{id:'combined',label:'Combined Analytics'},{id:'product-costs',label:'Product costs'}]},
 {title:'TIKTOK SHOP',items:[{id:'overview',label:'Overview'},{id:'orders',label:'Orders'},{id:'products',label:'Products & COGS'},{id:'finance',label:'Profit & Expenses'},{id:'tiktok-calculator',label:'Profit calculator'},{id:'payouts',label:'Payouts'}]},
 {title:'WHATNOT',items:[{id:'whatnot',label:'Whatnot Overview'}]},
 {title:'WALMART',items:[{id:'walmart',label:'Walmart Overview'},{id:'walmart-payouts',label:'Payouts'},{id:'wfs',label:'WFS stock'},{id:'wfs-shipments',label:'WFS shipments'},{id:'wfs-calculator',label:'WFS calculator'},{id:'walmart-repricing',label:'Repricing'}]},
 {title:'AMAZON',items:[{id:'amazon',label:'Amazon Overview'},{id:'amazon-orders',label:'Orders & profit'},{id:'amazon-inventory',label:'Inventory & COGS'},{id:'amazon-setup',label:'Setup'}]},
 {title:'EBAY',items:[{id:'ebay',label:'eBay Overview'},{id:'ebay-calculator',label:'Fee calculator'}]},
 {title:'SETTINGS',items:[{id:'connections',label:'Connections'},{id:'settings',label:'Automatic updates'},{id:'webhooks',label:'Webhooks'}]}
];
// Consistent outline icon set. No external icon package or font required.
function NavIcon({id}:{id:Tab}){
 const common={width:19,height:19,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.8,strokeLinecap:'round' as const,strokeLinejoin:'round' as const,'aria-hidden':true as const};
 switch(id){
 case 'webhooks':return <svg {...common}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>;
 case 'combined':return <svg {...common}><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/></svg>;
 case 'overview':return <svg {...common}><path d="M3 3v18h18"/><path d="m7 16 4-5 3 3 6-8"/></svg>;
 case 'amazon-orders':
 case 'orders':return <svg {...common}><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>;
 case 'wfs-shipments':return <svg {...common}><path d="M3 6h11v12H3zM14 10h4l3 4v4h-7"/><circle cx="7" cy="19" r="2"/><circle cx="18" cy="19" r="2"/></svg>;
 case 'wfs':return <svg {...common}><path d="m3 9 9-6 9 6v12H3V9ZM8 21V11h8v10M8 15h8"/></svg>;
 case 'amazon-inventory':
 case 'inventory':
 case 'product-costs':
 case 'products':return <svg {...common}><path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="M3 7v10l9 5 9-5V7M12 12v10"/></svg>;
 case 'walmart-repricing':return <svg {...common}><path d="M3 18 9 12l4 3 8-11M15 4h6v6M3 22h18"/></svg>;
 case 'tiktok-calculator':
 case 'ebay-calculator':
 case 'wfs-calculator':
 case 'finance':return <svg {...common}><rect x="3" y="3" width="18" height="18" rx="3"/><path d="M12 6v12M15 9.5c-.7-.7-1.7-1-3-1-1.7 0-3 1-3 2.4 0 3.3 6 1.5 6 4.3 0 1.4-1.3 2.4-3 2.4-1.3 0-2.3-.3-3-1"/></svg>;
 case 'walmart-payouts':
 case 'payouts':return <svg {...common}><rect x="3" y="6" width="18" height="15" rx="2"/><path d="M3 10h18M7 3h10"/><path d="m10 16 2 2 4-4"/></svg>;
 case 'walmart-refunds':return <svg {...common}><path d="M9 7H4V2M4 7a9 9 0 1 1-1 10"/><path d="M12 7v5l3 2"/></svg>;
 case 'ebay':
 case 'amazon':
 case 'walmart':return <svg {...common}><path d="M3 7h18l-2 14H5L3 7ZM7 7l2-4h6l2 4M8 12h8M8 16h6"/></svg>;
 case 'whatnot':return <svg {...common}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 5V3h10v2M10 10l5 3-5 3v-6Z"/></svg>;
 case 'amazon-setup':
 case 'connections':
 case 'settings':return <svg {...common}><path d="M12 2v5M6 7v5a6 6 0 0 0 12 0V7M4 7h16M12 18v4"/></svg>;
 }
}
const nav=navGroups.flatMap(group=>group.items);
function PlatformIcon({platform,size=19}:{platform:'tiktok'|'whatnot'|'walmart'|'ebay'|'amazon';size?:number}){
 const [failed,setFailed]=useState(false);
 const url=platform==='amazon'?'https://www.google.com/s2/favicons?domain=amazon.com&sz=64':platform==='tiktok'?'https://www.google.com/s2/favicons?domain=tiktok.com&sz=64':platform==='whatnot'?'https://www.google.com/s2/favicons?domain=whatnot.com&sz=64':platform==='ebay'?'https://www.google.com/s2/favicons?domain=ebay.com&sz=64':'https://www.google.com/s2/favicons?domain=walmart.com&sz=64';
 return <span className={`platformIcon platformIcon-${platform}`} style={{width:size+8,height:size+8}} aria-hidden="true">{failed?<span className="platformIconFallback">{platform==='tiktok'?'♪':platform==='walmart'?'✳':platform==='amazon'?'a':'W'}</span>:<img src={url} width={size} height={size} alt="" onError={()=>setFailed(true)}/>}</span>;
}
function SalesChart({bins,period}:{bins:Analytics['bins'];period:Period}){
 const [hover,setHover]=useState<number|null>(null);
 const {ref:chartRef,width:w}=useChartWidth();
 const h=w<500?220:280,left=w<500?48:57,top=16,bottom=43,right=16,plotW=w-left-right,plotH=h-top-bottom;
 const max=Math.max(1,...bins.map(b=>b.value))*1.16;
 const grid=[0,.25,.5,.75,1];
 const coords=bins.map((b,i)=>({x:left+(bins.length===1?plotW/2:i*plotW/Math.max(1,bins.length-1)),y:top+plotH-(b.value/max)*plotH}));
 const line=coords.map((p,i)=>`${i===0?'M':'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
 const area=line+` L${coords.at(-1)?.x??left},${top+plotH} L${coords[0]?.x??left},${top+plotH} Z`;
 const every=Math.max(1,Math.ceil(bins.length/(w<500?4:9)));
 return <div className="chartArea" ref={chartRef}><div className="chartHint">Product sales subtotal · USD <span>Hover over points for daily details</span></div>{bins.length?<svg className="salesChart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Sales by ${period==='day'?'hour':period==='ytd'?'month':period==='custom'?'selected interval':'day'}`}>
 <defs><linearGradient id="lineArea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7BE9EF" stopOpacity=".28"/><stop offset="1" stopColor="#7BE9EF" stopOpacity="0"/></linearGradient></defs>
 {grid.map(v=><g key={v}><line x1={left} x2={w-right} y1={top+plotH*(1-v)} y2={top+plotH*(1-v)} stroke="#283340" strokeDasharray="4 7"/><text x={left-12} y={top+plotH*(1-v)+4} textAnchor="end" fill="#8294a1" fontSize="12">${Math.round(max*v).toLocaleString()}</text></g>)}
 <path d={area} fill="url(#lineArea)"/><path d={line} fill="none" stroke="#7BE9EF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>
 {coords.map((p,i)=><g key={i}><circle cx={p.x} cy={p.y} r={hover===i?6:3.5} fill="#7BE9EF" stroke="#0c151c" strokeWidth="2"/><rect x={Math.max(left,p.x-plotW/Math.max(bins.length,1)/2)} y={top} width={Math.max(7,plotW/Math.max(bins.length,1))} height={plotH} fill="transparent" onPointerDown={()=>setHover(i)} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)}><title>{`${bins[i].label}: ${money(bins[i].value)} · ${bins[i].orders} paid orders`}</title></rect>{(i%every===0||i===bins.length-1)&&<text x={p.x} y={h-15} textAnchor="middle" fill="#8da3ad" fontSize="12">{bins[i].label}</text>}</g>)}
 {hover!==null&&coords[hover]&&<g><line x1={coords[hover].x} x2={coords[hover].x} y1={top} y2={top+plotH} stroke="#ffc5ea" strokeOpacity=".35" strokeDasharray="4 5"/><rect x={Math.min(w-205,Math.max(left+7,coords[hover].x-85))} y={Math.max(top,coords[hover].y-65)} width="170" height="48" rx="9" fill="#20233a" stroke="#7777a7"/><text x={Math.min(w-120,Math.max(left+92,coords[hover].x))} y={Math.max(top,coords[hover].y-65)+19} textAnchor="middle" fill="#c1d2d5" fontSize="12">{bins[hover].label}</text><text x={Math.min(w-120,Math.max(left+92,coords[hover].x))} y={Math.max(top,coords[hover].y-65)+37} textAnchor="middle" fill="white" fontSize="14" fontWeight="bold">{money(bins[hover].value)}</text></g>}
 </svg>:<div className="empty">No data for this period</div>}</div>;
}
export default function Home(){
 const accountId=useRef<string|null>(null);
 const accessGuard=useRef(createAccessGuard());
 const loginPending=useRef(false);
 const [accountEmail,setAccountEmail]=useState('');
 const [newAccount,setNewAccount]=useState(false);
 const [loading,setLoading]=useState(true),[message,setMessage]=useState(''),[authorized,setAuthorized]=useState(false);
 const [ebayNotice,setEbayNotice]=useState<AuthMessage|null>(null);
 const [tab,setActiveTab]=useState<Tab>('combined'),[period,setPeriod]=useState<Period>('week');
 const setTab=useCallback((next:Tab)=>{setActiveTab(next);if(window.location.hash!==`#${next}`)window.history.pushState(null,'',`#${next}`);},[]);
 useEffect(()=>{const readPage=()=>{const id=window.location.hash.slice(1);setActiveTab(id==='walmart-refunds'?'walmart':id==='inventory'?'wfs':nav.some(n=>n.id===id)?id as Tab:'combined');};readPage();window.addEventListener('hashchange',readPage);window.addEventListener('popstate',readPage);return()=>{window.removeEventListener('hashchange',readPage);window.removeEventListener('popstate',readPage);};},[]);
 const [shareOpen,setShareOpen]=useState(false);
 const [theme,setTheme]=useState<'dark'|'light'>('dark');
 useEffect(()=>{try{const saved=window.localStorage.getItem('soul-theme');if(saved==='light')setTheme('light');}catch{}},[]);
 useEffect(()=>{document.documentElement.setAttribute('data-soul-theme',theme);try{window.localStorage.setItem('soul-theme',theme);}catch{}},[theme]);
 const [customStart,setCustomStart]=useState(''),[customEnd,setCustomEnd]=useState('');
 const [appliedRange,setAppliedRange]=useState<{start:string;end:string}|null>(null);
 const [rangeError,setRangeError]=useState('');
 const [analytics,setAnalytics]=useState<Analytics|null>(null),[analyticsBusy,setAnalyticsBusy]=useState(false),[analyticsError,setAnalyticsError]=useState('');
 const [syncBusy,setSyncBusy]=useState(false),[syncMessage,setSyncMessage]=useState('');
 const [officialPayouts,setOfficialPayouts]=useState<{unsettledAmount:number|null;paidTotal:number|null;processingTotal:number|null}|null>(null);
 const [bankPayouts,setBankPayouts]=useState<{connected:boolean;candidateTotal?:number}|null>(null);
 const handleOfficialSummary=useCallback((data:{unsettledAmount:number|null;paidTotal:number|null;processingTotal:number|null}|null)=>setOfficialPayouts(data),[]);
 const handleBankSummary=useCallback((data:{connected:boolean;candidateTotal?:number}|null)=>setBankPayouts(data),[]);
 const [tiktokBusy,setTiktokBusy]=useState(false),[tiktokMessage,setTiktokMessage]=useState(''),[tiktokConnected,setTiktokConnected]=useState(false);
 const token=async()=>{const {data}=await supabase!.auth.getSession();if(!data.session)throw Error('Please sign in again');return data.session.access_token;};
 const loadAnalytics=useCallback(async(p:Period)=>{if(!supabase)return;if(p==='custom'&&!appliedRange)return;setAnalyticsBusy(true);try{const t=await token();const query=new URLSearchParams({period:p});if(p==='custom'&&appliedRange){query.set('start',appliedRange.start);query.set('end',appliedRange.end)}const res=await fetch(`/api/analytics?${query.toString()}`,{headers:{Authorization:`Bearer ${t}`},cache:'no-store'});const j=await res.json();if(!res.ok)throw Error(j.error||'Unable to load reports');setAnalytics(j);setAnalyticsError('');}catch(e){setAnalytics(null);setAnalyticsError(e instanceof Error?e.message:'Unable to load reports');}finally{setAnalyticsBusy(false)}},[appliedRange]);
 const tiktokStatus=useCallback(async()=>{if(!supabase)return;try{const t=await token();const res=await fetch('/api/tiktok/status',{headers:{Authorization:`Bearer ${t}`}});const j=await res.json();if(res.ok)setTiktokConnected(!!j.connected)}catch{}},[]);
 useEffect(()=>{const refresh=()=>void loadAnalytics(period);window.addEventListener('soul:tiktok-finance-refresh',refresh);return()=>window.removeEventListener('soul:tiktok-finance-refresh',refresh);},[loadAnalytics,period]);
 async function syncOrders(){setSyncBusy(true);setSyncMessage('');try{const t=await token();const r=await fetch('/api/tiktok/orders/sync',{method:'POST',headers:{Authorization:`Bearer ${t}`}});const j=await r.json();if(!r.ok)throw Error(j.error||'Sync failed');setSyncMessage(`${j.imported??0} orders processed. ${j.message||''}`);await loadAnalytics(period);}catch(e){setSyncMessage(e instanceof Error?e.message:'Sync failed')}finally{setSyncBusy(false)}}
 async function connectTiktok(){setTiktokBusy(true);setTiktokMessage('');try{const t=await token();const r=await fetch('/api/tiktok/start',{method:'POST',headers:{Authorization:`Bearer ${t}`}});const j=await r.json();if(!r.ok)throw Error(j.error||'Unable to start authorization');window.location.assign(j.url);}catch(e){setTiktokMessage(e instanceof Error?e.message:'Unable to connect');setTiktokBusy(false)}}
 useEffect(()=>{if(authorized){tiktokStatus();loadAnalytics(period)}},[authorized,period,loadAnalytics,tiktokStatus]);
 useEffect(()=>{if(!authorized||!['combined','overview','orders','finance','payouts'].includes(tab))return;const timer=setInterval(()=>{if(document.visibilityState==='visible')void loadAnalytics(period);},60000);return()=>clearInterval(timer);},[authorized,tab,period,loadAnalytics]);


 useEffect(()=>{const params=new URLSearchParams(window.location.search);if(params.has('ebay')){const result=params.get('ebay');setTab('ebay');const messages:Record<string,string>={connected:'Your eBay account is connected. You can now import recent orders.',cancelled:'eBay authorization was cancelled.','invalid-session':'The connection session expired or failed verification. Click Connect eBay again.','save-failed':'Could not save this eBay connection. Disconnect your existing seller before switching accounts.',failed:'eBay authorization failed. Check the application settings and try again.'};setEbayNotice({id:Date.now(),title:result==='connected'?'eBay connected':'eBay connection',text:messages[result||'']||'Please reconnect eBay.',error:result!=='connected'});window.history.replaceState(null,'',window.location.pathname);return;}if(params.get('plaid')){setTab('payouts');window.history.replaceState(null,'',window.location.pathname);return;}const status=params.get('tiktok');if(!status)return;setTab('connections');const msgs:Record<string,string>={connected:'TikTok authorization saved successfully.','authorization-session-missing':'Authorization session expired. Reauthorize from the dashboard.','authorization-state-mismatch':'Security verification failed. Please try again.','seller-account-mismatch':'Seller account does not match the existing connection.','token-exchange-failed':'TikTok token exchange failed.','storage-failed':'Could not store authorization.'};setTiktokMessage(msgs[status]||'TikTok authorization was not completed.');window.history.replaceState(null,'',window.location.pathname);},[]);
 async function check(){
  const current=accessGuard.current.begin();if(loginPending.current)return;
  if(!supabase){setMessage('Supabase variables are not configured.');setLoading(false);return;}
  try{
   const {data:{user}}=await supabase.auth.getUser();if(!current())return;if(!user){setAuthorized(false);setLoading(false);return;}
   if(accountId.current&&accountId.current!==user.id){window.location.reload();return;}accountId.current=user.id;
   let profile=await supabase.from('profiles').select('user_id').eq('user_id',user.id).maybeSingle();
   if(!current())return;
   if(profile.error)throw Error('Could not load your account. Please try signing in again.');
   if(!profile.data){
    const {data:{session}}=await supabase.auth.getSession();
    const response=await fetch('/api/accounts/register',{method:'POST',headers:{Authorization:`Bearer ${session?.access_token||''}`},cache:'no-store'});
    const result=await response.json();if(!current())return;if(!response.ok)throw Error(result.error||'Could not prepare your dashboard.');
    profile=await supabase.from('profiles').select('user_id').eq('user_id',user.id).maybeSingle();
    if(!current())return;
    if(profile.error||!profile.data)throw Error('Your dashboard is not ready. Please try again.');
    if(result.created){setNewAccount(true);setTab('settings');}
   }
   if(!current())return;setAccountEmail(user.email||'');setMessage('');setAuthorized(Boolean(profile.data));
  }catch(e){if(current()){setAuthorized(false);setMessage(e instanceof Error?e.message:'Could not load your account.');}}finally{if(current())setLoading(false);}
 }
 useEffect(()=>{check();if(!supabase)return;const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{accessGuard.current.invalidate();if(loginPending.current&&event!=='SIGNED_OUT')return;if(accountId.current&&session?.user.id&&session.user.id!==accountId.current){setAuthorized(false);window.location.reload();return;}if(event==='SIGNED_OUT'){setAuthorized(false);window.location.reload();return;}setTimeout(check,0)});return()=>{accessGuard.current.invalidate();subscription.unsubscribe();}},[]);
 async function logout(){accessGuard.current.invalidate();setAuthorized(false);await supabase?.auth.signOut({scope:'local'});}
 if(loading)return <main className="loginScreen"><div className="loadingPulse">Loading your workspace…</div></main>;
 if(!authorized)return <AccountLogin accessMessage={message} onSignInStart={()=>{loginPending.current=true;accessGuard.current.invalidate();}} onSignInEnd={success=>{loginPending.current=false;if(success)void check();}}/>;
 return <div className={`appShell soulRefresh page-${tab}`}><aside className="sidebar"><div className="brand"><img className="brandWordmark" src="/soul-wordmark-transparent.png" alt="Soul"/><span className="brandSubline">ANALYTICS</span></div><nav className="sideNav platformSideNav" aria-label="Workspace navigation"><SidebarGroups groups={navGroups} active={tab} onSelect={setTab} icon={id=><NavIcon id={id}/>} groupIcon={title=>title==='TIKTOK SHOP'?<PlatformIcon platform="tiktok" size={17}/>:title==='WHATNOT'?<PlatformIcon platform="whatnot" size={17}/>:title==='WALMART'?<PlatformIcon platform="walmart" size={17}/>:title==='AMAZON'?<PlatformIcon platform="amazon" size={17}/>:title==='EBAY'?<PlatformIcon platform="ebay" size={17}/>:<NavIcon id="settings"/>}/></nav><div className="sidebarFoot"><button type="button" className="themeToggle themeToggleCompact" onClick={()=>setTheme(t=>t==='dark'?'light':'dark')} aria-label={theme==='dark'?'Turn on light mode':'Turn on dark mode'} title={theme==='dark'?'Switch to light mode':'Switch to dark mode'} aria-pressed={theme==='light'}><span aria-hidden="true" className="themeToggleIcon">{theme==='dark'?'☾':'☀'}</span><span aria-hidden="true" className="themeToggleTrack"><span className="themeToggleThumb"/></span></button><div className="connectionChip"><span className={`statusDot ${tiktokConnected?'online':''}`}/>{tiktokConnected?'TikTok Shop connected':'TikTok not connected'}</div><p className="accountIdentity">Signed in as<br/><span>{accountEmail}</span></p><button className="signout" onClick={logout}>↪ &nbsp; Sign out</button></div></aside>
 <div className="mainColumn"><header className="masthead"><div className="mobileBrand"><img src="/soul-iridescent-logo.jpg" alt="Soul logo"/> <span>SOUL ANALYTICS</span></div><div className="breadcrumb">Workspace <span>/</span> {nav.find(n=>n.id===tab)?.label}</div><div className="mastActions"><div className="mobileAccount"><MobileAccountMenu onNavigate={setTab} email={accountEmail} theme={theme} onTheme={()=>setTheme(t=>t==='dark'?'light':'dark')} onSignOut={()=>void logout()}/></div><span className="liveMark"><i/> {tab.startsWith('amazon')?'AMAZON DATA':tab==='combined'?'ALL CHANNELS':tab==='connections'?'CONNECTIONS':tab==='settings'?'SETTINGS':['ebay','ebay-calculator'].includes(tab)?'EBAY DATA':tab==='webhooks'?'WEBHOOKS':tab==='whatnot'?'WHATNOT DATA':['walmart-payouts','walmart-repricing','walmart','walmart-refunds','inventory','wfs','wfs-shipments','wfs-calculator'].includes(tab)?'WALMART DATA':'TIKTOK DATA'}</span><div className="avatar"><img src="/soul-iridescent-logo.jpg" alt="Soul"/></div></div></header><div className="mobileNav"><MobilePlatformNav groups={navGroups} active={tab} onSelect={id=>{setTab(id);window.scrollTo({top:0,behavior:'instant'});}} icon={title=>title==='WORKSPACE'?<NavIcon id="combined"/>:<PlatformIcon platform={title==='TIKTOK SHOP'?'tiktok':title==='WHATNOT'?'whatnot':title==='WALMART'?'walmart':'ebay'} size={23}/>}/></div><div className="content">
 <div className="pageHeading"><div><h1>{tab==='product-costs'?'Product Costs':tab==='amazon'?'Amazon Overview':tab==='amazon-orders'?'Amazon Orders & Profit':tab==='amazon-inventory'?'Amazon Inventory & COGS':tab==='amazon-setup'?'Amazon Setup':tab==='walmart-payouts'?'Walmart Payouts':tab==='walmart-repricing'?'WFS Repricing':tab==='connections'?'Connections':tab==='settings'?'Automatic updates':tab==='tiktok-calculator'?'TikTok Profit Calculator':tab==='ebay-calculator'?'eBay Fee Calculator':tab==='ebay'?'eBay Overview':tab==='combined'?'Combined Analytics':tab==='whatnot'?'Whatnot Overview':tab==='walmart'?'Walmart Overview':tab==='walmart-refunds'?'Walmart Refunds & Returns':tab==='inventory'?'Walmart Inventory':tab==='wfs-calculator'?'WFS Calculator':tab==='wfs-shipments'?'WFS Shipments':tab==='wfs'?'WFS Stock':tab==='overview'?'TikTok Shop Overview':tab==='orders'?'Order activity':tab==='products'?'Products & COGS':tab==='finance'?'Profit & Expenses':tab==='payouts'?'TikTok Shop Payouts':tab==='webhooks'?'Webhooks':'Settings'}</h1>{!['combined','overview','walmart','whatnot','ebay','amazon','amazon-orders','amazon-inventory','amazon-setup'].includes(tab)&&<p className="muted">{tab==='walmart-payouts'?'Reported balance and settlement transactions.':tab==='walmart-repricing'?'Cost-based price controls and optional bounded automation.':tab==='connections'?'Link your seller accounts to your private dashboard.':tab==='settings'?'Manage background order imports and update schedules.':tab==='tiktok-calculator'?'Plan Shop, LIVE and auction profit with published fee rules and your costs.':tab==='ebay-calculator'?'Estimate selling fees, postage and profit before you list.':tab==='ebay'?'Your sales, posted eBay charges and product costs.':tab==='combined'?'One workspace for every sales channel.':tab==='whatnot'?'Your Whatnot reporting workspace.':tab==='inventory'?'Your stock, purchases and WFS transfers.':tab==='wfs-calculator'?'Plan fulfillment, warehouse shipping and profit per unit.':tab==='wfs-shipments'?'Track warehouse arrivals and receiving updates.':tab==='wfs'?'In-stock WFS products, listing prices and stock health.':tab==='walmart'?'Walmart sales, actual charges and product performance.':tab==='walmart-refunds'?'Review confirmed refunds and recoverable inventory costs.':tab==='overview'?'Your TikTok Shop performance, all in one place.':tab==='orders'?'Explore imported order activity and order statuses.':tab==='products'?'Manage product costs and see your top sellers.':tab==='finance'?'A transparent breakdown of estimated profit, costs, and missing data.':tab==='payouts'?'Payout estimates and imported TikTok settlement records for the selected dates.':tab==='webhooks'?'Your sale alerts, payout updates and daily sales summaries.':'Manage your TikTok Shop connection and data imports.'}</p>}</div><div className="headingRight">{tab==='overview'&&<button className="sharePnlBtn" onClick={()=>{setShareOpen(true);try{const sound=new Audio('/sounds/share-pnl-camera-flash.mp3');sound.volume=0.5;void sound.play().catch(()=>{});}catch{}}} disabled={!analytics||analyticsBusy}>↗ &nbsp; Share PNL</button>}{tab!=='walmart-repricing'&&tab!=='whatnot'&&tab!=='inventory'&&tab!=='wfs'&&tab!=='wfs-shipments'&&tab!=='wfs-calculator'&&tab!=='ebay-calculator'&&tab!=='tiktok-calculator'&&tab!=='product-costs'&&!tab.startsWith('amazon')&&<button className="outlineBtn" onClick={()=>tab==='combined'?(window.dispatchEvent(new Event('soul:combined-refresh')),loadAnalytics(period)):tab==='connections'?(void tiktokStatus(),window.dispatchEvent(new Event('soul:connections-refresh'))):tab==='ebay'?window.dispatchEvent(new Event('soul:ebay-refresh')):tab==='webhooks'?window.dispatchEvent(new Event('soul:webhooks-refresh')):['walmart','walmart-refunds'].includes(tab)?window.dispatchEvent(new Event('soul:walmart-refresh')):loadAnalytics(period)} disabled={['walmart','walmart-refunds','webhooks','ebay','connections'].includes(tab)?false:analyticsBusy}>{analyticsBusy?'Refreshing…':'↻  Refresh data'}</button>}</div></div>
 {(tab==='combined'||tab==='overview'||tab==='orders'||tab==='finance'||tab==='payouts')&&<div className="filters"><div className="filterLabel">REPORTING PERIOD</div><div className="segment">{(['day','week','month','ytd','custom'] as Period[]).map(p=><button key={p} className={period===p?'selected':''} onClick={()=>{setRangeError('');if(p==='custom'&&!appliedRange)setAnalytics(null);setPeriod(p)}}>{periodNames[p]}</button>)}</div><div className="dateRange">{analytics?`${analytics.start} — ${analytics.end}`:'Loading dates…'}</div>{period==='custom'&&<div className="customRangePanel" style={{display:'flex',alignItems:'end',gap:12,flexWrap:'wrap',padding:'12px 0'}}><label style={{display:'flex',flexDirection:'column',gap:5,fontSize:12}}>From <input style={{colorScheme:'dark',background:'#252832',color:'#fff',border:'1px solid #47465c',borderRadius:8,padding:9}} aria-label="Start date" type="date" value={customStart} max={customEnd||undefined} onChange={e=>setCustomStart(e.target.value)}/></label><label style={{display:'flex',flexDirection:'column',gap:5,fontSize:12}}>To <input style={{colorScheme:'dark',background:'#252832',color:'#fff',border:'1px solid #47465c',borderRadius:8,padding:9}} aria-label="End date" type="date" value={customEnd} min={customStart||undefined} onChange={e=>setCustomEnd(e.target.value)}/></label><button className="outlineBtn" disabled={analyticsBusy} onClick={()=>{if(!customStart||!customEnd){setRangeError('Choose both dates.');return}if(customStart>customEnd){setRangeError('Start date must be on or before end date.');return}if(customEnd>new Date().toLocaleDateString('en-CA',{timeZone:'America/New_York'})){setRangeError('End date cannot be in the future.');return}setRangeError('');setAppliedRange({start:customStart,end:customEnd})}}>Apply dates</button><span className="muted" style={{flexBasis:'100%',fontSize:11}}>Uses imported records only; older data requires historical order sync.</span>{rangeError&&<div style={{color:'#ffb6bb',fontSize:12,flexBasis:'100%'}} role="alert">{rangeError}</div>}</div>}</div>}
 {analyticsError&&<div className="alertBox">{analyticsError}</div>}
 {tab==='overview'&&<><TikTokFeeSync/><OverviewSummary pairedMetric={0} title="TikTok Shop" label="Product sales" value={analytics?money(analytics.total):'—'} metrics={[{label:'Estimated profit',value:analytics?.profitEstimate?.profit!=null?money(analytics.profitEstimate.profit):'—',note:analytics?.profitEstimate?.partial?'Partial · statements or costs missing':'After recorded charges & costs'},{label:'Orders',value:analytics?.paidOrders.toLocaleString()??'—'},{label:'Margin on priced sales',value:ratioPercent(profitRatios(analytics?.profitEstimate?.profit,analytics?.profitEstimate?.pricedSales,analytics?.profitEstimate?.cogs).margin)},{label:'ROI on priced COGS',value:ratioPercent(profitRatios(analytics?.profitEstimate?.profit,analytics?.profitEstimate?.pricedSales,analytics?.profitEstimate?.cogs).roi)}]} note="Product subtotals · excludes unpaid and canceled orders"/>{(analytics?.profitEstimate?.unpricedSkuCount||analytics?.profitEstimate?.partial)&&<details className="estimateDetails"><summary>About this profit estimate · some costs may be missing</summary><p>Profit uses actual posted order settlements and saved/FIFO product costs. Orders without complete statements or costs are excluded. Missing COGS, shipping, refunds, and other charges may affect the final amount. Review Products & COGS for cost coverage.</p></details>}{analytics?.limited&&<div className="alertBox">Record cap reached. Some figures may be incomplete.</div>}</>}
 {tab==='orders'&&<><div className="metricGrid"><div className="metricCard"><div className="metricIcon blue">▤</div><div className="metricLabel">Imported orders</div><div className="metricValue">{analytics?.importedOrders.toLocaleString()??'—'}</div><div className="metricNote">All imported statuses in selected period</div></div><div className="metricCard"><div className="metricIcon amber">⊘</div><div className="metricLabel">Canceled orders</div><div className="metricValue">{analytics?.orderInsights?.cancelledCount.toLocaleString()??'—'}</div><div className="metricNote">Canceled product subtotals: {analytics?.orderInsights?money(analytics.orderInsights.cancelledSubtotal):'—'} · not refund payments</div></div><div className="metricCard"><div className="metricIcon rose">↩</div><div className="metricLabel">Refunded orders</div><div className="metricValue">{analytics?.orderInsights?.refundedStatusCount.toLocaleString()??'—'}</div><div className="metricNote">Status-based count only · refund dollars unavailable</div></div><div className="metricCard"><div className="metricIcon mint">↗</div><div className="metricLabel">Net seller shipping cost</div><div className="metricValue">{analytics?.orderInsights?.shippingTotal!=null?money(analytics.orderInsights.shippingTotal):'—'}</div><div className="metricNote">Net settlement shipping · covered orders only</div></div></div><section className="surface" style={{padding:'18px 25px'}}><div className="surfaceHeader" style={{marginBottom:0}}><div><div className="eyebrow">SHIPPING & RETURNS</div><h2>Order cost details</h2><p className="muted">Average net shipping cost per covered settled order: <strong>{analytics?.orderInsights?.shippingAverage!=null?money(analytics.orderInsights.shippingAverage):'Unavailable'}</strong> · {analytics?.orderInsights?.shippingOrderCount??0} orders with shipping data. {analytics?.orderInsights?.shippingIncomplete?'Not all imported orders have settled shipping figures.':''}</p></div><button className="miniLink" onClick={()=>setTab('products')}>Product fees & COGS ↗</button></div><p className="muted" style={{fontSize:12,marginBottom:0}}>Refund dollar totals need a separate returns/adjustments import. Canceled subtotals are not money refunded. These shipping values are the net settled seller shipping component, not the buyer checkout charge. External shipping label expenses are not included.</p></section>{analytics?.limited&&<div className="alertBox">Record cap reached. Some figures may be incomplete.</div>}</>}
 {tab==='combined'&&<CombinedAnalytics analytics={analytics} tiktokConnected={tiktokConnected} onNavigate={setTab}/>}
 {tab==='whatnot'&&<WhatnotDashboard/>}
 {tab==='walmart-payouts'&&<WalmartPayouts/>}
 {tab.startsWith('amazon')&&<AmazonDashboard view={tab==='amazon-orders'?'orders':tab==='amazon-inventory'?'inventory':tab==='amazon-setup'?'setup':'overview'}/>}
 {(tab==='walmart'||tab==='walmart-refunds')&&<WalmartDashboard view={tab==='walmart-refunds'?'refunds':'overview'}/>}
 {tab==='walmart-repricing'&&<WalmartRepricing/>}
 {tab==='inventory'&&<WalmartInventory onNavigate={setTab}/>}
 {tab==='wfs'&&<WalmartWfsPage/>}
 {tab==='wfs-shipments'&&<WfsShipments/>}
 {tab==='wfs-calculator'&&<WalmartWfsCalculator/>}
 {tab==='ebay-calculator'&&<EbayFeeCalculator/>}
 {tab==='tiktok-calculator'&&<TikTokProfitCalculator/>}
 {tab==='overview'&&<><div className="dashboardGrid" style={{gridTemplateColumns:'minmax(0,1fr)'}}><section className="surface chartCard"><div className="surfaceHeader"><div><div className="eyebrow">SALES PERFORMANCE</div><h2>Sales over time</h2><p className="muted">Product subtotals from your imported TikTok orders</p></div><div className="chartTotal">{analytics?money(analytics.total):'—'}<small>{periodNames[period]}</small></div></div><SalesChart bins={analytics?.bins||[]} period={period}/></section><section className="surface sellersCard"><div className="surfaceHeader"><div><div className="eyebrow">BEST PERFORMERS</div><h2>Top sellers</h2><p className="muted">Ranked by units sold</p></div><button className="miniLink" onClick={()=>setTab('products')}>All products ↗</button></div><div className="sellerList">{analytics?.topSellers?.length?analytics.topSellers.map((p,i)=><div className="seller" key={p.skuId}><span className="rank">{String(i+1).padStart(2,'0')}</span>{p.image?<img src={p.image} alt="" referrerPolicy="no-referrer"/>:<div className="sellerFallback">◈</div>}<div className="sellerInfo"><b title={p.name}>{p.name}</b><small>{p.quantity} sold · Avg {p.quantity>0?money(p.sales/p.quantity):'—'}</small></div><strong>{money(p.sales)}</strong></div>):<div className="empty">Top sellers will appear after an order sync with product lines.</div>}</div></section></div><details className="overviewNotes"><summary>Livestream performance</summary><TikTokLiveEfficiency/></details><div className="overviewSync"><span className="muted">Import your latest TikTok orders</span><button className="outlineBtn" onClick={syncOrders} disabled={syncBusy||!tiktokConnected}>{syncBusy?'Syncing…':'Sync last 30 days'}</button></div>{syncMessage&&<div className="alertBox">{syncMessage}</div>}</>}
 {tab==='overview'&&shareOpen&&<StreamSummaryCard data={analytics} loading={analyticsBusy} onClose={()=>setShareOpen(false)}/>}
 {tab==='orders'&&<section className="surface"><div className="surfaceHeader"><div><div className="eyebrow">ORDER HISTORY</div><h2>Recent orders</h2><p className="muted">Latest orders in the selected period</p></div><button className="outlineBtn" onClick={syncOrders} disabled={syncBusy||!tiktokConnected}>{syncBusy?'Syncing…':'Sync orders'}</button></div>{syncMessage&&<p className="msg">{syncMessage}</p>}<div className="tableScroll"><table className="modernTable"><thead><tr><th>Order ID</th><th>Date</th><th>Status</th><th className="number">Product subtotal</th><th className="number">Net seller shipping</th></tr></thead><tbody>{analytics?.recent.map(o=><tr key={o.id}><td className="mono">{o.id}</td><td>{o.date?new Date(o.date).toLocaleString('en-US',{dateStyle:'medium',timeStyle:'short'}):'—'}</td><td><span className="statusPill">{o.status.replaceAll('_',' ')}</span></td><td className="number">{o.currency==='USD'&&o.subtotal!=null?money(Number(o.subtotal)):'—'}</td><td className="number">{o.shippingCost!=null?money(o.shippingCost):'—'}</td></tr>)}</tbody></table>{!analytics?.recent.length&&<div className="empty">No orders found for this period.</div>}</div><div className="underTable">Showing up to 14 recent orders · Shipping is a net seller charge from TikTok settled finance records, when available</div></section>}
 {tab==='payouts'&&<>
  <div className="metricGrid" style={{marginBottom:16}}>
   <div className="metricCard"><div className="metricLabel">TikTok expected payout</div><div className="metricValue">{officialPayouts?.unsettledAmount!=null?money(officialPayouts.unsettledAmount):'—'}</div><div className="metricNote">TikTok's imported unsettled estimates · not a bank deposit</div></div>
   <div className="metricCard"><div className="metricLabel">Imported settled amount</div><div className="metricValue">{analytics?.payoutEstimate?.settledOrderAmount!=null?money(analytics.payoutEstimate.settledOrderAmount):'—'}</div><div className="metricNote">Finalized order settlements in selected period</div></div>
   <div className="metricCard"><div className="metricLabel">Paid by TikTok</div><div className="metricValue">{officialPayouts?.paidTotal!=null?money(officialPayouts.paidTotal):'—'}</div><div className="metricNote">Reported transferred · not bank-verified</div></div>
   <div className="metricCard"><div className="metricLabel">Potential Chase deposits</div><div className="metricValue">{bankPayouts?.connected?money(bankPayouts.candidateTotal??0):'—'}</div><div className="metricNote">Bank description matches · not yet reconciled</div></div>
  </div>
  <div className="surface" style={{padding:'16px 20px',marginBottom:16,display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}>
   <div><strong style={{fontSize:14}}>Payout tracking</strong><div className="muted" style={{fontSize:12,marginTop:4}}>{analytics?.payoutEstimate?`${analytics.payoutEstimate.unsettledOrderCount} orders without imported final settlements · ${analytics.payoutEstimate.missingShippingOrders} missing shipping data`:'Loading settlement coverage…'}</div></div>
   <span className="muted" style={{fontSize:12}}>Estimates, settlements, transfers and bank deposits are separate stages.</span>
  </div>
  <details className="surface" style={{padding:'16px 20px',marginBottom:14}}>
   <summary style={{cursor:'pointer',fontWeight:700,fontSize:15}}>TikTok finance details <span className="muted" style={{fontWeight:400,fontSize:12}}>· sync, payment records &amp; adjustments</span></summary>
   {analytics&&<TikTokOfficialPayouts start={analytics.start} end={analytics.end} onSummary={handleOfficialSummary} compact/>}
  </details>
  <details className="surface" style={{padding:'16px 20px',marginBottom:14}}>
   <summary style={{cursor:'pointer',fontWeight:700,fontSize:15}}>Chase bank connection <span className="muted" style={{fontWeight:400,fontSize:12}}>· deposits &amp; matching</span></summary>
   <PlaidBank onSummary={handleBankSummary} compact/>
  </details>
  <details className="surface" style={{padding:'16px 20px',marginBottom:14}}>
   <summary style={{cursor:'pointer',fontWeight:700,fontSize:15}}>Fee model &amp; settlement coverage <span className="muted" style={{fontWeight:400,fontSize:12}}>· optional diagnostics</span></summary>
   <div style={{display:'grid',gap:11,marginTop:18,maxWidth:700}}>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Counted product sales</span><strong>{analytics?money(analytics.total):'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Recorded TikTok fees & tax</span><strong>{analytics?.payoutEstimate?.assumedFee!=null?money(-analytics.payoutEstimate.assumedFee):'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Recorded net shipping</span><strong>{analytics?.payoutEstimate?`−${money(analytics.payoutEstimate.recordedShipping)}`:'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><strong>Modeled payout (not TikTok's estimate)</strong><strong>{analytics?.payoutEstimate?.expected!=null?money(analytics.payoutEstimate.expected):'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Other settled adjustments</span><strong>{analytics?.profitEstimate?money(analytics.profitEstimate.adjustments||0):'—'}</strong></div>
    <div style={{height:1,background:'#39404d'}}/>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Counted orders</span><strong>{analytics?.paidOrders??'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Orders with final settlement data</span><strong>{analytics?.payoutEstimate?.settledOrderCount??'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Orders missing settled finance</span><strong>{analytics?.payoutEstimate?.unsettledOrderCount??'—'}</strong></div>
     <p className="muted" style={{fontSize:12}}>These figures use imported order statements only; missing statements remain unknown. TikTok may combine many orders into one bank payment.</p>
   </div>
  </details>
  {analytics?.limited&&<div className="alertBox">Reporting record limit reached; amounts may be incomplete.</div>}
 </>}
 {tab==='products'&&<ProductFinance/>}
 {tab==='finance'&&<>
   <TikTokFeeSync/>
   <div className="metricGrid">
    <div className="metricCard"><div className="metricIcon blue">↗</div><div className="metricLabel">All counted product sales</div><div className="metricValue">{analytics?money(analytics.total):'—'}</div><div className="metricNote">All counted orders in selected dates · not GMV</div></div>
    <div className="metricCard"><div className="metricIcon rose">◈</div><div className="metricLabel">Settled sales with assigned COGS</div><div className="metricValue">{analytics?.profitEstimate?money(analytics.profitEstimate.pricedSales):'—'}</div><div className="metricNote">Only this subset is included in profit below</div></div>
    <div className="metricCard"><div className="metricIcon mint">$</div><div className="metricLabel">Profit after recorded charges & COGS</div><div className="metricValue">{analytics?.profitEstimate?.profit!=null?money(analytics.profitEstimate.profit):'—'}</div><div className="metricNote">{analytics?.profitEstimate?.partial?'Partial · statements or costs missing':'Based on imported, fully priced items'}</div></div>
    <div className="metricCard"><div className="metricIcon blue">%</div><div className="metricLabel">Estimated margin on priced sales</div><div className="metricValue">{analytics?.profitEstimate?.profit!=null&&analytics.profitEstimate.pricedSales>0?`${(analytics.profitEstimate.profit/analytics.profitEstimate.pricedSales*100).toFixed(1)}%`:'—'}</div><div className="metricNote">Profit divided by sales with assigned COGS</div></div>
   </div>
   <section className="surface" style={{padding:'24px'}}>
    <div className="surfaceHeader"><div><div className="eyebrow">PROFIT AND COSTS</div><h2>Recorded profit breakdown</h2><p className="muted">All amounts below cover settled order lines with known costs. Reported fees, shipping and settlement adjustments are included once.</p></div></div>
    <div style={{display:'grid',gap:17,marginTop:25}}>
     <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'baseline'}}><span>Product sales · settled & costed</span><strong>{analytics?.profitEstimate?money(analytics.profitEstimate.pricedSales):'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'baseline'}}><span className="muted">Recorded TikTok fees & tax · covered orders</span><strong>{analytics?.profitEstimate?money(-analytics.profitEstimate.fees):'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'baseline'}}><span className="muted">Product COGS · saved costs / FIFO batches</span><strong>{analytics?.profitEstimate?money(-analytics.profitEstimate.cogs):'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'baseline'}}><span className="muted">Recorded net seller shipping</span><strong>{analytics?.profitEstimate?money(-analytics.profitEstimate.shipping):'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Other settled adjustments</span><strong>{analytics?.profitEstimate?money(analytics.profitEstimate.adjustments||0):'—'}</strong></div>
    <div style={{height:1,background:'rgba(196,200,215,.2)'}}/>
     <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'baseline'}}><b>Profit after recorded charges & COGS</b><strong style={{fontSize:25,color:'#b9c8ff'}}>{analytics?.profitEstimate?.profit!=null?money(analytics.profitEstimate.profit):'—'}</strong></div>
    </div>
    <p className="muted" style={{fontSize:12,marginTop:24,marginBottom:0}}>This is not accounting net profit or TikTok's confirmed payout. Posted refunds, affiliate charges and adjustments are reflected in net settlements. External expenses and later adjustments can change profit. Orders without complete statements or product costs are excluded.</p>
   </section>
   <section className="surface" style={{padding:'24px'}}>
    <div className="surfaceHeader"><div><div className="eyebrow">DATA QUALITY</div><h2>What's included?</h2><p className="muted">Missing costs can make profit look higher or exclude sales entirely.</p></div></div>
    <div style={{display:'grid',gap:15,marginTop:22}}>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">SKUs missing usable cost data</span><strong>{analytics?.profitEstimate?.unpricedSkuCount??'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Fully priced orders with recorded shipping</span><strong>{analytics?.profitEstimate?.shippingCoveredOrders??'—'}</strong></div>
     <div style={{display:'flex',justifyContent:'space-between',gap:12}}><span className="muted">Orders awaiting complete statements</span><strong>{analytics?.profitEstimate?.pendingFinanceOrders??'—'}</strong></div>
    </div>
    {analytics?.profitEstimate?.partial&&<div className="alertBox" style={{marginTop:20}}>Partial estimate: enter missing product costs in Products &amp; COGS and import available settlements to improve shipping coverage.</div>}
    {analytics?.limited&&<div className="alertBox" style={{marginTop:12}}>Record cap reached: this period may contain additional orders not included in the report.</div>}
   </section>
   <section className="surface" style={{padding:'22px 24px',display:'flex',alignItems:'center',justifyContent:'space-between',gap:15,flexWrap:'wrap'}}><div><div className="eyebrow">PRODUCT MANAGEMENT</div><h2 style={{margin:'6px 0'}}>Need to change a product cost?</h2><p className="muted" style={{margin:0}}>Edit SKU COGS, purchase batches, and individual orders in Products &amp; COGS.</p></div><button className="outlineBtn" onClick={()=>setTab('products')}>Open Products &amp; COGS →</button></section>
  </>}
 {tab==='settings'&&newAccount&&<section className="surface settingsPanel"><div className="eyebrow">WELCOME TO SOUL</div><h2>Your dashboard is ready</h2><p className="muted">Open Connections to link your seller accounts. Then enable automatic updates to import your orders. Your dashboard shows only your own account data.</p><div className="settingsActions"><button className="primaryBtn" onClick={()=>setTab('connections')}>Open Connections</button><button className="outlineBtn" onClick={()=>setNewAccount(false)}>Got it</button></div></section>}
 {tab==='settings'&&<section className="surface settingsPanel"><h2>Discord notifications</h2><p className="muted">Manage sale alerts, payout notifications and daily summaries in Webhooks.</p><button className="outlineBtn" onClick={()=>setTab('webhooks')}>Open Webhooks ↗</button></section>}
 {tab==='connections'&&<><section className="surface settingsPanel"><div className="eyebrow">YOUR CONNECTED SERVICES</div><h2>Choose a marketplace</h2><p className="muted">Connect each seller account here. Your saved credentials and imported records are private to you.</p><div className="settingsActions">{[['Amazon','amazon'],['eBay','ebay'],['Walmart','walmart'],['TikTok Shop','tiktok'],['Whatnot','whatnot']].map(([label,id])=><a className="outlineBtn connectionJump" key={id} href={'#connect-'+id}>{label}</a>)}</div></section><section id="connect-amazon" className="surface settingsPanel"><h2>Amazon</h2><p className="muted">The tracker is ready for Amazon data. API authorization will be added next.</p><button className="outlineBtn" onClick={()=>setTab('amazon-setup')}>Open Amazon setup</button></section><div id="connect-ebay"><EbayConnection/></div><div id="connect-walmart"><WalmartConnection/></div></>}

 {tab==='settings'&&<section className="surface settingsPanel"><h2>Seller connections</h2><p className="muted">Manage eBay, Walmart, TikTok Shop and Whatnot in Connections.</p><button className="outlineBtn" onClick={()=>setTab('connections')}>Open Connections ↗</button></section>}
 {tab==='product-costs'&&<ProductCostManager/>}
 {tab==='ebay'&&<EbayDashboard/>}
 <AuthNotice notice={ebayNotice}/>
 {tab==='webhooks'&&<WebhookCenter/>}
 {tab==='settings'&&<AutomationStatus/>}
 {tab==='settings'&&<AutomaticOrderSync/>}
 {tab==='connections'&&<section id="connect-tiktok" className="surface settingsPanel"><div className="surfaceHeader"><div><div className="eyebrow">CONNECTED SERVICES</div><h2>TikTok Shop</h2><p className="muted">Secure OAuth connection for your seller account</p></div><span className={`connectBadge ${tiktokConnected?'connected':''}`}>{tiktokConnected?'● Authorized':'Not authorized'}</span></div><div className="settingsActions"><button className="primaryBtn" onClick={connectTiktok} disabled={tiktokBusy}>{tiktokBusy?'Opening TikTok…':tiktokConnected?'Reauthorize TikTok Shop':'Connect TikTok Shop'}</button><button className="outlineBtn" onClick={syncOrders} disabled={syncBusy||!tiktokConnected}>{syncBusy?'Syncing…':'Sync last 30 days of orders'}</button></div>{tiktokMessage&&<div className="alertBox">{tiktokMessage}</div>}{syncMessage&&<div className="alertBox">{syncMessage}</div>}<div className="settingsMeta"><div><span>Authorization</span><strong>{tiktokConnected?'Connected':'Not connected'}</strong></div><div><span>Latest imported order sync</span><strong>{analytics?.lastSync?new Date(analytics.lastSync).toLocaleString():'Not available'}</strong></div><div><span>Automatic background sync</span><strong>Manage in Settings → Automatic updates</strong></div></div><ConnectionCheck platform="tiktok" disabled={!tiktokConnected}/></section>}
 {tab==='connections'&&<div id="connect-whatnot"><WhatnotConnection/></div>}
 <footer className="workspaceFooter"><details><summary>About these figures</summary><p>{tab==='connections'?'Connections belong to your signed-in account. Credentials are encrypted.':tab==='ebay'?'eBay uses imported financial posting dates, actual net charges and entered costs. Later adjustments and outside expenses can change profit.':['overview','orders','products','finance','payouts'].includes(tab)?'TikTok product subtotals are not GMV or payouts. Dashboard profit uses imported order settlements after recorded charges, minus saved or FIFO product costs. Missing costs can make estimates partial.':'Figures reflect imported records and entered costs. Review each channel’s calculation details for coverage, fee estimates and missing costs. Payouts are not additional sales.'}</p></details></footer>
 </div></div></div>;
}
