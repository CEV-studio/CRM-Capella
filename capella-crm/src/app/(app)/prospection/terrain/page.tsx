import {Suspense} from 'react';
import {FollowUp,followUpSummary} from '@/components/atlas/follow-up';
import {OpportunityForm} from '@/components/partner-forms';
import {FieldOpportunities} from '@/components/atlas/field-opportunities';
import {FieldBoard} from '@/components/atlas/field-board';
import {FieldRecord} from '@/components/atlas/field-record';
import {AffaireSheet} from '../../conversion/[id]/sheet';
import {FieldHome} from '@/components/atlas/field-home';
import {fieldAmount,pipelineData} from '@/components/atlas/sales-data';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {createClient} from '@/lib/supabase/server';
import {KpiTile} from '@/components/ui';
import {VisitSelection} from './selection';
import {TerrainMailPage} from '@/components/atlas/terrain-mail-page';
import {VisitForm} from './form';

async function latestBatch(db:Awaited<ReturnType<typeof createClient>>,owner:string){
 const {data}=await db.from('terrain_mail_items').select('batch_id').eq('owner_id',owner)
   .order('created_at',{ascending:false}).limit(1).maybeSingle();
 return data&&<Link className="mt-2 block text-sm font-semibold text-star-700" href={'/prospection/terrain?vue=mails&id='+data.batch_id}>Revoir mon dernier lot d’e-mails →</Link>;
}

export default async function Terrain({searchParams}:{searchParams:Promise<{page?:string;status?:string;vue?:string;id?:string;q?:string;retour?:string}>}){
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['administration','terrain']))notFound();
 const {status,vue,id,q,retour,page}=await searchParams;
 if(vue==='suivi')return <FollowUp terrain status={status} page={page}/>;
 const origin=['suivi','opportunites','acd','cotations','contrats','portefeuille','commissions','retours','visites'].find(v=>v===retour);
 const db=await createClient();
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());
 if(vue==='opportunite')return <main className="mx-auto max-w-5xl space-y-4 px-4 py-6">
  <Link className="text-sm font-semibold text-star-700" href="/prospection/terrain?vue=opportunites">← Opportunités</Link>
  <h1 className="text-2xl font-bold text-navy-800">Nouvelle opportunité Terrain</h1>
  <p className="rounded-xl border border-navy-100 bg-white p-4 text-sm">
   Vous avez déjà saisi une visite ? <Link className="font-semibold text-star-700 underline" href="/prospection/terrain?vue=visites">Retrouvez la fiche dans Mes visites</Link> et demandez l’ACD depuis cette fiche.
  </p>
  <OpportunityForm terrain/>
 </main>;
 if(vue==='mails'&&id)return <TerrainMailPage key={id} id={id} profile={profile} today={today}/>;
 const latest=vue==='lot'||vue==='visites'
  ? <Suspense fallback={null}>{latestBatch(db,profile.id)}</Suspense> : null;
 if(vue==='fiche'&&id)return <FieldRecord id={id} owner={profile.id} today={today} origin={origin}/>;
 if(vue==='affaire'&&id){
   const {data:item}=await db.from('affaires').select('*').eq('commercial_id',profile.id).eq('id',id).is('deleted_at',null).maybeSingle();
   if(!item?.prospect_id)notFound();
   const {data:proof}=await db.from('terrain_origins').select('prospect_id').eq('author_id',profile.id).eq('prospect_id',item.prospect_id).limit(1).maybeSingle();
   if(!proof)notFound();
   return <AffaireSheet affaire={item} profil={profile} terrain origin={origin||'cotations'}/>;
 }
 if(vue==='lot'||vue==='nouvelle')return <main className="wrap">
  <div className="title row between"><h1>{vue==='lot'?'Saisie en lot':'Nouvelle visite'}</h1><Link href="/prospection/terrain">Retour au suivi</Link></div>
  <div className="tourGrid"><section className="panel tBox"><h2>{vue==='lot'?'Adresses collectées':'Nouveau contact'}</h2><div className="native"><VisitForm key={vue} today={today} single={vue==='nouvelle'}/></div></section>
  <section className="panel tBox"><h3>Après la visite</h3><p>Chaque nouveau contact est enregistré dans Mes visites avec son rappel. Les adresses déjà dans vos fiches sont ignorées. Vous pourrez choisir un modèle et vérifier les messages avant de confirmer l’envoi individuel depuis votre boîte OVH.</p>{latest}
   <Link className="textLink" href={'/prospection/terrain?vue='+(vue==='lot'?'nouvelle':'lot')}>{vue==='lot'?'Créer une seule fiche':'Saisir plusieurs adresses'} →</Link></section></div></main>;
 const isBoard=!!vue&&['opportunites','acd','cotations','contrats','portefeuille','commissions','retours'].includes(vue);
 const isHome=!vue&&!status;
 const summary=isHome?followUpSummary(true):undefined;
 const loadPipeline=()=>Promise.all([
   pipelineData(false,true),
   isHome||vue==='commissions'?fieldAmount():Promise.resolve(0)
 ]);
 const [result,board]=await Promise.all([
  isBoard?null:db.rpc('atlas_visits_page',{
   p_page:Math.min(1000000,Math.max(1,parseInt(page||'1',10)||1)),
   p_status:status||'',p_search:(q||'').trim().slice(0,100),p_contact:id||null,p_home:isHome
  }),
  isBoard||isHome?loadPipeline():null
 ]);
 const [pipeline,amount]=board??[[],0];
 const deals=pipeline.map(d=>({...d,url:'/prospection/terrain?vue='+(d.request?'fiche&id='+d.lead:'affaire&id='+d.id)+(isBoard?'&retour='+vue:'')}));
 if(vue==='opportunites')return <FieldOpportunities rows={deals} query={q||''} today={today}/>;
 if(isBoard&&vue)return <FieldBoard key={vue} vue={vue} rows={deals.map(({id,name,ref,person,stage,step,request,date,signed,url,next,city,pdf})=>({
   id,name,ref,person,stage,step,request,date,signed,url,next,city,pdf:!!pdf
 }))} amount={amount}/>;
 if(!result?.data||result.error)throw new Error('Lecture des visites impossible.');
 const stats=result.data,filtered=stats.items;
 if(isHome){
  return <><Suspense fallback={null}><FollowUp summary={summary} terrain/></Suspense><FieldHome counts={{active:stats.active,due:stats.due,late:stats.late}} visits={filtered.map(c=>({id:c.id,name:c.raison_sociale||c.mail||'Contact',next:c.next_action||'',date:c.next_action_date||'',stage:c.outcome,step:0,url:'/prospection/terrain?vue=visites&id='+c.id}))} deals={deals.map(({id,name,next,date,url,stage,step})=>({id,name,next,date,url,stage,step}))} today={today} amount={amount} name={profile.full_name.split(' ')[0]}/></>;
 }
 const url=(n:number,filter=status||'')=>'/prospection/terrain?'+new URLSearchParams({vue:'visites',status:filter,q:q||'',page:String(n)});
 const periodLabels:Record<string,string>={_due:'Aujourd’hui et en retard',_late:'En retard',_future:'À venir'};
 const tabs=['',...stats.statuses];
 if(status&&!tabs.includes(status))tabs.push(status);
 return <main className="mx-auto max-w-6xl space-y-5 px-5 py-8">
  <header><h1 className="text-2xl font-bold">Mes visites</h1><p className="mt-1 text-sm text-grey-brand">Les prochaines actions sont reprises dans Mon suivi. Dès la demande d’ACD, retrouvez le dossier dans <Link className="font-semibold text-star-700" href="/prospection/terrain?vue=opportunites">Opportunités</Link>.</p>{latest}</header>
  <section className="grid gap-3 sm:grid-cols-3">
   <KpiTile label="Contacts terrain" value={String(stats.total)}/>
   <KpiTile label="À contacter" value={String(stats.fresh)}/>
   <KpiTile label="À suivre aujourd’hui ou en retard" value={String(stats.due)}/>
  </section>
  <details open={!stats.total} className="rounded-xl border border-navy-100 bg-white p-5"><summary className="cursor-pointer font-semibold text-star-700">Ajouter une visite ou un lot d’adresses</summary>
   <p className="mt-3 text-sm text-grey-brand">Les adresses déjà dans vos fiches sont ignorées. L’envoi des mails reste manuel.</p><VisitForm today={today}/>
  </details>
  <form className="flex flex-wrap items-center gap-2 text-sm" role="search">
   <input type="hidden" name="vue" value="visites"/><input type="hidden" name="status" value={status||''}/>
   <input className="min-w-0 flex-1 rounded-lg border border-navy-200 bg-white px-3 py-2" aria-label="Rechercher dans les visites" placeholder="Entreprise ou e-mail" type="search" maxLength={100} name="q" defaultValue={q}/>
   <button className="rounded-lg bg-navy-800 px-3 py-2 text-white">Rechercher</button>
   {(id||status||q)&&<Link className="text-star-700" href="/prospection/terrain?vue=visites">Tout afficher</Link>}
  </form>
  <nav className="flex flex-wrap gap-2 text-sm">
   {tabs.map(s=><Link className={'rounded-lg px-3 py-2 '+((status||'')===s?'bg-navy-800 text-white':'bg-white')} key={s} href={url(1,s)}>{periodLabels[s]||s||'Toutes les visites'}</Link>)}
  </nav>
  <section className="divide-y divide-navy-100 rounded-xl border border-navy-100 bg-white">
   <VisitSelection key={url(stats.page)+(id||'')} contacts={filtered.map(c=>c.open&&c.mail?{id:c.id,mail:c.mail}:null)} matches={id?0:stats.matches} status={status||''} search={q||''}>
   {filtered.map(c=><article key={c.id} className="p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
     <div><Link className="break-all font-semibold text-star-700 hover:underline" href={'/prospection/terrain?vue=fiche&id='+c.id+'&retour=visites'}>{c.raison_sociale||c.mail||'Compléter la fiche'} →</Link>
      <p className="text-sm text-grey-brand">{c.outcome} · {c.visits} {c.visits===1?'visite':'visites'}</p></div>
     <div className="text-sm"><strong>{c.next_action_date?.split('-').reverse().join('/')}</strong> {c.next_action}</div>
    </div>
    <div className="mt-3 text-sm">
     {id&&c.open?<VisitForm id={c.id} today={today}/>:<Link className="font-medium text-star-700" href={'/prospection/terrain?vue=fiche&retour=visites&id='+c.id}>{c.open?'Suivi et historique':'Historique'} →</Link>}
     {id&&c.open&&<Link className="mt-2 inline-block text-star-700" href={'/prospection/terrain?vue=fiche&retour=visites&id='+c.id}>Voir l’historique →</Link>}
    </div>
   </article>)}
   </VisitSelection>
   {!filtered.length&&<p className="p-5 text-grey-brand">Aucune visite dans cette vue.</p>}
  </section>
  {stats.pages>1&&<nav aria-label="Pages des visites" className="flex items-center justify-between gap-2 text-sm">
   {stats.page>1?<Link className="p-3" href={url(stats.page-1)}>← Précédent</Link>:<span/>}
   <span>{stats.matches} contacts · {stats.page} / {stats.pages}</span>
   {stats.page<stats.pages?<Link className="p-3" href={url(stats.page+1)}>Suivant →</Link>:<span/>}
  </nav>}
 </main>;
}
