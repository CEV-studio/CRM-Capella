'use client';
import {useMemo,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import Link from 'next/link';
import {ArrowUpRight,ChevronRight,ChevronLeft,Plus,Search,SlidersHorizontal,AlertCircle} from 'lucide-react';
import {dateFR,norm} from './ui';
import {agentKey,productionTotals,scopedLines,splitLines,sources,statuses,statusLabel,type SalesLine,type Branch,type Mode} from '@/lib/belgium/monitoring';
import style from './production.module.css';

type Props={rows:SalesLine[];lastReport:string|null;mode:Mode;today:string;branches:Branch[]|null;admin:boolean;canEncode:boolean;personal:boolean};
const names={production:'Production',encodages:'Encodages',rapprochements:'Rapprochements'};
const pageSize=20;
const rate=(n:number,total:number)=>total?(100*n/total).toLocaleString('fr-FR',{maximumFractionDigits:1})+' %':'—';
const monthLabel=(m:string)=>new Date(m+'-01T12:00Z').toLocaleDateString('fr-FR',{month:'long',year:'numeric',timeZone:'Europe/Brussels'});
const byName=(a:string,b:string)=>a.localeCompare(b,'fr');
type Metric=[string,string,number,string];
function flag(line:SalesLine){
 if(line.agentState==='absent')return 'Référence inconnue';
 if(line.agentState==='inactive')return 'Agent inactif';
 return '';
}
export function Production({rows,mode,lastReport,today,branches,admin,canEncode,personal}:Props){
 const params=useSearchParams();
 const [query,setQuery]=useState('');
 const history=mode==='encodages',match=mode==='rapprochements';
 const clock=history?'encoded':'day';
 const yesterday=new Date(new Date(today+'T12:00Z').getTime()-86400000).toISOString().slice(0,10);
 const period=params.get('periode')||'',site=params.get('centre')||'',agent=params.get('personne')||'';
 const bucket=params.get('filtre')||'',status=params.get('statut')||'';
 const byAgent=!!site||params.get('group')==='agents';
 const group=byAgent?'Agents':'Centres';
 const sourceRows=useMemo(()=>scopedLines(rows,mode,'','',''),[rows,mode]);
 const months=useMemo(()=>[...new Set([today.slice(0,7),...sourceRows.map(r=>r[clock].slice(0,7)).filter(Boolean)])].sort().reverse(),[today,sourceRows,clock]);
 const sites=useMemo(()=>[...new Set([...rows.map(r=>r.centre),...branches?.filter(b=>!b.archived).map(b=>b.name)||[]])].sort(byName),[rows,branches]);
 const agents=useMemo(()=>[...new Map(rows.filter(r=>!site||r.centre===site).map(r=>[agentKey(r.centre,r.agent),r])).entries()].sort((a,b)=>byName(a[1].label,b[1].label)),[rows,site]);
 const scope=useMemo(()=>scopedLines(rows,mode,period,site,agent),[rows,mode,period,site,agent]);
 const summary=useMemo(()=>productionTotals(scope),[scope]);
 const groups=useMemo(()=>splitLines(scope,byAgent),[scope,byAgent]);
 const issues=branches?.filter(b=>!b.archived&&!b.logins&&(!site||site===b.name))||[];
 const sum=summary.n;
 const metrics:Metric[]=match?[
  ['pending','En attente MEGA',sum('pending'),'Saisies sans retour'],
  ['verify','À vérifier',sum('verify'),'Correspondance incertaine'],
  ['report','MEGA sans saisie',sum('report'),'Import seul, historique inclus'],
  ['matched','Rapprochées',sum('matched'),'Présentes des deux côtés']
 ]:history?[
  ['','Produits encodés',scope.length,summary.clients+' fiches client'],
  ['matched','Rapprochés',sum('matched'),'Retrouvés chez MEGA'],
  ['local','Sans retour certain',sum('pending')+sum('verify'),'En attente ou à vérifier'],
  ['outside','Hors MEGA',sum('outside'),'Autres produits']
 ]:[
  ['','Inscriptions',scope.length,summary.clients+' fiches client'],
  ['Effectif','Effectives',summary.active,rate(summary.active,scope.length)+' des inscriptions'],
  ['En attente','À signer',summary.toSign,'Signature du client attendue'],
  ['Incomplet','Incomplètes',summary.incomplete,'À examiner avec le centre']
 ];
 const list=useMemo(()=>{
  const words=norm(query).split(/\s+/).filter(Boolean);
  return scope.filter(r=>(!bucket||bucket===r.status||bucket===r.source||
   bucket==='local'&&(r.source==='pending'||r.source==='verify')||
   bucket==='absent'&&r.agentState==='absent'||bucket==='inactive'&&r.agentState==='inactive')&&
   (!status||r.status===status)&&(!words.length||words.every(w=>norm([r.client,r.ref,r.agent,r.label,r.centre,r.product,r.id].join(' ')).includes(w))));
 },[scope,bucket,status,query]);
 const pages=Math.max(1,Math.ceil(list.length/pageSize));
 const current=Math.min(pages,Math.max(1,Math.floor(Number(params.get('p'))||1)));
 function update(changes:Record<string,string>,jump=false){
  const next=new URLSearchParams(params.toString());
  next.set('tab',mode);next.delete('p');
  for(const [k,v] of Object.entries(changes))if(v)next.set(k,v);else next.delete(k);
  window.history.replaceState(null,'','?'+next.toString());
  if(jump)document.getElementById('b2c-list')?.scrollIntoView({block:'start'});
 }
 function choose(key:string,jump=true){
  setQuery('');update({filtre:key,statut:''},jump);
 }
 function reset(){
  setQuery('');window.history.replaceState(null,'','?tab='+mode);
 }
 function toMode(nextMode:Mode){
  const p=new URLSearchParams({tab:nextMode});
  if(site)p.set('centre',site);
  if(agent)p.set('personne',agent);
  if(period)p.set('periode',period);
  return '/belgique?'+p;
 }
 const sourceFilters=Object.entries(sources).filter(([id])=>!match||id!=='outside').filter(([id])=>!history||id!=='report');
 const sourceLabel=sourceFilters.find(([id])=>id===bucket)?.[1];
 const extra=branches?[['absent','Référence inconnue'],['inactive','Agent inactif']]:[];
 const activeBucket=sourceLabel||extra.find(([id])=>id===bucket)?.[1]||(bucket==='local'?'Sans retour certain':statusLabel(bucket));
 return <main className={'wrap '+style.root}>
  <div className={style.row} data-heading="b2c">
   <div><div className={style.eyebrow}>Belgique · B2C</div>
    <h1>{mode==='production'?personal?'Mes ventes':'Production Belgique':match?'Rapprochements MEGA':'Historique des encodages'}</h1>
    <p>{lastReport?'Dernier reporting MEGA du '+dateFR(lastReport):'Aucun reporting MEGA disponible'}</p>
   </div>
   <div className={style.tools}>
    {!personal&&<Link className="secondary" prefetch={false} href="/belgique?tab=dashboard">Analyse détaillée <ArrowUpRight size={16}/></Link>}
    {canEncode&&<Link className="primary" prefetch={false} href="/belgique/encoder"><Plus size={16}/>Encoder une vente</Link>}
   </div>
  </div>
  <nav className={style.tabs} aria-label="Suivi B2C">{(Object.keys(names) as Mode[]).map(k=>
   <Link key={k} href={toMode(k)} prefetch={false} aria-current={mode===k?'page':undefined}>{names[k]}</Link>)}</nav>
  <div className={style.row}>
   <div className={style.tools}>
    <select aria-label="Période" value={period} onChange={e=>update({periode:e.target.value})}>
     <option value="">Toutes les périodes</option><option value={today}>Aujourd’hui</option><option value={yesterday}>Hier</option>
     {[...new Set(months.map(m=>m.slice(0,4)))].map(y=><option key={y} value={y}>Année {y}</option>)}
     {months.map(m=><option key={m} value={m}>{monthLabel(m)}</option>)}
    </select>
    {!personal&&<><select aria-label="Centre" value={site} onChange={e=>update({centre:e.target.value,personne:''})}>
     <option value="">Tous les centres</option>{sites.map(s=><option key={s}>{s}</option>)}
    </select>
    <select aria-label="Agent" value={agent} onChange={e=>update({personne:e.target.value})}>
     <option value="">Tous les agents</option>{agents.map(([key,r])=><option key={key} value={key}>{r.label}{!site?' · '+r.centre:''}{r.label!==r.agent?' · '+r.agent:''}</option>)}
    </select></>}
    <button className={style.link} onClick={reset}>Réinitialiser</button>
   </div>
   <span className={style.note}>{history?'Par date de saisie Atlas':'Par date d’inscription'} · 1 ligne par produit</span>
  </div>
  <div className={style.metrics}>{metrics.map(([key,title,n,hint],i)=><button key={key} onClick={()=>choose(key)}
    aria-pressed={bucket===key&&!status&&!query} className={style.metric} data-tone={i}>
    <span>{title}<ArrowUpRight size={16}/></span><strong>{n}</strong><small>{hint}</small>
  </button>)}</div>
  {admin&&!branches&&<p role="status">Registre des agents indisponible. Le contrôle des références et des accès est suspendu.</p>}
  {admin&&branches&&(issues.length>0||summary.unknown>0)&&<div className={style.alert}>
   <AlertCircle size={17}/>{summary.unknown>0&&<button onClick={()=>choose('absent')}>{summary.unknown} ligne{summary.unknown>1?'s':''} avec référence agent inconnue <ChevronRight size={14}/></button>}
   {issues.length>0&&<Link prefetch={false} href="/admin/centres">Sans accès de saisie actif · {issues.map(b=>b.name).join(', ')} <ArrowUpRight size={15}/></Link>}
  </div>}
  {mode==='production'&&!personal&&!agent&&<section className={style.box}>
   <div className={style.row}><h2>{byAgent?'Production par agent':'Production par centre'}</h2>
    <button className={style.link} onClick={()=>update({centre:'',group:byAgent?'':'agents'})}>{byAgent?'Voir les centres':'Voir tous les agents'} <ChevronRight size={15}/></button></div>
   <div className={style.scroll}><table><thead><tr><th>{group}</th><th>Produits</th><th>Avec saisie</th><th>Effectifs</th><th>À signer</th><th>Incomplets</th><th>Résiliés</th><th>Part effective</th><th/></tr></thead>
    <tbody>{groups.map(g=>{
     const title=byAgent?g.first.label:g.key;
     const branch=!byAgent&&branches?.find(b=>b.name===g.key);
     const pick=()=>{setQuery('');update({centre:g.first.centre,personne:byAgent?g.key:'',filtre:'',statut:''},byAgent)};
     return <tr key={g.key} onClick={pick}>
      <td><button>{title}<small>{byAgent?[site?'':g.first.centre,g.first.agent===title?'':g.first.agent,flag(g.first)].filter(Boolean).join(' · '):branch?branch.archived?'Centre archivé':branch.agents+(branch.agents!==1?' agents · ':' agent · ')+branch.logins+' accès de saisie':''}</small></button></td>
      <td><b>{g.total}</b></td><td>{g.encoded}</td><td>{g.active}</td><td>{g.toSign}</td><td>{g.incomplete}</td><td>{g.n('Résilié')}</td>
      <td><progress max={g.total} value={g.active}/>{rate(g.active,g.total)}</td><td><ChevronRight size={16}/></td>
     </tr>
    })}</tbody></table></div>
    {!groups.length&&<p className={style.empty}>Aucune inscription sur cette période.</p>}
  </section>}
  <section id="b2c-list" className={style.box}>
   <div className={style.row}>
    <h2>{activeBucket|| (history?'Produits encodés':match?'Toutes les lignes MEGA':'Toutes les ventes')} <span>{list.length}</span></h2>
    <div className={style.tools}>
     <label className={style.search}><Search size={16}/><input aria-label="Recherche" placeholder="Client, agent…" type="search" value={query} onChange={e=>{setQuery(e.target.value);if(params.has('p'))update({p:''})}}/></label>
     <select aria-label="Origine et rapprochement" value={statuses.includes(bucket)?'':bucket} onChange={e=>update({filtre:e.target.value,statut:statuses.includes(bucket)?bucket:status})}>
      <option value="">Toutes les origines</option>
      {[...sourceFilters,...extra,...(history?[['local','Sans retour certain']]:[])].map(([key,title])=><option key={key} value={key}>{title}</option>)}
     </select>
     <select aria-label="Statut" value={status||(statuses.includes(bucket)?bucket:'')} onChange={e=>update({statut:e.target.value,filtre:statuses.includes(bucket)?'':bucket})}>
      <option value="">Tous les statuts</option>{statuses.map(s=><option key={s} value={s}>{statusLabel(s)} ({sum(s)})</option>)}
     </select>
     {!!(bucket||status||query)&&<button className={style.link} onClick={()=>choose('',false)}><SlidersHorizontal size={14}/>Tout afficher</button>}
    </div>
   </div>
   {match&&<p className={style.help}>« À vérifier » signale une correspondance incertaine. Une ligne MEGA sans saisie peut être antérieure à l’utilisation d’Atlas. Vérifiez la fiche avant toute nouvelle saisie.</p>}
   {bucket==='absent'&&admin&&<p className={style.help}>Comparez la référence du reporting au registre avant de créer un agent. <Link href="/admin/centres" prefetch={false}>Gérer les centres et agents ↗</Link></p>}
   {!!list.length&&<div className={style.scroll}><table>
    <thead><tr><th>Client · Produit</th><th>Centre · Agent</th><th>{history?'Saisie Atlas':'Inscription'}</th><th>{history?'Inscription':'Saisie Atlas'}</th><th>Statut</th><th>Rapprochement</th><th/></tr></thead>
    <tbody>{list.slice((current-1)*pageSize,current*pageSize).map(r=>{
     const url='/belgique?'+new URLSearchParams({tab:'clients',centre:r.centre,client:r.id});
     return <tr key={r.key}>
      <td><Link className={style.record} href={url} prefetch={false}>{r.client}<small>{r.product}</small></Link></td>
      <td>{r.label}<small>{[r.centre,r.label===r.ref?'':r.ref,flag(r)].filter(Boolean).join(' · ')}</small></td>
      <td>{dateFR(r[clock])}</td><td>{dateFR(history?r.day:r.encoded)}</td>
      <td><span className={style.badge} data-value={r.status}>{statusLabel(r.status)}</span></td>
      <td><span className={style.source} data-value={r.source}>{sources[r.source]}</span></td>
      <td><ArrowUpRight size={16}/></td>
     </tr>
    })}</tbody></table></div>}
   {!list.length&&<div className={style.empty}><p>{!scope.length&&history?'Aucun produit saisi dans Atlas pour cette sélection.':'Aucune vente ne correspond à ces filtres.'}</p><button className={style.link} onClick={reset}>Retirer les filtres</button></div>}
   {pages>1&&<div className={style.footer}>
    <button aria-label="Page précédente" disabled={current===1} onClick={()=>update({p:String(current-1)},true)}><ChevronLeft size={17}/></button>
    <span>Page {current} sur {pages}</span>
    <button aria-label="Page suivante" disabled={current===pages} onClick={()=>update({p:String(current+1)},true)}><ChevronRight size={17}/></button>
   </div>}
  </section>
 </main>
}
