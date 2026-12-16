'use client';
import { useActionState,useState } from 'react';
import { Button,Field,Input } from '@/components/ui';
import { creerProduit,activerProduit,modifierBareme } from './actions';
import type { ActionResult } from '@/lib/action-result';
import {splitCommission} from '@/lib/belgium/product-rates';

type Rate={gross_cents:number;centre_cents:number;capella_cents:number};
const euros=(n:number)=>(n/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'});
function Repartition({rate}:{rate?:Rate}){
 const [gross,setGross]=useState(rate?(rate.gross_cents/100).toFixed(2):'');
 const [centre,setCentre]=useState(rate?(rate.centre_cents/100).toFixed(2):'');
 const split=splitCommission(gross,centre);
 return <fieldset className="col-span-full grid gap-3 sm:grid-cols-3">
  <Field label="Commission brute (€)"><Input name="gross" value={gross} onChange={e=>setGross(e.target.value)} placeholder="0,00" required inputMode="decimal"/></Field>
  <Field label="Part centre (€)"><Input name="centre" value={centre} onChange={e=>setCentre(e.target.value)} placeholder="0,00" required inputMode="decimal"/></Field>
  <div className="rounded-xl bg-sky-50 px-4 py-2 text-sm text-navy-800">Capella Energy<output aria-live="polite" className="block text-lg font-bold">{split?euros(split.capella):'—'}</output></div>
  {gross&&centre&&!split&&<p role="alert" className="col-span-full text-sm text-rose-700">Saisissez deux montants positifs ou nuls, avec deux décimales maximum. La part centre ne peut pas dépasser le brut.</p>}
 </fieldset>;
}
export function Bareme({id,rate}:{id:string;rate?:Rate}){
 const [state,action,pending]=useActionState<ActionResult|null,FormData>(modifierBareme,null);
 return <details className="w-full text-sm">
  <summary className="cursor-pointer font-medium text-star-700">{rate?'Brut '+euros(rate.gross_cents)+' · Centre '+euros(rate.centre_cents)+' · Capella '+euros(rate.capella_cents)+'   ·   Modifier':'Définir les commissions'}</summary>
  <form action={action} className="mt-4 grid gap-3"><input type="hidden" name="id" value={id}/><Repartition rate={rate}/>
   <Button type="submit" disabled={pending}>Enregistrer le barème</Button>
   {state&&<p role={state.ok?'status':'alert'}>{state.message}</p>}
  </form>
 </details>;
}
export function CreerProduitForm(){
 const [state,action,pending]=useActionState<ActionResult|null,FormData>(creerProduit,null);
 return <div className="p-5"><form key={state?.ok?1:0} action={action} className="grid gap-4 sm:grid-cols-2"><Field label="Nom du produit"><Input name="label" required maxLength={120}/></Field><Field label="Type"><select name="kind" defaultValue="other" className="h-10 rounded-lg border border-navy-200 px-3"><option value="energy">Énergie</option><option value="telecom">Télécom</option><option value="other">Autre</option></select></Field><Field label="Fournisseur"><Input name="supplier" maxLength={80}/></Field><Repartition/><Button type="submit" disabled={pending} className="self-end">{pending?'Ajout…':'Ajouter le produit'}</Button></form>{state&&<p role={state.ok?'status':'alert'} className="mt-3 text-sm">{state.message}</p>}</div>;
}
export function ActivationProduit({id,active}:{id:string;active:boolean}){
 const [state,action,pending]=useActionState<ActionResult|null,FormData>(activerProduit,null);
 return <form action={action}><input type="hidden" name="id" value={id}/><input type="hidden" name="active" value={String(!active)}/><Button type="submit" variant="ghost" disabled={pending}>{active?'Désactiver':'Activer'}</Button>{state&&<p role={state.ok?'status':'alert'} className="text-xs">{state.message}</p>}</form>;
}
