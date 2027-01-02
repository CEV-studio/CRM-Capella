'use client';
import {useMemo,useState} from 'react';
import {useRouter} from 'next/navigation';
import {CalendarDays,ArrowRight,PhoneCall,ListFilter,ChevronDown,Kanban,List,ArrowUpRight,AlarmClock,FileCheck2,FileSignature,UserRound,FileText,BriefcaseBusiness,Download,Folders} from 'lucide-react';
import {Art,Jump,Empty,SearchBox,dateFR,stamp,money,norm} from './ui';
import type {Deal as SourceDeal} from './sales-data';
import {SalesList} from './sales-list';
type Deal=Pick<SourceDeal,'id'|'name'|'city'|'person'|'ref'|'owner'|'energy'|'step'|'date'|'stage'|'mwh'|'request'|'hour'|'next'|'url'|'expiry'>&{
 pdf:Pick<NonNullable<SourceDeal['pdf']>,'id'|'file_name'|'created_at'>|null
};

export function Pipeline({rows,today,portfolio=false,partner=false,commission=0,comparisons=false,group=0}:{rows:Deal[];today:string;portfolio?:boolean;partner?:boolean;commission?:number;comparisons?:boolean;group?:number}){
 const router=useRouter();
 const [tab,setTab]=useState(portfolio?4:0),[list,setList]=useState(false),[filter,setFilter]=useState(''),[choose,setChoose]=useState(false),[q,setQ]=useState(''),[scope,setScope]=useState(0),[step,setStep]=useState(group);
 const index=useMemo(()=>rows.map(d=>norm([d.name,d.city,d.person,d.ref,d.owner,d.pdf?.file_name].join(' '))),[rows]);
 const term=norm(q);
 const batchKey=JSON.stringify([tab,scope,filter,step,term]);
 const filtered=useMemo(()=>!term&&!filter?rows:rows.filter((d,i)=>
  (!filter||d.energy===filter)&&(!term||index[i].includes(term))),[rows,filter,index,term]);
 const active=filtered.filter(d=>d.step>0&&d.step<4);
 const visible=active.filter(d=>(!step||step===d.step)&&(tab===1?d.date&&d.date<=today:tab===2?['ACD demandée','ACD en cours','ACD envoyée','Cotation demandée','Contrat envoyé'].includes(d.stage):tab===3?d.step===3:true));
 const selected=tab===4?active:visible;
 const total=selected.reduce((sum,d)=>sum+d.mwh,0);
 const sets=[filtered.filter(d=>d.step===4),active,filtered.filter(d=>d.step===0),filtered.filter(d=>d.step===5)];
 const label=(d:Deal)=><span className={'pill '+(d.step===1?d.request==='terminee'||d.stage==='ACD signée'?'mint':'purple':d.step===3?'gold':d.step===4?'mint':d.step===5?'red':'blue')}>{d.stage}</span>;
 const open=(d:Deal)=>router.push(d.url);
 const renderCard=(d:Deal)=>{
  const late=d.date&&d.date<today,Icon=late?AlarmClock:d.step===1?FileSignature:d.step===3?FileCheck2:CalendarDays;
  return <button key={d.id} type="button" className="deal panel" onClick={()=>open(d)}>
   <div className="row"><Art name="mark" id={d.id}/><span>{d.name}<sub>{partner?[d.ref,d.city].filter(Boolean).join(' · '):[d.city,(d.mwh||'—')+' MWh',d.energy].filter(Boolean).join(' · ')}</sub></span></div>
   <div className="row between ticket">{label(d)}<time className={late?'late':''}>{d.date===today?d.hour||'Aujourd’hui':[dateFR(d.date).slice(0,5),d.hour].filter(Boolean).join(' · ')}</time></div>
   <div className="nextLine"><Icon size={16}/><span>{d.next}</span></div>
   <div className="who"><UserRound size={14}/>{d.owner}{late&&<strong>À statuer</strong>}{tab===2?<span className="pill gold">{d.next}</span>:d.pdf&&d.step===2&&<span className="pill blue">PDF reçu</span>}</div>
  </button>
 };
 const table=(items:Deal[])=><><SalesList items={items} key={batchKey}>{d=><div key={d.id} className="wrow"><button onClick={()=>open(d)} className="wname"><Art name="mark" id={d.id}/><span>{d.name}<sub>{[d.person,d.city].filter(Boolean).join(' · ')}</sub></span></button>
 {label(d)}<span className="wenergy">{d.energy}<sub>{d.mwh||'—'} MWh/an</sub></span>
 <span className="winfo">{d.step===4?dateFR(d.expiry):d.next}<sub>{d.step!==4&&dateFR(d.date)}</sub></span>
 <div className="row wbuttons">{d.pdf&&<a href={'/pieces/'+d.pdf.id} title={d.pdf.file_name} className="textLink" target="_blank" rel="noopener"><Download size={15}/>PDF</a>}<Jump to={d.url} css="textLink">Voir la fiche<ArrowUpRight size={15}/></Jump></div></div>}</SalesList>{!items.length&&<Empty>Aucun dossier dans cette sélection.</Empty>}</>;
 const search=<SearchBox value={q} set={setQ} hint="Entreprise, contact, référence…"/>;
 if(comparisons){
  const pdfSets=[filtered.filter(d=>d.pdf),filtered.filter(d=>d.pdf&&d.step===2),filtered.filter(d=>!d.pdf&&d.step===2)];
  const docs=pdfSets[scope];
  return <main className="wrap">
   <div className="title row between"><div><h1>Comparatifs</h1><p>Les PDF transmis par l’ADV sont aussi disponibles dans chaque fiche.</p></div><Jump css="secondary" to="/suivi-acd"><Kanban size={16}/>Pipeline commercial</Jump></div>
   <section className="panel docList">
    <div className="docTools"><div className="prospectTabs">{['PDF reçus','À présenter','En attente'].map((l,i)=><button key={l} className={scope===i?'selected':''} onClick={()=>setScope(i)}>{l} <small>{pdfSets[i].length}</small></button>)}</div><SearchBox value={q} set={setQ} hint="Entreprise, référence, fichier…"/></div>
    <div className="docRow labels"><span>Dossier</span><span>Comparatif</span><span>Suivi</span><span/></div>
    {docs.length?<SalesList items={docs} key={batchKey}>{d=><div key={d.id} className="docRow">
     <div className="row docID"><Art name="mark" id={d.id}/><div><Jump to={d.url} css="docName">{d.name}</Jump><sub>{[d.ref,d.city,d.energy].filter(Boolean).join(' · ')}</sub></div></div>
     <div>{d.pdf?<a href={'/pieces/'+d.pdf.id} target="_blank" rel="noopener" className="row pdfLink"><FileText size={16}/>{d.pdf.file_name}</a>:<span className="pill gold">En attente du PDF</span>}<sub>{d.pdf?'ADV · '+dateFR(d.pdf.created_at):d.stage}</sub></div>
     <div>{d.pdf&&d.step===2?<span className="pill blue">{d.hour?'RDV planifié':'À présenter'}</span>:label(d)}<sub>{d.date&&d.hour?dateFR(d.date)+' · '+d.hour:d.next}</sub></div>
     <div className="row docButtons">{d.pdf&&<a aria-label="Ouvrir le PDF" className="square" target="_blank" rel="noopener" href={'/pieces/'+d.pdf.id}><ArrowUpRight size={17}/></a>}<Jump to={d.url} css="secondary">Voir la fiche</Jump></div>
    </div>}</SalesList>:<Empty>Aucun dossier dans cette sélection.</Empty>}
   </section>
  </main>;
 }
 return <main className="wrap">
  <section className={'vista'+(partner?' terrain':'')}><Art name="landscape"/><div><div className="eyebrow row">{partner?<><BriefcaseBusiness size={16}/> Espace apporteur</>:<><CalendarDays size={16}/> {stamp(today)}</>}</div>
   <h1>{partner?'Mes affaires':'Pipeline commercial'}</h1>
   <div className="row totals">{partner?<><span><b>{active.length}</b> en cours</span><span><b>{sets[0].length}</b> signées</span><span><b>{money(commission)}</b> projetés</span></>:tab===4?<><span><b>{filtered.length}</b> dossiers</span><span><b>{active.length}</b> en cours</span><span><b>{sets[0].length}</b> signés</span></>:<><span><b>{visible.length}</b> opportunités</span><span><b>{total.toLocaleString('fr-FR')}</b> MWh / an</span><span><b>{visible.filter(d=>d.request==='terminee').length}</b> ACD signée{visible.filter(d=>d.request==='terminee').length>1?'s':''}</span></>}</div>
   {partner?<div className="row partnerCTA"><Jump css="secondary" to="/partenaires/opportunites"><Folders size={16}/>Opportunités</Jump><Jump to="/notifications" css="textLink">Retours ADV <ArrowRight size={14}/></Jump></div>:<Jump to="/prospection" css="primary prospectCTA"><PhoneCall size={16}/>Prospecter <ArrowRight size={15}/></Jump>}</div>
  </section>
  <section className="bar row between"><div className="row switches">{['En cours','Aujourd’hui','En attente','À signer','Portefeuille'].map((l,i)=><button key={l} className={tab===i?'selected':''} onClick={()=>{setTab(i);setQ('');setStep(0)}}>{l}</button>)}</div>
   <div className="row">{!partner&&<button className="secondary" onClick={()=>setChoose(!choose)}><ListFilter size={16}/>{filter||'Filtrer'}<ChevronDown size={14}/></button>}
   {tab!==4&&<div className="row tabs">{[Kanban,List].map((Icon,i)=><button key={i} className={'square '+(+list===i?'chosen':'')} aria-label={i?'Liste':'Colonnes'} onClick={()=>setList(!!i)}><Icon size={18}/></button>)}</div>}</div>
  </section>
  {!partner&&(tab!==4||choose)&&<div className="flowTabs" style={{marginBottom:15}}>{tab!==4&&search}{choose&&['',...new Set(rows.map(d=>d.energy).filter(Boolean))].map(e=><button key={e} onClick={()=>setFilter(e)} className={filter===e?'selected':''}>{e||'Toutes les énergies'}</button>)}</div>}
  {tab===4?<article className="panel portfolio"><div className="lineup walletTitle"><div><h3>Mon portefeuille</h3><sub>{sets[scope].length} dossiers</sub></div>{search}</div>
   <div className="prospectTabs">{['Signés','En cours','En veille','Clôturés'].map((l,i)=>partner&&i===2?null:<button key={l} className={scope===i?'selected':''} onClick={()=>setScope(i)}>{l} <small>{sets[i].length}</small></button>)}</div>
   <div className="wrow labels"><span>Entreprise / Contact</span><span>Étape</span><span>Énergie</span><span>{['Fin de contrat','Prochaine action','Reprise','Explication'][scope]}</span></div>{table(sets[scope])}</article>:list?<section className="panel portfolio">{table(visible)}</section>:<div className="board" style={step?{gridTemplateColumns:'1fr'}:undefined}>{['Suivi ACD','Cotation','Signature'].map((title,i)=>{
    const col=visible.filter(d=>d.step===i+1);
    return step&&step!==i+1?null:<section key={title}><div className="colhead row"><i/>{title}<small>{col.length}</small><button aria-label={step?'Toutes les étapes':'Agrandir '+title} className="square" onClick={()=>setStep(step?0:i+1)}><ArrowUpRight size={18}/></button></div>{col.length?<SalesList items={col} key={batchKey} size={12}>{renderCard}</SalesList>:<Empty>Aucune affaire</Empty>}</section>
   })}</div>}
 </main>
}
