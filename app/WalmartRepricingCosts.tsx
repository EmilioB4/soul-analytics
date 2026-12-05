'use client';
import {useEffect,useState} from 'react';
import {supabase} from './supabase';
import {measuredWfsCosts,storageReportMeasurements,type CostLookup} from '../lib/walmart-repricing-costs';
import {repricingEconomics,repricingBreakEven,type RepricingCosts} from '../lib/walmart-repricing';
import styles from './WalmartRepricing.module.css';
type CostKey='cogs'|'referralPct'|'referralMin'|'fulfillment'|'storage'|'inbound'|'prep'|'other'|'bufferPct';
const costKeys:CostKey[]=['cogs','referralPct','referralMin','fulfillment','storage','inbound','prep','other','bufferPct'];
const usd=(n:number)=>n.toLocaleString('en-US',{style:'currency',currency:'USD'});
export default function WalmartRepricingCosts({sku,current,values,onFill}:{sku:string;current:number|null;values:Record<CostKey,string>;onFill:(patch:Partial<Record<CostKey,string>>,onlyMissing:boolean)=>void}){
 const [lookup,setLookup]=useState<CostLookup|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0);
 const [price,setPrice]=useState(''),[quantity,setQuantity]=useState('1');
 const [measure,setMeasure]=useState({weight:'',length:'',width:'',height:''}),[months,setMonths]=useState('1'),[age,setAge]=useState('0'),[month,setMonth]=useState(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'numeric'}).format(new Date())),[apparel,setApparel]=useState(false),[hazmat,setHazmat]=useState(false),[applied,setApplied]=useState('');
 const [sources,setSources]=useState<Record<string,{label:string;value:string}>>({});
 useEffect(()=>{const controller=new AbortController();setLoading(true);setError('');
 void(async()=>{try{const session=await supabase?.auth.getSession();const token=session?.data.session?.access_token;if(!token)throw Error('Sign in again to read fee data.');
 const response=await fetch('/api/walmart/repricing/costs?sku='+encodeURIComponent(sku),{headers:{Authorization:'Bearer '+token},cache:'no-store',signal:controller.signal});const result=await response.json();if(!response.ok)throw Error(result.error||'Fee lookup failed.');if(controller.signal.aborted)return;
 setLookup(result);const patch:Partial<Record<CostKey,string>>={},labels:Record<string,{label:string;value:string}>={};
 for(const key of ['fulfillment','storage','inbound','prep'] as const)if(result[key]){patch[key]=String(result[key].value);labels[key]={label:result[key].source+(result[key].asOf?' · '+result[key].asOf:''),value:String(result[key].value)};}
 setSources(labels);onFill(patch,true);
 }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:'Fee lookup failed.');}finally{if(!controller.signal.aborted)setLoading(false);}})();return()=>controller.abort();
 // The owner-scoped lookup fills blank fields only; form edits never re-trigger it.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[sku,refresh]);
 let measurement:ReturnType<typeof measuredWfsCosts>|null=null;
 try{measurement=measuredWfsCosts(Object.fromEntries(Object.entries(measure).map(([k,v])=>[k,v.trim()?Number(v):NaN])) as {weight:number;length:number;width:number;height:number},Number(months),Number(age),Number(month),apparel,hazmat);}catch{}
 const salePrice=price.trim()?Number(price):current,qty=Number(quantity),validQty=Number.isSafeInteger(qty)&&qty>=1&&qty<=100000;
 const missing=costKeys.filter(key=>!values[key]?.trim()||!Number.isFinite(Number(values[key]))||Number(values[key])<0||Number(values[key])>(key==='referralPct'||key==='bufferPct'?100:1000000));
 let economics:ReturnType<typeof repricingEconomics>|null=null;
 const costs=Object.fromEntries(costKeys.map(key=>[key,Number(values[key])])) as RepricingCosts;
 const breakEven=!missing.length?repricingBreakEven(costs):null;
 if(!missing.length&&salePrice!=null&&Number.isFinite(salePrice)&&salePrice>0&&validQty)economics=repricingEconomics(salePrice,costs);
 const labels:Record<string,string>={cogs:'Product cost',referralPct:'Referral rate',referralMin:'Referral minimum',fulfillment:'WFS fulfillment',storage:'Storage allowance',inbound:'Shipping to WFS',prep:'Prep & labeling',other:'Other costs',bufferPct:'Safety cushion'};
 const fees=economics?.fees,total=fees?Math.round(Object.entries(fees).filter(([key])=>key!=='buffer').reduce((n,[,v])=>n+v,0)*100)/100:null;
 return <section className={styles.costPreview} aria-label="WFS profit calculator">
 <div className={styles.title}><h2>Profit calculator</h2><button type="button" className="outlineBtn" disabled={loading} onClick={()=>setRefresh(n=>n+1)}>{loading?'Reading fee data…':'Refresh fee data'}</button></div>
 <div className={styles.fields}><label>Sale price / unit ($)<input aria-label="Calculator sale price" type="number" min="0.01" step="0.01" placeholder={current==null?'Check Walmart pricing':String(current)} value={price} onChange={e=>setPrice(e.target.value)}/></label><label>Units sold<input aria-label="Calculator units" type="number" min="1" max="100000" step="1" value={quantity} onChange={e=>setQuantity(e.target.value)}/></label></div>
 {error&&<p role="alert" className={styles.note}>{error}</p>}
 <dl className={styles.breakdown}>{(['referral','fulfillment','storage','inbound','prep','other'] as const).map(key=>{const field=key==='referral'?'referralPct':key;const valid=values[field]?.trim()!==''&&Number.isFinite(Number(values[field]))&&Number(values[field])>=0;const value=key==='referral'?salePrice!=null&&Number.isFinite(salePrice)&&salePrice>0&&values.referralMin.trim()!==''?Math.max(Math.round(salePrice*Number(values.referralPct))/100,Number(values.referralMin)):null:key==='fulfillment'?Number(values[key])+(salePrice!=null&&salePrice<10?1:0):Number(values[key]);return <div key={key}><dt>{key==='referral'?'Referral fee':labels[key]}<small className={styles.costSource}>{!valid?'Missing':key==='referral'?values.referralPct+'% · calculated':sources[key]&&Number(sources[key].value)===Number(values[field])?'Editable estimate · '+sources[key].label:'Entered / saved allowance'}</small></dt><dd>{valid&&value!=null&&Number.isFinite(value)?usd(value):'—'}</dd></div>;})}
 <div><dt>Total fees / unit</dt><dd>{total==null?'—':usd(total)}</dd></div>
 <div><dt>Product cost / unit</dt><dd>{values.cogs.trim()&&Number.isFinite(Number(values.cogs))?usd(Number(values.cogs)):'—'}</dd></div>
 <div><dt>Safety cushion / unit ({values.bufferPct||'—'}%)</dt><dd>{fees?usd(fees.buffer):'—'}</dd></div>
 <div className={styles.profitTotal}><dt>Estimated profit / unit</dt><dd>{economics?usd(economics.profit):'—'}</dd></div>
 <div><dt>Total estimated profit · {validQty?qty:'—'} units</dt><dd>{economics?usd(Math.round(economics.profit*qty*100)/100):'—'}</dd></div>
 <div><dt>Break-even sale price</dt><dd>{breakEven==null?'—':usd(breakEven)}</dd></div>
 </dl>
 {economics&&<p className={styles.note}>ROI {economics.roi==null?'—':economics.roi.toFixed(2)+'%'} · Margin {economics.margin.toFixed(2)}% · Before returns and account overhead. Safety cushion is a planning reserve, not a Walmart charge.</p>}
 {!economics&&<p className={styles.note} role="status">{missing.length?'Complete these costs to calculate profit: '+missing.map(k=>labels[k]).join(', ')+'. Confirm genuine zeros in the fields below.':'Enter a valid sale price and whole number of units.'}</p>}
 <details className={styles.measurements}><summary>Calculate fulfillment & storage from packaged measurements</summary>
 <p className={styles.note}>Import your WFS Storage CSV to read Walmart’s measured package size for this exact SKU, or enter its packaged measurements. Product dimensions from a retail page may exclude packaging.</p>
 <label className={styles.upload}>Import WFS Storage report<input aria-label="Import WFS Storage report" type="file" accept=".csv,text/csv" onChange={async e=>{const file=e.target.files?.[0];if(!file)return;try{if(file.size>2_000_000)throw Error('Choose a CSV smaller than 2 MB.');const m=storageReportMeasurements(await file.text(),sku);setMeasure(Object.fromEntries(Object.entries(m).map(([k,v])=>[k,String(v)])) as typeof measure);setError('');}catch(error){setError(error instanceof Error?error.message:'Could not read this report.');}e.target.value='';}}/></label>
 <div className={styles.fields}>{(['weight','length','width','height'] as const).map(key=><label key={key}>Packaged {key} ({key==='weight'?'lb':'in'})<input aria-label={'Packaged '+key} type="number" min="0.001" step="any" value={measure[key]} onChange={e=>setMeasure({...measure,[key]:e.target.value})}/></label>)}<label>Storage months<input aria-label="Storage months" type="number" min="1" max="24" value={months} onChange={e=>setMonths(e.target.value)}/></label><label>Days already in WFS<input aria-label="Days already in WFS" type="number" min="0" max="10000" value={age} onChange={e=>setAge(e.target.value)}/></label><label>Storage starts<select aria-label="Storage start month" value={month} onChange={e=>setMonth(e.target.value)}>{Array.from({length:12},(_,i)=><option key={i+1} value={i+1}>{new Intl.DateTimeFormat('en-US',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i,1)))}</option>)}</select></label></div>
 <label className={styles.confirm}><input type="checkbox" checked={apparel} onChange={e=>setApparel(e.target.checked)}/>Apparel</label><label className={styles.confirm}><input type="checkbox" checked={hazmat} onChange={e=>setHazmat(e.target.checked)}/>Hazardous materials</label>
 <p className={styles.note}>{measurement?`${measurement.shippingWeight} lb shipping weight · ${measurement.volume.toFixed(3)} cu ft · fulfillment ${usd(measurement.fulfillment)} · storage ${usd(measurement.storage)} for ${measurement.months} month(s)`:'Enter all packaged measurements to calculate fees.'} Peak-season and long-term storage rates adjust automatically. Storage months use 30-day billing periods.</p>
 <button type="button" className="outlineBtn" disabled={!measurement} onClick={()=>{if(!measurement)return;onFill({fulfillment:String(measurement.fulfillment),storage:String(measurement.storage)},false);setSources(old=>({...old,fulfillment:{label:'Published WFS rates from packaged measurements',value:String(measurement.fulfillment)},storage:{label:`Published WFS rates · ${months} month(s) · starts month ${month} · initial age ${age} days`,value:String(measurement.storage)}}));setApplied('Measured fee estimates applied. Review your costs before saving.');}}>Use calculated fee estimates</button>{applied&&<p className={styles.note} role="status">{applied}</p>}
 </details>
 <details className={styles.measurements}><summary>Fee sources & assumptions</summary><p className={styles.note}>Prep defaults to your editable $0.45/unit estimate. Saved costs and explicit zeros are never replaced by automatic lookups. Fulfillment includes delivery to the buyer; shipping to WFS is separate. Low-price surcharges are added once. Measurement estimates exclude optional services you have not entered.</p>{lookup?.warnings.map(w=><p className={styles.note} key={w}>{w}</p>)}<a className={styles.note} href="https://marketplacelearn.walmart.com/guides/Walmart%20Fulfillment%20Services%20(WFS)/WFS%20basics/WFS-fees" target="_blank" rel="noreferrer">Walmart’s published WFS rates ↗</a></details>
 </section>;
}
