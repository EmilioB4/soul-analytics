'use client';
import {useEffect,useState} from 'react';
import {walmartProductLabel} from '../lib/walmart-product-label';
import {supabase} from './supabase';
import styles from './WalmartRepricing.module.css';
type Data={setupRequired:boolean;configured:boolean;hasSaleWebhook:boolean;webhookDisplay?:string;settings?:{enabled:boolean;useSaleWebhook:boolean};history:{history_id:number;sku:string;state:string;last_error:string|null;payload:{name:string;previousPrice:number;newPrice:number}}[]};
export default function WalmartRepricingAlerts(){
 const [data,setData]=useState<Data|null>(null),[enabled,setEnabled]=useState(false),[reuse,setReuse]=useState(true),[webhook,setWebhook]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function request(body?:unknown){const session=await supabase?.auth.getSession();const token=session?.data.session?.access_token;if(!token)throw Error('Sign in again.');const response=await fetch('/api/walmart/repricing/alerts',{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const result=await response.json();if(!response.ok)throw Error(result.error||'Could not load price alerts.');return result;}
 async function load(){const result:Data=await request();setData(result);setEnabled(result.settings?.enabled||false);setReuse(result.hasSaleWebhook&&(result.settings?.useSaleWebhook??true));}
 useEffect(()=>{void load().catch(e=>setError(e.message));},[]);
 return <details className={styles.card}><summary>Discord price-change alerts {data?.settings?.enabled?'· On':'· Off'}</summary>
 <p className={styles.note}>Get a SOUL alert with the product photo, short name and old → new price after Walmart confirms a SOUL price change. Suggestions, sandbox tests and failed requests never send an alert.</p>
 {error&&<p role="alert" className={styles.note}>{error}</p>}{notice&&<p role="status" className={styles.note}>{notice}</p>}
 {data?.setupRequired?<p className={styles.note}>One-time setup: run the <a href="https://github.com/EmilioB4/soul-analytics/blob/main/supabase/walmart_repricing_alerts.sql" target="_blank" rel="noreferrer">price-alert SQL ↗</a> after the repricing SQL. Then <button type="button" className="outlineBtn" onClick={()=>void load().catch(e=>setError(e.message))}>Refresh alerts</button></p>:<>
 <label className={styles.confirm}><input type="checkbox" disabled={!data} checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Notify me when SOUL changes a live Walmart price</label>
 {data?.hasSaleWebhook&&<label className={styles.confirm}><input type="checkbox" checked={reuse} onChange={e=>setReuse(e.target.checked)}/>Use my Walmart sale-alert webhook</label>}
 {!reuse&&<label className={styles.watch}>Discord webhook URL<input type="password" autoComplete="off" aria-label="Price alert webhook URL" placeholder={data?.configured?'Saved webhook · leave blank to keep':'https://discord.com/api/webhooks/…'} value={webhook} onChange={e=>setWebhook(e.target.value)}/></label>}
 {data?.configured&&<p className={styles.note}>{data.webhookDisplay}</p>}
 <button type="button" className="outlineBtn" disabled={busy||!data} onClick={async()=>{setBusy(true);setError('');try{const result=await request({enabled,useSaleWebhook:reuse,...(webhook.trim()?{webhook:webhook.trim()}:{})});setWebhook('');setNotice(result.message);await load();}catch(e){setError(e instanceof Error?e.message:'Could not save alerts.');}finally{setBusy(false);}}}>{busy?'Saving…':'Save price alerts'}</button>
 <p className={styles.note}>Uses the repricing background scheduler. Photos appear when a matching product image is available. Changing settings cancels older queued alerts; a delivery already in progress may finish.</p>
 {data?.history.map(event=><div className={styles.history} key={event.history_id}><strong>{walmartProductLabel({name:event.payload.name}).slice(0,90)}</strong><p>${event.payload.previousPrice.toFixed(2)} → ${event.payload.newPrice.toFixed(2)} · {event.state==='sent'?'Delivered':event.state==='pending'?'Queued':event.state==='uncertain'?'Review Discord':event.state}</p>{event.last_error&&<p>{event.last_error}</p>}</div>)}
 </>}
 </details>;
}
