'use client';
import {useState} from 'react';
import {ArrowRight,ChevronRight,Clock3,Inbox,AlarmClock,CalendarDays,CalendarClock,Files,Flame,Zap,ArrowUpRight,ListFilter} from 'lucide-react';
import {Art,Jump,SearchBox,Empty,dateFR,norm,stamp} from './ui';
import {AcdRequestStatus} from '@/components/acd-request-status';
import type {Deal} from './sales-data';
export type QueueDocument={id:string;file_name:string;type:string;prospect_id:string|null;affaire_id:string|null};
type Meter={request_id:string;energy_type:string;identifier:string;contract_expiry:string|null;city:string|null};
export function AdvDesk({vue,rows,meters,today,query,documents=[],warning}:{documents?:QueueDocument[];warning?:string;vue:string;rows:Deal[];meters:Meter[];today:string;query:string}){
 const [q,setQ]=useState(query),[bucket,setBucket]=useState(0),[pick,setPick]=useState(''),[owner,setOwner]=useState(''),[tab,setTab]=useState(0);
 const archive=vue==='historique';
 const all=[...rows].sort((a,b)=>Number(b.request==='a_traiter')-Number(a.request==='a_traiter'));
 const late=(d:Deal)=>!!d.date&&d.date<today;
 const wait=(d:Deal)=>d.request==='envoyee'||d.stage==='RDV comparatif'||!!d.pdf;
 const filters=[()=>true,(d:Deal)=>!wait(d),(d:Deal)=>d.step===2&&!wait(d),wait,late];
 const reset=()=>{setBucket(0);setQ('');setOwner('');setPick('');setTab(0)};
 const searched=all.filter(d=>(!owner||d.owner===owner)&&norm([d.name,d.owner,d.ref,d.identifier,d.person,d.stage].join(' ')).includes(norm(q.trim())));
 const list=searched.filter(filters[bucket]);
 const d=list.find(r=>r.id===pick)||list[0];
 const pieces=d?documents.filter(p=>p.affaire_id?p.affaire_id===d.id:!!d.lead&&p.prospect_id===d.lead):[];
 if(d?.pdf&&!pieces.some(p=>p.id===d.pdf?.id))pieces.push({...d.pdf,type:'Offre',prospect_id:null});
 const acd=d?.request&&d.lead&&d.request!=='annulee'?'/api/acd/'+d.lead+'/telecharger?demande='+d.id:null;
 const title=({acd:'Demandes ACD',cotations:'Cotations',contrats:'Contrats',historique:'Historique'} as Record<string,string>)[vue]||'File de traitement';
 const badge=(r:Deal)=><span className={'pill '+(r.request?'purple':r.pdf?'mint':'blue')}>{r.stage}</span>;
 const subtasks=['Tous','À traiter','Fournisseurs','En attente','En retard'];
 const read=d?meters.filter(m=>m.request_id===(d.acdId||d.id)):[];
 return <main className="wrap">
 <div className="queueTitle lineup"><div><h1>{title}</h1><p>{all.length} {all.length===1?'demande':'demandes'} {all.length===1?(archive?'traitée':'ouverte'):archive?'traitées':'ouvertes'} · {all.filter(d=>d.date===today).length} échéances aujourd’hui</p></div><div className="row queueDate"><CalendarDays size={16}/> {stamp(today)}</div></div>
 {!archive&&<div className="queueMetrics">{[Inbox,Files,Clock3,AlarmClock].map((Icon,n)=><button key={n} className={'panel queueMetric'+(bucket===n+1?' chosen':'')} aria-pressed={bucket===n+1} onClick={()=>{setBucket(bucket===n+1?0:n+1);setPick('');setTab(0)}}>
 <span className={'advIcon '+['blue','purple','gold','red'][n]}><Icon size={20}/></span><div><b>{searched.filter(filters[n+1]).length}</b><span>{subtasks[n+1]}</span><sub>{['Action ADV','Cotations en cours','Tous les retours','Relance dépassée'][n]}</sub></div></button>)}</div>}
 {warning&&<p role="status">{warning}</p>}
 <div className="queueDesk"><section className="panel queueQueue"><div className="qTools">
 <div className="lineup"><h2>{subtasks[bucket]} <small>{list.length}</small></h2><Jump css="textLink" to={vue==='acd'?'/admin/acd?vue=detail':'/adv?vue=detail'}>{vue==='acd'?'Toutes les ACD':'Gestion des affaires'} <ArrowUpRight size={14}/></Jump></div>
 <div className="queueFilters"><SearchBox value={q} set={v=>{setQ(v);setTab(0)}}/><select aria-label="Demandeur" value={owner} onChange={e=>{setOwner(e.target.value);setTab(0)}}><option value="">Demandeur</option>{[...new Set(all.map(d=>d.owner))].map(s=><option key={s}>{s}</option>)}</select><button title="Effacer les filtres" className="square" onClick={reset}><ListFilter size={17}/></button></div></div>
 <div className="queueItem labels"><span>Entreprise / Demandeur</span><span>Traitement</span><span>Relance</span></div>
 <div className="queueScroll">{list.map(r=><button data-adv-row key={r.id} aria-pressed={r===d} className={'queueItem'+(r===d?' active':'')} onClick={()=>{setPick(r.id);setTab(0);if(innerWidth<1000)requestAnimationFrame(()=>document.getElementById('detail')?.scrollIntoView({block:'start'}))}}>
 <span className="row co"><Art name="mark" id={r.id}/><span>{r.name}<sub>{r.owner}</sub></span></span><span>{badge(r)}<sub>{r.next}</sub></span><span className={'queueDue '+(late(r)?'late':'')}>{r.date===today?'Aujourd’hui':dateFR(r.date).slice(0,5)}<sub>{late(r)?'En retard':''}</sub></span><ChevronRight size={15}/></button>)}{!list.length&&<Empty>{all.length?<><span>Aucun résultat avec ces filtres. </span><button className="textLink" onClick={reset}>Réinitialiser</button></>:<>Aucune demande dans cette rubrique. <Jump css="textLink" to="/adv">Toute la file</Jump></>}</Empty>}</div>
 </section>
 {d&&<article className="panel queueDetail" id="detail">
 <div className="queueTop"><div className="lineup"><div className="row"><Art name="mark" id={d.id}/><div><h2>{d.name}</h2><sub>{[d.ref,d.city].filter(Boolean).join(' · ')}</sub></div></div>{badge(d)}</div><div className="lineup actors"><Jump to={d.url} css="textLink">{d.owner} <ArrowUpRight size={14}/></Jump></div></div>
 <div className="queueNext"><div className="lineup"><span className="eyebrow">Traitement ADV</span><span className={'row '+(late(d)?'late':'')}><CalendarClock size={15}/>{dateFR(d.date)}</span></div>
 <div className="row">{d.request?<div className="native"><AcdRequestStatus key={d.id+d.request} requestId={d.id} initial={d.request}/></div>:<Jump to={d.url} css="primary">Ouvrir le dossier <ArrowRight size={15}/></Jump>}</div></div>
 <div className="prospectTabs">{['Demande','Documents','Notes','Historique'].map((l,i)=><button key={l} className={tab===i?'selected':''} onClick={()=>setTab(i)}>{l}</button>)}</div>
 <div className="queueInfo">{tab===0?<><div className="lineup"><b>Entreprise et signataire</b>{d.step===1&&<span className="pill gold">Cotation verrouillée</span>}</div>
 <div className="twoCol">{[[d.identifier?.length===9?'SIREN':'SIRET',d.identifier],['Signataire',d.person],['E-mail',d.mail],['Téléphone',d.phone],['Fournisseur actuel',d.supplier],['Siège',d.city]].map(([label,v])=><span key={label}>{label}<b>{v||'Non renseigné'}</b></span>)}</div>
 {read.map(m=><div className="row meterLine" key={m.identifier}><span className="advIcon blue">{m.energy_type==='gaz'?<Flame size={16}/>:<Zap size={16}/>}</span><div>{m.identifier}<sub>{m.city}</sub></div><div>Fin de contrat<sub>{dateFR(m.contract_expiry||'')}</sub></div></div>)}</>:tab===1?<div className="queueFiles">
  {acd&&<a href={acd} target="_blank" rel="noopener" className="textLink">Télécharger l’ACD</a>}
  {pieces.map(p=><a key={p.id} href={'/pieces/'+p.id} target="_blank" rel="noopener" className="textLink">{p.type} · {p.file_name}</a>)}
  {!pieces.length&&<p>Aucune pièce jointe disponible.</p>}
  {d.lead&&<Jump css="textLink" to={'/adv/'+d.lead+'?vue=contact'}>Pièces et coordonnées <ArrowUpRight size={14}/></Jump>}
 </div>:tab===2?<p>{d.notes||'Aucune note.'}</p>:tab===3?<p>Demande reçue le {dateFR(d.created)} · {d.stage}</p>:null}
 <Jump css="textLink" to={d.url}>Voir le dossier complet <ArrowRight size={15}/></Jump></div>
 </article>}</div></main>
}
