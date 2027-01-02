'use client';
import {useMemo,useState} from 'react';
import {ChevronRight,Plus} from 'lucide-react';
import {Art,Jump,SearchBox,Empty,dateFR,norm} from './ui';
import type {Deal} from './sales-data';

const stages=['Toutes','ACD','Cotations','Contrats','Signées','Clôturées'];
const size=25;

export function FieldOpportunities({rows,query,today}:{rows:Deal[];query:string;today:string}){
 const [search,change]=useState(query),[step,filter]=useState(0),[page,go]=useState(1);
 const needle=norm(search).replace(/\s+/g,'');
 const index=useMemo(()=>rows.map(d=>[d.name,d.ref,d.identifier,d.mail,d.phone,d.person,d.stage,d.city]
  .map(v=>norm(v).replace(/\s+/g,''))),[rows]);
 const matches=needle?rows.filter((_,i)=>index[i].some(v=>v.includes(needle))):rows;
 const visible=matches.filter(d=>!step||d.step===step);
 const max=Math.max(1,Math.ceil(visible.length/size)),current=Math.min(max,page);
 const active=rows.filter(d=>d.step>0&&d.step<4).length;
 return <main className="wrap fieldOpportunities">
  <div className="title row between walletTitle">
   <div><h1>Opportunités</h1><p>{active} en cours · {rows.length} au total</p></div>
   <SearchBox value={search} set={v=>{change(v);go(1)}} hint="Entreprise, SIRET, contact, référence…"/>
  </div>
  <div className="row between oppActions">
   <Jump to="/prospection/terrain?vue=visites" css="textLink">Partir d’une visite existante →</Jump>
   <Jump to="/prospection/terrain?vue=opportunite" css="primary"><Plus size={16}/>Nouvelle opportunité</Jump>
  </div>
  <section className="panel table">
   <div className="prospectTabs">{stages.map((s,i)=><button type="button" className={step===i?'selected':''} key={s} aria-pressed={step===i}
    onClick={()=>{filter(i);go(1)}}>{s}<small>{i?matches.filter(d=>d.step===i).length:matches.length}</small></button>)}</div>
   {visible.slice((current-1)*size,current*size).map(d=>{
    const due=d.step<4?d.date:'';
    const when=d.signed?'Signé le '+dateFR(d.signed):due?dateFR(due):d.created?'Ajout le '+dateFR(d.created):'';
    return <Jump key={d.id} to={d.url} css="oppRow">
     <span className="row oppName"><Art name="mark" id={d.id}/><span><b>{d.name}</b>
      <sub>{[d.identifier,d.city||d.person].filter(Boolean).join(' · ')||d.ref}</sub></span></span>
     <span><span className={'pill '+(['','blue','purple','gold','mint','grey'][d.step])}>{d.stage}</span>
      <sub>{[d.energy,d.ref].filter(Boolean).join(' · ')}</sub></span>
     <span><b>{d.next}</b><sub className={due&&due<today?'late':''}>{when}{due&&d.hour?' · '+d.hour:''}</sub></span>
     <ChevronRight size={17}/>
    </Jump>;
   })}
   {!visible.length&&<Empty>{!rows.length?'Les dossiers apparaissent ici dès la demande d’ACD.':'Aucune opportunité pour cette sélection.'}</Empty>}
   {max>1&&<div className="atlasPager"><span>{visible.length} résultats · Page {current} sur {max}</span>
    <button className="secondary" disabled={current===1} onClick={()=>go(current-1)}>Précédent</button>
    <button className="secondary" disabled={current===max} onClick={()=>go(current+1)}>Suivant</button></div>}
  </section>
 </main>;
}
