'use client';
import {useState,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {trackSupplierQuote} from '@/app/(app)/adv/track-quote';
import type {Followup} from '@/lib/domain/supplier-quote';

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
    setTarget(null);setError('');router.refresh();
   }catch{setError('Enregistrement non confirmé. Actualisez la page pour vérifier le statut.');}
  });
 };
 const button='cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-navy-900 disabled:opacity-60';
 return <div className="space-y-2 text-sm">
  {current==='waiting'&&tracking&&<p>Envoi confirmé dans Atlas le {new Date(tracking.changed_at).toLocaleString('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'short'})}.</p>}
  {current==='review'&&<p>Envoi non renseigné. Vérifiez la plateforme fournisseur avant de refaire la demande.</p>}
  {!target?<div className="flex flex-wrap gap-2">
   {current!=='waiting'&&<button type="button" className={button} onClick={()=>setTarget('waiting')}>Marquer comme envoyée au fournisseur</button>}
   {current!=='new'&&<button type="button" className={button} onClick={()=>setTarget('new')}>{current==='review'?'Classer en nouvelle demande':'Replacer dans les nouvelles demandes'}</button>}
  </div>:<div className="space-y-2">
   <p>{target==='waiting'?'La demande a déjà été envoyée sur la plateforme fournisseur ?':'Reclasser ce dossier parmi les demandes à envoyer ?'} Seul le suivi Atlas change. Aucun mail ne sera envoyé.</p>
   <div className="flex flex-wrap gap-2">
    <button type="button" className={button} onClick={confirm} disabled={busy}>{busy?'Enregistrement…':'Confirmer'}</button>
    <button type="button" className={button} onClick={()=>{setTarget(null);setError('')}} disabled={busy}>Annuler</button>
   </div>
  </div>}
  {error&&<p role="alert">{error}</p>}
 </div>
}
