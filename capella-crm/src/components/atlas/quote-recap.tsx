'use client';
import {useState} from 'react';
import {Copy} from 'lucide-react';

export function QuoteRecap({entries}:{entries:[string,string][]}){
 const [result,setResult]=useState('');
 const [fallback,setFallback]=useState(false);
 const content=entries.map(([key,value])=>key+' — '+(value||'À préciser')).join('\n');
 async function copy(){
  try{
   await navigator.clipboard.writeText(content);
   setResult('Récapitulatif copié.');setFallback(false);
  }catch{setFallback(true);setResult('Sélectionnez le texte pour le copier.');}
 }
 return <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h3 className="font-bold">Informations pour la cotation</h3>
   <button type="button" className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-navy-900 px-3 py-2 text-sm font-bold text-white" onClick={copy}><Copy size={15}/>Copier le récapitulatif</button>
  </div>
  <div role="status" className="text-sm">{result}</div>
  {fallback?<textarea className="mt-2 w-full bg-white p-3" aria-label="Récapitulatif" readOnly rows={12} value={content} onFocus={e=>e.target.select()}/>:
  <dl className="mt-4 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
   {entries.map(([key,value],i)=><div key={i}>
    <dt className="text-xs text-slate-600">{key}</dt>
    <dd className={'break-words whitespace-pre-wrap font-medium '+(value?'text-navy-900':'text-amber-800')}>{value||'À préciser'}</dd>
   </div>)}
  </dl>}
 </div>
}
