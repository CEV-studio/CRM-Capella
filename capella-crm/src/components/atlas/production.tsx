'use client';
import {useEffect,useMemo,useState} from 'react';
import {switchProductionTab} from './production-navigation';
import {useSearchParams} from 'next/navigation';
import Link from 'next/link';
import {ArrowUpRight,ChevronRight,ChevronLeft,Plus,Search,SlidersHorizontal,AlertCircle} from 'lucide-react';
import {dateFR} from './ui';
import {BelgianExport} from './belgian-export';
import {agentKey,filterSales,decisions,productionTotals,type Person,type GroupMember,scopedLines,splitLines,sources,statuses,statusLabel,type SalesLine,type Branch,type Mode} from '@/lib/belgium/monitoring';
import style from './production.module.css';

type Props={exportAccount?:string;rows:SalesLine[];members:Person[];canImport:boolean;lastReport:string|null;mode:Mode;today:string;branches:Branch[]|null;admin:boolean;canEncode:boolean;personal:boolean};
const names={production:'Production',encodages:'Encodages',rapprochements:'Rapprochements'};
const pageSize=20;
const rate=(n:number,total:number)=>total?(100*n/total).toLocaleString('fr-FR',{maximumFractionDigits:1})+' %':'—';
const monthLabel=(m:string)=>new Date(m+'-01T12:00Z').toLocaleDateString('fr-FR',{month:'long',year:'numeric',timeZone:'Europe/Brussels'});
const byName=(a:string,b:string)=>a.localeCompare(b,'fr');
type Metric=[string,string,number,string];
function flag(line:GroupMember){
 if(line.agentState==='absent')return 'Référence inconnue';
 if(line.agentState==='inactive')return 'Agent inactif';
 return '';
}
function Numbers({stats,history,other}:{stats:ReturnType<typeof productionTotals>;history:boolean;other:boolean}){
 const {total,outcomes:o,active,mega,n}=stats;
 const numerator=history?o.confirmed:active,base=history?mega:total;
 return <>
  <td><b>{total}</b></td>
  {history?<><td>{o.open}</td><td>{o.confirmed}</td><td>{o.cancelled}</td><td>{o.rejected}</td><td>{o.terminated}</td>{other&&<td>{o.outside}</td>}</>:
   <><td>{stats.encoded}</td><td>{active}</td><td>{stats.toSign}</td><td>{stats.incomplete}</td><td>{n('Annulé')}</td><td>{n('Rejeté')}</td><td>{n('Résilié')}</td></>}
  <td>{base>0&&<progress aria-label={history?'Part confirmée':'Part effective'} max={base} value={numerator}/>}{rate(numerator,base)}</td><td/>
 </>;
}
export function Production(props:Props){
 const tab=useSearchParams().get('tab');
 const mode=tab==='encodages'||tab==='rapprochements'?tab:'production';
 useEffect(()=>{
  // The lifetime starts with the data, not each tab switch.
  const until=Date.now()+30_000;
  function navigate(event:Event){
   if(Date.now()>=until||!(event instanceof CustomEvent)||typeof event.detail!=='string')return;
   const href=event.detail;
   if(!/^\/belgique(?:\?|$)/.test(href))return;
   event.preventDefault();
   if(location.pathname+location.search!==href)window.history.pushState(null,'',href);
  }
  window.addEventListener('atlas-production-tab',navigate);
  return ()=>window.removeEventListener('atlas-production-tab',navigate);
 },[props.rows]);
 return <ProductionView key={mode} {...props} mode={mode}/>;
}
function ProductionView({exportAccount,rows,members,canImport,mode,lastReport,today,branches,admin,canEncode,personal}:Props){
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
 const agents=useMemo(()=>{
  const map=new Map<string,GroupMember>();
  for(const r of rows)if(!site||r.centre===site)map.set(agentKey(r.centre,r.agent),r);
  for(const a of members)if(!site||a.centre===site)map.set(agentKey(a.centre,a.agent),{...a,agentState:'active'});
  return [...map.entries()].sort((a,b)=>byName(a[1].label,b[1].label));
 },[rows,site,members]);
 const scope=useMemo(()=>scopedLines(rows,mode,period,site,agent),[rows,mode,period,site,agent]);
 const summary=useMemo(()=>productionTotals(scope),[scope]);
 const groups=useMemo(()=>{
  if(personal||agent||match)return [];
  const visible:GroupMember[]=byAgent?agents.map(([,p])=>p).filter(p=>p.agentState==='active'||p.agentState==='hidden'):
   sites.filter(name=>!branches?.some(b=>b.name===name&&b.archived)).map(centre=>({centre,label:centre,agent:'',agentState:'hidden'}));
  return splitLines(scope,byAgent,visible);
 },[scope,byAgent,agents,sites,branches,personal,agent,match]);
 const outcomes=summary.outcomes;
 const chips:[string,string,number][]=history?[
  ['pending','Sans retour',summary.n('pending')],['verify','À vérifier',summary.n('verify')],
  ['processing','En cours chez MEGA',outcomes.open-summary.n('pending')-summary.n('verify')],
  ['rejected','Rejetées',outcomes.rejected],['terminated','Résiliées',outcomes.terminated],
  ['matched','Rapprochées',summary.n('matched')],['outside','Hors MEGA',outcomes.outside]
 ]:[['Salle d’attente','Salle d’attente',summary.waiting],['Annulé','Annulées',summary.n('Annulé')],
  ['Rejeté','Rejetées',summary.n('Rejeté')],['Résilié','Résiliées',summary.n('Résilié')]];
 const issues=branches?.filter(b=>!b.archived&&!b.logins&&(!site||site===b.name))||[];
 const sum=summary.n;
 const metrics:Metric[]=match?[
  ['pending','En attente MEGA',sum('pending'),'Saisies sans retour'],
  ['verify','À vérifier',sum('verify'),'Correspondance incertaine'],
  ['report','MEGA sans saisie',sum('report'),'Import seul, historique inclus'],
  ['matched','Rapprochées',sum('matched'),'Présentes des deux côtés']
 ]:history?[
  ['','Lignes encodées',scope.length,summary.mega+' lignes énergie MEGA'],
  ['confirmed','Confirmées',outcomes.confirmed,summary.mega?rate(outcomes.confirmed,summary.mega)+' des encodages MEGA':'Aucun contrat effectif'],
  ['open','En attente',outcomes.open,'Sans décision définitive'],
  ['cancelled','Annulées',outcomes.cancelled,'D’après le reporting MEGA']
 ]:[
  ['','Inscriptions',scope.length,summary.clients+' fiches client'],
  ['Effectif','Effectives',summary.active,rate(summary.active,scope.length)+' des inscriptions'],
  ['En attente','À signer',summary.toSign,'Signature du client attendue'],
  ['Incomplet','Incomplètes',summary.incomplete,'À examiner avec le centre']
 ];
 const list=useMemo(()=>filterSales(scope,mode,{bucket,status,query}),[scope,mode,bucket,status,query]);
 const pages=Math.max(1,Math.ceil(list.length/pageSize));
 const current=Math.min(pages,Math.max(1,Math.floor(Number(params.get('p'))||1)));
 function update(changes:Record<string,string>,jump=false){
  // A second click can arrive before useSearchParams renders the first one.
  const next=new URLSearchParams(window.location.search);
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
 const outcomeFilters=history?[...Object.entries(decisions).filter(([k])=>k!=='outside'),['processing','En cours chez MEGA']]:[];
 const decisionTitle=outcomeFilters.find(([id])=>id===bucket)?.[1];
 const activeBucket=decisionTitle||sourceLabel||extra.find(([id])=>id===bucket)?.[1]||(bucket==='local'?'Sans retour certain':statusLabel(bucket));
 return <main className={'wrap '+style.root}>
  <div className={style.row} data-heading="b2c">
   <div><div className={style.eyebrow}>Belgique · B2C</div>
    <h1>{mode==='production'?personal?'Mes ventes':'Production Belgique':match?'Rapprochements MEGA':'Historique des encodages'}</h1>
    <p>{lastReport?(personal?'Dernier retour MEGA sur vos ventes le ':'Dernier reporting MEGA du ')+dateFR(lastReport):personal?'Aucun retour MEGA sur vos ventes':'Aucun reporting MEGA disponible'}</p>
   </div>
   <div className={style.tools}>
    {exportAccount&&<BelgianExport account={exportAccount} view={mode} filters={{period,site,agent,bucket,status,query}} count={list.length}/>}
    {canImport&&(history||match)&&<Link className="secondary" prefetch={false} href="/comptabilite/belgique?tab=imports">Importer le reporting <ArrowUpRight size={16}/></Link>}
    {!personal&&!history&&!match&&<Link className="secondary" prefetch={false} href="/belgique?tab=dashboard">Analyse détaillée <ArrowUpRight size={16}/></Link>}
    {canEncode&&<Link className="primary" prefetch={false} href="/belgique/encoder"><Plus size={16}/>Encoder une vente</Link>}
   </div>
  </div>
  <nav className={style.tabs} aria-label="Suivi B2C">{(Object.keys(names) as Mode[]).map(k=>
   <Link key={k} href={toMode(k)} prefetch={false} aria-current={mode===k?'page':undefined}
    onNavigate={event=>{if(switchProductionTab(toMode(k)))event.preventDefault()}}>{names[k]}</Link>)}</nav>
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
  {!match&&<div className={style.breakdown} aria-label="Détail des statuts">
   {chips.filter(([key,,n])=>key!=='outside'||n>0).map(([key,title,n])=>
    <button key={key} type="button" onClick={()=>choose(key)} aria-pressed={bucket===key&&!status&&!query}>{title} <b>{n}</b></button>)}
  </div>}
  {admin&&!branches&&<p role="status">Registre des agents indisponible. Le contrôle des références et des accès est suspendu.</p>}
  {admin&&branches&&(issues.length>0||summary.unknown>0)&&<div className={style.alert}>
   <AlertCircle size={17}/>{summary.unknown>0&&<button onClick={()=>choose('absent')}>{summary.unknown} ligne{summary.unknown>1?'s':''} avec référence agent inconnue <ChevronRight size={14}/></button>}
   {issues.length>0&&<Link prefetch={false} href="/admin/centres">Sans accès de saisie actif · {issues.map(b=>b.name).join(', ')} <ArrowUpRight size={15}/></Link>}
  </div>}
  {!match&&!personal&&!agent&&<section className={style.box} data-testid="b2c-groups">
   <div className={style.row}><h2>{history?'Encodages':'Production'} par {byAgent?'agent':'centre'}</h2>
    <button className={style.link} onClick={()=>update({centre:'',group:byAgent?'':'agents'})}>{byAgent?'Voir les centres':'Voir tous les agents'} <ChevronRight size={15}/></button></div>
   <div className={style.scroll}><table className={style.comparison}><thead><tr><th>{group}</th>
    {history?<><th>Encodées</th><th>En attente</th><th>Confirmées</th><th>Annulées</th><th>Rejetées</th><th>Résiliées</th>{!!outcomes.outside&&<th>Hors MEGA</th>}<th>Part confirmée</th></>:
     <><th>Produits</th><th>Avec saisie</th><th>Effectifs</th><th>À signer</th><th>Incomplets</th><th>Annulés</th><th>Rejetés</th><th>Résiliés</th><th>Part effective</th></>}<th/></tr></thead>
    <tbody>{groups.map(g=>{
     const title=byAgent?g.first.label:g.key;
     const branch=!byAgent&&branches?.find(b=>b.name===g.key);
     const pick=()=>{setQuery('');update({centre:g.first.centre,personne:byAgent?g.key:'',filtre:'',statut:''},byAgent)};
     return <tr key={g.key} onClick={pick}>
      <td><button>{title} <ChevronRight size={13}/><small>{byAgent?[site?'':g.first.centre,g.first.agent===title?'':g.first.agent,flag(g.first)].filter(Boolean).join(' · '):branch?branch.archived?'Centre archivé':branch.agents+(branch.agents!==1?' agents · ':' agent · ')+branch.logins+' accès de saisie':''}</small></button></td>
      <Numbers stats={g} history={history} other={!!outcomes.outside}/>
     </tr>
    })}</tbody>
    <tfoot><tr><td>{site?'Total du centre':'Total général'}</td><Numbers stats={summary} history={history} other={!!outcomes.outside}/></tr></tfoot>
   </table></div>
  </section>}
  {history&&<p className={style.note}>Une vente est confirmée quand MEGA la déclare effective. La part confirmée est calculée sur les encodages énergie MEGA de la période. Les lignes en attente incluent celles à vérifier et les retours sans décision définitive.</p>}
  <section id="b2c-list" className={style.box}>
   <div className={style.row}>
    <h2>{activeBucket|| (history?'Produits encodés':match?'Toutes les lignes MEGA':'Toutes les ventes')} <span>{list.length}</span></h2>
    <div className={style.tools}>
     <label className={style.search}><Search size={16}/><input aria-label="Recherche" placeholder="Client, agent…" type="search" value={query} onChange={e=>{setQuery(e.target.value);if(params.has('p'))update({p:''})}}/></label>
     <select aria-label="Origine et rapprochement" value={statuses.includes(bucket)?'':bucket} onChange={e=>update({filtre:e.target.value,statut:statuses.includes(bucket)?bucket:status})}>
      <option value="">Toutes les origines</option>
      {[...sourceFilters,...outcomeFilters,...extra,...(history?[['local','Sans retour certain']]:[])].map(([key,title])=><option key={key} value={key}>{title}</option>)}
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
