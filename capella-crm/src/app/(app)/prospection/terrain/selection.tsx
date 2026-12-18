'use client';
import {useActionState,useState,type ReactNode} from 'react';
import {prepareVisits} from './actions';

export function VisitSelection({contacts,matches,status,search,children}:{
 contacts:({id:string;mail:string}|null)[];matches:number;status:string;search:string;children:ReactNode[]
}){
 const [selected,set]=useState<string[]>([]);
 const [error,action,pending]=useActionState(prepareVisits,'');
 const ids=contacts.flatMap(c=>c?[c.id]:[]);
 const page=selected.length===ids.length;
 return <>
  {(ids.length>0||matches>25)&&<form action={action} id="visit-mails" className="flex flex-wrap items-center gap-3 p-4 text-sm">
   <input type="hidden" name="status" value={status}/><input type="hidden" name="q" value={search}/>
   {ids.length>0&&<label className="flex items-center gap-2"><input type="checkbox" checked={page} onChange={()=>set(page?[]:ids)}/>Toute la page</label>}
   <button disabled={!selected.length||pending} className="rounded-lg bg-star-600 px-4 py-2 font-semibold text-white disabled:opacity-50">Préparer les e-mails ({selected.length})</button>
   {matches>25&&matches<=100&&<button disabled={pending} name="all" value="yes" className="font-semibold text-star-700">Préparer toutes les fiches ouvertes des {matches} résultats →</button>}
   {error&&<p role="alert" className="w-full break-all text-red-700">{error}</p>}
  </form>}
  {contacts.map((c,i)=><div className="flex items-start" key={c?.id||i}>
   {c&&<input className="ml-4 mt-6" form="visit-mails" name="lead" type="checkbox" aria-label={'Sélectionner '+c.mail} value={c.id}
    checked={selected.includes(c.id)} onChange={e=>set(e.target.checked?[...selected,c.id]:selected.filter(id=>id!==c.id))}/>}
   <div className="min-w-0 flex-1">{children[i]}</div>
  </div>)}
 </>;
}
