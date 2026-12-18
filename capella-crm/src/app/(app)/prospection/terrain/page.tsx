import {FieldBoard} from '@/components/atlas/field-board';
import {FieldRecord} from '@/components/atlas/field-record';
import FicheAffairePage from '../../conversion/[id]/page';
import {FieldHome} from '@/components/atlas/field-home';
import {ownVisits,fieldAmount,pipelineData} from '@/components/atlas/sales-data';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {createClient} from '@/lib/supabase/server';
import {KpiTile} from '@/components/ui';
import {VisitForm} from './form';

export default async function Terrain({searchParams}:{searchParams:Promise<{status?:string;vue?:string;id?:string;q?:string;retour?:string}>}){
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['administration','terrain']))notFound();
 const {status,vue,id,q,retour}=await searchParams;
 const origin=['acd','cotations','contrats','portefeuille','commissions','retours','visites'].find(v=>v===retour);
 const db=await createClient();
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());
 if(vue==='fiche'&&id)return <FieldRecord id={id} owner={profile.id} today={today} origin={origin}/>;
 if(vue==='affaire'&&id){
   const {data:item}=await db.from('affaires').select('prospect_id').eq('commercial_id',profile.id).eq('id',id).is('deleted_at',null).maybeSingle();
   if(!item?.prospect_id)notFound();
   const {data:proof}=await db.from('field_visits').select('id').eq('author_id',profile.id).eq('prospect_id',item.prospect_id).limit(1).maybeSingle();
   if(!proof)notFound();
   return <FicheAffairePage params={Promise.resolve({id})} searchParams={Promise.resolve({espace:'terrain',retour:origin})}/>;
 }
 if(vue==='lot'||vue==='nouvelle')return <main className="wrap">
  <div className="title row between"><h1>{vue==='lot'?'Saisie en lot':'Nouvelle visite'}</h1><Link href="/prospection/terrain">Retour au suivi</Link></div>
  <div className="tourGrid"><section className="panel tBox"><h2>{vue==='lot'?'Adresses collectées':'Nouveau contact'}</h2><div className="native"><VisitForm key={vue} today={today} single={vue==='nouvelle'}/></div></section>
  <section className="panel tBox"><h3>Après la visite</h3><p>Chaque nouveau contact est enregistré dans Mes visites avec son rappel. Les adresses déjà dans vos fiches sont ignorées. Aucun e-mail ne part automatiquement.</p>
   <Link className="textLink" href={'/prospection/terrain?vue='+(vue==='lot'?'nouvelle':'lot')}>{vue==='lot'?'Créer une seule fiche':'Saisir plusieurs adresses'} →</Link></section></div></main>;
 const isBoard=!!vue&&['acd','cotations','contrats','portefeuille','commissions','retours'].includes(vue);
 const isHome=!vue&&!status;
 const loadPipeline=()=>Promise.all([
   pipelineData(false,true),
   isHome||vue==='commissions'?fieldAmount():Promise.resolve(0)
 ]);
 type Visit={prospect_id:string;outcome:string;visited_on:string;note:string};
 const [visits,board]=await Promise.all([(async()=>{
 const visits=new Map<string,Visit[]>();
 if(isBoard){for(const lead of await ownVisits(profile.id))visits.set(lead,[]);return visits;}
 for(let offset=0;;offset+=500){
  const {data,error}=await db.from('field_visits').select('prospect_id,outcome,visited_on,note').eq('author_id',profile.id).order('created_at',{ascending:false}).order('id').range(offset,offset+499);
  if(error)throw new Error('Lecture des visites impossible.');
  for(const visit of data){
   const history=visits.get(visit.prospect_id)||[];
   history.push(visit);visits.set(visit.prospect_id,history);
  }
  if(data.length<500)break;
 }
 return visits;
 })(),isBoard||isHome?loadPipeline():null]);
 const [pipeline,amount]=board??[[],0];
 const deals=pipeline.filter(d=>d.lead&&visits.has(d.lead)).map(d=>({...d,url:'/prospection/terrain?vue='+(d.request?'fiche&id='+d.lead:'affaire&id='+d.id)+(isBoard?'&retour='+vue:'')}));
 if(isBoard&&vue)return <FieldBoard key={vue} vue={vue} rows={deals} amount={amount}/>;
 const keys=[...visits.keys()];
 const contacts=[];
 for(let i=0;i<keys.length;i+=100){
  const {data,error}=await db.from('prospects').select('id,raison_sociale,mail,next_action,next_action_date,stage').in('id',keys.slice(i,i+100)).eq('assigned_to',profile.id).is('deleted_at',null);
  if(error)throw new Error('Lecture des contacts impossible.');
  for(const row of data){
   const history=visits.get(row.id)!;
   const open=['Rappels','NRP','Demande de facture'].includes(row.stage);
   contacts.push({...row,history,open,outcome:open?history[0].outcome:row.stage});
  }
 }
 contacts.sort((a,b)=>(a.next_action_date||'9999').localeCompare(b.next_action_date||'9999'));
 if(isHome){
  return <FieldHome visits={contacts.filter(c=>c.open).map(c=>({id:c.id,name:c.raison_sociale||c.mail||'Contact',next:c.next_action||'',date:c.next_action_date||'',stage:c.outcome,step:0,url:'/prospection/terrain?vue=visites&id='+c.id}))} deals={deals} today={today} amount={amount} name={profile.full_name.split(' ')[0]}/>;
 }
 const filtered=contacts.filter(c=>(!id||id===c.id)&&(!q||[c.raison_sociale,c.mail].join(' ').toLowerCase().includes(q.toLowerCase()))&&(!status||c.outcome===status));
 return <main className="mx-auto max-w-6xl space-y-5 px-5 py-8">
  <header><h1 className="text-2xl font-bold">Mes visites</h1><p className="mt-1 text-sm text-grey-brand">Les prochaines actions sont reprises dans Mon suivi.</p></header>
  <section className="grid gap-3 sm:grid-cols-3">
   <KpiTile label="Contacts terrain" value={String(contacts.length)}/>
   <KpiTile label="À contacter" value={String(contacts.filter(c=>c.outcome==='À contacter').length)}/>
   <KpiTile label="À suivre aujourd’hui ou en retard" value={String(contacts.filter(c=>c.open&&c.next_action_date&&c.next_action_date<=today).length)}/>
  </section>
  <details open={!contacts.length} className="rounded-xl border border-navy-100 bg-white p-5"><summary className="cursor-pointer font-semibold text-star-700">Ajouter une visite ou un lot d’adresses</summary>
   <p className="mt-3 text-sm text-grey-brand">Les adresses déjà dans vos fiches sont ignorées. L’envoi des mails reste manuel.</p><VisitForm today={today}/>
  </details>
  <nav className="flex flex-wrap gap-2 text-sm">
   {['',...new Set(contacts.map(c=>c.outcome))].map(s=><Link className={'rounded-lg px-3 py-2 '+((status||'')===s?'bg-navy-800 text-white':'bg-white')} key={s} href={'/prospection/terrain?vue=visites&status='+encodeURIComponent(s)}>{s||'Toutes les visites'}</Link>)}
  </nav>
  <section className="divide-y divide-navy-100 rounded-xl border border-navy-100 bg-white">
   {filtered.map(c=><article key={c.id} className="p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
     <div><Link className="break-all font-semibold text-star-700 hover:underline" href={'/prospection/terrain?vue=fiche&id='+c.id+'&retour=visites'}>{c.raison_sociale||c.mail||'Compléter la fiche'} →</Link>
      <p className="text-sm text-grey-brand">{c.outcome} · {c.history.length} visites</p></div>
     <div className="text-sm"><strong>{c.next_action_date?.split('-').reverse().join('/')}</strong> {c.next_action}</div>
    </div>
    <details open={!!id} className="mt-3 text-sm"><summary className="cursor-pointer font-medium">{c.open?'Suivi et historique':'Historique'}</summary>
     {c.history.map((v,i)=><p key={i} className="mt-2 break-words">{v.visited_on.split('-').reverse().join('/')} · {v.outcome} {v.note}</p>)}
     {c.open&&<VisitForm id={c.id} today={today}/>}
    </details>
   </article>)}
   {!filtered.length&&<p className="p-5 text-grey-brand">Aucune visite dans cette vue.</p>}
  </section>
 </main>;
}
