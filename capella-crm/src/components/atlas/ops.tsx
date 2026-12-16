'use client';
import {type ReactElement,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {RefreshCw} from 'lucide-react';
// Les pages serveur transmettent des éléments JSX, jamais les fonctions de rendu des icônes.
export function Stats({items}:{items:[string,ReactNode,ReactElement,(string|(()=>void))?][]}){
 const router=useRouter();
 return <div className="beStats">{items.map(([label,value,icon,act],i)=>{
 const body=<><i className={['blue','mint','purple','gold'][i]}>{icon}</i><div><h2>{value}</h2><sub>{label}</sub></div></>;
 return act?<button key={label} className="panel" onClick={()=>typeof act==='string'?router.push(act):act()}>{body}</button>:<div key={label} className="panel">{body}</div>
 })}</div>
}
export function Heading({title,sub,children}:{title:string;sub:string;children?:ReactNode}){
 return <div className="lineup beTitle"><div><h1>{title}</h1><p>{sub}</p></div>{children}</div>
}
export function Panel({title,action,children}:{title:string;action?:ReactNode;children:ReactNode}){
 return <section className="panel oPanel"><div className="lineup"><h3>{title}</h3>{action}</div>{children}</section>
}
export function Grid({heads,children}:{heads:string[];children:ReactNode}){
 return <div className="oScroll"><table><thead><tr>{heads.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
}
export function Choice({title,values,current,set}:{title:string;values:string[];current:string;set:(s:string)=>void}){
 return <select value={current} onChange={e=>set(e.target.value)} aria-label={title}><option value="">{title}</option>{values.filter(Boolean).map(s=><option key={s}>{s}</option>)}</select>;
}
export function Reset({reset}:{reset:()=>void}){
 return <button className="square" onClick={reset} title="Réinitialiser les filtres" aria-label="Réinitialiser les filtres"><RefreshCw size={17}/></button>
}
