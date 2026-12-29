import Link from 'next/link';
import {ArrowUpRight,BriefcaseBusiness,ChartNoAxesCombined,MapPin,Users,ChevronDown,Search} from 'lucide-react';
import {teamDossiers} from '@/lib/apps';
import {createClient} from '@/lib/supabase/server';
import {fmtNombre,fmtDateHeure} from '@/lib/format';
import type {TeamOverview,TeamBucket} from '@/lib/domain/team-overview';
import styles from './team-overview.module.css';

export type TeamQuery={vue?:string;canal?:string;personne?:string;etape?:string;q?:string;page?:string};
const channels=[
 ['all','Tous les canaux',ChartNoAxesCombined],['crm','Ventes',BriefcaseBusiness],
 ['terrain','Terrain',MapPin],['apporteur','Apporteurs',Users]
] as const;
const columns=[
 ['total','Dossiers',''],['leads','Prospects','lead'],['acds','ACD','acds'],
 ['quotes','À envoyer','quote'],['waiting','En attente','waiting'],['review','À vérifier','review'],['shared','PDF transmis','shared'],['contracts','Accords','contract'],
 ['signed','Signés','signed'],['lost','KO','ko']
] as const;
const labels:Record<TeamBucket,string>={
 lead:'Prospection',acd:'ACD en attente',ready:'ACD signée',quote:'Demande de cotation',waiting:'Attente de cotation',review:'Envoi à vérifier',shared:'Comparatif transmis',
 contract:'Accord client',signed:'Signé',ko:'KO'
};
function status(row:TeamOverview['rows'][number]){
 if(row.bucket==='lead')return row.stage;
 if(row.bucket==='acd')return row.acd_status==='envoyee'?'ACD envoyée':row.acd_status==='en_cours'?'ACD en cours':'ACD demandée';
 return labels[row.bucket];
}
const root=teamDossiers.href;
const scopes=[['total','Tous',''],['active','En cours','active'],['leads','Prospects','lead'],['signed','Signés','signed'],['lost','KO','ko']] as const;
const stages=[scopes[1],...columns.slice(1)];
const filterLabels:Record<string,string>={acds:'Toutes les ACD',quote:'Cotation à demander',waiting:'Attente de cotation',review:'Envoi à vérifier',contract:'Accord client'};
const initials=(name:string)=>name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join('').toUpperCase();
const scalar=(value?:string)=>typeof value==='string'?value.trim():'';
export async function TeamOverviewPage({query}:{query:TeamQuery}){
 const channel=channels.find(([id])=>id===query.canal)?.[0]||'all';
 const bucket=stages.find(([, ,key])=>key===query.etape)?.[2]||'';
 const owner=scalar(query.personne);
 const search=scalar(query.q).slice(0,100);
 const page=Math.min(100000,Math.max(1,parseInt(scalar(query.page),10)||1));
 if(owner&&!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner))return <Link href={root}>Sélection invalide · Revenir aux équipes</Link>;
 const db=await createClient();
 const {data,error}=await db.rpc('atlas_team_overview',{
  p_channel:channel==='all'?'':channel,p_owner:owner||null,p_bucket:bucket,p_search:search,p_page:page
 });
 if(error||!data)throw new Error('Impossible de charger le suivi commercial.');
 const pages=Math.max(1,Math.ceil(data.count/25));
 const person=data.people.find(p=>p.id===owner);
 const total=data.people.reduce((sum,p)=>{
  for(const [key] of columns)sum[key]+=p[key];
  sum.active+=p.active;
  return sum;
 },{id:'',full_name:'Toute l’équipe',total:0,active:0,leads:0,acds:0,quotes:0,waiting:0,review:0,shared:0,contracts:0,signed:0,lost:0});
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
 if(owner&&!person)return <main className="wrap"><h1>Responsable introuvable</h1><Link href={root}>Revenir à tous les dossiers</Link></main>;
 const roster=<nav aria-label="Dossiers par responsable" className={styles.roster}>
  {[total,...data.people].map(p=><Link key={p.id} prefetch={false} aria-current={p.id===owner?'page':undefined}
   href={url({person:p.id})+'#canaux'} aria-label={p.full_name+' · '+fmtNombre(p.total)+(p.total===1?' dossier':' dossiers')}>
   <span className={styles.avatar} aria-hidden>{p.id?initials(p.full_name):<Users size={16}/>}</span>
   <span>{p.full_name}</span><b>{fmtNombre(p.total)}</b>
  </Link>)}
 </nav>;
 return <main className={'wrap '+styles.page} data-crm-main>
  <div className={styles.heading}>
   <div><h1>{teamDossiers.label}</h1><p>Fiches attribuées, hors réservoir</p></div>
   <div className={styles.links}>
    <a href="#statistiques" aria-label="Statistiques par personne"><ChartNoAxesCombined size={17}/><span>Statistiques<span className={styles.long}> par personne</span></span></a>
    <Link href="/adv?vue=cotations" className={styles.cta} aria-label="Traiter les cotations"><span className={styles.long}>Traiter les cotations</span><span className={styles.short}>Cotations ADV</span><ArrowUpRight size={16}/></Link>
   </div>
  </div>
  <nav className={styles.channels} id="canaux" aria-label="Canal commercial">
   {channels.map(([id,label,Icon])=><Link key={id} href={url({via:id})} prefetch={false}
    aria-label={label+' '+fmtNombre(counts[id])+(person?' · '+person.full_name:'')}
    aria-current={id===channel?'page':undefined}><Icon aria-hidden size={19}/><span>{label}</span><b>{fmtNombre(counts[id])}</b></Link>)}
  </nav>
  <div id="dossiers" className={styles.workspace}>
   <section className={styles.people}>
    <div className={styles.desktop}><h2>Responsable</h2>{roster}</div>
    <details className={styles.mobile} key={url()}>
     <summary><Users size={16}/> <span>Responsable · {selected.full_name}</span><ChevronDown size={16}/></summary>{roster}
    </details>
   </section>
   <section className={styles.panel} aria-label="Liste des dossiers">
    <div className={styles.heading}>
     <h2>{selected.full_name} <span className={styles.counter}>{fmtNombre(data.count)} dossier{data.count!==1?'s':''}</span></h2>
     {(owner||channel!=='all'||bucket||search||page>1)&&<Link href={root} prefetch={false}>Vue globale</Link>}
    </div>
    <nav className={styles.scopes} aria-label="Statut des dossiers">
     {scopes.map(([key,title,step])=><Link key={key} href={url({step})} prefetch={false}
      aria-current={bucket===step?'page':undefined}>{title} <b>{fmtNombre(selected[key])}</b></Link>)}
    </nav>
    <form action="/pilotage#dossiers" method="get" className={styles.filters} key={url()}>
     <input type="hidden" name="vue" value="dossiers"/>
     {channel!=='all'&&<input type="hidden" name="canal" value={channel}/>}
     {owner&&<input type="hidden" name="personne" value={owner}/>}
     <input name="q" type="search" maxLength={100} defaultValue={search} placeholder="Entreprise, nom ou référence" aria-label="Rechercher un dossier"/>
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
    const recordUrl=r.deal?'/conversion/'+r.deal:r.partner&&r.channel==='apporteur'?'/adv/apporteurs/dossiers/'+r.partner:'/prospection/'+r.lead;
    return <article key={r.id} className={styles.record}>
     <div><Link prefetch={false} href={recordUrl}>{r.company} <ArrowUpRight size={14}/></Link><small>{r.ref&&r.ref+' · '}{fmtDateHeure(r.changed)}</small></div>
     <div>{r.person||'Non attribué'}<small>{channels.find(([id])=>id===r.channel)?.[1]}</small></div>
     <div><b data-step={r.bucket}>{status(r)}</b>{r.due&&!['signed','ko'].includes(r.bucket)&&<small>Relance le {r.due.split('-').reverse().join('/')}</small>}</div>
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
   <div className={styles.heading}><h2>Activité par personne</h2><a href="#dossiers">Retour aux dossiers ↑</a></div>
   <p>Sélectionnez un chiffre pour afficher les dossiers de cette étape. Chaque affaire remplace sa fiche de prospection dans le décompte.</p>
   <div className={styles.scroll}><table>
    <thead><tr><th scope="col">Responsable</th>{columns.map(([key,title])=><th key={key} scope="col">{title}</th>)}</tr></thead>
    <tbody>{[total,...data.people].map(person=><tr key={person.id} data-selected={owner===person.id}>
     <th scope="row"><Link prefetch={false} href={url({person:person.id,step:'',q:''})+'#dossiers'}>{person.full_name}</Link></th>
     {columns.map(([key,title,step])=><td key={key} data-label={title}>{person[key]?<Link href={url({person:person.id,step,q:''})+'#dossiers'} prefetch={false}
       aria-label={person.full_name+' · '+title+' · '+person[key]} aria-current={owner===person.id&&bucket===step?'true':undefined}
       data-step={step}>{fmtNombre(person[key])}</Link>:<span>0</span>}</td>)}
    </tr>)}</tbody>
   </table></div>
  </section>
 </main>
}
