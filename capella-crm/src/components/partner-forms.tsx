'use client';
import {InvoicePhoto} from './atlas/invoice-photo';
import {useState} from 'react';
import {useRouter} from 'next/navigation';
import type {Dossier,Meter,Quote} from '@/lib/partners/types';
import {createClient} from '@/lib/supabase/client';
import {BUCKET_PIECES,cheminPiece,TAILLE_MAX,mimeAutorise} from '@/lib/supabase/storage';
export const inputClass='mt-1 w-full rounded-lg border border-navy-200 bg-white px-3 py-2 text-sm';
const buttonClass='rounded-lg bg-navy-800 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50';
const emptyMeter=():Meter=>({energy_type:'electricite',identifier:'',contract_expiry:'',address:'',postal_code:'',city:''});
class CommandRejected extends Error {}
async function command(action:string,id:string,data:Record<string,unknown>={},terrain=false){
 const r=await fetch(terrain?'/api/terrain/opportunites':'/api/partenaires/commandes',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,id,data})});
 const result=await r.json();if(r.status===400)throw new CommandRejected(result.error||'Demande refusée.');if(!r.ok)throw new Error('Transmission non confirmée. Vérifiez le suivi ACD avant de réessayer.');return result;
}
function Feedback({text}:{text:string}){return text?<p role="status" className="rounded-lg bg-amber-50 p-3 text-sm text-navy-900">{text}</p>:null;}
export function Field({label,...props}:React.InputHTMLAttributes<HTMLInputElement>&{label:string}){return <label className="block text-sm text-navy-700">{label}<input {...props} className={inputClass}/></label>;}
function MeterFields({meters,setMeters,full=false,company}:{meters:Meter[];setMeters:(m:Meter[])=>void;full?:boolean;company?:Record<string,string>}){
 const update=(i:number,patch:Partial<Meter>)=>setMeters(meters.map((m,n)=>n===i?{...m,...patch}:m));
 return <section className="space-y-3">
  <h2 className="font-semibold">Compteurs — PDL / PCE</h2>
  {meters.map((m,i)=><div key={i} data-meter={'Compteur '+(i+1)+' · '} className="grid gap-3 rounded-xl border border-navy-100 bg-navy-50 p-4 sm:grid-cols-2 lg:grid-cols-3">
   <div className="col-span-full flex flex-wrap items-center justify-between gap-2 text-sm">
    <strong>Compteur {i+1}</strong>
    {meters.length>1&&<button type="button" onClick={()=>setMeters(meters.filter((_,n)=>n!==i))} className="text-xs text-red-700">Retirer le compteur {i+1}</button>}
   </div>
   <label className="text-sm">Énergie
    <select className={inputClass} value={m.energy_type} onChange={e=>update(i,{energy_type:e.target.value as Meter['energy_type']})}>
     <option value="electricite">Électricité</option><option value="gaz">Gaz</option>
    </select>
   </label>
   <Field name={'identifier_'+i} label={(m.energy_type==='electricite'?'PDL':'PCE')+' (14 chiffres) *'} required inputMode="numeric" pattern="[0-9]{14}" value={m.identifier} onChange={e=>update(i,{identifier:e.target.value.replace(/\s/g,'')})}/>
   {full&&<>
    <Field label="Fin du contrat actuel *" type="date" required value={m.contract_expiry} onChange={e=>update(i,{contract_expiry:e.target.value})}/>
    {company?.company_address&&company.company_city&&company.company_postal_code&&<button type="button" className="col-span-full text-left text-sm font-medium text-star-700" onClick={()=>update(i,{address:company.company_address,postal_code:company.company_postal_code,city:company.company_city})}>Utiliser l’adresse du siège</button>}
    <Field label="Adresse du compteur *" required value={m.address} onChange={e=>update(i,{address:e.target.value})}/>
    <Field label="Code postal *" pattern="[0-9]{5}" inputMode="numeric" required value={m.postal_code} onChange={e=>update(i,{postal_code:e.target.value})}/>
    <Field label="Ville *" required value={m.city} onChange={e=>update(i,{city:e.target.value})}/>
   </>}
  </div>)}
  <button type="button" className="rounded-lg border border-navy-200 px-3 py-2 text-sm" onClick={()=>setMeters([...meters,emptyMeter()])}>+ Ajouter un compteur</button>
 </section>;
}
async function uploadFiles(prospectId:string,files:File[],type:'Facture'|'ACD'|'Contrat'|'Offre'){
 const db=createClient();
 for(const file of files){
  if(file.size>TAILLE_MAX||!mimeAutorise(file.type))throw new Error(`${file.name} : PDF, JPG ou PNG, 10 Mo maximum.`);
 }
 for(const file of files){
  const path=cheminPiece('prospect',prospectId,file.name);
  const {error}=await db.storage.from(BUCKET_PIECES).upload(path,file,{contentType:file.type,upsert:false});if(error)throw new Error(error.message);
  const {error:insertError}=await db.from('pieces_jointes').insert({type,prospect_id:prospectId,bucket_path:path,file_name:file.name,mime:file.type,taille:file.size});
  if(insertError){await db.storage.from(BUCKET_PIECES).remove([path]);throw new Error(insertError.message);}
 }
}
function opportunityValues(dossier?:Dossier):Record<string,string>{
 const fields=Object.fromEntries(Object.entries(dossier?.details??{}).filter(([,v])=>typeof v==='string')) as Record<string,string>;
 // Older drafts kept the signatory under the prospect field names.
 return {
  ...fields,
  raison_sociale:fields.raison_sociale||dossier?.company_name||'',
  siret:fields.siret||dossier?.siret||'',
  company_postal_code:fields.company_postal_code??fields.code_postal??'',
  signatory_first_name:fields.signatory_first_name??fields.prenom??'',
  signatory_last_name:fields.signatory_last_name??fields.nom??'',
  signatory_email:fields.signatory_email??fields.mail??'',
  signatory_phone:fields.signatory_phone??fields.tel_mobile??fields.tel_fixe??'',
 };
}

const companyFields=[
 ['raison_sociale','Raison sociale'],['company_address','Adresse du siège'],
 ['company_postal_code','Code postal du siège'],['company_city','Ville du siège']
];
const contactFields=[
 ['signatory_first_name','Prénom'],['signatory_last_name','Nom'],['signatory_email','E-mail'],
 ['signatory_phone','Téléphone'],['signatory_role','Fonction du signataire']
];

export function OpportunityForm({dossier,base='/partenaires',invoices=[],terrain=false}:{dossier?:Dossier;base?:string;invoices?:string[];terrain?:boolean}){
 const router=useRouter();
 const [id]=useState(()=>dossier?.id??crypto.randomUUID());
 const [values,setValues]=useState(()=>opportunityValues(dossier));
 const [meters,setMeters]=useState<Meter[]>(()=>dossier?.details.meters?.length
  ?dossier.details.meters.map(m=>({...emptyMeter(),...m})):[emptyMeter()]);
 const [busy,setBusy]=useState(false),[lookup,setLookup]=useState(false),[status,setStatus]=useState('');
 const attached=invoices;
 const set=(name:string,value:string)=>setValues(v=>({...v,[name]:value}));
 async function search(){
  setLookup(true);setStatus('');
  try{
   const r=await fetch((terrain?'/api/terrain/opportunites':'/api/partenaires/entreprise')+'?siret='+values.siret);
   const data=await r.json();if(!r.ok)throw new Error(data.error);
   setValues(v=>({...v,...data}));
  }catch(e){setStatus((e as Error).message);}finally{setLookup(false);}
 }

 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(busy||lookup)return;
  const form=e.currentTarget;
  const fileInput=form.elements.namedItem('factures') as HTMLInputElement;
  const files=Array.from(fileInput.files??[]);
  const invalid=Array.from(form.querySelectorAll('input[required]')).filter((el):el is HTMLInputElement=>
   el instanceof HTMLInputElement&&(!el.value.trim()||!el.validity.valid));
  if(invalid.length){
   const labels=invalid.map(el=>(el.closest('[data-meter]')?.getAttribute('data-meter')||'')+
     (el.labels?.[0]?.textContent?.replace(' *','')||el.name));
   setStatus('À compléter ou corriger pour la demande d’ACD · '+labels.join(', ')+'.');
   invalid[0].focus();
   invalid[0].setCustomValidity(invalid[0].name==='siret'?'Le SIRET est obligatoire et doit contenir exactement 14 chiffres.':'Champ obligatoire ou format incorrect.');
   invalid[0].reportValidity();
   invalid[0].setCustomValidity('');
   return;
  }
  if(files.some(f=>!f.size||f.size>TAILLE_MAX||!mimeAutorise(f.type))){
   setStatus('Vérifiez les factures. Chaque fichier doit être un PDF, JPG ou PNG non vide de 10 Mo maximum.');return;
  }
  setBusy(true);setStatus('');
  const uploads:{path:string;name:string}[]=[];
  let submitted=false;
  try{
   const clean=Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.trim()]));
   const data={...clean,siren:clean.siret.slice(0,9),signatory_capacity:clean.signatory_capacity||'representant_legal',
    meters:meters.map(m=>({...m,address:m.address?.trim(),city:m.city?.trim()}))};
   // Upload before the single atomic command. New prospects use the request UUID.
   for(const file of files){
    const extension=file.type==='application/pdf'?'pdf':file.type==='image/png'?'png':'jpg';
    const path='prospects/'+(dossier?.prospect_id??id)+'/acd/'+crypto.randomUUID()+'.'+extension;
    const {error}=await createClient().storage.from(BUCKET_PIECES).upload(path,file,{contentType:file.type,upsert:false});
    if(error)throw new Error('Ajout impossible pour '+file.name+'. Aucune demande transmise. Réessayez.');
    uploads.push({path,name:file.name});
   }
   submitted=true;
   const result=await command('submit',id,{...data,invoices:uploads},terrain);
   setStatus('Demande transmise à l’ADV.');
   router.replace(terrain?'/prospection/terrain?vue=fiche&retour=opportunites&id='+result.id:base+'/dossiers/'+id+(result.email?.failed?'?alerte=email':''));
   router.refresh();
  }catch(e){
   // A missing HTTP response can mean a successful commit. Never remove a
   // potentially attached invoice in that case. The same id makes retries safe.
   if(!submitted||e instanceof CommandRejected){
    if(uploads.length)await createClient().storage.from(BUCKET_PIECES).remove(uploads.map(f=>f.path)).catch(()=>null);
    setStatus((e as Error).message);
   }else setStatus('Transmission non confirmée. Vérifiez le suivi ACD avant de réessayer.');
   setBusy(false);
  }
 }
 function field([name,label]:string[]){
  const postal=name==='company_postal_code';
  return <Field key={name} name={name} label={label+' *'} required
   type={name==='signatory_email'?'email':name==='signatory_phone'?'tel':'text'}
   inputMode={postal?'numeric':undefined} pattern={postal?'[0-9]{5}':name==='signatory_email'?'.+@.+[.].+':undefined}
   placeholder={name==='signatory_role'?'Gérant, présidente…':undefined}
   value={values[name]??''} onChange={e=>set(name,e.target.value)}/>;
 }
 return <form noValidate onSubmit={submit} className="space-y-5 rounded-2xl border border-navy-100 bg-white p-4 sm:p-6">
  <h2 className="font-semibold">{dossier?'Demander une ACD à partir de cette archive':'Demander une ACD'}</h2>
  <p className="text-sm text-navy-700">Complétez les champs marqués * et joignez une facture. La fiche est enregistrée uniquement lors de la transmission à l’ADV.</p>
  <fieldset disabled={busy||lookup} className="min-w-0 space-y-5">
   <div className="flex flex-wrap items-end gap-3">
    <div className="min-w-36 flex-1"><Field name="siret" label="SIRET obligatoire (14 chiffres) *" inputMode="numeric" required pattern="[0-9]{14}" value={values.siret} onChange={e=>set('siret',e.target.value.replace(/\s/g,''))}/></div>
    <button type="button" className={buttonClass} onClick={search}>{lookup?'Recherche…':'Rechercher'}</button>
   </div>
   <div className="grid gap-4 sm:grid-cols-2">{companyFields.map(field)}</div>
   <h3 className="font-semibold">Signataire</h3>
   <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{contactFields.map(field)}
    <label className="text-sm">Qualité du signataire *
     <select className={inputClass} value={values.signatory_capacity||'representant_legal'} onChange={e=>set('signatory_capacity',e.target.value)}>
      <option value="representant_legal">Représentant légal</option><option value="mandataire">Mandataire</option>
     </select>
    </label>
   </div>
   <MeterFields full meters={meters} setMeters={setMeters} company={values}/>
   {attached.length>0&&<p className="break-all text-sm text-emerald-800">Factures jointes · {attached.join(', ')}</p>}
   <Field label={attached.length?'Ajouter une autre facture':'Facture (PDF, JPG ou PNG, 10 Mo maximum) *'} type="file" name="factures" multiple accept="application/pdf,image/png,image/jpeg" required={!attached.length}/>
   <InvoicePhoto field="factures" apply={(label,value)=>{
    if(label==='SIRET'){set('siret',value);return;}
    const energy_type=label==='PCE'?'gaz':'electricite';
    setMeters(current=>{
     if(current.some(m=>m.identifier===value&&m.energy_type===energy_type))return current;
     const index=current.findIndex(m=>!m.identifier);
     if(index===-1)return [...current,{...emptyMeter(),energy_type,identifier:value}];
     return current.map((m,i)=>i===index?{...m,energy_type,identifier:value}:m);
    });
   }}/>
   <label className="block text-sm">Commentaire<textarea className={inputClass} value={values.notes??''} onChange={e=>set('notes',e.target.value)}/></label>
  </fieldset>
  <Feedback text={status}/>
  <div className="flex flex-col gap-3 sm:flex-row sm:justify-end">
   <button type="submit" disabled={busy||lookup} className={buttonClass}>{busy?'Transmission…':'Demander l’envoi de l’ACD'}</button>
  </div>
 </form>;
}
export function QuoteForm({dossier,base='/partenaires'}:{dossier:Dossier;base?:string}){
 const router=useRouter();const [meters,setMeters]=useState<Meter[]>(dossier.details.meters?.length?dossier.details.meters:[emptyMeter()]);
 const [key,setKey]=useState(()=>crypto.randomUUID());const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 async function submit(e:React.FormEvent<HTMLFormElement>){e.preventDefault();const form=e.currentTarget;const f=new FormData(form);setBusy(true);setStatus('');try{
  await command('quote',dossier.id,{request_key:key,start_date:f.get('start_date'),end_date:f.get('end_date'),quote_date:f.get('quote_date'),comment:f.get('comment'),is_regie:f.has('is_regie'),offer_market:f.has('offer_market'),offer_other:f.has('offer_other'),meters});
  setKey(crypto.randomUUID());setStatus('Demande transmise à l’ADV.');form.reset();router.push(`${base}/dossiers/${dossier.id}?onglet=cotations`);router.refresh();
 }catch(e){setStatus((e as Error).message);}finally{setBusy(false);}}
 return <form onSubmit={submit} className="space-y-5 rounded-xl border border-navy-100 bg-white p-5"><h2 className="font-semibold">Nouvelle demande de cotation</h2><div className="grid gap-4 sm:grid-cols-3"><Field label="Début du nouveau contrat *" name="start_date" type="date" required/><Field label="Fin du nouveau contrat *" name="end_date" type="date" required/><Field label="Date de cotation souhaitée *" name="quote_date" type="date" required/></div><MeterFields meters={meters} setMeters={setMeters}/><div className="flex flex-wrap gap-5">{[['is_regie','Régie'],['offer_market','Marché'],['offer_other','Autre']].map(([name,label])=><label key={name} className="flex items-center gap-2 text-sm"><input type="checkbox" name={name}/>{label}</label>)}</div><label className="block text-sm">Commentaire *<textarea required maxLength={5000} name="comment" className={inputClass}/></label><Feedback text={status}/><button disabled={busy} className={buttonClass}>{busy?'Envoi…':'Demander une cotation'}</button></form>;
}
export function ResendAcd({id}:{id:string}){const [busy,setBusy]=useState(false),[status,setStatus]=useState('');return <div className="space-y-2"><button className={buttonClass} disabled={busy} onClick={async()=>{setBusy(true);try{await command('resend',id);setStatus('Demande de renvoi transmise.');}catch(e){setStatus((e as Error).message);}finally{setBusy(false);}}}>Demander le renvoi de l’ACD</button><Feedback text={status}/></div>;}
export function MessageForm({id,quotes,treatment=false}:{id:string;quotes:Quote[];treatment?:boolean}){
 const router=useRouter();const [kind,setKind]=useState('message'),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
 return <form className="space-y-3" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const f=new FormData(form);setBusy(true);try{await command('message',id,{kind,quote_id:f.get('quote_id'),body:f.get('body')});form.reset();setStatus('Message transmis.');router.refresh();}catch(e){setStatus((e as Error).message);}finally{setBusy(false);}}}><label className="block text-sm">Objet<select className={inputClass} value={kind} onChange={e=>setKind(e.target.value)}><option value="message">Message sur le dossier</option>{!treatment&&<option value="contrat">Demander l’envoi du contrat</option>}</select></label><label className="block text-sm">Cotation concernée<select name="quote_id" required={kind==='contrat'} className={inputClass}><option value="">Sélectionner une cotation</option>{quotes.map(q=><option key={q.id} value={q.id}>{q.start_date} → {q.end_date} · {q.meters.map(m=>m.identifier).join(', ')}</option>)}</select></label><textarea name="body" required maxLength={5000} aria-label="Message" placeholder="Précisez l’offre retenue et les informations utiles…" className={inputClass}/><Feedback text={status}/><button className={buttonClass} disabled={busy}>{busy?'Envoi…':'Envoyer le message'}</button></form>;
}
export function DocumentForm({prospectId,dossierId,admin=false}:{prospectId:string;dossierId:string;admin?:boolean}){
 const router=useRouter();const [busy,setBusy]=useState(false),[status,setStatus]=useState('');
 return <form className="flex flex-wrap items-end gap-3" onSubmit={async e=>{e.preventDefault();const form=e.currentTarget;const f=new FormData(form);setBusy(true);try{await uploadFiles(prospectId,(f.getAll('files') as File[]).filter(f=>f.size>0),f.get('type') as 'Facture'|'ACD'|'Contrat'|'Offre');if(admin)await command('documents',dossierId);form.reset();setStatus('Documents ajoutés.');router.refresh();}catch(e){setStatus((e as Error).message);}finally{setBusy(false);}}}><label className="text-sm">Type de document<select name="type" className={inputClass}><option>Facture</option><option>ACD</option><option>Contrat</option>{admin?<option>Offre</option>:null}</select></label><Field label="Fichiers" type="file" name="files" multiple required accept="application/pdf,image/png,image/jpeg"/><button className={buttonClass} disabled={busy}>Ajouter</button><Feedback text={status}/></form>;
}
export function NotificationActions({id,retry=false}:{id?:string;retry?:boolean}){
 const router=useRouter();const [status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 return <div><button disabled={busy} className="text-sm underline" onClick={async()=>{setBusy(true);try{if(retry){const r=await fetch('/api/partenaires/notifications',{method:'POST'});if(!r.ok)throw new Error('Relance impossible');const d=await r.json();setStatus(`${d.sent} envoyé(s), ${d.failed} échec(s).`);}else if(id){const r=await fetch('/api/notifications/lire',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id})});if(!r.ok)throw new Error('Mise à jour impossible');window.dispatchEvent(new Event('crm-notifications-changed'));}router.refresh();}catch(e){setStatus((e as Error).message);}finally{setBusy(false);}}}>{busy?'…':retry?'Relancer les mails en échec':'Marquer comme lu'}</button><Feedback text={status}/></div>;
}
