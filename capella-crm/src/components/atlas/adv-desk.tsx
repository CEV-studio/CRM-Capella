'use client';
import {useState} from 'react';
import {ArrowRight,ChevronRight,Clock3,Inbox,AlarmClock,CalendarDays,CalendarClock,Files,Flame,Zap,ArrowUpRight,ListFilter} from 'lucide-react';
import {Art,Jump,SearchBox,Empty,dateFR,norm,stamp} from './ui';
import {AcdRequestStatus} from '@/components/acd-request-status';
import type {Deal} from './sales-data';
type Meter={request_id:string;energy_type:string;identifier:string;contract_expiry:string|null;city:string|null};
export function AdvDesk({vue,rows,meters,today,query}:{vue:string;rows:Deal[];meters:Meter[];today:string;query:string}){
 const [q,setQ]=useState(query),[bucket,setBucket]=useState(0),[pick,setPick]=useState(''),[owner,setOwner]=useState(''),[tab,setTab]=useState(0);
 const archive=vue==='historique';
 const all=rows.filter(d=>archive?d.step>=4:d.step<4&&(!vue||vue==='acd'&&d.step===1||vue==='cotations'&&d.step===2||vue==='contrats'&&d.step===3));
 const late=(d:Deal)=>!!d.date&&d.date<today;
 const wait=(d:Deal)=>d.request==='envoyee'||d.stage==='RDV comparatif'||!!d.pdf;
 const filters=[()=>true,(d:Deal)=>!wait(d),(d:Deal)=>d.step===2&&!d.pdf,wait,late];
 const list=all.filter(d=>filters[bucket](d)&&(!owner||d.owner===owner)&&norm([d.name,d.owner,d.ref,d.identifier,d.person].join(' ')).includes(norm(q)));
 const d=list.find(r=>r.id===pick)||list[0];
 const title=({acd:'Demandes ACD',cotations:'Cotations',contrats:'Contrats',historique:'Historique'} as Record<string,string>)[vue]||'File de traitement';
 const badge=(r:Deal)=><span className={'pill '+(r.request?'purple':r.pdf?'mint':'blue')}>{r.stage}</span>;
 const subtasks=['Tous','À traiter','Fournisseurs','En attente','En retard'];
 const read=d?meters.filter(m=>m.request_id===(d.acdId||d.id)):[];
 return <main className="wrap">
 <div className="adTitle lineup"><div><h1>{title}</h1><p>{all.length} demandes {archive?'traitées':'ouvertes'} · {all.filter(d=>d.date===today).length} échéances aujourd’hui</p></div><div className="row adDate"><CalendarDays size={16}/> {stamp(today)}</div></div>
 {!archive&&<div className="adMetrics">{[Inbox,Files,Clock3,AlarmClock].map((Icon,n)=><button key={n} className={'panel adMetric'+(bucket===n+1?' chosen':'')} onClick={()=>setBucket(bucket===n+1?0:n+1)}>
 <span className={'advIcon '+['blue','purple','gold','red'][n]}><Icon size={20}/></span><div><b>{all.filter(filters[n+1]).length}</b><span>{subtasks[n+1]}</span><sub>{['Action ADV','Cotations en cours','Tous les retours','Relance dépassée'][n]}</sub></div></button>)}</div>}
 <div className="adDesk"><section className="panel adQueue"><div className="qTools">
 <div className="lineup"><h2>{subtasks[bucket]} <small>{list.length}</small></h2><Jump css="textLink" to={vue==='acd'?'/admin/acd?vue=detail':'/adv?vue=detail'}>Vue détaillée <ArrowUpRight size={14}/></Jump></div>
 <div className="adFilters"><SearchBox value={q} set={setQ}/><select aria-label="Demandeur" value={owner} onChange={e=>setOwner(e.target.value)}><option value="">Demandeur</option>{[...new Set(all.map(d=>d.owner))].map(s=><option key={s}>{s}</option>)}</select><button title="Effacer les filtres" className="square" onClick={()=>{setBucket(0);setQ('');setOwner('')}}><ListFilter size={17}/></button></div></div>
 <div className="adItem labels"><span>Entreprise / Demandeur</span><span>Traitement</span><span>Relance</span></div>
 <div className="adScroll">{list.map(r=><button key={r.id} className={'adItem'+(r===d?' active':'')} onClick={()=>{setPick(r.id);setTab(0);if(innerWidth<1000)document.getElementById('detail')?.scrollIntoView()}}>
 <span className="row co"><Art name="mark" id={r.id}/><span>{r.name}<sub>{r.owner}</sub></span></span><span>{badge(r)}<sub>{r.next}</sub></span><span className={'adDue '+(late(r)?'late':'')}>{r.date===today?'Aujourd’hui':dateFR(r.date).slice(0,5)}<sub>{late(r)?'En retard':''}</sub></span><ChevronRight size={15}/></button>)}{!list.length&&<Empty>Aucune demande dans cette sélection.</Empty>}</div>
 </section>
 {d&&<article className="panel adDetail" id="detail">
 <div className="adTop"><div className="lineup"><div className="row"><Art name="mark" id={d.id}/><div><h2>{d.name}</h2><sub>{[d.ref,d.city].filter(Boolean).join(' · ')}</sub></div></div>{badge(d)}</div><div className="lineup actors"><Jump to={d.url} css="textLink">{d.owner} <ArrowUpRight size={14}/></Jump></div></div>
 <div className="adNext"><div className="lineup"><span className="eyebrow">Traitement ADV</span><span className={'row '+(late(d)?'late':'')}><CalendarClock size={15}/>{dateFR(d.date)}</span></div>
 <div className="row">{d.request?<div className="native"><AcdRequestStatus key={d.id+d.request} requestId={d.id} initial={d.request}/></div>:<Jump to={d.url} css="primary">Ouvrir le dossier <ArrowRight size={15}/></Jump>}</div></div>
 <div className="prospectTabs">{['Demande','Documents','Notes','Historique'].map((l,i)=><button key={l} className={tab===i?'selected':''} onClick={()=>setTab(i)}>{l}</button>)}</div>
 <div className="adInfo">{tab===0?<><div className="lineup"><b>Entreprise et signataire</b>{d.step===1&&<span className="pill gold">Cotation verrouillée</span>}</div>
 <div className="twoCol">{[['SIRET / SIREN',d.identifier],['Signataire',d.person],['E-mail',d.mail],['Téléphone',d.phone],['Fournisseur actuel',d.supplier],['Siège',d.city]].map(([label,v])=><span key={label}>{label}<b>{v||'Non renseigné'}</b></span>)}</div>
 {read.map(m=><div className="row meterLine" key={m.identifier}><span className="advIcon blue">{m.energy_type==='gaz'?<Flame size={16}/>:<Zap size={16}/>}</span><div>{m.identifier}<sub>{m.city}</sub></div><div>Fin de contrat<sub>{dateFR(m.contract_expiry||'')}</sub></div></div>)}</>:tab===1&&d.pdf?<a href={'/pieces/'+d.pdf.id} target="_blank" rel="noopener" className="textLink">{d.pdf.file_name}</a>:tab===1?<p>Aucun comparatif déposé. Les autres pièces sont dans le dossier complet.</p>:tab===2?<p>{d.notes||'Aucune note.'}</p>:tab===3?<p>Demande reçue le {dateFR(d.created)} · {d.stage}</p>:null}
 <Jump css="textLink" to={d.url}>Voir le dossier complet <ArrowRight size={15}/></Jump></div>
 </article>}</div></main>
}
