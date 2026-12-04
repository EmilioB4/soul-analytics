'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
import {validateRepricingRule,recommendWalmartPrice,PRICING_INSIGHTS_SOURCE,type RepricingRule,type PricingInsight,type RepricingDecision,type RepricingStock} from '../lib/walmart-repricing';
import styles from './WalmartRepricing.module.css';
type Item={sku:string;name:string;available:number;condition:string;rule:RepricingRule|null;version:string|null;insight:PricingInsight|null;seed:{cogs:number|null;profile:Record<string,number>|null};decision:RepricingDecision;stock:RepricingStock};
type History={id:number;sku:string;kind:string;created_at:string;data:Record<string,unknown>};
type Data={items:Item[];history:History[];sourceWarnings:string[]};
type Field=Exclude<keyof RepricingRule,'confirmedAt'|'strategy'|'eventStart'|'eventEnd'|'eventLabel'>;
const costFields:[Field,string][]=[['cogs','Product cost / unit'],['referralPct','Referral fee (%)'],['referralMin','Minimum referral fee ($)'],['fulfillment','Base WFS fulfillment / unit'],['storage','Storage allowance / unit'],['inbound','Shipping to WFS / unit'],['prep','Prep & labeling / unit'],['other','Other costs / unit'],['bufferPct','Fee safety cushion (%)']];
const limitFields:[Field,string][]=[['minMargin','Minimum margin (%)'],['minProfit','Minimum profit / unit ($)'],['minROI','Minimum ROI on cost (%)'],['premiumPct','Patient/event premium (%)'],['minPrice','Minimum sale price ($)'],['maxPrice','Maximum sale price ($)'],['undercut','Beat Buy Box by ($)'],['maxChangePct','Maximum suggested change (%)']];
const fields=[...costFields,...limitFields];
const usd=(v:number|null|undefined)=>v==null?'—':v.toLocaleString('en-US',{style:'currency',currency:'USD'});
function seed(item:Item):Record<Field,string>{
 const p=item.seed.profile,values:Partial<Record<Field,number|null>>={cogs:item.seed.cogs,referralPct:p?.referral_pct??15,referralMin:null,fulfillment:null,storage:p?.storage_unit??null,inbound:p?.inbound_unit??null,prep:p?.prep_unit??null,other:null,bufferPct:10,minMargin:20,minProfit:5,minROI:20,premiumPct:2,minPrice:1,maxPrice:null,undercut:.01,maxChangePct:5};
 // Base fulfillment is deliberately unfilled: older saved estimates may include the under-$10 surcharge.
 return Object.fromEntries(fields.map(([key])=>[key,item.rule?String(item.rule[key]):values[key]==null?'':String(values[key])])) as Record<Field,string>;
}
export default function WalmartRepricing(){
 const [now,setNow]=useState(Date.now());
 const [plan,setPlan]=useState({strategy:'compete' as RepricingRule['strategy'],eventStart:'',eventEnd:'',eventLabel:''});
 const [watch,setWatch]=useState<'off'|'selected'|'catalog'>('off');const watchCursor=useRef(0);
 const [data,setData]=useState<Data|null>(null),[selected,setSelected]=useState(''),[search,setSearch]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[dirty,setDirty]=useState(false),[confirmed,setConfirmed]=useState(false),[draft,setDraft]=useState<Record<Field,string>|null>(null);
 async function request(body?:unknown){const session=await supabase?.auth.getSession();const token=session?.data.session?.access_token;if(!token)throw Error('Sign in again.');const response=await fetch('/api/walmart/repricing',{method:body?'POST':'GET',cache:'no-store',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});const json=await response.json();if(!response.ok)throw Error(json.error||'Could not load repricing.');return json;}
 const load=useCallback(async()=>{try{const result:Data=await request();setData(result);setSelected(old=>result.items.some(i=>i.sku===old)?old:result.items[0]?.sku||'');setError('');}catch(e){setError(e instanceof Error?e.message:'Could not load repricing.');}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();const timer=setInterval(()=>setNow(Date.now()),15000);return()=>clearInterval(timer);},[load]);
 useEffect(()=>{if(dirty||busy)return;const timer=setInterval(()=>{if(document.visibilityState==='visible')void load();},60000);return()=>clearInterval(timer);},[load,dirty,busy]);
 const item=data?.items.find(i=>i.sku===selected);
 useEffect(()=>{if(item){setDraft(seed(item));setPlan({strategy:item.rule?.strategy||'compete',eventStart:item.rule?.eventStart||'',eventEnd:item.rule?.eventEnd||'',eventLabel:item.rule?.eventLabel||''});setDirty(false);setConfirmed(false);}else setDraft(null);},[selected,item?.version]);
 async function action(kind:'save'|'refresh',skuOverride?:string){
 const active=skuOverride?data?.items.find(i=>i.sku===skuOverride):item;if(!active)return;setBusy(true);setError('');setNotice('');
 try{
 if(kind==='save'){
 if(!draft||!confirmed)throw Error('Review and confirm the costs before saving.');
 const values={...Object.fromEntries(fields.map(([key])=>[key,draft[key].trim()===''?null:Number(draft[key])])),...plan};
 validateRepricingRule(values,new Date().toISOString());
 await request({action:'save',sku:active.sku,data:values,version:active.version,costsConfirmed:true});setDirty(false);setNotice('Rules saved. Live Walmart prices are unchanged.');
 }else{if(dirty)throw Error('Save the rules or reselect this SKU before refreshing.');await request({action:'refresh',sku:active.sku});setNotice('Walmart pricing insights refreshed. No listing price was changed.');}
 await load();
 }catch(e){setError(e instanceof Error?e.message:'The action failed. No prices were changed.');}finally{setBusy(false);}
 }
 useEffect(()=>{if(watch==='off'||busy||dirty||!selected)return;const timer=setInterval(()=>{if(document.visibilityState!=='visible')return;const configured=(data?.items||[]).filter(i=>i.rule);const next=watch==='catalog'&&configured.length?configured[watchCursor.current++%configured.length].sku:selected;void action('refresh',next);},45000);return()=>clearInterval(timer);},[watch,busy,dirty,selected,data]);
 const shown=(data?.items||[]).filter(i=>(i.name+' '+i.sku).toLowerCase().includes(search.trim().toLowerCase()));
 const field=([key,label]:[Field,string])=><label key={key}>{label}<input aria-label={label} type="number" min="0" step={key.endsWith('Pct')||key==='minMargin'?'any':'.01'} value={draft?.[key]??''} onChange={e=>{if(draft)setDraft({...draft,[key]:e.target.value});setDirty(true);setConfirmed(false);}} required/></label>;
 const decision=item?recommendWalmartPrice(item.rule,item.insight,item.stock,now):undefined,history=(data?.history||[]).filter(h=>h.sku===selected);
 return <div className={styles.workspace}>
 <div className={styles.intro}><div><span className={styles.badge}>Recommendation mode</span><h2>Protect your margin. Stay competitive.</h2><p>Review cost-based suggestions before considering automation. SOUL cannot publish prices from this page.</p></div><button className="outlineBtn" disabled={busy||dirty} onClick={()=>void load()}>Refresh saved data</button></div>
 {error&&<p className="alertBox" role="alert">{error}</p>}{notice&&<p className={styles.notice} role="status">{notice}</p>}
 {!!data?.sourceWarnings.length&&<p className="muted">{data.sourceWarnings.join(' ')}</p>}
 <div className={styles.layout}><aside className={styles.catalog} aria-label="WFS products"><input aria-label="Search repricing products" placeholder="Search product or SKU…" value={search} onChange={e=>setSearch(e.target.value)}/><p className={styles.note}>{loading?'Loading WFS products…':shown.length+' products'}</p>
 {shown.map(i=><button key={i.sku} aria-current={selected===i.sku?'page':undefined} onClick={()=>{if(dirty&&!window.confirm('Discard the unsaved rule changes?'))return;setSelected(i.sku);setDraft(seed(i));setDirty(false);setConfirmed(false);}}><strong>{i.name}</strong><span>{i.sku} · {i.available} available</span><small>{i.rule?recommendWalmartPrice(i.rule,i.insight,i.stock,now).status==='hold'?'Hold · review needed':'Suggestion ready':'Set up costs'}</small></button>)}
 {!loading&&!shown.length&&<p className={styles.note}>No matching WFS products. Sync WFS stock to import your catalog.</p>}</aside>
 <div className={styles.detail}>{item&&decision?<><section className={styles.card}><div className={styles.title}><div><h2>{item.name}</h2><p className={styles.note}>{item.sku}</p></div><button className="primaryBtn" disabled={busy||dirty} onClick={()=>void action('refresh')}>{busy?'Working…':'Check Walmart pricing'}</button></div>
 <div className={styles.prices}><div><span>Current seller price</span><strong>{usd(item.insight?.current)}</strong></div><div><span>Suggested price</span><strong>{usd(dirty?null:decision.price)}</strong></div><div><span>Cost-based floor</span><strong>{usd(decision.floor)}</strong></div></div>
 <p className={styles.reason} role="status">{dirty?'Unsaved changes. Save to calculate a new recommendation.':decision.reason}</p>
 {decision.price!=null&&!dirty&&<div className={styles.result}><span>Estimated profit <strong>{usd(decision.profit)}</strong></span><span>Estimated margin <strong>{decision.margin?.toFixed(1)}%</strong></span><span>Estimated ROI <strong>{decision.roi==null?'—':decision.roi.toFixed(1)+'%'}</strong></span></div>}
 <p className={styles.note}>Buy Box base {usd(item.insight?.buyBoxBase)} · with buyer shipping {usd(item.insight?.buyBoxTotal)}{item.insight?' · fetched '+new Date(item.insight.seenAt).toLocaleString():''}</p>
 <label className={styles.watch}>Live pricing watch<select value={watch} onChange={e=>setWatch(e.target.value as typeof watch)}><option value="off">Off · check manually</option><option value="selected">Watch the selected SKU</option><option value="catalog">Rotate across all configured SKUs</option></select></label><p className={styles.note}>One SKU is checked every 45 seconds while this page is visible. Large catalogs take longer to revisit; expired benchmarks always pause suggestions. Watching pauses while rules are being edited.</p>
 <p className={styles.note}>Your WFS stock: {item.available} units · imported 30-day sales: {item.stock.units30Days??'unknown'} units · Walmart days of supply: {item.stock.daysSupply??'unknown'}. Other sellers’ stock counts and sellout dates are unavailable from this API.</p>
 <p className={styles.note}>Pricing checks are limited to one per 32 seconds across your account. Benchmarks expire after 15 minutes. Walmart’s Buy Box is a benchmark, not an offer-by-offer competitor feed or a guarantee of sales.</p>
 </section>
 <form className={styles.card} onSubmit={e=>{e.preventDefault();void action('save');}}><h2>Costs & fee estimates</h2><p className={styles.note}>Saved SKU COGS and available SKU fee estimates are prefilled. Confirm missing values, including genuine zeros. Base WFS fulfillment must exclude the $1 surcharge below $10; SOUL adds it when needed. Referral fees use the greater of the percentage or your category minimum.</p><div className={styles.fields}>{costFields.map(field)}</div>
 <h2 className={styles.subheading}>Strategy</h2><div className={styles.fields}><label>Pricing preference<select aria-label="Pricing preference" value={plan.strategy} onChange={e=>{setPlan({...plan,strategy:e.target.value as RepricingRule['strategy']});setDirty(true);setConfirmed(false);}}><option value="compete">Compete within profit limits</option><option value="patient">Patient · preserve ROI</option><option value="event">Hold for an event</option></select></label></div>
 {plan.strategy==='event'&&<><div className={styles.fields}><label>Event / movie / holiday<input required maxLength={140} value={plan.eventLabel} onChange={e=>{setPlan({...plan,eventLabel:e.target.value});setDirty(true);setConfirmed(false);}}/></label><label>Hold from<input required type="date" value={plan.eventStart} onChange={e=>{setPlan({...plan,eventStart:e.target.value});setDirty(true);setConfirmed(false);}}/></label><label>Hold through<input required type="date" value={plan.eventEnd} onChange={e=>{setPlan({...plan,eventEnd:e.target.value});setDirty(true);setConfirmed(false);}}/></label></div><button type="button" className="outlineBtn" onClick={()=>{const year=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric'}).format(new Date());setPlan({strategy:'event',eventStart:year+'-10-01',eventEnd:year+'-12-31',eventLabel:'Q4 holiday demand scenario'});setDirty(true);setConfirmed(false);}}>Use this year’s Q4 window</button></>}
 <p className={styles.note}>Patient and active event strategies can preserve or suggest a premium up to your chosen percentage above the Buy Box. An event date is context, not verified future demand or a prediction that competitors will sell out. Aging stock or over 60 reported days of supply pauses this strategy. Outside the event window, normal competitive rules apply.</p>
 <h2 className={styles.subheading}>Price limits</h2><div className={styles.fields}>{limitFields.map(field)}</div>
 <p className={styles.note}>The floor must meet both minimum margin and minimum dollar profit after all entered costs and the fee cushion. Costs expire after 30 days. Suggested changes are capped per check and never applied automatically.</p>
 <label className={styles.confirm}><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I reviewed this SKU’s product cost, category referral fee, WFS fees and outside costs. Entered zeros are confirmed.</label><button className="primaryBtn" disabled={busy||!confirmed}>Save rules & calculate</button>
 </form>
 {decision.fees&&!dirty&&<details className={styles.card}><summary>Suggested-price fee breakdown</summary><dl className={styles.breakdown}>{Object.entries(decision.fees).map(([key,value])=><div key={key}><dt>{key==='buffer'?'Safety cushion':key}</dt><dd>{usd(value)}</dd></div>)}</dl></details>}
 <details className={styles.card}><summary>Recent checks & rule changes</summary>{history.length?history.map(h=><div className={styles.history} key={h.id}><strong>{h.kind==='rule_saved'?'Rules reviewed':'Pricing checked'}</strong><time>{new Date(h.created_at).toLocaleString()}</time>{h.kind==='insight_checked'&&<p>{String((h.data.recommendationAtCheck as RepricingDecision|undefined)?.reason||'Pricing snapshot saved.')}</p>}</div>):<p className={styles.note}>No events for this SKU in the latest 20 account events.</p>}</details>
 <p className={styles.note}>Promotions, incentives and existing native repricer strategies pause suggestions. These planning rules never rewrite historical sales or fees. <a href={PRICING_INSIGHTS_SOURCE} target="_blank" rel="noreferrer">Walmart Pricing Insights documentation ↗</a></p>
 </>:<section className={styles.card}><h2>{loading?'Loading…':'Choose a WFS product'}</h2><p className={styles.note}>Import WFS stock, then select a product to review its costs and pricing limits.</p></section>}</div></div>
 </div>;
}
