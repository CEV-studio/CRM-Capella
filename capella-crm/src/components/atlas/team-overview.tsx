import Link from 'next/link';
import {ArrowUpRight,BriefcaseBusiness,ChartNoAxesCombined,MapPin,Users} from 'lucide-react';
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
 ['quotes','À envoyer','quote'],['waiting','Attente PDF','waiting'],['review','À vérifier','review'],['shared','PDF transmis','shared'],['contracts','Accords','contract'],
 ['signed','Signés','signed'],['lost','KO','ko']
] as const;
const labels:Record<TeamBucket,string>={
 lead:'Prospection',acd:'ACD en attente',ready:'ACD signée',quote:'Nouvelle demande',waiting:'En attente du comparatif',review:'Envoi à vérifier',shared:'Comparatif transmis',
 contract:'Accord client',signed:'Signé',ko:'KO'
};
function status(row:TeamOverview['rows'][number]){
 if(row.bucket==='lead')return row.stage;
 if(row.bucket==='acd')return row.acd_status==='envoyee'?'ACD envoyée':row.acd_status==='en_cours'?'ACD en cours':'ACD demandée';
 return labels[row.bucket];
}
const root='/pilotage?vue=dossiers';
const scalar=(value?:string)=>typeof value==='string'?value.trim():'';
export async function TeamOverviewPage({query}:{query:TeamQuery}){
 const channel=channels.find(([id])=>id===query.canal)?.[0]||'all';
 const bucket=columns.find(([, ,key])=>key===query.etape)?.[2]||'';
 const owner=scalar(query.personne);
 const search=scalar(query.q).slice(0,100);
 const page=Math.min(100000,Math.max(1,parseInt(scalar(query.page),10)||1));
 if(owner&&!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner))return <Link href={root}>Sélection invalide · Revenir aux équipes</Link>;
 const db=await createClient();
 const {data,error}=await db.rpc('atlas_team_overview',{
  p_channel:channel==='all'?'':channel,p_owner:owner||null,p_bucket:bucket,p_search:search,p_page:page
 });
 if(error||!data)throw new Error('Impossible de charger le suivi commercial.');
 const base=channel==='all'?root:root+'&canal='+channel;
 const details=(person:string,step:string,q='',n=1)=>{
  const params=new URLSearchParams({personne:person,etape:step,q,page:String(n)});
  return base+'&'+params.toString()+'#dossiers';
 };
 const pages=Math.max(1,Math.ceil(data.count/25));
 const active=data.people.find(p=>p.id===owner);
 const total=data.people.reduce((sum,p)=>{
  for(const [key] of columns)sum[key]+=p[key];
  return sum;
 },{id:'',full_name:'Toute l’équipe',total:0,leads:0,acds:0,quotes:0,waiting:0,review:0,shared:0,contracts:0,signed:0,lost:0});
 return <main className={'wrap '+styles.page} data-crm-main>
  <div className={styles.heading}><div><h1>Stats et dossiers</h1>
   <p>Suivi commercial · Tous les dossiers attribués, hors réservoir</p></div>
   <Link href="/adv?vue=cotations" className={styles.cta}>Traiter les cotations <ArrowUpRight size={16}/></Link>
  </div>
  <nav className={styles.channels} aria-label="Canal commercial">
   {channels.map(([id,label,Icon])=><Link key={id} href={id==='all'?root:root+'&canal='+id} prefetch={false}
    aria-current={id===channel?'page':undefined}><Icon aria-hidden size={19}/><span>{label}</span><b>{fmtNombre(data.totals[id])}</b></Link>)}
  </nav>
  <section className={styles.panel}>
   <h2>Activité par personne</h2><p>Sélectionnez un chiffre pour ouvrir les dossiers correspondants. Une affaire remplace sa fiche de prospection dans le décompte.</p>
   <div className={styles.scroll}><table>
    <thead><tr><th scope="col">Responsable</th>{columns.map(([key,title])=><th key={key} scope="col">{title}</th>)}</tr></thead>
    <tbody>{[total,...data.people].map(person=><tr key={person.id} data-selected={owner===person.id}>
     <th scope="row"><Link prefetch={false} href={details(person.id,'')}>{person.full_name}</Link></th>
     {columns.map(([key,title,step])=><td key={key} data-label={title}>{person[key]?<Link href={details(person.id,step)} prefetch={false}
       aria-label={person.full_name+' · '+title+' · '+person[key]} aria-current={owner===person.id&&bucket===step?'true':undefined}
       data-step={step}>{fmtNombre(person[key])}</Link>:<span>0</span>}</td>)}
    </tr>)}</tbody>
   </table></div>
  </section>
  <section className={styles.panel} id="dossiers">
   <div className={styles.heading}><h2>{active?.full_name||'Toute l’équipe'} · {fmtNombre(data.count)} dossier{data.count!==1?'s':''}</h2>
    <Link href={base+'#dossiers'}>Effacer les filtres</Link></div>
   <form action="/pilotage#dossiers" method="get" className={styles.filters} key={[channel,owner,bucket,search].join('/')}>
    <input type="hidden" name="vue" value="dossiers"/><input type="hidden" name="canal" value={channel}/>
    <select name="personne" defaultValue={owner} aria-label="Responsable">
     <option value="">Toute l’équipe</option>{data.people.map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}
    </select>
    <select name="etape" aria-label="Étape" defaultValue={bucket}>{columns.map(([key,title,step])=><option key={key} value={step}>{step?title:'Toutes les étapes'}</option>)}</select>
    <input name="q" maxLength={100} defaultValue={search} placeholder="Entreprise, nom ou référence" aria-label="Rechercher un dossier"/>
    <button className={styles.cta}>Filtrer</button>
   </form>
   {data.rows.map(r=>{
    const url=r.deal?'/conversion/'+r.deal:r.partner&&r.channel==='apporteur'?'/adv/apporteurs/dossiers/'+r.partner:'/prospection/'+r.lead;
    return <article key={r.id} className={styles.record}>
     <div><Link prefetch={false} href={url}>{r.company} <ArrowUpRight size={14}/></Link><small>{r.ref} · {fmtDateHeure(r.changed)}</small></div>
     <div>{r.person}<small>{channels.find(([id])=>id===r.channel)?.[1]}</small></div>
     <div><b data-step={r.bucket}>{status(r)}</b>{r.due&&!['signed','ko'].includes(r.bucket)&&<small>Relance le {r.due.split('-').reverse().join('/')}</small>}</div>
     {['quote','review','waiting'].includes(r.bucket)?<Link className={styles.cta} prefetch={false} href={'/adv/'+r.deal}>{r.bucket==='waiting'?'Déposer le PDF':r.bucket==='review'?'Vérifier en ADV':'Traiter en ADV'}</Link>:
      <Link prefetch={false} href={url}>Voir le dossier →</Link>}
    </article>
   })}
   {!data.rows.length&&<p>Aucun dossier dans cette sélection.</p>}
   {Math.max(page,pages)>1&&<nav aria-label="Pages des dossiers" className={styles.heading}>
    {page>1&&<Link href={details(owner,bucket,search,Math.min(pages,page-1))}>← Précédent</Link>}
    <span>Page {page} sur {pages}</span>
    {page<pages&&<Link href={details(owner,bucket,search,page+1)}>Suivant →</Link>}
   </nav>}
  </section>
 </main>
}
