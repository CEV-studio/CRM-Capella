'use client';
import {useState,type ReactNode} from 'react';
import {ClipboardList,CircleCheck,ChartColumnBig,MessageSquare,Headset,ChevronRight} from 'lucide-react';
import {qualityCoverage} from '@/lib/quality-coverage';
import {Jump,SearchBox,Empty,norm,initials,dateFR} from './ui';
import {Panel,Stats,Heading,Choice,Reset} from './ops';
type Sale={id:string;name:string;agent:string;centre:string;stage:string;ref:string;energy:string;month:string;done:boolean};
type Review={id:string;name:string;agent:string;centre:string;score:number;date:string};
const pct=(n:number|null)=>n===null?'—':n.toLocaleString('fr-FR',{maximumFractionDigits:1})+' %';
const monthName=(month:string)=>new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'));
function coverage(rows:Sale[]){return qualityCoverage(rows.length,rows.filter(s=>s.done).length)}
function Goal({title,rows}:{title:string;rows:Sale[]}){
 const c=coverage(rows);
 return <section className="panel qualityGoal" aria-label={title}>
  <div className="lineup"><h3>{title}</h3><span className={'pill '+(!c.total?'blue':c.missing?'gold':'mint')}>{c.label}</span></div>
  <div className="goalTotals"><strong>{c.formatted}</strong><span>{c.checked} / {c.total} ventes contrôlées</span></div>
  <div className="goalTrack" aria-hidden="true"><i style={{width:(c.percent||0)+'%'}}/></div>
  <p>{c.hint||'Aucune inscription dans cette sélection.'}{c.total>0&&' · Cible de '+c.target+(c.target>1?' ventes':' vente')}</p>
 </section>;
}
function Results<T>({rows,render}:{rows:T[];render:(row:T)=>ReactNode}){
 const [limit,setLimit]=useState(40);
 return <>
  {rows.slice(0,limit).map(render)}
  {limit<rows.length&&<button type="button" className="secondary" onClick={()=>setLimit(n=>n+40)}>
   Afficher la suite · {limit} sur {rows.length}
  </button>}
 </>;
}
export function QualityDesk({sales,reviews,count,score,view,currentMonth}:{currentMonth:string;sales:Sale[];reviews:Review[];count:number;score:number|null;view:string}){
 const [q,setQ]=useState(''),[centre,setCentre]=useState(''),[agent,setAgent]=useState(''),[status,setStatus]=useState('');
 const [month,setMonth]=useState('');
 const months=[...new Set([currentMonth,...sales.map(s=>s.month).filter(Boolean)])].sort().reverse();
 const pending=sales.filter(s=>!s.done),sites=[...new Set(sales.map(s=>s.centre))];
 const search=norm(q);
 const selection=JSON.stringify([view,centre,agent,status,month,search]);
 const filter=(s:Review|Sale)=>(!centre||s.centre===centre)&&(!agent||agent===s.agent)&&norm([s.name,s.agent,'ref'in s?s.ref:''].join(' ')).includes(search);
 const scope=sales.filter(s=>filter(s)&&(!status||status===s.stage));
 const monthly=scope.filter(s=>s.month===(month||currentMonth));
 const period=month?monthly:scope;
 const gaps=new Map(sites.map(site=>[site,coverage(monthly.filter(s=>s.centre===site)).missing]));
 const prioritize=(s:Sale)=>s.month!==(month||currentMonth)?2:gaps.get(s.centre)?0:1;
 const goal=coverage(monthly);
 const list=period.filter(s=>!s.done).sort((a,b)=>prioritize(a)-prioritize(b)||b.month.localeCompare(a.month));
 const reset=()=>{setCentre('');setAgent('');setQ('');setStatus('');setMonth('')};
 const open=reviews.filter(r=>r.score<90);
 const evaluation=(r:Review)=><Jump key={r.id} to={'/qualite/'+r.id} css="beMonth"><span>{r.agent}<sub>{r.name} · {dateFR(r.date)}</sub></span><span className={'pill '+(r.score>=90?'mint':r.score>=75?'gold':'red')}>{pct(r.score)}</span></Jump>;
 const url=(s:Sale)=>'/qualite/nouveau?sale='+encodeURIComponent(s.id);
 const controls=<div className="beFilters qualityFilters">
 {view==='file'&&<select aria-label="Mois d’inscription" value={month} onChange={e=>setMonth(e.target.value)}>
  <option value="">Tous les mois</option>{months.map(m=><option key={m} value={m}>{monthName(m)}</option>)}
 </select>}<SearchBox value={q} set={setQ} hint="Client, agent, EAN…"/>{view==='file'&&<Choice current={status} set={setStatus} title="Tous les statuts" values={['Salle d’attente','Effectif']}/>}<Choice current={centre} set={s=>{setCentre(s);setAgent('')}} title="Tous les centres" values={sites}/><Choice current={agent} set={setAgent} title="Tous les agents" values={[...new Set([...sales,...reviews].filter(s=>!centre||centre===s.centre).map(s=>s.agent))]}/><Reset reset={reset}/></div>;
 if(view!=='file')return <main className="wrap"><Heading title={view==='reviews'?'Évaluations':'Accompagnement'} sub={view==='reviews'?'Historique des contrôles':'Évaluations sous 90 % à revoir avec les agents.'}><Jump to="/qualite?vue=detail" css="secondary">Analyse détaillée</Jump></Heading>{controls}<Panel title="Contrôles"><Results key={selection} rows={(view==='reviews'?reviews:open).filter(filter)} render={evaluation}/></Panel></main>;
 return <main className="wrap"><Heading title="Contrôle qualité" sub="Ventes en salle d’attente et ventes effectives sans contrôle préalable.">{list.length>0&&<Jump to={url(list[0])} css="primary"><Headset size={17}/>Contrôler la prochaine vente</Jump>}</Heading>
 <Stats items={[[ 'À contrôler',pending.length,<ClipboardList key="ClipboardList" size={20}/>,reset],['Ventes évaluées · historique',count,<CircleCheck key="CircleCheck" size={20}/>,'/qualite?vue=reviews'],['Score moyen par vente',pct(score),<ChartColumnBig key="ChartColumnBig" size={20}/>,'/qualite/agents'],['Suivis ouverts',open.length,<MessageSquare key="MessageSquare" size={20}/>,'/qualite?vue=coaching']]}/>
 {controls}
 <div className="qualityGoals" aria-live="polite">
  <Goal title={'Inscriptions · '+monthName(month||currentMonth)} rows={monthly}/>
  <Goal title="Tous les mois" rows={scope}/>
 </div>
 {goal.missing>0&&<div className="panel bePanel"><div className="lineup">
  <span>Priorité du mois · {goal.hint} en {monthName(month||currentMonth)}</span>
  {!month&&<button type="button" className="textLink" onClick={()=>setMonth(currentMonth)}>Voir le mois</button>}
 </div></div>}
 <div className="oWork"><Panel title={'File de contrôle · '+list.length}><Results key={selection} rows={list} render={s=><Jump key={s.id} css="oTask" to={url(s)}><i className="oAvatar">{initials(s.name)}</i><span>{s.name}<sub>{s.ref} · {s.energy==='Elec'?'Électricité':'Gaz'}</sub></span><span>{s.agent}<sub>{s.centre}</sub></span><span className={'pill '+(s.stage==='Effectif'?'mint':'gold')}>{s.stage}</span><ChevronRight size={15}/></Jump>}/>{!list.length&&<Empty>Aucune vente à contrôler dans cette sélection.</Empty>}</Panel>
 <div className="oStack"><section className="panel"><div className="oInfo"><h3>Taux de contrôle par centre</h3>
 {sites.filter(site=>period.some(s=>s.centre===site)).map(site=>{
   const c=coverage(period.filter(s=>s.centre===site));
   return <button key={site} className="beMonth" onClick={()=>{setAgent('');setCentre(site)}}><span>{site||'Sans centre'}<sub>{c.checked} / {c.total} · {c.hint}</sub></span><b className={'pill '+(c.missing?'gold':'mint')}>{c.formatted}</b></button>
 })}{!period.length&&<p>Aucune vente éligible.</p>}</div></section>
 <Panel title="Derniers contrôles">{reviews.slice(0,3).map(evaluation)}</Panel></div></div></main>
}
