'use client';
import {usePathname,useRouter} from 'next/navigation';
import {useRef,useState,useTransition,type ReactNode} from 'react';
import {ArrowLeft,Phone,Mail,CalendarClock,FileText,ArrowRight,LockKeyhole,History} from 'lucide-react';
import {IdentityEditor,type Identity} from './identity-editor';
import {Art,Jump,dateFR} from './ui';
type Sheet={identity?:Identity;direct?:boolean;mailTarget:string;name:string;person:string;phone:string;mail:string;refCode:string;stage:string;group:number;next:string;due:string;energy:string;volume:number;expiry:string;notes:string;files:{id:string;name:string}[];back:string;expanded?:boolean;deferred?:boolean;children?:ReactNode;action?:ReactNode};
export function RecordSheet(s:Sheet){
 const field=usePathname()==='/prospection/terrain';
 const ref=useRef<HTMLDetailsElement>(null);
 const router=useRouter();
 const [loading,start]=useTransition();
 const [opened,setOpened]=useState(!!s.expanded);
 function openDetails(){
  if(!ref.current?.open)return;
  setOpened(true);
  if(!s.deferred||loading)return;
  const params=new URLSearchParams(location.search);
  params.set('fiche','1');
  start(()=>router.replace(location.pathname+'?'+params+location.hash,{scroll:false}));
 }
 function edit(){ref.current!.open=true;ref.current!.scrollIntoView({block:'start'})}
 return <div className="wrap"><article className="record"><Jump css="back" to={s.back}><ArrowLeft size={16}/>Retour</Jump>
 <div className="row between recTitle" style={{flexWrap:"wrap",gap:12}}><div className="row"><Art name="mark" id={s.name}/><div><h2 style={{overflowWrap:"anywhere"}}>{s.name}</h2><sub>{s.refCode}</sub></div></div><div className="row ctas"><span className="pill blue">{s.stage}</span>{s.identity&&<IdentityEditor record={s.identity}/>}</div></div>
 <div className="steps row">{[field?s.direct?'Opportunité':'Visite':'Prospection','ACD','Cotation','Signature','Portefeuille'].map((v,i)=><span key={v} className={i<=s.group?'done':''}>{v}</span>)}</div>
 <div className="recordgrid"><div className="stack">
 <section className="panel padded"><h3>{s.person||'Contact'}</h3><p>{s.phone}<br/>{s.mail}</p><div className="row ctas">
 {s.phone&&<button className="secondary" onClick={()=>location.assign('tel:'+s.phone.replace(/[^+0-9]/g,''))}><Phone size={16}/>Appeler</button>}
 {s.mail&&<Jump css="secondary" to={'/popup/email/'+s.mailTarget}><Mail size={16}/>Écrire et voir les échanges</Jump>}
 <button className="secondary" onClick={edit}><CalendarClock size={16}/>Prochaine action</button></div></section>
 <section className="panel padded"><h3>Contrat et énergie</h3><p>{s.energy} · {s.volume||'—'} MWh / an<br/>Échéance · {dateFR(s.expiry)}</p></section>
 <section className="panel padded"><h3>Pièces jointes</h3>{s.files.map(f=><a key={f.id} href={'/pieces/'+f.id} className="row history"><FileText size={16}/>{f.name}</a>)}<button className="textLink" onClick={edit}>Gérer les pièces</button></section>
 </div><div className="stack"><section className="panel padded next"><div className="eyebrow">Prochaine action</div><h3>{s.next}</h3><p>{dateFR(s.due)}</p>{s.group<2&&!s.action&&s.stage!=='ACD signée'&&<p className="hint"><LockKeyhole size={15}/>Cotation verrouillée jusqu’à la signature de l’ACD.</p>}
 <div className="row ctas">{s.action?<div className="native">{s.action}</div>:<button className="primary" onClick={edit}>{s.group===0?'Qualifier la fiche':'Traiter le dossier'}<ArrowRight size={16}/></button>}</div></section>
 <section className="panel padded"><h3>Activité</h3><div className="history"><History size={16}/><span>{s.notes||'Aucune note.'}</span></div><button className="textLink" onClick={edit}>Voir tout l’historique</button></section></div></div></article>
 <details ref={ref} open={s.expanded} onToggle={openDetails} className="native atlasNative">
  <summary>Fiche complète et traitement</summary>
  {s.deferred?<p role="status" className="p-4">Chargement du dossier…</p>:(opened||s.expanded)&&s.children}
 </details></div>
}
