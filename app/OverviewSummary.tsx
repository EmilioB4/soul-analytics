import styles from './OverviewSummary.module.css';
type Metric={label:string;value:string;note?:string};
export default function OverviewSummary({title,label,value,metrics,note,tone='soul'}:{title:string;label:string;value:string;metrics:Metric[];note?:string;tone?:'soul'|'mint'|'violet'|'blue'}){
 return <section className={`${styles.hero} ${styles[tone]}`} aria-label={`${title} summary`}>
  <div className={styles.heading}><span className={styles.brand}><img src="/soul-iridescent-logo.jpg" alt=""/>{title}</span><span className={styles.tag}>PERFORMANCE</span></div>
  <div className={styles.primary}><span>{label}</span><strong>{value}</strong></div>
  {note&&<p className={styles.note}>{note}</p>}
  <dl className={styles.metrics}>{metrics.map(m=><div key={m.label}><dt>{m.label}</dt><dd>{m.value}</dd>{m.note&&<small>{m.note}</small>}</div>)}</dl>
 </section>;
}
