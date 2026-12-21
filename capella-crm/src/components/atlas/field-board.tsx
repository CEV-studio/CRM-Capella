'use client';
import {useState} from 'react';
import {SearchBox,Empty,Art,Jump,money,norm,dateFR} from './ui';
import type {Deal} from './sales-data';
const labels:Record<string,string>={acd:'Suivi ACD',cotations:'Cotations',contrats:'Contrats',portefeuille:'Portefeuille',commissions:'Mes commissions',retours:'Retours de l’ADV'};
export function FieldBoard({vue,rows,amount}:{vue:string;rows:Deal[];amount:number}){
 const [q,setQ]=useState(''),[tab,setTab]=useState(0);
 const filtered=rows.filter(d=>norm([d.name,d.ref,d.person,d.stage].join(' ')).includes(norm(q)));
 const active=filtered.filter(d=>d.step>0&&d.step<4);
 const sets=[filtered.filter(d=>d.step===4),active,filtered.filter(d=>d.step===5)];
 const visible=vue==='portefeuille'?sets[tab]:vue==='commissions'?sets[0]:vue==='retours'?filtered.filter(d=>d.pdf||d.request&&d.request!=='a_traiter'):active.filter(d=>d.step===['','acd','cotations','contrats'].indexOf(vue));
 return <main className="wrap">
  <div className="title row between"><div><h1>{labels[vue]}</h1><p>{vue==='commissions'?money(amount)+' projetés sur les contrats signés du terrain':visible.length+' dossiers Terrain'}</p></div><SearchBox value={q} set={setQ} hint="Entreprise, contact, référence…"/></div>
  <div className="panel table">{vue==='portefeuille'&&<div className="prospectTabs">{['Signés','En cours','Clôturés'].map((l,i)=><button key={l} className={tab===i?'selected':''} onClick={()=>setTab(i)}>{l} <small>{sets[i].length}</small></button>)}</div>}
   {visible.length?visible.map(d=><Jump to={d.url} key={d.id} css="event"><Art name="mark" id={d.id}/><span>{d.name}<sub>{[d.city,d.next].filter(Boolean).join(' · ')}</sub></span><span className="end"><b className="pill blue">{d.stage}</b>{d.pdf&&<sub>Comparatif PDF disponible</sub>}<sub>{dateFR(d.signed||d.date)}</sub></span></Jump>):<Empty>Aucun dossier dans cette sélection.</Empty>}
  </div>
 </main>
}
