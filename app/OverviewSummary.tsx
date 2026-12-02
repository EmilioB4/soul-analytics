import styles from './OverviewSummary.module.css';
type Metric={label:string;value:string;note?:string};
const routineNotes=new Set(['Imported channels','After estimated fees & costs','Shows with saved COGS']);
export default function OverviewSummary({title,label,value,metrics,note,tone='soul',pairedMetric}:{title:string;label:string;value:string;metrics:Metric[];note?:string;tone?:'soul'|'mint'|'violet'|'blue';pairedMetric?:number}){
 const paired=pairedMetric===undefined?undefined:metrics[pairedMetric];
 const longAmounts=[value,paired?.value??''].some(amount=>amount.length>10);
 const supporting=metrics.filter((_,index)=>!paired||index!==pairedMetric);
 return <section className={`${styles.hero} ${styles[tone]}`} aria-label={`${title} summary`} aria-description={note}>
  <div className={styles.heading}><span className={styles.brand}><img src="/soul-iridescent-logo.jpg" alt=""/>{title}</span></div>
  <div className={`${styles.highlights} ${paired?styles.paired:''} ${longAmounts?styles.longAmounts:''}`}>
   <div className={styles.primary}><span>{label}</span><strong>{value}</strong></div>
   {paired&&<div className={`${styles.primary} ${styles.profit}`}><span>{paired.label}</span><strong className={paired.value.startsWith('-')?styles.loss:undefined}>{paired.value}</strong>{paired.note&&!routineNotes.has(paired.note)&&<small>{paired.note}</small>}</div>}
  </div>
  <dl className={styles.metrics}>{supporting.map(m=><div key={m.label}><dt>{m.label}</dt><dd>{m.value}</dd>{m.note&&<small>{m.note}</small>}</div>)}</dl>
 </section>;
}
