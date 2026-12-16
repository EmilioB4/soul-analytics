'use client';
import {useEffect,useState} from 'react';
export default function WfsUnitCost({sku,value,onSave}:{sku:string;value:number|null;onSave:(sku:string,value:number)=>Promise<void>}){
 const [draft,setDraft]=useState(value==null?'':String(value)),[saving,setSaving]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{setDraft(value==null?'':String(value));},[value]);
 async function save(){const amount=Number(draft);if(!draft.trim()||!Number.isFinite(amount)||amount<0||amount>1000000||Math.abs(Math.round(amount*100)-amount*100)>0.00001){setMessage('Enter a cost from $0 to $1,000,000 with up to two decimals.');return;}setSaving(true);setMessage('');try{await onSave(sku,amount);setMessage('Saved');}catch(e){setMessage(e instanceof Error?e.message:'Cost could not be saved.');}finally{setSaving(false);}}
 return <div style={{minWidth:160}}><div style={{display:'flex',gap:6}}><input aria-label={`Unit COGS for ${sku}`} type="number" min="0" max="1000000" step="0.01" placeholder="Add cost" value={draft} disabled={saving} onChange={e=>{setDraft(e.target.value);setMessage('');}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void save();}}} style={{width:90}}/><button type="button" className="smallBtn" disabled={saving} onClick={()=>void save()} aria-label={`Save unit COGS for ${sku}`}>{saving?'Saving…':'Save'}</button></div>{message&&<div role="status" className="muted inventorySmall">{message}</div>}</div>;
}
