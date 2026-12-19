'use client';
import {useRef,useState} from 'react';
import WalmartSaleAlerts from './WalmartSaleAlerts';
import WalmartDailySummary from './WalmartDailySummary';
import WalmartRepricingAlerts from './WalmartRepricingAlerts';
import PlatformSaleWebhook from './PlatformSaleWebhook';
import PlatformPayoutDestination from './PlatformPayoutDestination';
import styles from './WebhookCenter.module.css';
const platforms=[{id:'walmart',name:'Walmart',letter:'✳',detail:'Sales, stock & payouts',color:'#ffc45f'},{id:'ebay',name:'eBay',letter:'e',detail:'Sale notifications',color:'#79aaff'},{id:'tiktok',name:'TikTok Shop',letter:'♪',detail:'Sales & payouts',color:'#7de8e8'},{id:'amazon',name:'Amazon',letter:'a',detail:'Sale notifications',color:'#ffbd80'},{id:'whatnot',name:'Whatnot',letter:'w',detail:'Sale notifications',color:'#c5a2fb'}] as const;
type Platform=typeof platforms[number]['id'];
export default function WebhookCenter(){
 const [active,setActive]=useState<Platform>('walmart');const tabs=useRef<(HTMLButtonElement|null)[]>([]),selected=platforms.find(p=>p.id===active)!;
 function move(index:number,key:string){let next=index;if(key==='ArrowRight'||key==='ArrowDown')next=(index+1)%platforms.length;else if(key==='ArrowLeft'||key==='ArrowUp')next=(index+platforms.length-1)%platforms.length;else if(key==='Home')next=0;else if(key==='End')next=platforms.length-1;else return false;setActive(platforms[next].id);tabs.current[next]?.focus();return true;}
 return <div className={styles.center}><p className={styles.intro}>Choose a platform to manage its Discord channel and notifications. <a href="#product-costs">Set product COGS before a sale ↗</a></p><div className={styles.tabs} role="tablist" aria-label="Webhook platforms">{platforms.map((platform,index)=><button key={platform.id} ref={node=>{tabs.current[index]=node;}} id={`webhook-tab-${platform.id}`} type="button" role="tab" aria-label={platform.name} aria-selected={active===platform.id} aria-controls={`webhook-panel-${platform.id}`} tabIndex={active===platform.id?0:-1} className={`${styles.platformTab} ${active===platform.id?styles.active:''}`} onClick={()=>setActive(platform.id)} onKeyDown={event=>{if(move(index,event.key))event.preventDefault();}} style={{'--platform-accent':platform.color} as React.CSSProperties}><span className={styles.platformIcon} aria-hidden="true">{platform.letter}</span><span><strong>{platform.name}</strong><span>{platform.detail}</span></span></button>)}</div>
 <div id={`webhook-panel-${active}`} role="tabpanel" aria-labelledby={`webhook-tab-${active}`} key={active} className={styles.panel} style={{'--platform-accent':selected.color} as React.CSSProperties}>
 {active==='walmart'?<><div className={styles.walmartSales}><WalmartSaleAlerts/></div><PlatformPayoutDestination platform="walmart"/><details className={styles.advanced}><summary>More Walmart notifications</summary><div className={styles.advancedBody}><WalmartDailySummary/><WalmartRepricingAlerts/><a className={styles.shipmentLink} href="#wfs-shipments"><span><strong>WFS shipment alerts</strong><span>Warehouse arrivals, check-in and receiving updates</span></span><span aria-hidden="true">↗</span></a></div></details></>:<><PlatformSaleWebhook platform={active}/>{active==='tiktok'&&<PlatformPayoutDestination platform="tiktok"/>}</>}
 </div></div>;
}
