'use client';
import {useEffect,useState,type ReactNode} from 'react';
import styles from './SidebarGroups.module.css';
type Group<T extends string>={title:string;items:{id:T;label:string}[]};
export default function SidebarGroups<T extends string>({groups,active,onSelect,icon,groupIcon}:{groups:Group<T>[];active:T;onSelect:(id:T)=>void;icon:(id:T)=>ReactNode;groupIcon:(title:string)=>ReactNode}){
 const activeGroup=groups.find(g=>g.items.some(i=>i.id===active))?.title;
 const [open,setOpen]=useState<string|null>(activeGroup==='WORKSPACE'?null:activeGroup||null);
 useEffect(()=>{if(activeGroup&&activeGroup!=='WORKSPACE')setOpen(activeGroup);},[activeGroup]);
 const items=(group:Group<T>)=>group.items.map(n=><button type="button" key={n.id} className={`navItem ${active===n.id?'active':''}`} aria-current={active===n.id?'page':undefined} onClick={()=>onSelect(n.id)}><span className="navSymbol">{icon(n.id)}</span>{n.label}{active===n.id&&<span className="navDot"/>}</button>);
 return <>{groups.map((group,index)=>group.title==='WORKSPACE'?<div className="navGroup" key={group.title}><div className="navCaption">WORKSPACE</div>{items(group)}</div>:<div className="navGroup" key={group.title}><button type="button" className={`${styles.toggle} ${activeGroup===group.title?styles.active:''}`} aria-expanded={open===group.title} aria-controls={`nav-group-${index}`} onClick={()=>setOpen(o=>o===group.title?null:group.title)}>{groupIcon(group.title)}<span>{group.title}</span><svg className={`${styles.chevron} ${open===group.title?styles.expanded:''}`} width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><path d="m5 7 5 5 5-5"/></svg></button><div id={`nav-group-${index}`} className={styles.items} hidden={open!==group.title}>{items(group)}</div></div>)}</>;
}
export function MobileNavigation<T extends string>({groups,active,onSelect}:{groups:Group<T>[];active:T;onSelect:(id:T)=>void}){return <select className={styles.mobile} aria-label="Navigate to page" value={active} onChange={e=>onSelect(e.target.value as T)}>{groups.map(g=><optgroup label={g.title} key={g.title}>{g.items.map(n=><option value={n.id} key={n.id}>{n.label}</option>)}</optgroup>)}</select>;}
