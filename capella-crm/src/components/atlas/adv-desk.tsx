'use client';
import {quoteLabels,quoteStep,type Followup} from '@/lib/domain/supplier-quote';
import {SupplierTracking} from './supplier-tracking';
import {useState} from 'react';
import {ArrowRight,ChevronRight,Clock3,Inbox,AlarmClock,CalendarDays,CalendarClock,Files,Flame,Zap,ArrowUpRight,ListFilter} from 'lucide-react';
import {Art,Jump,SearchBox,Empty,dateFR,norm,stamp} from './ui';
import {ComparisonUpload} from './comparison-upload';
import {AcdRequestStatus} from '@/components/acd-request-status';
import type {Deal} from './sales-data';
export type QueueDocument={id:string;file_name:string;type:string;prospect_id:string|null;affaire_id:string|null};
export type QuoteFacts={tracking?:Followup;start:string|null;end:string|null;due?:string;points:string[];options?:string;partner?:string;comment?:string};
type Meter={request_id:string;energy_type:string;identifier:string;contract_expiry:string|null;city:string|null};
export function AdvDesk({vue,rows,meters,today,query,documents=[],warning,facts={}}:{facts?:Record<string,QuoteFacts>;documents?:QueueDocument[];warning?:string;vue:string;rows:Deal[];meters:Meter[];today:string;query:string}){
 const [q,setQ]=useState(query),[bucket,setBucket]=useState(0),[pick,setPick]=useState(''),[owner,setOwner]=useState(''),[tab,setTab]=useState(0);
 const [shared,setShared]=useState('');
 const confirmation=shared&&<p role="status" className="sharedNotice">Comparatif de {shared} disponible dans le CRM pour le responsable du dossier.</p>;
 const inbox=!['acd','cotations','contrats','historique'].includes(vue);
 const archive=vue==='historique';
 const state=(d:Deal)=>quoteStep(d.pdf,facts[d.id]?.tracking);
 const fresh=(d:Deal)=>d.step===2&&state(d)==='new';
 const wait=(d:Deal)=>d.request==='envoyee'||d.step===2&&state(d)==='waiting';
 const pricing=(d:Deal)=>d.step===2?quoteLabels[state(d)]:d.stage;
 const tracking=(d:Deal)=>d.step===2&&!d.pdf&&<SupplierTracking key={d.id+'-'+facts[d.id]?.tracking?.revision} id={d.id} tracking={facts[d.id]?.tracking}/>;
 const all=rows.map(d=>({...d,date:facts[d.id]?.due||d.date})).sort((a,b)=>
   Number(wait(a))-Number(wait(b))||Number(b.request==='a_traiter')-Number(a.request==='a_traiter')||
   (a.date||'9999').localeCompare(b.date||'9999')||(b.created||'').localeCompare(a.created||''));
 const late=(d:Deal)=>!wait(d)&&!!d.date&&d.date<today;
 const filters=inbox?[(d:Deal)=>d.step!==2||fresh(d),(d:Deal)=>d.step===1&&!wait(d),fresh,(d:Deal)=>d.step===3,wait]:
  vue==='cotations'?[fresh,(d:Deal)=>state(d)==='waiting',(d:Deal)=>state(d)==='review',(d:Deal)=>state(d)==='shared',()=>true]:
  [()=>true,(d:Deal)=>!wait(d),(d:Deal)=>d.date===today,wait,late];
 const reset=()=>{setBucket(0);setQ('');setOwner('');setPick('');setTab(0)};
 const searched=all.filter(d=>(!owner||d.owner===owner)&&norm([d.name,d.owner,d.ref,d.identifier,d.person,d.stage,pricing(d)].join(' ')).includes(norm(q.trim())));
 const list=searched.filter(filters[bucket]);
 const d=list.find(r=>r.id===pick)||list[0];
 const pieces=d?documents.filter(p=>p.affaire_id?p.affaire_id===d.id:!!d.lead&&p.prospect_id===d.lead):[];
 if(d?.pdf&&!pieces.some(p=>p.id===d.pdf?.id))pieces.push({...d.pdf,type:'Offre',prospect_id:null});
 const acd=d?.request&&d.lead&&d.request!=='annulee'?'/api/acd/'+d.lead+'/telecharger?demande='+d.id:null;
 const title=({acd:'Demandes ACD',cotations:'Cotations',contrats:'Contrats',historique:'Historique'} as Record<string,string>)[vue]||'File de traitement';
 const badge=(r:Deal)=><span className={'pill '+(r.request?'purple':r.pdf?'mint':'blue')}>{pricing(r)}</span>;
 const subtasks=inbox?['File active','ACD à préparer','Nouvelles cotations','Contrats','En attente']:['Tous','À traiter','Aujourd’hui','En attente','En retard'];
 const tips=inbox?['Préparation et envoi','À envoyer au fournisseur','Accords clients','Signature ou comparatif']:['Action ADV','Échéances du jour','Tous les retours','Relance dépassée'];
 const detail=d?facts[d.id]:undefined;
 const tools=<div className="queueFilters"><SearchBox value={q} set={v=>{setQ(v);setTab(0)}} hint="Nom, SIRET, référence…"/><select aria-label="Demandeur" value={owner} onChange={e=>{setOwner(e.target.value);setTab(0)}}><option value="">Demandeur</option>{[...new Set(all.map(d=>d.owner))].map(s=><option key={s}>{s}</option>)}</select><button title="Effacer les filtres" className="square" onClick={reset}><ListFilter size={17}/></button></div>;
 const read=d?meters.filter(m=>m.request_id===(d.acdId||d.id)):[];
 if(vue==='cotations')return <main className="wrap">
  <div className="queueTitle lineup"><div><h1>Demandes de cotation</h1><p>Ventes, Terrain et Apporteurs · Ouvrez la demande pour consulter les pièces et déposer le comparatif.</p></div><div className="row queueDate"><CalendarDays size={16}/> {stamp(today)}</div></div>
  {confirmation}{warning&&<p role="status">{warning}</p>}
  <section className="panel pricingBoard">
   <div className="pricingTools">{tools}<div className="prospectTabs">{['Nouvelles demandes','En attente du comparatif','À vérifier','PDF transmis','Toutes'].map((l,i)=><button key={l} className={bucket===i?'selected':''} aria-pressed={bucket===i} onClick={()=>setBucket(i)}>{l} <small>{searched.filter(filters[i]).length}</small></button>)}</div></div>
   <div className="pricingLine pricingLabels"><span>Entreprise et demandeur</span><span>Période du contrat</span><span>Cotation souhaitée</span><span>Comparatif</span></div>
   {list.map(r=>{
    const f=facts[r.id],points=f?.points.length?f.points:meters.filter(m=>m.request_id===r.acdId).map(m=>(m.energy_type==='gaz'?'PCE ':'PDL ')+m.identifier);
    return <article className="pricingLine" key={r.id}>
     <div><b>{r.name}</b><sub>{r.owner} · {r.ref||r.identifier}</sub>
      <Jump to={r.url} css="textLink">{r.pdf?'Ouvrir le dossier':state(r)==='review'?'Vérifier la demande':'Traiter la demande'} <ArrowUpRight size={14}/></Jump>
      <details><summary>Aperçu de la demande</summary><p>{r.person} · {r.identifier}</p><p>{points.join(' · ')}</p><p>{f?.options}</p><p>{f?.comment||r.notes}</p>
       {f?.partner&&<Jump css="textLink" to={'/adv/apporteurs/dossiers/'+f.partner+'?onglet=documents'}>Documents et échanges</Jump>}</details>
     </div>
     <div><span className="pricingCaption">Contrat</span>{f?.start?dateFR(f.start):'Début à préciser'} → {dateFR(f?.end||r.expiry)}<sub>{r.energy||'Énergie à préciser'}{r.mwh?' · '+r.mwh+' MWh':''}</sub></div>
     <div><span className="pricingCaption">Cotation</span><b>{f?.due?dateFR(f.due):'Non précisée'}</b><sub>{!f?.due&&r.date?'Relance le '+dateFR(r.date):'Demande du '+dateFR(r.created)}</sub><span className={'pill '+(r.pdf?'mint':fresh(r)?'blue':'gold')}>{pricing(r)}</span>
      {f?.due&&f.due<today&&!r.pdf&&<sub>Échéance dépassée</sub>}</div>
     <div className="space-y-3">{tracking(r)}
      {r.pdf||state(r)==='waiting'?<ComparisonUpload key={r.id} deal={r.id} company={r.name} owner={r.owner} pdf={r.pdf} onShared={setShared}/>:<Jump to={r.url} css="textLink">Récapitulatif et pièces <ArrowUpRight size={14}/></Jump>}
     </div>
    </article>
   })}
   {!list.length&&<Empty>{bucket===0?'Aucune nouvelle demande.':'Aucune cotation dans cette sélection.'} <button className="textLink" onClick={()=>{reset();setBucket(4)}}>Voir toutes les cotations</button></Empty>}
  </section>
 </main>;
 return <main className="wrap">
 <div className="queueTitle lineup"><div><h1>{title}</h1><p>{list.length} {list.length===1?'dossier':'dossiers'} · {list.filter(d=>d.date===today).length} échéances aujourd’hui</p></div>{inbox?<Jump to="/adv?vue=cotations" css="primary"><Files size={16}/>Demandes de cotation · {all.filter(fresh).length} à envoyer <ArrowRight size={16}/></Jump>:<div className="row queueDate"><CalendarDays size={16}/> {stamp(today)}</div>}</div>
 {!archive&&<div className="queueMetrics">{[Inbox,Files,Clock3,AlarmClock].map((Icon,n)=><button key={n} className={'panel queueMetric'+(bucket===n+1?' chosen':'')} aria-pressed={bucket===n+1} onClick={()=>{setBucket(bucket===n+1?0:n+1);setPick('');setTab(0)}}>
 <span className={'advIcon '+['blue','purple','gold','red'][n]}><Icon size={20}/></span><div><b>{searched.filter(filters[n+1]).length}</b><span>{subtasks[n+1]}</span><sub>{tips[n]}</sub></div></button>)}</div>}
 {confirmation}
 {warning&&<p role="status">{warning}</p>}
 <div className="queueDesk"><section className="panel queueQueue"><div className="qTools">
 <div className="lineup"><h2>{subtasks[bucket]} <small>{list.length}</small></h2><Jump css="textLink" to={vue==='acd'?'/admin/acd?vue=detail':'/adv?vue=detail'}>{vue==='acd'?'Toutes les ACD':'Gestion des affaires'} <ArrowUpRight size={14}/></Jump></div>
 {tools}</div>
 <div className="queueItem labels"><span>Entreprise / Demandeur</span><span>Traitement</span><span>Échéance</span></div>
 <div className="queueScroll">{list.map(r=><button data-adv-row key={r.id} aria-pressed={r===d} className={'queueItem'+(r===d?' active':'')} onClick={()=>{setPick(r.id);setTab(0);if(innerWidth<1000)requestAnimationFrame(()=>document.getElementById('detail')?.scrollIntoView({block:'start'}))}}>
 <span className="row co"><Art name="mark" id={r.id}/><span>{r.name}<sub>{r.owner}{r.ref?' · '+r.ref:''}</sub></span></span><span>{badge(r)}<sub>{r.step===2?fresh(r)?'Envoyer au fournisseur':'Déposer le comparatif':r.next}</sub></span><span className={'queueDue '+(late(r)?'late':'')}>{r.date===today?'Aujourd’hui':dateFR(r.date).slice(0,5)}<sub>{late(r)?'En retard':''}</sub></span><ChevronRight size={15}/></button>)}{!list.length&&<Empty>{all.length?<><span>Aucun résultat avec ces filtres. </span><button className="textLink" onClick={reset}>Réinitialiser</button></>:<>Aucune demande dans cette rubrique. <Jump css="textLink" to="/adv">Toute la file</Jump></>}</Empty>}</div>
 </section>
 {d&&<article className="panel queueDetail" id="detail">
 <div className="queueTop"><div className="lineup"><div className="row"><Art name="mark" id={d.id}/><div><h2>{d.name}</h2><sub>{[d.ref,d.city].filter(Boolean).join(' · ')}</sub></div></div>{badge(d)}</div><div className="lineup actors"><Jump to={d.url} css="textLink">{d.owner} <ArrowUpRight size={14}/></Jump></div></div>
 <div className="queueNext"><div className="lineup"><span className="eyebrow">Traitement ADV</span><span className={'row '+(late(d)?'late':'')}><CalendarClock size={15}/>{dateFR(d.date)}</span></div>
 <div className="row">{d.request?<div className="native"><AcdRequestStatus key={d.id+d.request} requestId={d.id} initial={d.request}/></div>:d.step===2?<div className="space-y-3">{tracking(d)}{fresh(d)?<Jump to={d.url} css="primary">Traiter la demande <ArrowRight size={15}/></Jump>:<ComparisonUpload key={d.id} deal={d.id} company={d.name} owner={d.owner} pdf={d.pdf} onShared={setShared}/>}</div>: <Jump to={d.url} css="primary">Ouvrir le dossier <ArrowRight size={15}/></Jump>}</div></div>
 <div className="prospectTabs">{['Demande','Documents','Notes','Historique'].map((l,i)=><button key={l} className={tab===i?'selected':''} onClick={()=>setTab(i)}>{l}</button>)}</div>
 <div className="queueInfo">{d.step===1&&<p className="mb-3 text-sm">Envoi et signature dans le CRM externe. Confirmez ici chaque étape une fois réalisée.</p>}{d.step===2&&<p className="mb-3 text-sm">{fresh(d)?'Consultez la demande puis effectuez la cotation sur la plateforme fournisseur.':'Déposez ici le PDF du fournisseur pour le commercial.'}</p>}{tab===0?<><div className="lineup"><b>Entreprise et signataire</b>{d.step===1&&<span className="pill gold">Cotation verrouillée</span>}</div>
 {detail&&<div className="quoteBrief"><b>Contrat du {dateFR(detail.start||'')} au {dateFR(detail.end||'')}</b><p>{detail.points.join(' · ')}</p>{detail.due&&<p>Cotation souhaitée le {dateFR(detail.due)}</p>}<p>{detail.options}</p><p>{detail.comment}</p></div>}
 <div className="twoCol">{[[d.identifier?.length===9?'SIREN':'SIRET',d.identifier],['Signataire',d.person],['E-mail',d.mail],['Téléphone',d.phone],['Fournisseur actuel',d.supplier],['Siège',d.city]].map(([label,v])=><span key={label}>{label}<b>{v||'Non renseigné'}</b></span>)}</div>
 {read.map(m=><div className="row meterLine" key={m.identifier}><span className="advIcon blue">{m.energy_type==='gaz'?<Flame size={16}/>:<Zap size={16}/>}</span><div>{m.identifier}<sub>{m.city}</sub></div><div>Fin de contrat<sub>{dateFR(m.contract_expiry||'')}</sub></div></div>)}</>:tab===1?<div className="queueFiles">
  {acd&&<a href={acd} target="_blank" rel="noopener" className="textLink">Télécharger la fiche ACD</a>}
  {pieces.map(p=><a key={p.id} href={'/pieces/'+p.id} target="_blank" rel="noopener" className="textLink">{p.type} · {p.file_name}</a>)}
  {!pieces.length&&<p>Aucune pièce jointe disponible.</p>}
  {d.lead&&<Jump css="textLink" to={'/adv/'+d.lead+'?vue=contact'}>Pièces et coordonnées <ArrowUpRight size={14}/></Jump>}
 </div>:tab===2?<p>{d.notes||'Aucune note.'}</p>:tab===3?<p>Demande reçue le {dateFR(d.created)} · {d.stage}</p>:null}
 {detail?.partner&&<Jump css="textLink" to={'/adv/apporteurs/dossiers/'+detail.partner+'?onglet=documents'}>Échanges du dossier <ArrowUpRight size={14}/></Jump>}
 <Jump css="textLink" to={d.url}>Voir le dossier complet <ArrowRight size={15}/></Jump></div>
 </article>}</div></main>
}
