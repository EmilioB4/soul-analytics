'use client';
import type {AnchorHTMLAttributes} from 'react';
type Props<T extends string>=Omit<AnchorHTMLAttributes<HTMLAnchorElement>,'href'|'onClick'|'onSelect'> & {page:T;onSelect:(page:T)=>void};
// Native links preserve context menus, middle click and Ctrl/Cmd-click.
export default function WorkspaceLink<T extends string>({page,onSelect,children,...props}:Props<T>){
 return <a {...props} href={`#${page}`} onClick={event=>{if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();onSelect(page);}}>{children}</a>;
}
