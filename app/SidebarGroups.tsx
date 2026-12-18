'use client';
import type {ReactNode} from 'react';
import WorkspaceLink from './WorkspaceLink';
import styles from './SidebarGroups.module.css';
type Group<T extends string>={title:string;items:{id:T;label:string}[]};
export default function SidebarGroups<T extends string>({groups,active,onSelect,icon,groupIcon}:{groups:Group<T>[];active:T;onSelect:(id:T)=>void;icon:(id:T)=>ReactNode;groupIcon:(title:string)=>ReactNode}){
 const activeGroup=groups.find(g=>g.items.some(i=>i.id===active))?.title;
 const items=(group:Group<T>)=>group.items.map(n=><WorkspaceLink page={n.id} onSelect={onSelect} key={n.id} className={`navItem ${active===n.id?'active':''}`} aria-current={active===n.id?'page':undefined}><span className="navSymbol">{icon(n.id)}</span>{n.label}{active===n.id&&<span className="navDot"/>}</WorkspaceLink>);
 const label=(title:string)=>title==='TIKTOK SHOP'?'TikTok Shop':title==='WHATNOT'?'Whatnot':title==='WALMART'?'Walmart':title==='AMAZON'?'Amazon':title==='EBAY'?'eBay':title==='SETTINGS'?'Settings':title;
 return <nav className={styles.platforms} aria-label="Workspace navigation">{groups.map(group=>group.title==='WORKSPACE'?<div key={group.title}>{items(group)}</div>:<div className={styles.group} key={group.title}><WorkspaceLink page={group.items[0].id} onSelect={onSelect} aria-label={group.title} className={`${styles.toggle} ${activeGroup===group.title?styles.active:''}`}>{groupIcon(group.title)}<span>{label(group.title)}</span></WorkspaceLink>{activeGroup===group.title&&<div className={styles.items} aria-label={`${label(group.title)} pages`}>{items(group)}</div>}</div>)}</nav>;

}
export function MobileNavigation<T extends string>({groups,active,onSelect}:{groups:Group<T>[];active:T;onSelect:(id:T)=>void}){return <select className={styles.mobile} aria-label="Navigate to page" value={active} onChange={e=>onSelect(e.target.value as T)}>{groups.map(g=><optgroup label={g.title} key={g.title}>{g.items.map(n=><option value={n.id} key={n.id}>{n.label}</option>)}</optgroup>)}</select>;}
