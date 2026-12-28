'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import {EditTemplate} from './template-edit';
import {MailEditor,mailButton,mailInput} from './mail-editor';
import type {Recipient} from '@/lib/terrain-mail';
import {dayAfterVisit,personalize,slots,type MailContent,type Template} from '@/lib/mail-merge';

type Result={state:Recipient['state'];message:string};
type Props={batch:string;rows:Recipient[];templates:Template[];sender:{id:string;email:string}|null;today:string};
const panel='min-w-0 space-y-3 rounded-xl border border-navy-100 bg-white p-4';
const status={ready:'À préparer',failed:'Échec',sending:'Envoi à vérifier',sent:'Envoyé',uncertain:'À vérifier dans les envois'};
const dateLabel=(at:{day:string;hour:string})=>at.day.split('-').reverse().join('/')+' à '+at.hour;
const countLabel=(n:number)=>n+' e-mail'+(n>1?'s':'');
const available=(r:Recipient)=>r.eligible&&(r.state==='ready'||r.state==='failed');
const empty={subject:'',body:''};

export function TerrainMail({batch,rows,templates:initialTemplates,sender,today}:Props){
 const [templates,setTemplates]=useState(initialTemplates);
 const start=templates.find(t=>t.name==='Après ma visite')||templates[0];
 const [model,choose]=useState(start?.id||'');
 const [content,edit]=useState<MailContent>(start||empty);
 const [selected,select]=useState(()=>new Set(rows.filter(r=>available(r)&&!r.previous&&r.state==='ready').map(r=>r.id)));
 const [index,preview]=useState(0);
 const [action,setAction]=useState('Relancer si aucune réponse');
 const [day,setDay]=useState(dayAfterVisit(today));
 const [hour,setHour]=useState('09:00');
 const [interval,setIntervalMinutes]=useState(10);
 const [results,update]=useState<Record<string,Result>>({});
 const [review,confirm]=useState(false);
 const [running,run]=useState(true);
 const [notice,report]=useState('');
 const lock=useRef(false);
 const [refresh,checkAgain]=useState(0);
 const [remaining,setRemaining]=useState(0);
 const [summary,setSummary]=useState('');
 const endpoint='/api/terrain/envoi/lot?id='+encodeURIComponent(batch);
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>;
  const controller=new AbortController();
  async function poll(){
   try{
    const response=await fetch(endpoint,{cache:'no-store',signal:controller.signal});
    if(!response.ok)throw new Error();
    const data=await response.json() as {remaining:number;items:{id:string;state:Recipient['state']}[]};
    if(controller.signal.aborted)return;
    const pending=data.remaining>0;
    update(Object.fromEntries(data.items.map(item=>[item.id,{state:item.state,message:item.state==='failed'?'Vérifiez la boîte et le destinataire.':''}])));
    setRemaining(data.remaining);
    run(pending);
    if(pending){
     report('Lot confirmé · '+data.remaining+' en cours ou en attente. Vous pouvez quitter cette page.');
     timer=setTimeout(poll,5000);
    }else{
     if(refresh)report(summary||'Traitement terminé. Vérifiez les fiches et les relances avant tout nouvel envoi.');
     lock.current=false;
    }
   }catch{
    if(controller.signal.aborted)return;
    report('Suivi momentanément indisponible. Nouvelle vérification dans 10 secondes.');
    timer=setTimeout(poll,10000);
   }
  }
  void poll();
  return ()=>{controller.abort();clearTimeout(timer);};
 },[endpoint,refresh,summary]);
 const messages=rows.map((r,i)=>{
  const state=results[r.id]?.state||r.state;
  const merged=personalize(content,r.fields);
  const can=available({...r,state});
  const issue=merged.unknown.length?'Balises inconnues · '+merged.unknown.join(', '):
   merged.missing.length?'Champs manquants · '+merged.missing.join(', '):merged.invalid?'Vérifiez l’objet et le message.':'';
  return {...r,state,can,i,merged,issue,checked:can&&selected.has(r.id)};
 });
 const current=messages[index];
 const list=messages.filter(m=>m.checked);
 const schedule=slots(day,hour,interval,list.length);
 const planning=new Map(list.map((r,i)=>[r.id,schedule[i]]));
 const invalid=list.filter(m=>m.issue);
 const retry=list.filter(m=>m.previous).length;
 const ready=!!sender&&list.length>0&&!invalid.length&&!!action.trim()&&day>=today&&schedule.length===list.length;
 const sent=messages.filter(m=>m.state==='sent').length;
 const issues=messages.filter(m=>['failed','uncertain','sending'].includes(m.state)).length;
 const previewAt=planning.get(current.id);
 const disabled=running||review;
 const selectNew=()=>select(new Set(messages.filter(r=>r.can&&!r.previous&&r.state==='ready').map(r=>r.id)));
 function toggle(id:string){
  const next=new Set(selected);
  if(next.has(id))next.delete(id);else next.add(id);
  select(next);
 }
 async function deliver(){
  if(!sender||!review||!ready||lock.current)return;
  lock.current=true;run(true);confirm(false);report('Enregistrement du lot…');
  const messages=list.map(row=>({id:row.id,version:row.version,previous:row.previous,accountId:sender.id,templateId:model,
   subject:content.subject,body:content.body,preview:{subject:row.merged.subject,body:row.merged.body},action,...planning.get(row.id)}));
  try{
   const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmed:true,messages})});
   if(!response.ok&&response.status!==409){
    report((await response.json()).message||'Lot non confirmé. Vérifiez les informations.');
    lock.current=false;run(false);return;
   }
   if(response.status===409){setSummary((await response.json()).message);checkAgain(x=>x+1);return;}
   setSummary('');select(new Set());
   report('Lot confirmé. Vous pouvez quitter cette page.');
  }catch{report('Connexion interrompue. Vérification du lot…');}
  checkAgain(x=>x+1);
 }
 async function cancel(){
  try{
   const response=await fetch(endpoint,{method:'DELETE'});
   if(!response.ok)throw new Error();
   setSummary('Envois non commencés annulés. Les messages déjà traités restent sur les fiches.');checkAgain(x=>x+1);
  }catch{report('Arrêt non confirmé. Vérifiez le suivi du lot.');}
 }
 return <>
  <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-navy-800 p-4 text-white">
   <div className="break-all font-semibold">{sender?.email||'Boîte OVH à connecter'}</div>
   <span>{rows.length} au total · {sent} envoyé{sent>1?'s':''} · {issues} à vérifier</span>
   {notice&&<p role="status" className="w-full">{notice}</p>}
   {running&&remaining>0&&<button className="underline" onClick={cancel}>Arrêter après cet e-mail</button>}
  </section>
  <div className="grid items-start gap-4 lg:grid-cols-[minmax(280px,0.8fr)_minmax(0,1.2fr)]">
   <aside className={panel}>
    <h2 className="text-base font-bold">Destinataires · {list.length} sélectionné{list.length>1?'s':''}</h2>
    <div className="flex flex-wrap gap-3 text-xs font-semibold text-star-700">
     <button disabled={disabled} onClick={selectNew}>Sélectionner les nouveaux</button>
     <button disabled={disabled} onClick={()=>select(new Set())}>Tout décocher</button>
    </div>
    <div className="max-h-64 divide-y overflow-y-auto lg:max-h-[560px]">
     {messages.map(r=><div key={r.id} className={'flex items-start gap-2 rounded-lg p-2 '+(current.id===r.id?'bg-star-50':'')}>
      <input type="checkbox" className="mt-1" aria-label={'Inclure '+r.recipient} checked={r.checked} disabled={!r.can||disabled} onChange={()=>toggle(r.id)}/>
      <button type="button" className="min-w-0 flex-1 text-left [overflow-wrap:anywhere]" onClick={()=>preview(r.i)}>
       <span className="block font-semibold">{r.fields.entreprise||r.fields.contact}</span>
       <span>{r.recipient}</span>
       <span className={'block text-xs '+(r.state==='sent'?'text-emerald-800':r.issue||r.previous||r.state!=='ready'?'text-amber-800':'text-grey-brand')}>
        {r.state!=='ready'?status[r.state]:!r.can?'Fiche modifiée ou fermée':r.previous?'Envoi antérieur à vérifier':r.issue|| (planning.get(r.id)?'Relance le '+dateLabel(planning.get(r.id)!):'Non sélectionné')}
       </span>
       {results[r.id]?.message&&<span className="block text-xs text-amber-900">{results[r.id].message}</span>}
      </button>
     </div>)}
    </div>
   </aside>
   <div className="min-w-0 space-y-4">
    <fieldset disabled={disabled} className={panel}>
     <label className="block font-semibold">Modèle d’e-mail
      <select className={mailInput} value={model} onChange={e=>{choose(e.target.value);edit(templates.find(t=>t.id===e.target.value)||empty);}}>
       <option value="">Message libre</option>{templates.map(t=><option key={t.id} value={t.id}>{t.name}{t.personal?' · Ma version':''}</option>)}
      </select>
     </label>
     <EditTemplate key={model} template={templates.find(t=>t.id===model)} initial={content} disabled={disabled}
      onSaved={updated=>{setTemplates(list=>list.map(t=>t.id===updated.id?updated:t));edit(updated);}}/>
     <MailEditor value={content} onChange={edit}/>
     <p className="text-xs text-grey-brand">Le texte ci-dessus s’applique à ce lot. Pour le réutiliser, cliquez sur « Modifier le modèle » puis « Enregistrer ma version ». La signature est ajoutée à l’envoi.</p>
    </fieldset>
    <section className={panel+' [overflow-wrap:anywhere]'}>
     <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>Aperçu {index+1} / {messages.length}</strong>
      <div className="flex gap-4 font-semibold text-star-700">
       <button disabled={!index} onClick={()=>preview(index-1)} className="disabled:opacity-40">← Précédent</button>
       <button disabled={index+1===messages.length} onClick={()=>preview(index+1)} className="disabled:opacity-40">Suivant →</button>
      </div>
     </div>
     <Link className="block text-star-700 underline" target="_blank" rel="noopener" href={'/prospection/terrain?vue=fiche&retour=visites&id='+current.prospect_id}>{current.recipient} ↗</Link>
     {current.issue&&<p className="text-red-700">{current.issue}</p>}
     {current.merged.fallbacks.length>0&&<p className="text-xs text-amber-900">Valeur de secours utilisée · {current.merged.fallbacks.join(', ')}</p>}
     <p className="border-t pt-3 font-semibold">{current.merged.subject}</p>
     <p className="whitespace-pre-wrap">{current.merged.body}</p>
     {previewAt&&<p className="text-xs text-grey-brand">Relance le {dateLabel(previewAt)}</p>}
    </section>
    <fieldset className={panel} disabled={disabled}>
     <label className="block font-semibold">Prochaine action après envoi<input className={mailInput} value={action} onChange={e=>setAction(e.target.value)} maxLength={185} required/></label>
     <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
      <label className="min-w-0">Première relance<input className={mailInput} type="date" min={today} value={day} onChange={e=>setDay(e.target.value)}/></label>
      <label>Heure de Paris<input className={mailInput} type="time" value={hour} onChange={e=>setHour(e.target.value)}/></label>
      <label>Espacement<select className={mailInput} value={interval} onChange={e=>setIntervalMinutes(Number(e.target.value))}>
       {[0,10,15,30].map(n=><option key={n} value={n}>{n?n+' min':'Même heure'}</option>)}
      </select></label>
     </div>
     <p className="text-xs text-grey-brand">Les rappels remplacent la prochaine action des fiches envoyées. Au-delà de 18 h, la série reprend à 9 h le jour ouvré suivant. Aucun second e-mail automatique.</p>
     {schedule.length>1&&<p>Dernière relance le {dateLabel(schedule[schedule.length-1])}</p>}
     {(day<today||!hour||!action.trim())&&<p role="alert" className="text-red-700">Vérifiez la prochaine action, la date et l’heure.</p>}
    </fieldset>
    {!running&&<section className={panel}>
     {invalid.length>0&&<div role="alert" className="text-red-700">
      <button className="font-semibold underline" onClick={()=>preview(invalid[0].i)}>À corriger · {countLabel(invalid.length)}</button>
      <p>{invalid[0].issue}</p>
      <button className="underline" onClick={()=>select(new Set(list.filter(r=>!r.issue).map(r=>r.id)))}>Décocher ces destinataires</button>
     </div>}
     {retry>0&&<p className="text-amber-900">Vérifiez les échanges précédents pour {retry} des contacts sélectionnés.</p>}
     {review?<div className="space-y-3">
      <p className="break-words font-semibold">Envoyer maintenant {countLabel(list.length)} depuis {sender?.email} ?</p>
      <p>Chaque destinataire recevra uniquement son message. Après confirmation du lot, vous pouvez fermer cette page. Les envois continuent en arrière-plan.</p>
      <div className="flex flex-wrap gap-4"><button className={mailButton} disabled={!ready} onClick={()=>void deliver()}>Confirmer l’envoi de {countLabel(list.length)}</button>
       <button className="font-semibold" onClick={()=>confirm(false)}>Modifier</button></div>
     </div>:<button className={mailButton} disabled={!ready} onClick={()=>confirm(true)}>Vérifier l’envoi de {countLabel(list.length)}</button>}
     {sent===rows.length&&<Link className="block font-semibold text-star-700" href="/prospection/terrain?vue=visites">Voir les relances dans Mes visites →</Link>}
    </section>}
   </div>
  </div>
 </>;
}
