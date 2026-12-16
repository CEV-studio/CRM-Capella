import type {Deal} from './sales-data';
import {Art,Jump,Empty,dateFR} from './ui';
export function Results({rows,today}:{rows:Deal[];today:string}){
 const active=rows.filter(d=>d.step>0&&d.step<4);
 const signed=rows.filter(d=>d.step===4&&d.signed.startsWith(today.slice(0,7)));
 const before=active.filter(d=>d.date&&d.date<today).length;
 const total=active.length-before;
 const month=new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric'}).format(new Date(today+'T12:00Z'));
 return <main className="wrap">
 <div className="title row between"><div><h1>Mes résultats</h1><p>{month} · Mon activité</p></div><Jump to="/suivi-acd" css="secondary">Pipeline commercial</Jump></div>
 <div className="duo"><section className="panel padded"><h3>Répartition des opportunités</h3>{['Suivi ACD','Cotation','Signature'].map((l,i)=>{
   const count=active.filter(d=>d.step===i+1).length;
   return <Jump key={l} css="metric" to={'/conversion?etape='+(i+1)}><span>{l}</span><div className="rail"><i style={{width:count*100/Math.max(1,active.length)+'%'}}/></div>{count}</Jump>
 })}</section>
 <section className="panel goal"><h3>Actions dans les délais</h3>
 <div className="gauge"><svg viewBox="0 0 170 170">{Array.from({length:80},(_,i)=><path key={i} transform={'rotate('+i*4.5+' 85 85)'} d="M85 6v14" stroke={i<80*total/Math.max(1,active.length)?'var(--accent)':'var(--track)'} strokeWidth={3.3} strokeLinecap="round"/>)}</svg>
 <b>{active.length?Math.round(total*100/active.length):'—'}<span>%</span></b><small>{active.length} dossiers</small></div></section>
 <section className="panel padded"><h3>Ventes validées</h3><p>{signed.length} ce mois-ci</p>{signed.length?signed.map(d=><Jump key={d.id} css="event" to={d.url}><Art name="mark" id={d.id}/><span>{d.name}<sub>{dateFR(d.signed)}</sub></span></Jump>):<Empty>Aucune vente validée ce mois-ci.</Empty>}</section>
 <section className="panel padded"><h3>Activité du jour</h3><p>{active.filter(d=>d.date===today).length} actions au programme aujourd’hui.</p><p>{before} dossiers en retard.</p><Jump css="secondary" to="/journee">Ma journée</Jump></section></div></main>;
}
