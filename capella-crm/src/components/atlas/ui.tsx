'use client';
import {useEffect,useRef,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {ArrowUpRight,ChevronRight,Search,X,CircleCheck,type LucideIcon} from 'lucide-react';
import art from './illustrations.json';

export const dateFR=(d:string)=>d?d.slice(0,10).split('-').reverse().join('/'):'—';
export const stamp=(date:string)=>new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Paris'}).format(new Date(date+'T12:00Z')).replace(/^./,s=>s.toUpperCase());
export const money=(n:number)=>n.toLocaleString('fr-FR',{maximumFractionDigits:2})+' €';
export const norm=(x:string)=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export const initials=(s:string)=>String(s||'').trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase();
export function Art({name,id}:{name:'logo'|'landscape'|'wave'|'mark'|'map';id?:string}){
 const idx=Array.from(id||'').reduce((n,c)=>n+c.charCodeAt(0),0)%8;
 // Only build-time static SVGs and the original wordmark. No CRM content is parsed as HTML.
 return <span style={{display:'contents'}} dangerouslySetInnerHTML={{__html:name==='mark'?art.marks[idx]:art[name]}}/>;
}
export function Jump({to,children,css='',label}:{to:string;children:ReactNode;css?:string;label?:string}){
 const router=useRouter();
 return <button type="button" className={css} title={label} aria-label={label} onClick={e=>e.ctrlKey||e.metaKey?window.open(to,'_blank','noopener'):router.push(to)}>{children}</button>;
}
export function Tile({icon:Icon,label,value,color='blue',to,onClick}:{icon:LucideIcon;label:string;value:ReactNode;color?:string;to?:string;onClick?:()=>void}){
 const router=useRouter();
 return <button type="button" className="panel" disabled={!to&&!onClick} onClick={onClick||(()=>to&&router.push(to))}><span className={'metricIcon '+color}><Icon size={20}/></span><span><b>{value}</b><sub>{label}</sub></span>{to&&<ArrowUpRight size={16}/>}</button>
}
export function SearchBox({value,set,hint='Rechercher…'}:{value:string;set:(s:string)=>void;hint?:string}){
 return <label className="psearch"><Search size={15}/><input aria-label={hint} placeholder={hint} value={value} type="search" onChange={e=>set(e.target.value)}/></label>
}
export function Empty({children}:{children:ReactNode}){return <div className="empty"><CircleCheck size={24}/><p>{children}</p></div>}
export function Modal({title,close,children,wide=false}:{title:string;close:()=>void;children:ReactNode;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current!;el.showModal();return ()=>el.close()},[]);
 return <dialog ref={ref} className={wide?'wide':''} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}}}>
 <div className="row between" style={{marginBottom:20}}><h2>{title}</h2><button className="square" onClick={close} aria-label="Fermer"><X size={18}/></button></div>{children}</dialog>;
}
export function Entry({to,name,meta,badge,status}:{to:string;name:string;meta:string;badge?:string;status?:string}){
 return <Jump to={to} css="atlasEntry"><Art name="mark" id={name}/><span>{name}<sub>{meta}</sub></span>{status&&<span className={'pill '+(badge||'blue')}>{status}</span>}<ChevronRight size={15}/></Jump>
}
