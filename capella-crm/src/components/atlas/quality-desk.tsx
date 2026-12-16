'use client';
import {useState} from 'react';
import {ClipboardList,CircleCheck,ChartColumnBig,MessageSquare,Headset,ChevronRight} from 'lucide-react';
import {Art,Jump,SearchBox,Empty,norm,initials,dateFR} from './ui';
import {Panel,Stats,Heading,Choice,Reset} from './ops';
type Sale={id:string;name:string;agent:string;centre:string;stage:string;ref:string;energy:string;done:boolean};
type Review={id:string;name:string;agent:string;centre:string;score:number;date:string};
const pct=(n:number|null)=>n===null?'—':n.toLocaleString('fr-FR',{maximumFractionDigits:1})+' %';
export function QualityDesk({sales,reviews,count,score,view}:{sales:Sale[];reviews:Review[];count:number;score:number|null;view:string}){
 const [q,setQ]=useState(''),[centre,setCentre]=useState(''),[agent,setAgent]=useState(''),[status,setStatus]=useState('');
 const pending=sales.filter(s=>!s.done),sites=[...new Set(sales.map(s=>s.centre))];
 const filter=(s:Review|Sale)=>(!centre||s.centre===centre)&&(!agent||agent===s.agent)&&norm([s.name,s.agent,'ref'in s?s.ref:''].join(' ')).includes(norm(q));
 const list=pending.filter(s=>filter(s)&&(!status||status===s.stage));
 const open=reviews.filter(r=>r.score<90);
 const evaluation=(r:Review)=><Jump key={r.id} to={'/qualite/'+r.id} css="beMonth"><span>{r.agent}<sub>{r.name} · {dateFR(r.date)}</sub></span><span className={'pill '+(r.score>=90?'mint':r.score>=75?'gold':'red')}>{pct(r.score)}</span></Jump>;
 const url=(s:Sale)=>'/qualite/nouveau?sale='+encodeURIComponent(s.id);
 const controls=<div className="beFilters"><SearchBox value={q} set={setQ} hint="Client, agent, EAN…"/>{view==='file'&&<Choice current={status} set={setStatus} title="Tous les statuts" values={['Salle d’attente','Effectif']}/>}<Choice current={centre} set={s=>{setCentre(s);setAgent('')}} title="Tous les centres" values={sites}/><Choice current={agent} set={setAgent} title="Tous les agents" values={[...new Set([...sales,...reviews].filter(s=>!centre||centre===s.centre).map(s=>s.agent))]}/><Reset reset={()=>{setCentre('');setAgent('');setQ('');setStatus('')}}/></div>;
 if(view!=='file')return <main className="wrap"><Heading title={view==='reviews'?'Évaluations':'Accompagnement'} sub={view==='reviews'?'Historique des contrôles':'Évaluations sous 90 % à revoir avec les agents.'}><Jump to="/qualite?vue=detail" css="secondary">Analyse détaillée</Jump></Heading>{controls}<Panel title="Contrôles">{(view==='reviews'?reviews:open).filter(filter).map(evaluation)}</Panel></main>;
 return <main className="wrap"><Heading title="Contrôle qualité" sub="Ventes en salle d’attente et ventes effectives sans contrôle préalable.">{list.length>0&&<Jump to={url(list[0])} css="primary"><Headset size={17}/>Contrôler la prochaine vente</Jump>}</Heading>
 <Stats items={[[ 'À contrôler',pending.length,<ClipboardList size={20}/>,()=>{setQ('');setCentre('');setAgent('');setStatus('')}],['Ventes contrôlées',count,<CircleCheck size={20}/>,'/qualite?vue=reviews'],['Score moyen par vente',pct(score),<ChartColumnBig size={20}/>,'/qualite/agents'],['Suivis ouverts',open.length,<MessageSquare size={20}/>,'/qualite?vue=coaching']]}/>
 {controls}
 <div className="oWork"><Panel title={'File de contrôle · '+list.length}>{list.map(s=><Jump key={s.id} css="oTask" to={url(s)}><i className="oAvatar">{initials(s.name)}</i><span>{s.name}<sub>{s.ref} · {s.energy==='Elec'?'Électricité':'Gaz'}</sub></span><span>{s.agent}<sub>{s.centre}</sub></span><span className={'pill '+(s.stage==='Effectif'?'mint':'gold')}>{s.stage}</span><ChevronRight size={15}/></Jump>)}{!list.length&&<Empty>Aucune vente à contrôler dans cette sélection.</Empty>}</Panel>
 <div className="oStack"><section className="panel"><div className="beBadge"><Art name="wave"/><div><div className="eyebrow">Campagne MEGA</div><h2>{sales.length-pending.length} sur {sales.length} ventes</h2><div className="oProgress"><i style={{width:100*(sales.length-pending.length)/Math.max(1,sales.length)+'%'}}/></div></div></div>
 <div className="oInfo"><h3>Couverture par centre</h3>{sites.map(site=>{const entries=sales.filter(s=>s.centre===site);return <button key={site} className="beMonth" onClick={()=>{setAgent('');setCentre(site)}}>{site}<b>{entries.filter(s=>s.done).length} / {entries.length}</b></button>})}</div></section>
 <Panel title="Derniers contrôles">{reviews.slice(0,3).map(evaluation)}</Panel></div></div></main>
}
