'use client';
import {useState} from 'react';
import {supabase} from './supabase';
export default function TikTokFeeSync(){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[resume,setResume]=useState<string|null>(null);
 async function sync(){setBusy(true);setMessage('Reading actual TikTok charges per order…');let cursor=resume||'',checked=0,imported=0,pending=0;const seen=new Set<string>();
 try{if(!supabase)throw Error('Connection unavailable.');const {data:{session}}=await supabase.auth.getSession();if(!session)throw Error('Sign in again.');
  for(let batch=0;batch<250;batch++){
   const response=await fetch('/api/tiktok/finance/sync',{method:'POST',headers:{Authorization:`Bearer ${session.access_token}`,'Content-Type':'application/json'},body:JSON.stringify({cursor}),cache:'no-store'}),result=await response.json();if(!response.ok)throw Error(result.error||'Order fee sync failed.');
   checked+=result.processed||0;imported+=result.imported||0;pending+=result.notSettled||0;
   setMessage(`Checked ${checked} orders · ${imported} statements refreshed · ${pending} awaiting settlement.`);
   if(!result.nextCursor){setResume(null);return;}
   if(result.nextCursor===cursor||seen.has(result.nextCursor))throw Error('TikTok fee sync stopped because the order cursor repeated.');seen.add(result.nextCursor);cursor=result.nextCursor;setResume(cursor);
  }
  setMessage('Order check paused at the batch limit. Select Resume order fees to continue.');
 }catch(e){setMessage(`${e instanceof Error?e.message:'Fee sync failed.'} Previously saved actual charges remain available.`);}finally{setBusy(false);window.dispatchEvent(new Event('soul:tiktok-finance-refresh'));}}
 return <div style={{margin:'12px 0'}}><button className="outlineBtn" disabled={busy} onClick={()=>void sync()}>{busy?'Reading order fees…':resume?'Resume order fees':'Sync actual order fees'}</button>{message&&<p className="muted" role="status">{message}</p>}</div>;
}
