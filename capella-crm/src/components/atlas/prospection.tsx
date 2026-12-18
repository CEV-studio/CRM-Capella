'use client';
import {useRef,useState,useEffect,useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {ArrowRight,ArrowLeft,UserRound,ArrowUpRight,Kanban,ChevronLeft,ChevronRight,Phone,PhoneCall,FileText,CalendarClock,CalendarDays,Plus,Mail,X,Flame,Zap} from 'lucide-react';
import type {Prospect} from '@/lib/domain/database.types';
import {Art,Jump,Empty,Modal,SearchBox,dateFR} from './ui';
import {qualify} from './qualify';
type Lead=Pick<Prospect,'id'|'ref'|'raison_sociale'|'prenom'|'nom'|'mail'|'tel_mobile'|'tel_fixe'|'ville'|'pdl'|'pce'|'car_electricite'|'car_gaz'|'stage'|'next_action'|'next_action_date'|'date_fin_contrat'|'notes'|'updated_at'>;
const name=(d:Lead)=>d.raison_sociale||person(d)||d.mail||d.ref||'Fiche à compléter';
const person=(d:Lead)=>[d.prenom,d.nom].filter(Boolean).join(' ');
const phone=(d:Lead)=>d.tel_mobile||d.tel_fixe||'';
const category=(d:Lead)=>d.stage==='NRP'?3:d.stage==='Demande de facture'?4:d.stage==='DDF trop éloignée'?5:d.stage==='Rappels'?d.next_action_date?2:1:6;
const labels=['Actifs','À contacter','Rappels','NRP','Factures','En veille','Clôturés'];
const phases=['','À contacter','Rappel','NRP','Facture demandée','En veille','Clôturé'];
export function Prospection({leads:rows,today,query,scope,page,counts,due}:{leads:Lead[];today:string;query:string;scope:number;page:number;counts:number[];due:number}){
 const router=useRouter();
 const [q,setQ]=useState(query),[id,setId]=useState(''),[mode,setMode]=useState(''),[error,setError]=useState(''),[pending,setPending]=useState(false);
 const [loading,start]=useTransition();
 const timer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const previous=useRef(false);
 useEffect(()=>()=>clearTimeout(timer.current),[]);
 const navigate=(group:number,lot:number,term=q,back=false)=>{
  clearTimeout(timer.current);
  previous.current=back;
  setId('');
  const params=new URLSearchParams({groupe:String(group),lot:String(lot),q:term.slice(0,160)});
  start(()=>router.replace('/prospection?'+params,{scroll:false}));
 };
 const i=Math.max(0,rows.findIndex(d=>d.id===id)),d=rows[i],total=counts[scope],offset=(page-1)*100;
 useEffect(()=>{
  document.querySelector('.scrollQueue')?.scrollTo(0,0);
  if(previous.current&&rows.length){
   previous.current=false;
   const last=rows.at(-1)!;
   const token=requestAnimationFrame(()=>{setId(last.id);requestAnimationFrame(()=>document.querySelector('.pickedLead')?.scrollIntoView({block:'nearest'}))});
   return ()=>cancelAnimationFrame(token);
  }
 },[page,scope,rows]);
 const late=(x:Lead)=>!!x.next_action_date&&x.next_action_date<today&&category(x)<5;
 const select=(index:number)=>{if(index<0&&page>1)return navigate(scope,page-1,q,true);
 if(index>=rows.length&&index+offset<total)return navigate(scope,page+1);
 if(!rows[index])return;setId(rows[index].id);requestAnimationFrame(()=>{if(innerWidth<901)document.getElementById('working')?.scrollIntoView({block:'start'});else document.querySelector('.pickedLead')?.scrollIntoView({block:'nearest'})})};
 const show=(action:string)=>{setMode(action);setError('')};
 const url=d?'/prospection/'+d.id:'';
 return <main className="wrap">
 <section className="prospectTitle row between"><div><h1>Prospection</h1><p>{counts[0]} prospects actifs · {due} à traiter aujourd’hui</p></div><Jump css="secondary" to="/suivi-acd"><Kanban size={16}/>Pipeline commercial <ArrowRight size={15}/></Jump></section>
 <div className="prospectTabs">{labels.map((l,n)=><button key={l} className={n===scope?'selected':''} onClick={()=>navigate(n,1)}>{l} <small>{counts[n]}</small></button>)}</div>
 <section className="desk" aria-busy={loading}>
 <article className="panel roster"><div className="pfilters"><SearchBox value={q} set={v=>{setQ(v);clearTimeout(timer.current);timer.current=setTimeout(()=>navigate(scope,1,v),280)}} hint="Nom, contact, tél…"/></div>
 <div className="prow labels"><span>Entreprise / Contact</span><span>Étape</span><span>Suivi</span></div>
 <div className="scrollQueue">{rows.map((x,n)=><button key={x.id} onClick={()=>select(n)} className={'prow'+(n===i?' pickedLead':'')}>
 <span className="pname row"><Art name="mark" id={x.id}/><span>{name(x)}<sub>{[person(x),x.ville].filter(Boolean).join(' · ')||x.mail}</sub></span></span>
 <span><span className={'pill '+['','blue','mint','gold','gold','purple','red'][category(x)]}>{phases[category(x)]}</span></span>
 <span className={'ptime '+(late(x)?'late':'')}>{x.next_action_date===today?'Aujourd’hui':dateFR(x.next_action_date||'')}{late(x)&&<sub>À statuer</sub>}</span><ChevronRight size={15}/></button>)}
 {!rows.length&&<Empty>Aucun prospect dans cette sélection.</Empty>}</div>
 {total>100&&<nav aria-label="Pages de prospection" className="lineup queueFoot"><button disabled={loading||page<=1} onClick={()=>navigate(scope,page-1)}>← Précédent</button><span>{page} / {Math.ceil(total/100)}</span><button disabled={loading||offset+rows.length>=total} onClick={()=>navigate(scope,page+1)}>Suivant →</button></nav>}
 <div className="lineup queueFoot">{loading?'Recherche…':total+' résultats'} <Jump to="/prospection?vue=detail" css="textLink">Filtres avancés</Jump><Jump to="/prospection/nouveau" css="textLink"><Plus size={15}/>Nouveau prospect</Jump></div></article>
 {d&&<article className="panel work" id="working">
 <div className="lineup"><b><UserRound size={16}/> Fiche prospect</b><button className="textLink toList" onClick={()=>window.scrollTo(0,0)}><ArrowLeft size={15}/>Liste</button>
 <div className="row"><button aria-label="Précédent" className="square" disabled={loading||(!i&&page===1)} onClick={()=>select(i-1)}><ChevronLeft size={18}/></button><span>{offset+i+1} / {total}</span><button aria-label="Suivant" className="square" disabled={loading||offset+i>=total-1} onClick={()=>select(i+1)}><ChevronRight size={18}/></button></div></div>
 <div className="summaryLead"><div className="row"><Art name="mark" id={d.id}/><div><h2>{name(d)}</h2><sub>{[d.ville,d.ref].filter(Boolean).join(' · ')}</sub></div><Jump css="square" to={url} label="Fiche complète"><ArrowUpRight size={18}/></Jump></div>
 <div className="row person"><UserRound size={16}/>{person(d)||'Contact à compléter'}</div><sub>{[phone(d),d.mail].filter(Boolean).join(' · ')}</sub>
 <div className="row power">{d.pce?<Flame size={15}/>:<Zap size={15}/>}{d.pce?d.pdl?'Élec + Gaz':'Gaz':d.pdl?'Électricité':'Énergie à préciser'} · {Number(d.car_electricite||0)+Number(d.car_gaz||0)||'—'} MWh/an {d.date_fin_contrat&&' · Fin le '+dateFR(d.date_fin_contrat)}</div>
 <div className="ctas row"><button className="primary" onClick={()=>phone(d)?location.assign('tel:'+phone(d).replace(/[^+0-9]/g,'')):router.push(url+'/modifier')}><Phone size={16}/>Appeler</button><button className="secondary" onClick={()=>d.mail?location.assign('mailto:'+encodeURIComponent(d.mail)):router.push(url+'/modifier')}><Mail size={16}/>Écrire</button><button className="secondary" onClick={()=>show('Rappels')}><CalendarClock size={16}/>Rappel</button></div>
 <div className="brief"><b>{late(d)?'À statuer':'Prochaine action'} · {dateFR(d.next_action_date||'')}</b><p>{d.next_action||'À planifier'}</p></div>
 <div className="blockLabel">Qualification</div><div className="quick">
 <button className="secondary" onClick={()=>show('NRP')}><PhoneCall size={15}/>Sans réponse</button>
 <button className="secondary" onClick={()=>d.stage==='Demande de facture'?router.push(url):show('Demande de facture')}><FileText size={15}/>{d.stage==='Demande de facture'?'Préparer l’ACD':'Demander la facture'}</button>
 <button className="secondary" onClick={()=>show('DDF trop éloignée')}><CalendarDays size={15}/>DDF éloignée</button><button className="secondary" onClick={()=>show('KO')}><X size={15}/>KO ou refus</button></div>
 <div className="lineup historyTitle"><b>Dernière activité</b><button className="textLink" onClick={()=>show('Note')}><Plus size={15}/>Note</button></div>
 <p className="memo">{d.notes?.split('\n')[0]||'Aucune note.'}</p>
 <div className="lineup bottomLinks"><Jump to={url} css="textLink">Fiche complète<ArrowUpRight size={15}/></Jump><sub>Pipeline dès la demande d’ACD</sub></div>
 </div></article>}</section>
 {mode&&d&&<Modal title={mode} close={()=>show('')}><form className="formStack" onSubmit={async e=>{e.preventDefault();const form=new FormData(e.currentTarget);setPending(true);try{const why=await qualify(form);if(why)setError(why);else{show('');router.refresh()}}catch{setError('Enregistrement impossible.')}finally{setPending(false)}}}>
 <input type="hidden" name="id" value={d.id}/><input type="hidden" name="updated" value={d.updated_at}/><input type="hidden" name="mode" value={mode}/>
 {['KO','Note'].includes(mode)?<label>{mode==='KO'?'Motif obligatoire':'Ajouter une note'}<textarea name="reason" required/></label>:<><label>Prochaine action<input name="next" defaultValue={mode==='Demande de facture'?'Relancer pour la facture':'Rappeler le contact'} required/></label><label>Le<input name="date" type="date" defaultValue={today} required/></label></>}
 {error&&<p role="alert">{error}</p>}<button className="primary" disabled={pending}>Enregistrer</button>
 </form></Modal>}
 </main>
}
