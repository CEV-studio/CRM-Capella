'use client';
import {memo,useCallback,useRef,useMemo,useState,useEffect,useTransition,useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import {ArrowRight,ArrowLeft,UserRound,ArrowUpRight,Kanban,ChevronLeft,ChevronRight,Phone,PhoneCall,FileText,CalendarClock,CalendarDays,Plus,Mail,X,Flame,Zap} from 'lucide-react';
import type {AtlasLead as Lead} from '@/lib/domain/database.types';
import {Art,Jump,Empty,SearchBox,dateFR} from './ui';
import {QualifyDialog,type Qualification,type SavedNote} from './qualify-dialog';
const name=(d:Lead)=>d.raison_sociale?.trim()||d.mail||d.ref||'Entreprise à renseigner';
const person=(d:Lead)=>[d.prenom,d.nom].filter(Boolean).join(' ');
const phone=(d:Lead)=>d.tel_mobile||d.tel_fixe||'';
const category=(d:Lead)=>d.stage==='NRP'?3:d.stage==='Demande de facture'?4:d.stage==='DDF trop éloignée'?5:d.stage==='Rappels'?d.next_action_date?2:1:6;
const labels=['Actifs','À contacter','Rappels','NRP','Factures','En veille','Clôturés'];
const phases=['','À contacter','Rappel','NRP','Facture demandée','En veille','Clôturé'];
// A keystroke or an open dialog should not rebuild the 100 company rows.
const ProspectRow=memo(function ProspectRow({id,title,subtitle,group,date,selected,today,pick}:{
 id:string;title:string;subtitle:string;group:number;date:string;selected:boolean;today:string;pick:(id:string)=>void
}){
 const late=!!date&&date<today&&group<5;
 return <button onClick={()=>pick(id)} className={'prow'+(selected?' pickedLead':'')}
   style={{contentVisibility:'auto',containIntrinsicBlockSize:'auto 66px',transition:'none'}} aria-pressed={selected}>
  <span className="pname row"><Art name="mark" id={id}/><span>{title}<sub>{subtitle}</sub></span></span>
  <span><span className={'pill '+['','blue','mint','gold','gold','purple','red'][group]}>{phases[group]}</span></span>
  <span className={'ptime '+(late?'late':'')}>{date===today?'Aujourd’hui':dateFR(date)}{late&&<sub>À statuer</sub>}</span><ChevronRight size={15}/>
 </button>;
});
const subscribe=()=>()=>{};
const blockSize=16;
type QueueProps={
 rows:Lead[];index:number;today:string;pick:(id:string)=>void
};
const ProspectBlock=memo(function ProspectBlock({rows,index,today,pick}:QueueProps){
 return rows.map((x,n)=><ProspectRow key={x.id} id={x.id} title={name(x)}
   subtitle={[person(x),x.ville].filter(Boolean).join(' · ')||x.mail||''} group={category(x)}
   date={x.next_action_date||''} selected={n===index} today={today} pick={pick}/>);
});
const ProspectRows=memo(function ProspectRows({rows,index,today,pick}:QueueProps){
 // The scroll pane is at most 610px high. Hydration uses the first screen,
 // then adds the rest of the page without another read. During navigation
 // only blocks containing the old or the new selection need updating.
 const ready=useSyncExternalStore(subscribe,()=>true,()=>false);
 const blocks=useMemo(()=>Array.from({length:Math.ceil(rows.length/blockSize)},
   (_,i)=>rows.slice(i*blockSize,(i+1)*blockSize)),[rows]);
 return (ready?blocks:blocks.slice(0,1)).map((block,i)=><ProspectBlock key={block[0].id}
   rows={block} index={i===Math.floor(index/blockSize)?index%blockSize:-1} today={today} pick={pick}/>);
});
export function Prospection({leads:rows,today,query,scope,page,counts,due}:{leads:Lead[];today:string;query:string;scope:number;page:number;counts:number[];due:number}){
 const router=useRouter();
 const [q,setQ]=useState(query),[id,setId]=useState(''),[action,setAction]=useState<Qualification|null>(null);
 const [fallback,setFallback]=useState(0),[waiting,setWaiting]=useState(false);
 const [receipt,setReceipt]=useState<(SavedNote&{id:string;previous:string})|null>(null);
 const [loading,start]=useTransition();
 const busy=waiting||loading;
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const previous=useRef(false);
 const locationKey=JSON.stringify([page,scope,query]);
 const lastLocation=useRef(locationKey);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 const navigate=(group:number,lot:number,term=q,back=false)=>{
  clearTimeout(timer.current);
  setWaiting(false);
  if(!loading&&scope===group&&page===lot&&term===query)return;
  previous.current=back;
  setId('');
  setFallback(0);
  const params=new URLSearchParams({groupe:String(group),lot:String(lot),q:term.slice(0,160)});
  start(()=>router.replace('/prospection?'+params,{scroll:false}));
 };
 const search=(value:string)=>{
  const term=value.slice(0,160);
  setQ(term);
  clearTimeout(timer.current);
  const changed=loading||term!==query;
  setWaiting(changed);
  if(changed)timer.current=setTimeout(()=>navigate(scope,1,term),!term||term.length>q.length+1?65:190);
 };
 const found=rows.findIndex(d=>d.id===id);
 const i=found<0?Math.max(0,Math.min(fallback,rows.length-1)):found;
 const current=rows[i],total=counts[scope],offset=(page-1)*100;
 // Never cover a newer server revision with the local confirmation.
 const d=receipt&&current?.id===receipt.id&&current.updated_at===receipt.previous
  ?{...current,notes:receipt.preview,updated_at:receipt.updated}:current;
 useEffect(()=>{
  if(lastLocation.current===locationKey){
   // A successful action can reorder the roster or remove a filtered row.
   if(innerWidth>=901)document.querySelector('.pickedLead')?.scrollIntoView({block:'nearest'});
   return;
  }
  lastLocation.current=locationKey;
  document.querySelector('.scrollQueue')?.scrollTo(0,0);
  if(previous.current&&rows.length){
   previous.current=false;
   const last=rows.at(-1)!;
   const token=requestAnimationFrame(()=>{setId(last.id);requestAnimationFrame(()=>document.querySelector('.pickedLead')?.scrollIntoView({block:'nearest'}))});
   return ()=>cancelAnimationFrame(token);
  }
 },[locationKey,rows]);
 const late=(x:Lead)=>!!x.next_action_date&&x.next_action_date<today&&category(x)<5;
 const pick=useCallback((leadId:string)=>{
  setId(leadId);
  requestAnimationFrame(()=>{
   if(innerWidth<901)document.getElementById('working')?.scrollIntoView({block:'start'});
   else document.querySelector('.pickedLead')?.scrollIntoView({block:'nearest'});
  });
 },[]);
 const select=(index:number)=>{if(index<0&&page>1)return navigate(scope,page-1,q,true);
 if(index>=rows.length&&index+offset<total)return navigate(scope,page+1);
 if(rows[index])pick(rows[index].id)};
 const show=(mode:string)=>{
  if(!busy&&d)setAction({mode,id:d.id,company:name(d),updated:d.updated_at,nextId:rows[i+1]?.id,index:i});
 };
 const url=d?'/prospection/'+d.id:'';
 return <main className="wrap">
 <section className="prospectTitle row between"><div><h1>Prospection</h1><p>{counts[0]} prospects actifs · {due} à traiter aujourd’hui</p></div><Jump css="secondary" to="/suivi-acd"><Kanban size={16}/>Pipeline commercial <ArrowRight size={15}/></Jump></section>
 <div className="prospectTabs">{labels.map((l,n)=><button key={l} className={n===scope?'selected':''} onClick={()=>navigate(n,1)}>{l} <small>{counts[n]}</small></button>)}</div>
 <section className="desk" aria-busy={busy}>
 <article className="panel roster"><form className="pfilters" onSubmit={e=>{e.preventDefault();if(waiting)navigate(scope,1)}}><SearchBox value={q} set={search} hint="Nom, contact, tél…"/></form>
 <div className="prow labels"><span>Entreprise / Contact</span><span>Étape</span><span>Suivi</span></div>
 <div className="scrollQueue" style={{contain:'layout paint'}} inert={busy}><ProspectRows rows={rows} index={i} today={today} pick={pick}/>
 {!rows.length&&<Empty>Aucun prospect dans cette sélection.</Empty>}</div>
 {total>100&&<nav aria-label="Pages de prospection" className="lineup queueFoot"><button disabled={busy||page<=1} onClick={()=>navigate(scope,page-1)}>← Précédent</button><span>{page} / {Math.ceil(total/100)}</span><button disabled={busy||offset+rows.length>=total} onClick={()=>navigate(scope,page+1)}>Suivant →</button></nav>}
 <div className="lineup queueFoot"><span role="status">{busy?'Recherche…':total+' résultats'}</span> <Jump to="/prospection?vue=detail" css="textLink">Filtres avancés</Jump><Jump to="/prospection/nouveau" css="textLink"><Plus size={15}/>Nouveau prospect</Jump></div></article>
 {d&&<article className="panel work" id="working" inert={busy} style={{contain:'layout paint',opacity:busy ? 0.55 : undefined}}>
 <div className="lineup"><b><UserRound size={16}/> Fiche prospect</b><button className="textLink toList" onClick={()=>window.scrollTo(0,0)}><ArrowLeft size={15}/>Liste</button>
 <div className="row"><button aria-label="Précédent" className="square" disabled={loading||(!i&&page===1)} onClick={()=>select(i-1)}><ChevronLeft size={18}/></button><span>{offset+i+1} / {total}</span><button aria-label="Suivant" className="square" disabled={loading||offset+i>=total-1} onClick={()=>select(i+1)}><ChevronRight size={18}/></button></div></div>
 <div className="summaryLead"><div className="row"><Art name="mark" id={d.id}/><div><h2>{name(d)}</h2><sub>{[d.ville,d.ref].filter(Boolean).join(' · ')}</sub></div><Jump css="square" to={url} label="Ouvrir le résumé"><ArrowUpRight size={18}/></Jump></div>
 <div className="row person"><UserRound size={16}/>{person(d)||'Contact à compléter'}</div><sub>{[phone(d),d.mail].filter(Boolean).join(' · ')}</sub>
 <div className="row power">{d.pce?<Flame size={15}/>:<Zap size={15}/>}{d.pce?d.pdl?'Élec + Gaz':'Gaz':d.pdl?'Électricité':'Énergie à préciser'} · {Number(d.car_electricite||0)+Number(d.car_gaz||0)||'—'} MWh/an {d.date_fin_contrat&&' · Fin le '+dateFR(d.date_fin_contrat)}</div>
 <div className="ctas row"><button className="primary" onClick={()=>phone(d)?location.assign('tel:'+phone(d).replace(/[^+0-9]/g,'')):router.push(url+'/modifier')}><Phone size={16}/>Appeler</button><button className="secondary" onClick={()=>d.mail?router.push('/popup/email/'+d.id):router.push(url+'/modifier')}><Mail size={16}/>Écrire</button><button className="secondary" onClick={()=>show('Rappels')}><CalendarClock size={16}/>Rappel</button></div>
 <div className="brief"><b>{late(d)?'À statuer':'Prochaine action'} · {dateFR(d.next_action_date||'')}</b><p>{d.next_action||'À planifier'}</p></div>
 <div className="blockLabel">Qualification</div><div className="quick">
 <button className="secondary" onClick={()=>show('NRP')}><PhoneCall size={15}/>Sans réponse</button>
 <button className="secondary" onClick={()=>d.stage==='Demande de facture'?router.push(url):show('Demande de facture')}><FileText size={15}/>{d.stage==='Demande de facture'?'Préparer l’ACD':'Demander la facture'}</button>
 <button className="secondary" onClick={()=>show('DDF trop éloignée')}><CalendarDays size={15}/>DDF éloignée</button><button className="secondary" onClick={()=>show('KO')}><X size={15}/>KO ou refus</button></div>
 <div className="lineup historyTitle"><b>Dernière activité</b><button className="textLink" onClick={()=>show('Note')}><Plus size={15}/>Note</button></div>
 <p className="memo">{d.notes?.split('\n')[0]||'Aucune note.'}</p>
 <div className="lineup bottomLinks"><Jump to={url+'?fiche=1'} css="textLink">Fiche complète<ArrowUpRight size={15}/></Jump><sub>Pipeline dès la demande d’ACD</sub></div>
 </div></article>}</section>
 {action&&<QualifyDialog action={action} today={today} close={()=>setAction(null)} saved={(advance,note)=>{
  setAction(null);
  setFallback(action.index);
  if(note){
   setReceipt({...note,id:action.id,previous:action.updated});
   router.refresh();
  }
  // Stage changes already revalidate the roster. Keep the original neighbour by ID.
  pick(advance&&action.nextId?action.nextId:action.id);
 }}/>}
 </main>
}
