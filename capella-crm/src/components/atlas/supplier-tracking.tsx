'use client';
import {useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {Check,Undo2} from 'lucide-react';
import {trackSupplierQuote} from '@/app/(app)/adv/track-quote';
import {quoteHref,type Followup} from '@/lib/domain/supplier-quote';

export function SupplierTracking({id,tracking}:{id:string;tracking?:Followup|null}){
 const router=useRouter();
 const [busy,run]=useTransition();
 const [target,setTarget]=useState<null|'new'|'waiting'>(null);
 const [error,setError]=useState('');
 const current=tracking?.state||'new';
 const confirm=()=>{if(!target||busy)return;
  run(async()=>{
   try{
    const result=await trackSupplierQuote(id,target,tracking?.revision||0);
    if(result.error){setError(result.error);return;}
    router.push(quoteHref(target)+'&dossier='+encodeURIComponent(id));
   }catch{setError('Enregistrement non confirmé. Actualisez la page pour vérifier le statut.');}
  });
 };
 const primary='primary inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-navy-900 px-3 py-2 text-sm font-bold text-white disabled:opacity-60';
 const secondary='textLink inline-flex cursor-pointer items-center gap-1 text-sm font-semibold text-sky-capella-700 underline';
 return <div className="space-y-2 text-sm">
  {current==='review'&&<p>Vérifiez l’envoi avant de refaire la demande.</p>}
  {!target?<div className="flex flex-wrap gap-2">
   {current!=='waiting'&&<button type="button" className={primary} onClick={()=>setTarget('waiting')}><Check size={16}/>{current==='review'?'Déjà envoyée':'Demande effectuée'}</button>}
   {current!=='new'&&<button type="button" className={secondary} onClick={()=>setTarget('new')}><Undo2 size={14}/>{current==='review'?'À envoyer':'Replacer dans les demandes'}</button>}
  </div>:<div className="space-y-2">
   <p>{target==='waiting'?'Demande effectuée sur la plateforme fournisseur ? Le dossier passera dans « Attente de cotation ».':'Replacer le dossier dans « Demandes de cotation » ?'} Aucun mail ne sera envoyé.</p>
   <div className="flex flex-wrap gap-2">
    <button type="button" className={primary} onClick={confirm} disabled={busy}>{busy?'Enregistrement…':'Confirmer'}</button>
    <button type="button" className={secondary} onClick={()=>{setTarget(null);setError('')}} disabled={busy}>Annuler</button>
   </div>
  </div>}
  {error&&<p role="alert">{error}</p>}
 </div>
}
