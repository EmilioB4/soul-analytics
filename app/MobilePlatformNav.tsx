'use client';
import type {ReactNode} from 'react';
import WorkspaceLink from './WorkspaceLink';
import styles from './MobilePlatformNav.module.css';
type Group<T extends string>={title:string;items:{id:T;label:string}[]};
export default function MobilePlatformNav<T extends string>({groups,active,onSelect,icon}:{groups:Group<T>[];active:T;onSelect:(id:T)=>void;icon:(title:string)=>ReactNode}){
 const platforms=groups.filter(g=>g.title!=='SETTINGS'),current=groups.find(g=>g.items.some(i=>i.id===active));
 return <>
  {current&&current.items.length>1&&<nav className={styles.sections} aria-label="Platform pages">{current?.items.map(item=><WorkspaceLink page={item.id} onSelect={onSelect} key={item.id} aria-current={active===item.id?'page':undefined}>{item.label}</WorkspaceLink>)}</nav>}
  <nav className={styles.dock} aria-label="Platforms">{platforms.map(g=><WorkspaceLink page={g.items[0].id} onSelect={onSelect} key={g.title} aria-label={g.title==='WORKSPACE'?'All channels':g.title==='TIKTOK SHOP'?'TikTok':g.title==='WHATNOT'?'Whatnot':g.title==='WALMART'?'Walmart':'eBay'} aria-current={current?.title===g.title?'page':undefined}>{icon(g.title)}<span>{g.title==='WORKSPACE'?'All':g.title==='TIKTOK SHOP'?'TikTok':g.title==='WHATNOT'?'Whatnot':g.title==='WALMART'?'Walmart':'eBay'}</span></WorkspaceLink>)}</nav>
 </>;
}
