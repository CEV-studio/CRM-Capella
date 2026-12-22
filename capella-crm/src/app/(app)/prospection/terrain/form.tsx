'use client';
import Link from 'next/link';
import {useActionState,useState,useRef,useEffect} from 'react';
import {registerVisit} from './actions';
import {parseVisitRows} from './contacts';
const style='mt-1 block w-full rounded-lg border border-navy-200 bg-white px-3 py-2 text-sm';
type Props={id?:string;today:string;single?:boolean};

export function VisitForm(props:Props){
 const [entry,setEntry]=useState(0);
 return <Entry key={entry} {...props} reset={()=>setEntry(n=>n+1)}/>;
}

function Entry({id,today,single,reset}:Props & {reset:()=>void}){
 const [waiting,setWaiting]=useState(false);
 const form=useRef<HTMLFormElement>(null);
 const [state,submit,pending]=useActionState(async(previous:Awaited<ReturnType<typeof registerVisit>>|null,data:FormData)=>{
  try{return await registerVisit(previous,data);}
  catch{
   if(!id&&!navigator.onLine)setWaiting(true);
   return {ok:false,message:'Connexion interrompue. Vérifiez vos visites avant de réessayer.'};
  }
 },null);
 useEffect(()=>{
  if(!waiting)return;
  const resume=()=>{setWaiting(false);form.current?.requestSubmit();};
  window.addEventListener('online',resume,{once:true});
  if(navigator.onLine)queueMicrotask(resume);
  return ()=>window.removeEventListener('online',resume);
 },[waiting]);
 const [outcome,setOutcome]=useState('Contacté');
 const [addresses,setAddresses]=useState('');
 const [day,setDay]=useState(today);
 const [due,setDue]=useState(today);
 const [action,setAction]=useState(id?'':'Envoyer le mail de suivi');
 const [note,setNote]=useState('');
 const {emails,duplicates,error,table,rows}=parseVisitRows(addresses);
 if(!id&&state?.ok)return <div className="mt-4 space-y-3 text-sm">
  <p role="status" className="rounded-lg bg-emerald-50 p-3 font-semibold text-emerald-900">{state.message}</p>
  <div className="flex flex-wrap gap-4 font-semibold text-star-700">
   {'batch' in state&&state.batch&&<Link className="rounded-lg bg-star-600 px-4 py-2 text-white" href={'/prospection/terrain?vue=mails&id='+state.batch}>Préparer les e-mails →</Link>}
   {'lead' in state&&state.lead&&<Link href={'/prospection/terrain?vue=fiche&retour=visites&id='+state.lead}>Ouvrir la fiche →</Link>}
   <Link href="/prospection/terrain?vue=visites">Voir mes visites →</Link>
   <button type="button" onClick={reset}>{single?'Ajouter une autre fiche':'Saisir un autre lot'}</button>
  </div>
 </div>;
 return <form ref={form} onChange={()=>setWaiting(false)} onSubmit={e=>{
  if(!id&&!navigator.onLine){e.preventDefault();setWaiting(true);}
 }} action={submit} className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
  {id?<><input type="hidden" name="id" value={id}/><label>Résultat<select className={style} name="outcome" value={outcome} onChange={e=>setOutcome(e.target.value)}>
   {['Contacté','Sans réponse','Rappel','Rendez-vous','KO'].map(o=><option key={o}>{o}</option>)}
  </select></label></>:single?<><label className="col-span-full">Nom de l’entreprise · raison sociale
   <input className={style} name="company" maxLength={200} autoComplete="organization" placeholder="À compléter si vous le connaissez"/>
  </label>
  <label>Prénom du contact<input className={style} name="first" maxLength={120}/></label>
  <label>Nom du contact<input className={style} name="last" maxLength={120}/></label>
  <label className="col-span-full">Adresse e-mail du contact
   <input type="hidden" name="mode" value="single"/>
   <input className={style} required type="email" name="emails" value={addresses} onChange={e=>setAddresses(e.target.value)} placeholder="contact@entreprise.fr"/>
  </label>
  <label>Téléphone<input className={style} type="tel" name="phone" maxLength={50}/></label>
  <label>Ville<input className={style} name="city" maxLength={120}/></label>
  </>:<div className="col-span-full min-w-0">
   <label>Adresses e-mail
    <textarea className={style} rows={6} required name="emails" value={addresses} onChange={e=>setAddresses(e.target.value)} placeholder="Collez les adresses depuis Excel ou Outlook, séparées par un espace, une virgule, un point-virgule ou un retour à la ligne."/>
   </label>
   <p aria-live="polite" className="mt-2">{emails.length} {emails.length===1?'adresse distincte':'adresses distinctes'} sur 100{duplicates>0?' · '+duplicates+(duplicates===1?' doublon ignoré':' doublons ignorés'):''}</p>
   <p className="mt-1 text-xs text-grey-brand">Pour personnaliser les e-mails, collez aussi la ligne de titres du tableau Excel. Seule la colonne E-mail est obligatoire.</p>
   <code className="block text-xs">Entreprise · Prénom · Nom · E-mail · Téléphone · Ville</code>
   {table&&rows.length>0&&<div className="mt-2 rounded-lg bg-navy-50 p-3 text-xs">Aperçu du tableau
    {rows.slice(0,3).map(r=><p key={r.email} className="break-all">{[r.company,r.first,r.last,r.email,r.phone,r.city].filter(Boolean).join(' · ')}</p>)}
   </div>}
   {addresses&&error&&<p role="alert" className="break-all text-red-700">{error}</p>}
  </div>}
  <label>Date de visite<input className={style} type="date" name="day" required value={day} onChange={e=>setDay(e.target.value)} max={today}/></label>
  {outcome!=='KO'&&<>
   <label>Prochaine action<input className={style} name="action" required maxLength={200} value={action} onChange={e=>setAction(e.target.value)} placeholder="Rappeler, confirmer le rendez-vous…"/></label>
   <label>À faire le<input className={style} name="due" required type="date" value={due} onChange={e=>setDue(e.target.value)}/></label>
  </>}
  <label className="col-span-full">{outcome==='KO'?'Motif obligatoire':'Note de visite'}<input className={style} name="note" maxLength={1500} required={outcome==='KO'} value={note} onChange={e=>setNote(e.target.value)}/></label>
  <div className="col-span-full flex flex-wrap items-center gap-3">
   <button className="rounded-lg bg-star-600 px-4 py-2 font-semibold text-white disabled:opacity-50" disabled={waiting||pending||(!id&&!single&&!!error)}>{pending?'Enregistrement…':id?'Enregistrer le suivi':single||emails.length===1?'Créer la fiche et le rappel':'Créer les fiches et les rappels'}</button>
   {waiting&&<p role="status">Envoi à la reconnexion tant que cette page reste ouverte. <button type="button" className="underline" onClick={()=>setWaiting(false)}>Annuler l’envoi</button></p>}
   {!waiting&&state&&<span role={state.ok?'status':'alert'} className={state.ok?'text-emerald-800':'break-all text-red-700'}>{state.message}</span>}
  </div>
 </form>;
}
