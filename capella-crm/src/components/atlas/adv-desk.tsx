'use client';
import {useSearchParams} from 'next/navigation';
import type {readAdvQueue} from './adv-queue';
import {switchQuoteTab} from './quote-navigation';
import styles from './quotation-board.module.css';
import {quoteLabels,quoteStep,quoteView,quoteTabs,quoteHref,type Followup} from '@/lib/domain/supplier-quote';
import {SupplierTracking} from './supplier-tracking';
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {SalesList} from './sales-list';
import {RefreshCw,ArrowRight,ChevronRight,Clock3,Inbox,AlarmClock,CalendarDays,CalendarClock,Files,Flame,Zap,ArrowUpRight,ListFilter} from 'lucide-react';
import {Art,Jump,SearchBox,Empty,dateFR,norm,stamp} from './ui';
import {ComparisonUpload} from './comparison-upload';
import {AcdRequestStatus} from '@/components/acd-request-status';
import type {Deal} from './sales-data';
export type QueueDocument={id:string;file_name:string;type:string;prospect_id:string|null;affaire_id:string|null};
export type QuoteFacts={tracking?:Followup;start:string|null;end:string|null;due?:string;points:string[];options?:string;partner?:string;comment?:string};
type Meter={request_id:string;energy_type:string;identifier:string;contract_expiry:string|null;city:string|null};
type Snapshot=Awaited<ReturnType<typeof readAdvQueue>>;
const wait=(d:Deal)=>d.request==='envoyee';

export function LiveQuoteDesk({initial,account}:{initial:Snapshot;account:string}){
 const params=useSearchParams();
 const vue=quoteView(params.get('vue'))?.view||'cotations';
 const focus=params.get('dossier')||'';
 const query=params.get('q')||'';
 const [update,setUpdate]=useState<{base:Snapshot;data:Snapshot}|null>(null);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState('');
 const lastRead=useRef(0);
 const pending=useRef<AbortController|null>(null);
 // A server-side change (classification or PDF) supersedes every earlier read.
 const data=update?.base===initial?update.data:initial;
 useEffect(()=>{
  lastRead.current=Date.now();
  return ()=>{pending.current?.abort();pending.current=null};
 },[initial]);

 // Keep slow refreshes outside the router so tab clicks never wait behind them.
 const refresh=useCallback(async()=>{
  if(pending.current)return;
  const controller=new AbortController();
  pending.current=controller;
  lastRead.current=Date.now();
  setLoading(true);
  setError('');
  const timeout=window.setTimeout(()=>controller.abort(),15000);
  try{
   const response=await fetch('/api/adv/cotations',{cache:'no-store',signal:controller.signal,headers:{'x-atlas-account':account}});
   if(response.redirected||response.status===401||response.status===403){window.location.reload();return}
   if(!response.ok)throw new Error();
   const next:Snapshot=await response.json();
   if(!controller.signal.aborted){
    lastRead.current=Date.now();
    setUpdate({base:initial,data:next});
   }
  }catch{
   if(pending.current===controller)setError('Actualisation impossible. Les dernières données chargées restent affichées. Réessayez.');
  }finally{
   window.clearTimeout(timeout);
   if(pending.current===controller)pending.current=null;
   if(!pending.current)setLoading(false);
  }
 },[account,initial]);

 useEffect(()=>{
  const check=()=>{if(Date.now()-lastRead.current>=60_000)void refresh()};
  check();
  window.addEventListener('focus',check);
  return ()=>window.removeEventListener('focus',check);
 },[vue,refresh]);

 const refreshButton=<button type="button" className="secondary" onClick={refresh} disabled={loading} aria-busy={loading}>
  <RefreshCw size={15} aria-hidden="true"/>{loading?'Actualisation…':'Actualiser'}
 </button>;
 return <AdvDesk {...data} key={JSON.stringify([vue,query,focus])} vue={vue} query={query} focus={focus}
  warning={[data.warning,error].filter(Boolean).join(' ')} refreshButton={refreshButton}/>;
}

export function AdvDesk({vue,rows,meters,today,query,documents=[],warning,facts={},focus='',refreshButton}:{refreshButton?:ReactNode;focus?:string;facts?:Record<string,QuoteFacts>;documents?:QueueDocument[];warning?:string;vue:string;rows:Deal[];meters:Meter[];today:string;query:string}){
 const [q,setQ]=useState(query),[bucket,setBucket]=useState(0),[pick,setPick]=useState(''),[owner,setOwner]=useState(''),[tab,setTab]=useState(0);
 const [shared,setShared]=useState('');
 const confirmation=shared&&<p role="status" className="sharedNotice">Comparatif de {shared} disponible dans le CRM pour le responsable du dossier.</p>;
 const board=quoteView(vue);
 const inbox=!board&&!['acd','contrats','historique'].includes(vue);
 const archive=vue==='historique';
 const state=(d:Deal)=>quoteStep(d.pdf,facts[d.id]?.tracking);
 const fresh=(d:Deal)=>d.step===2&&state(d)==='new';
 const pricing=(d:Deal)=>d.step===2?quoteLabels[state(d)]:d.stage;
 const tracking=(d:Deal)=>d.step===2&&!d.pdf&&<SupplierTracking key={d.id+'-'+facts[d.id]?.tracking?.revision} id={d.id} tracking={facts[d.id]?.tracking}/>;
 const all=useMemo(()=>rows.map(d=>({...d,date:facts[d.id]?.due||d.date})).sort((a,b)=>
   Number(b.id===focus)-Number(a.id===focus)||Number(wait(a))-Number(wait(b))||Number(b.request==='a_traiter')-Number(a.request==='a_traiter')||
   (a.date||'9999').localeCompare(b.date||'9999')||(b.created||'').localeCompare(a.created||'')),[rows,facts,focus]);
 const byRequest=useMemo(()=>{
  const groups=new Map<string,Meter[]>();
  for(const meter of meters){
   const group=groups.get(meter.request_id);
   if(group)group.push(meter);
   else groups.set(meter.request_id,[meter]);
  }
  return groups;
 },[meters]);
 const late=(d:Deal)=>!wait(d)&&!!d.date&&d.date<today;
 const filters=inbox?[(d:Deal)=>d.step!==2||fresh(d),(d:Deal)=>d.step===1&&!wait(d),fresh,(d:Deal)=>d.step===3,wait]:
  [()=>true,(d:Deal)=>!wait(d),(d:Deal)=>d.date===today,wait,late];
 const reset=()=>{setBucket(0);setQ('');setOwner('');setPick('');setTab(0)};
 const index=useMemo(()=>all.map(d=>norm([d.name,d.owner,d.ref,d.identifier,d.person,d.stage,
   d.step===2?quoteLabels[quoteStep(d.pdf,facts[d.id]?.tracking)]:d.stage].join(' '))),[all,facts]);
 const term=norm(q);
 const searched=useMemo(()=>all.filter((d,i)=>(!owner||d.owner===owner)&&(!term||index[i].includes(term))),[all,owner,term,index]);
 const list=board?searched.filter(r=>r.step===2&&state(r)===board.step):searched.filter(filters[bucket]);
 const focused=board&&list.find(r=>r.id===focus);
 const d=list.find(r=>r.id===pick)||list[0];
 const pieces=d?documents.filter(p=>p.affaire_id?p.affaire_id===d.id:!!d.lead&&p.prospect_id===d.lead):[];
 if(d?.pdf&&!pieces.some(p=>p.id===d.pdf?.id))pieces.push({...d.pdf,type:'Offre',prospect_id:null});
 const acd=d?.request&&d.lead&&d.request!=='annulee'?'/api/acd/'+d.lead+'/telecharger?demande='+d.id:null;
 const title=({acd:'Demandes ACD',cotations:'Cotations',contrats:'Contrats',historique:'Historique'} as Record<string,string>)[vue]||'File de traitement';
 const badge=(r:Deal)=><span className={'pill '+(r.request?'purple':r.pdf?'mint':'blue')}>{pricing(r)}</span>;
 const subtasks=inbox?['File active','ACD à préparer','Demandes de cotation','Contrats','ACD envoyées']:['Tous','À traiter','Aujourd’hui','En attente','En retard'];
 const tips=inbox?['Préparation et envoi','À envoyer au fournisseur','Accords clients','Signature en attente']:['Action ADV','Échéances du jour','Tous les retours','Relance dépassée'];
 const detail=d?facts[d.id]:undefined;
 const tools=<div className="queueFilters"><SearchBox value={q} set={v=>{setQ(v);setTab(0)}} hint="Nom, SIRET, référence…"/><select aria-label="Demandeur" value={owner} onChange={e=>{setOwner(e.target.value);setTab(0)}}><option value="">Demandeur</option>{[...new Set(all.map(d=>d.owner))].map(s=><option key={s}>{s}</option>)}</select><button title="Effacer les filtres" className="square" onClick={reset}><ListFilter size={17}/></button></div>;
 const read=d?byRequest.get(d.acdId||d.id)??[]:[];
 if(board)return <main className="wrap">
  <div className="queueTitle lineup"><div><h1>{board.title}</h1><p>{board.hint}</p></div><div className={styles.actions}><div className="row queueDate"><CalendarDays size={16}/> {stamp(today)}</div>{refreshButton}</div></div>
  <nav className={styles.tabs} aria-label="Suivi des cotations">
   {quoteTabs.map(t=><a key={t.step} aria-current={t===board?'page':undefined} href={quoteHref(t.step)}
    onClick={event=>{
     if(event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||event.defaultPrevented)return;
     if(switchQuoteTab(quoteHref(t.step)))event.preventDefault();
    }}>
    {t.title} <small>{all.filter(r=>r.step===2&&state(r)===t.step).length}</small>
   </a>)}
  </nav>
  {focused&&<p role="status" className="sharedNotice">{focused.name} · {pricing(focused)}</p>}
  {confirmation}{warning&&<p role="status">{warning}</p>}
  <section className={'panel pricingBoard '+styles.board}>
   <div className="pricingTools">{tools}</div>
   <div className="pricingLine pricingLabels"><span>Entreprise et demandeur</span><span>Période du contrat</span><span>{board.step==='waiting'?'Suivi fournisseur':'Cotation souhaitée'}</span><span>{board.action}</span></div>
   {list.map(r=>{
    const f=facts[r.id],points=f?.points?.length?f.points:(byRequest.get(r.acdId||'')??[]).map(m=>(m.energy_type==='gaz'?'PCE ':'PDL ')+m.identifier);
    return <article className="pricingLine" data-focused={r.id===focus} key={r.id}>
     <div><b>{r.name}</b><sub>{r.owner} · {r.ref||r.identifier}</sub>
      <Jump to={r.url} css="textLink">{fresh(r)?'Traiter la demande':board.step==='review'?'Vérifier la demande':'Ouvrir le dossier'} <ArrowUpRight size={14}/></Jump>
      <details><summary>Aperçu de la demande</summary><p>{r.person} · {r.identifier}</p><p>{points.join(' · ')}</p><p>{f?.options}</p><p>{f?.comment||r.notes}</p>
       {f?.partner&&<Jump css="textLink" to={'/adv/apporteurs/dossiers/'+f.partner+'?onglet=documents'}>Documents et échanges</Jump>}</details>
     </div>
     <div><span className="pricingCaption">Contrat</span>{f?.start?dateFR(f.start):'Début à préciser'} → {dateFR(f?.end||r.expiry)}<sub>{r.energy||'Énergie à préciser'}{r.mwh?' · '+r.mwh+' MWh':''}</sub></div>
     <div><span className="pricingCaption">Cotation</span>
      {board.step==='waiting'&&f?.tracking?.changed_at?<><b>Envoi confirmé le {new Date(f.tracking.changed_at).toLocaleDateString('fr-FR',{timeZone:'Europe/Paris'})}</b>
       <sub>{f.due?'Souhaitée le '+dateFR(f.due):'Date souhaitée à préciser'}</sub></>:
       <><b>{f?.due?dateFR(f.due):'Non précisée'}</b><sub>Demande du {dateFR(r.created)}</sub></>}
      <span className={'pill '+(r.pdf?'mint':fresh(r)?'blue':'gold')}>{pricing(r)}</span>
      {f?.due&&f.due<today&&!r.pdf&&<sub>Échéance dépassée</sub>}</div>
     <div className="space-y-3">
      {board.step==='waiting'||board.step==='shared'?
       <ComparisonUpload key={r.id} deal={r.id} company={r.name} owner={r.owner} pdf={r.pdf} onShared={setShared}/>:tracking(r)}
     </div>
    </article>
   })}
   {!list.length&&<Empty>{q||owner?<><span>Aucun résultat avec ces filtres. </span><button className="textLink" onClick={reset}>Réinitialiser</button></>:
    ({new:'Aucune demande à effectuer.',waiting:'Aucun comparatif en attente.',review:'Aucun envoi à vérifier.',shared:'Aucun comparatif transmis.'})[board.step]}</Empty>}
  </section>
 </main>;
 return <main className="wrap">
 <div className="queueTitle lineup"><div><h1>{title}</h1><p>{list.length} {list.length===1?'dossier':'dossiers'} · {list.filter(d=>d.date===today).length} échéances aujourd’hui</p></div>{inbox?<div className={styles.shortcuts}><Jump to={quoteHref('new')} css="primary"><Files size={16}/>Demandes de cotation · {all.filter(fresh).length} à envoyer <ArrowRight size={16}/></Jump><Jump to={quoteHref('waiting')} css="secondary"><Clock3 size={16}/>Attente de cotation · {all.filter(r=>r.step===2&&state(r)==='waiting').length}</Jump></div>:<div className="row queueDate"><CalendarDays size={16}/> {stamp(today)}</div>}</div>
 {!archive&&<div className="queueMetrics">{[Inbox,Files,Clock3,AlarmClock].map((Icon,n)=><button key={n} className={'panel queueMetric'+(bucket===n+1?' chosen':'')} aria-pressed={bucket===n+1} onClick={()=>{setBucket(bucket===n+1?0:n+1);setPick('');setTab(0)}}>
 <span className={'advIcon '+['blue','purple','gold','red'][n]}><Icon size={20}/></span><div><b>{searched.filter(filters[n+1]).length}</b><span>{subtasks[n+1]}</span><sub>{tips[n]}</sub></div></button>)}</div>}
 {confirmation}
 {warning&&<p role="status">{warning}</p>}
 <div className="queueDesk"><section className="panel queueQueue"><div className="qTools">
 <div className="lineup"><h2>{subtasks[bucket]} <small>{list.length}</small></h2><Jump css="textLink" to={vue==='acd'?'/admin/acd?vue=detail':'/adv?vue=detail'}>{vue==='acd'?'Toutes les ACD':'Gestion des affaires'} <ArrowUpRight size={14}/></Jump></div>
 {tools}</div>
 <div className="queueItem labels"><span>Entreprise / Demandeur</span><span>Traitement</span><span>Échéance</span></div>
 <div className="queueScroll"><SalesList key={JSON.stringify([bucket,owner,term])} items={list} size={30}>{r=><button data-adv-row key={r.id} aria-pressed={r===d} className={'queueItem'+(r===d?' active':'')} onClick={()=>{setPick(r.id);setTab(0);if(innerWidth<1000)requestAnimationFrame(()=>document.getElementById('detail')?.scrollIntoView({block:'start'}))}}>
 <span className="row co"><Art name="mark" id={r.id}/><span>{r.name}<sub>{r.owner}{r.ref?' · '+r.ref:''}</sub></span></span><span>{badge(r)}<sub>{r.step===2?'Envoyer au fournisseur':r.next}</sub></span><span className={'queueDue '+(late(r)?'late':'')}>{r.date===today?'Aujourd’hui':dateFR(r.date).slice(0,5)}<sub>{late(r)?'En retard':''}</sub></span><ChevronRight size={15}/></button>}</SalesList>{!list.length&&<Empty>{all.length?<><span>Aucun résultat avec ces filtres. </span><button className="textLink" onClick={reset}>Réinitialiser</button></>:<>Aucune demande dans cette rubrique. <Jump css="textLink" to="/adv">Toute la file</Jump></>}</Empty>}</div>
 </section>
 {d&&<article className="panel queueDetail" id="detail">
 <div className="queueTop"><div className="lineup"><div className="row"><Art name="mark" id={d.id}/><div><h2>{d.name}</h2><sub>{[d.ref,d.city].filter(Boolean).join(' · ')}</sub></div></div>{badge(d)}</div><div className="lineup actors"><Jump to={d.url} css="textLink">{d.owner} <ArrowUpRight size={14}/></Jump></div></div>
 <div className="queueNext"><div className="lineup"><span className="eyebrow">Traitement ADV</span><span className={'row '+(late(d)?'late':'')}><CalendarClock size={15}/>{dateFR(d.date)}</span></div>
 <div className="row">{d.request?<div className="native"><AcdRequestStatus key={d.id+d.request} requestId={d.id} initial={d.request}/></div>:d.step===2?<Jump to={d.url} css="primary">Traiter la demande <ArrowRight size={15}/></Jump>: <Jump to={d.url} css="primary">Ouvrir le dossier <ArrowRight size={15}/></Jump>}</div></div>
 <div className="prospectTabs">{['Demande','Documents','Notes','Historique'].map((l,i)=><button key={l} className={tab===i?'selected':''} onClick={()=>setTab(i)}>{l}</button>)}</div>
 <div className="queueInfo">{d.step===1&&<p className="mb-3 text-sm">Envoi et signature dans le CRM externe. Confirmez ici chaque étape une fois réalisée.</p>}{d.step===2&&<p className="mb-3 text-sm">Consultez la demande puis effectuez la cotation sur la plateforme fournisseur.</p>}{tab===0?<><div className="lineup"><b>Entreprise et signataire</b>{d.step===1&&<span className="pill gold">Cotation verrouillée</span>}</div>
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
