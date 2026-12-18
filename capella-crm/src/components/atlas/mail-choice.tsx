'use client';
import {useEffect,useState} from 'react';
import {createClient} from '@/lib/supabase/client';
import {Art,Jump,SearchBox,Empty} from './ui';
type Contact={id:string;mail:string|null;raison_sociale:string|null;nom:string|null;prenom:string|null};
export function MailChoice({messageId}:{messageId?:string}){
 const [q,set]=useState(''),[rows,show]=useState<Contact[]>([]),[info,message]=useState('');
 useEffect(()=>{
  let active=true;
  const timer=setTimeout(async()=>{
   const term=q.replace(/[^\p{L}\p{N} @.\-]/gu,'').trim().slice(0,100);
   let request=createClient().from('prospects').select('id,mail,raison_sociale,nom,prenom').is('deleted_at',null).not('mail','is',null);
   let deals=createClient().from('affaires').select('id,mail,raison_sociale,nom,prenom,prospect_id').is('deleted_at',null).not('mail','is',null);
   if(term){
    const search=['raison_sociale','mail','nom','prenom'].map(k=>k+'.ilike.%'+term+'%').join(',');
    request=request.or(search);deals=deals.or(search);
   }
   const [{data,error},contracts]=await Promise.all([request.order('updated_at',{ascending:false}).limit(30),deals.order('updated_at',{ascending:false}).limit(30)]);
   const customers=(contracts.data||[]).filter(a=>!data?.some(p=>p.id===a.prospect_id&&a.mail===p.mail)).map(a=>({...a,id:'affaire-'+a.id}));
   if(active){show([...(data||[]),...customers]);message(error?'Recherche indisponible.':'Aucun contact trouvé.')}
  },240);
  return()=>{active=false;clearTimeout(timer)};
 },[q]);
 return <><div className="bar row between"><h3>{messageId?'Choisir le dossier':'Choisir le destinataire'}</h3><SearchBox value={q} set={set} hint="Entreprise, nom, e-mail…"/><Jump to="/email" css="secondary">Retour</Jump></div><div className="panel table">{rows.length?rows.map(r=>messageId?<form key={r.id} method="post" action={"/api/ovh/messages/"+messageId} className="border-b py-2"><button className="text-left" name="target" value={r.id}>{r.raison_sociale||r.nom} · {r.mail} <strong>Rattacher</strong></button></form>:<Jump to={'/popup/email/'+r.id} css="event" key={r.id}><Art name="mark" id={r.id}/><span>{r.raison_sociale||[r.prenom,r.nom].join(' ')}<sub>{r.id.startsWith("affaire-")?"Client · ":""}{r.mail}</sub></span></Jump>):<Empty>{info||'Recherche…'}</Empty>}</div></>;
}
