import Link from 'next/link';
import {ArrowUpRight,BriefcaseBusiness,ChartNoAxesCombined,MapPin,Users,ChevronDown,Search} from 'lucide-react';
import {teamDossiers,partnerOverview} from '@/lib/apps';
import {createClient} from '@/lib/supabase/server';
import {fmtNombre,fmtDateHeure} from '@/lib/format';
import type {TeamOverview,TeamBucket} from '@/lib/domain/team-overview';
import styles from './team-overview.module.css';

export type TeamQuery={vue?:string;canal?:string;personne?:string;etape?:string;q?:string;page?:string};
const channels=[
 ['all','Tous les canaux',ChartNoAxesCombined],['crm','Ventes',BriefcaseBusiness],
 ['terrain','Terrain',MapPin],['apporteur','Apporteurs',Users]
] as const;
const teamColumns=[
 ['total','Dossiers',''],['leads','Prospects','lead'],['acds','ACD','acds'],
 ['quotes','À envoyer','quote'],['waiting','En attente','waiting'],['review','À vérifier','review'],['shared','PDF transmis','shared'],['contracts','Accords','contract'],
 ['signed','Signés','signed'],['lost','KO','ko']
] as const;
const labels:Record<TeamBucket,string>={
 archive:'Archive · ACD non demandée',lead:'Prospection',acd:'ACD en attente',ready:'ACD signée',quote:'Demande de cotation',waiting:'Attente de cotation',review:'Envoi à vérifier',shared:'Comparatif transmis',
 contract:'Accord client',signed:'Signé',ko:'KO'
};
function status(row:TeamOverview['rows'][number]){
 if(row.bucket==='lead')return row.stage;
 if(row.bucket==='acd')return row.acd_status==='envoyee'?'ACD envoyée':row.acd_status==='en_cours'?'ACD en cours':'ACD demandée';
 return labels[row.bucket];
}
const teamScopes=[['total','Tous',''],['active','En cours','active'],['leads','Prospects','lead'],['signed','Signés','signed'],['lost','KO','ko']] as const;
const partnerScopes=[teamScopes[0],teamScopes[1],teamScopes[3],teamScopes[4],['archives','Archives','archive']] as const;
const partnerColumns=[teamColumns[0],['leads','Sans ACD','lead'] as const,...teamColumns.slice(2),['archives','Archives','archive'] as const];
const accessLabels={archived:'Compte archivé',inactive:'Compte désactivé',former:'Ancien apporteur',enabled:''};
type Person=TeamOverview['people'][number];
function accountLabel(person?:Person){
 return person?.access_state?accessLabels[person.access_state]:'';
}
function PartnerSummary({people,total,person}:{people:Person[];total:Person;person?:Person}){
 const enabled=people.filter(p=>p.access_state==='enabled');
 const pending=people.filter(p=>accountLabel(p)&&p.active>0);
 const root=partnerOverview.href;
 if(person){
  const href=root+'&personne='+person.id;
  return <nav className={styles.network} aria-label={'Synthèse de '+person.full_name} id="canaux">
   <Link href={href} prefetch={false}><span>Dossiers</span><b>{fmtNombre(person.total)}</b><small>{person.archives} en archive</small></Link>
   <Link href={href+'&etape=active'} prefetch={false}><span>En cours</span><b>{fmtNombre(person.active)}</b><small>{person.acds} ACD</small></Link>
   <Link href={href+'&etape=review'} prefetch={false}><span>À vérifier</span><b>{fmtNombre(person.review)}</b><small>Envois fournisseur</small></Link>
   <Link href={href+'&etape=signed'} prefetch={false}><span>Signés</span><b>{fmtNombre(person.signed)}</b><small>{person.lost} KO</small></Link>
  </nav>;
 }
 return <>
  <nav className={styles.network} aria-label="Synthèse des apporteurs" id="canaux">
   <a href="#statistiques"><span>Comptes actifs</span><b>{fmtNombre(enabled.length)}</b><small>{enabled.filter(p=>!p.total).length} sans dossier</small></a>
   <Link href={root} prefetch={false}><span>Dossiers</span><b>{fmtNombre(total.total)}</b><small>{fmtNombre(total.archives)} en archive</small></Link>
   <Link href={root+'&etape=active'} prefetch={false}><span>En cours</span><b>{fmtNombre(total.active)}</b><small>{fmtNombre(total.review)} à vérifier</small></Link>
   <Link href={root+'&etape=signed'} prefetch={false}><span>Signés</span><b>{fmtNombre(total.signed)}</b><small>{fmtNombre(total.lost)} KO</small></Link>
  </nav>
  {pending.length>0&&<div className={styles.notice}>
   <b>Dossiers en cours sans accès apporteur actif</b>
   {pending.map(p=><Link key={p.id} href={root+'&personne='+p.id+'&etape=active#dossiers'} prefetch={false}>
    {p.full_name} · {accountLabel(p)} · {p.active} en cours <ArrowUpRight size={14}/>
   </Link>)}
  </div>}
 </>;
}
const filterLabels:Record<string,string>={acds:'Toutes les ACD',quote:'Cotation à demander',waiting:'Attente de cotation',review:'Envoi à vérifier',contract:'Accord client'};
const initials=(name:string)=>name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase();
const scalar=(value?:string)=>typeof value==='string'?value.trim():'';
export async function TeamOverviewPage({query}:{query:TeamQuery}){
 const network=query.vue==='apporteurs';
 const root=network?partnerOverview.href:teamDossiers.href;
 const columns=network?partnerColumns:teamColumns;
 const scopes=network?partnerScopes:teamScopes;
 const stages=[scopes[1],...columns.slice(1)];
 const role=network?'Apporteur':'Responsable';
 const channel=network?'all':channels.find(([id])=>id===query.canal)?.[0]||'all';
 const bucket=stages.find(([, ,key])=>key===query.etape)?.[2]||'';
 const owner=scalar(query.personne);
 const search=scalar(query.q).slice(0,100);
 const page=Math.min(100000,Math.max(1,parseInt(scalar(query.page),10)||1));
 if(owner&&!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner))return <Link href={root}>Sélection invalide · Revenir aux équipes</Link>;
 const db=await createClient();
 const {data,error}=await db.rpc('atlas_team_overview',{
  p_channel:network?'network':channel==='all'?'':channel,p_owner:owner||null,p_bucket:bucket,p_search:search,p_page:page
 });
 if(error||!data)throw new Error('Impossible de charger le suivi commercial.');
 const pages=Math.max(1,Math.ceil(data.count/25));
 const person=data.people.find(p=>p.id===owner);
 const total=data.people.reduce<Person>((sum,p)=>{
  for(const [key] of teamColumns)sum[key]+=p[key];
  sum.active+=p.active;
  sum.archives+=p.archives||0;
  return sum;
 },{id:'',full_name:network?'Tous les apporteurs':'Toute l’équipe',total:0,active:0,archives:0,access_state:null,leads:0,acds:0,quotes:0,waiting:0,review:0,shared:0,contracts:0,signed:0,lost:0});
 const directory=network?[...data.people].sort((a,b)=>Number(!!accountLabel(a))-Number(!!accountLabel(b))):data.people;
 const members=new Map(data.people.map(p=>[p.id,p]));
 const selected=person||total;
 const counts=person?data.owner_totals:data.totals;
 function url({via=channel,person=owner,step=bucket,q=search,n=1}:{via?:string;person?:string;step?:string;q?:string;n?:number}={}){
  const params=new URLSearchParams();
  if(via!=='all')params.set('canal',via);
  if(person)params.set('personne',person);
  if(step)params.set('etape',step);
  if(q)params.set('q',q);
  if(n>1)params.set('page',String(n));
  return root+(params.size?'&'+params.toString():'');
 }
 if(owner&&!person)return <main className="wrap"><h1>{role} introuvable</h1><Link href={root}>Revenir à tous les dossiers</Link></main>;
 const roster=<nav aria-label={network?'Dossiers par apporteur':'Dossiers par responsable'} className={styles.roster}>
  {[total,...directory].map(p=><Link key={p.id} prefetch={false} aria-current={p.id===owner?'page':undefined}
   href={url({person:p.id})+'#canaux'} aria-label={p.full_name+' · '+fmtNombre(p.total)+(p.total===1?' dossier':' dossiers')+(accountLabel(p)?' · '+accountLabel(p):'')}>
   <span className={styles.avatar} aria-hidden>{p.id?initials(p.full_name):<Users size={16}/>}</span>
   <span>{p.full_name}{network&&p.id&&<small>{accountLabel(p)||(p.active?p.active+' en cours':p.total?'Aucun en cours':'Sans dossier')}</small>}</span><b>{fmtNombre(p.total)}</b>
  </Link>)}
 </nav>;
 return <main className={'wrap '+styles.page} data-crm-main>
  <div className={styles.heading}>
   <div><h1>{network?partnerOverview.label:teamDossiers.label}</h1><p>{network?(person?'Indicateurs de '+person.full_name:'Dossiers par apporteur d’origine, y compris les anciens comptes'):'Fiches attribuées, hors réservoir'}</p></div>
   <div className={styles.links}>
    <Link href={network?teamDossiers.href:partnerOverview.href} prefetch={false}><Users size={16}/>{network?teamDossiers.label:partnerOverview.label}</Link>
    <a href="#statistiques" aria-label="Statistiques par personne"><ChartNoAxesCombined size={17}/><span>Statistiques<span className={styles.long}> par personne</span></span></a>
    {!network&&<Link href="/adv?vue=cotations" className={styles.cta} aria-label="Traiter les cotations"><span className={styles.long}>Traiter les cotations</span><span className={styles.short}>Cotations ADV</span><ArrowUpRight size={16}/></Link>}
   </div>
  </div>
  {network?<PartnerSummary people={directory} total={total} person={person}/>:<nav className={styles.channels} id="canaux" aria-label="Canal commercial">
   {channels.map(([id,label,Icon])=><Link key={id} href={url({via:id})} prefetch={false}
    aria-label={label+' '+fmtNombre(counts[id])+(person?' · '+person.full_name:'')}
    aria-current={id===channel?'page':undefined}><Icon aria-hidden size={19}/><span>{label}</span><b>{fmtNombre(counts[id])}</b></Link>)}
  </nav>}
  <div id="dossiers" className={styles.workspace}>
   <section className={styles.people}>
    <div className={styles.desktop}><h2>{role}</h2>{roster}</div>
    <details className={styles.mobile} key={url()}>
     <summary><Users size={16}/> <span>{role} · {selected.full_name}</span><ChevronDown size={16}/></summary>{roster}
    </details>
   </section>
   <section className={styles.panel} aria-label="Liste des dossiers">
    <div className={styles.heading}>
     <h2>{selected.full_name}{network&&accountLabel(person)&&<small>{accountLabel(person)}</small>} <span className={styles.counter}>{fmtNombre(data.count)} dossier{data.count!==1?'s':''}</span></h2>
     {(owner||channel!=='all'||bucket||search||page>1)&&<Link href={root} prefetch={false}>Vue globale</Link>}
    </div>
    <nav className={styles.scopes} aria-label="Statut des dossiers">
     {scopes.map(([key,title,step])=><Link key={key} href={url({step})} prefetch={false}
      aria-current={bucket===step?'page':undefined}>{title} <b>{fmtNombre(selected[key])}</b></Link>)}
    </nav>
    <form action="/pilotage#dossiers" method="get" className={styles.filters} key={url()}>
     <input type="hidden" name="vue" value={network?'apporteurs':'dossiers'}/>
     {channel!=='all'&&<input type="hidden" name="canal" value={channel}/>}
     {owner&&<input type="hidden" name="personne" value={owner}/>}
     <input name="q" type="search" maxLength={100} defaultValue={search} placeholder={network?'Entreprise, apporteur ou référence':'Entreprise, nom ou référence'} aria-label="Rechercher un dossier"/>
     <select name="etape" aria-label="Étape" defaultValue={bucket}>
      <option value="">Toutes les étapes</option>
      {stages.map(([key,title,step])=><option key={key} value={step}>{filterLabels[step]||title}</option>)}
     </select>
     <button className={styles.cta}><Search size={16}/>Filtrer</button>
    </form>
    {(bucket||search)&&<div className={styles.summary}>
     <span>{bucket==='active'?'De la demande d’ACD à l’accord client':stages.find(([, ,step])=>step===bucket)?.[1]}
      {search&&(bucket?' · ':'')+'Recherche « '+search+' »'}</span>
     <Link href={url({step:'',q:''})} prefetch={false}>Effacer les filtres</Link>
    </div>}
   {data.rows.map(r=>{
    const source=network&&r.partner_owner?members.get(r.partner_owner):undefined;
    const recordUrl=network&&r.partner?'/adv/apporteurs/dossiers/'+r.partner:r.deal?'/conversion/'+r.deal:r.partner&&r.channel==='apporteur'?'/adv/apporteurs/dossiers/'+r.partner:'/prospection/'+r.lead;
    return <article key={r.id} className={styles.record}>
     <div><Link prefetch={false} href={recordUrl}>{r.company} <ArrowUpRight size={14}/></Link><small>{r.ref&&r.ref+' · '}{fmtDateHeure(r.changed)}</small></div>
     <div>{source?<Link href={url({person:source.id,step:'',q:''})} prefetch={false}>{source.full_name}</Link>:r.person||'Non attribué'}
      <small>{source?accountLabel(source)||'Apporteur':channels.find(([id])=>id===r.channel)?.[1]}</small></div>
     <div><b data-step={r.bucket}>{status(r)}</b>{r.due&&!['signed','ko','archive'].includes(r.bucket)&&<small>Relance le {r.due.split('-').reverse().join('/')}</small>}</div>
     {['quote','review','waiting'].includes(r.bucket)?<Link className={styles.cta} prefetch={false} href={'/adv/'+r.deal}>{r.bucket==='waiting'?'Déposer le PDF':r.bucket==='review'?'Vérifier en ADV':'Traiter en ADV'}</Link>:
      <Link prefetch={false} href={recordUrl}>Voir le dossier →</Link>}
    </article>
   })}
    {!data.rows.length&&<p>Aucun dossier dans cette sélection.</p>}
    {Math.max(page,pages)>1&&<nav aria-label="Pages des dossiers" className={styles.pagination}>
     {page>1&&<Link prefetch={false} href={url({n:Math.min(pages,page-1)})+'#dossiers'}>← Précédent</Link>}
     <span>Page {page} sur {pages}</span>
     {page<pages&&<Link prefetch={false} href={url({n:page+1})+'#dossiers'}>Suivant →</Link>}
    </nav>}
   </section>
  </div>
  <section className={styles.panel} id="statistiques">
   <div className={styles.heading}><h2>{network?'Activité par apporteur':'Activité par personne'}</h2><a href="#dossiers">Retour aux dossiers ↑</a></div>
   <p>Sélectionnez un chiffre pour afficher les dossiers de cette étape. {network?'Les comptes archivés restent visibles tant qu’un dossier leur est rattaché.':'Chaque affaire remplace sa fiche de prospection dans le décompte.'}</p>
   <div className={styles.scroll}><table>
    <thead><tr><th scope="col">{role}</th>{columns.map(([key,title])=><th key={key} scope="col">{title}</th>)}</tr></thead>
    <tbody>{[total,...directory].map(person=><tr key={person.id} data-selected={owner===person.id}>
     <th scope="row"><Link prefetch={false} href={url({person:person.id,step:'',q:''})+'#dossiers'}>{person.full_name}</Link>{network&&accountLabel(person)&&<small>{accountLabel(person)}</small>}</th>
     {columns.map(([key,title,step])=><td key={key} data-label={title}>{person[key]?<Link href={url({person:person.id,step,q:''})+'#dossiers'} prefetch={false}
       aria-label={person.full_name+' · '+title+' · '+person[key]} aria-current={owner===person.id&&bucket===step?'true':undefined}
       data-step={step}>{fmtNombre(person[key])}</Link>:<span>0</span>}</td>)}
    </tr>)}</tbody>
   </table></div>
  </section>
 </main>
}
