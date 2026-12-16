'use client';
import {useActionState,useState} from 'react';
import {registerVisit} from './actions';
const style='mt-1 block w-full rounded-lg border border-navy-200 bg-white px-3 py-2 text-sm';
export function VisitForm({id,today}:{id?:string;today:string}){
 const [state,submit,pending]=useActionState(registerVisit,null);
 const [outcome,setOutcome]=useState('Contacté');
 const [addresses,setAddresses]=useState('');
 const count=new Set(addresses.toLowerCase().split(/[\s,;]+/).filter(Boolean)).size;
 return <form action={submit} className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
  {id?<><input type="hidden" name="id" value={id}/><label>Résultat<select className={style} name="outcome" value={outcome} onChange={e=>setOutcome(e.target.value)}>
   {['Contacté','Sans réponse','Rappel','Rendez-vous','KO'].map(o=><option key={o}>{o}</option>)}
  </select></label></>:<label className="col-span-full">Adresses e-mail · {count} contacts distincts
   <textarea className={style} rows={4} required name="emails" value={addresses} onChange={e=>setAddresses(e.target.value)} placeholder="Collez les adresses séparées par un espace, une virgule ou un retour à la ligne."/>
  </label>}
  <label>Date de visite<input className={style} type="date" name="day" required defaultValue={today} max={today}/></label>
  {outcome!=='KO'&&<>
   <label>Prochaine action<input className={style} name="action" required maxLength={200} defaultValue={id?'':'Envoyer le mail de suivi'} placeholder="Rappeler, confirmer le rendez-vous…"/></label>
   <label>À faire le<input className={style} name="due" required type="date" defaultValue={today}/></label>
  </>}
  <label className="col-span-full">{outcome==='KO'?'Motif obligatoire':'Note de visite'}<input className={style} name="note" maxLength={1500} required={outcome==='KO'}/></label>
  <div className="col-span-full flex flex-wrap items-center gap-3"><button className="rounded-lg bg-star-600 px-4 py-2 font-semibold text-white" disabled={pending}>{pending?'Enregistrement…':id?'Enregistrer le suivi':'Créer les fiches et les rappels'}</button>
   {state&&<span role={state.ok?'status':'alert'} className={state.ok?'text-emerald-800':'text-red-700'}>{state.message}</span>}
  </div>
 </form>;
}
