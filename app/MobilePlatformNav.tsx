'use client';
import type {ReactNode} from 'react';
import styles from './MobilePlatformNav.module.css';
type Group<T extends string>={title:string;items:{id:T;label:string}[]};
export default function MobilePlatformNav<T extends string>({groups,active,onSelect,icon}:{groups:Group<T>[];active:T;onSelect:(id:T)=>void;icon:(title:string)=>ReactNode}){
 const platforms=groups.filter(g=>g.title!=='SETTINGS'),current=groups.find(g=>g.items.some(i=>i.id===active));
 return <>
  {current&&current.items.length>1&&<nav className={styles.sections} aria-label="Platform pages">{current?.items.map(item=><button key={item.id} type="button" aria-current={active===item.id?'page':undefined} onClick={()=>onSelect(item.id)}>{item.label}</button>)}</nav>}
  <nav className={styles.dock} aria-label="Platforms">{platforms.map(g=><button type="button" key={g.title} aria-label={g.title==='WORKSPACE'?'All channels':g.title==='TIKTOK SHOP'?'TikTok':g.title==='WHATNOT'?'Whatnot':g.title==='WALMART'?'Walmart':'eBay'} aria-current={current?.title===g.title?'page':undefined} onClick={()=>onSelect(g.items[0].id)}>{icon(g.title)}<span>{g.title==='WORKSPACE'?'All':g.title==='TIKTOK SHOP'?'TikTok':g.title==='WHATNOT'?'Whatnot':g.title==='WALMART'?'Walmart':'eBay'}</span></button>)}</nav>
 </>;
}
