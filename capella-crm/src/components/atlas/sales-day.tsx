'use client';
import {useMemo,useState} from 'react';
import {Phone,ArrowRight,UserRound,CalendarDays,ArrowUpRight,AlarmClock,Clock3,ChevronRight} from 'lucide-react';
import {Art,Jump,Empty,SearchBox,norm,stamp} from './ui';
import {SalesList} from './sales-list';
type Task={key:string;id:string;name:string;person:string;next:string;reason:string;phone:string;late:boolean;meeting:boolean;time:string};
export function SalesDay({today,name,tasks}:{today:string;name:string;tasks:Task[]}){
 const [tab,setTab]=useState(0),[q,setQ]=useState('');
 const index=useMemo(()=>tasks.map(t=>norm([t.name,t.person,t.phone,t.next].join(' '))),[tasks]);
 const term=norm(q),d=tasks[0];
 // The priority card is normally separate. A search or a specific tab includes it.
 const rows=tasks.filter((t,i)=>(term?index[i].includes(term):i>0||tab!==0)
   &&(!tab||(tab===1?!t.meeting:t.meeting)));
 const link=(x:Task)=>'/prospection/'+x.id;
 const pct=tasks.length?Math.round(tasks.filter(t=>!t.late).length/tasks.length*100):100;
 return <main className="wrap"><div className="title row between"><div><h1>Bonjour, {name}<span className="accent">.</span></h1><p>{stamp(today)}</p></div></div>
 <div className="duo"><article className="focus panel"><Art name="wave"/><div>
 <div className="row eyebrow"><i/>{!d?'À jour':d.late?'À statuer':'Prochaine action'} {d&&' / '+d.time+' · '+d.reason}</div>
 <h2>{d?d.name:'File terminée'}</h2>
 {d?<><div className="row contact"><UserRound size={16}/>{d.person} {d.phone}</div><p>{d.next}</p><div className="row ctas">{d.phone&&<button className="primary" onClick={()=>location.assign('tel:'+d.phone.replace(/[^+0-9]/g,''))}><Phone size={17}/>Appeler</button>}<Jump css="secondary" to={link(d)}>Ouvrir la fiche<ArrowRight size={15}/></Jump></div></>:<Jump to="/prospection" css="primary">Prospecter</Jump>}</div></article>
 <article className="panel goal"><div className="row between"><h3>Actions dans les délais</h3><Jump css="square" to="/journee?vue=detail" label="Détails"><ArrowUpRight size={17}/></Jump></div>
 <div className="gauge"><svg viewBox="0 0 170 170">{Array.from({length:80},(_,i)=><path key={i} transform={'rotate('+i*4.5+' 85 85)'} d="M85 6v14" stroke={i<pct*.8?'var(--accent)':'var(--track)'} strokeWidth={3.3} strokeLinecap="round"/>)}</svg>
 <b>{tasks.length?pct:'—'}<span>%</span></b><small>{tasks.length} actions</small></div>
 <div className="row between summary"><span>Aujourd’hui</span><strong>{tasks.filter(t=>t.late).length} en retard</strong></div></article>
 <section className="panel queue"><div className="row between"><h3>File d’actions <small>{rows.length}</small></h3><div className="row tabs">{['Tout','Relances','RDV'].map((l,i)=><button key={l} className={tab===i?'chosen':''} onClick={()=>setTab(i)}>{l}</button>)}</div></div>
 <SearchBox value={q} set={setQ} hint="Entreprise, contact, téléphone, action…"/>
 <SalesList items={rows} key={tab+'-'+term}>{t=><div className="lead row" key={t.key}><Jump to={link(t)} css="identity"><Art name="mark" id={t.id}/><span>{t.name}<sub>{t.person}</sub></span></Jump><Jump to={link(t)} css="task blue"><AlarmClock size={16}/>{t.reason}</Jump><span className={'due row '+(t.late?'late':'')}><Clock3 size={15}/>{t.time}</span><Jump to={link(t)} css="square" label="Fiche"><ChevronRight size={18}/></Jump></div>}</SalesList>
 {!rows.length&&<Empty>{term?'Aucune action trouvée.':'Aucune autre action dans cette catégorie.'}</Empty>}</section>
 <div className="stack"><section className="panel schedule"><div className="row between"><h3>Mon agenda</h3><Jump to="/agenda" label="Ouvrir" css="square"><ArrowUpRight size={16}/></Jump></div>
 {tasks.filter(t=>t.meeting).slice(0,4).map(t=><Jump key={t.key} to={link(t)} css="event blue"><time>{t.time}</time><span>{t.name}<sub>{t.reason}</sub></span></Jump>)}<Jump to="/agenda" css="textLink">Tout l’agenda <ArrowRight size={15}/></Jump></section>
 <Jump to="/journee?vue=detail" css="panel assistant"><CalendarDays size={23}/><span>Suivi détaillé<sub>Relances et comparatifs</sub></span><ArrowUpRight size={18}/></Jump></div></div></main>
}
