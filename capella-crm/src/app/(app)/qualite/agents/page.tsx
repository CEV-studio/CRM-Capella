import { hasAnyPermission } from '@/lib/permissions';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { loadBelgiumProduction } from '@/lib/belgium/server';
import { norm } from '@/lib/belgium/domain';
import { KpiTile } from '@/components/ui';
import { qualityIndex, qualityStage, aggregateQualityScores, isQualityEligibleSale, qualitySaleAgent, type QualityScoreRow } from '@/lib/quality';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Qualité par agent — Capella CRM' };

const identity = (centre:string,ref:string) => `${norm(centre)}\u0000${norm(ref)}`;
const color = (score:number) => score >= 90
 ? { bar:'bg-emerald-500', badge:'bg-emerald-50 text-emerald-800' }
 : score >= 75
   ? { bar:'bg-amber-500', badge:'bg-amber-50 text-amber-800' }
   : { bar:'bg-rose-500', badge:'bg-rose-50 text-rose-800' };

export default async function AgentQualityScores({searchParams}:{searchParams:Promise<{q?:string;centre?:string}>}) {
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['administration','qualite']))redirect('/?motif=acces-refuse');
 const {q='',centre=''}=await searchParams;
 const db=await createClient();
 const {contracts}=await loadBelgiumProduction();
 const index=qualityIndex(contracts);
 const rows:(QualityScoreRow&{sale_key:string|null})[]=[];
 const rosterRequest=db.from('be_sales_agents').select('id,centre,agent_ref,display_name,is_active').order('centre').order('display_name');
 for(let offset=0;;offset+=1000){
  const {data,error}=await db.from('quality_reviews')
   .select('id,activity_name,agent_name,agent_centre,sale_key,sale_reference,score_percent')
   .order('reviewed_at',{ascending:false}).range(offset,offset+999);
  if(error)throw new Error(`Scores des agents : ${error.message}`);
  rows.push(...(data||[]));
  if(!data||data.length<1000)break;
 }
 const {data:agents,error:rosterError}=await rosterRequest;
 if(rosterError)throw new Error(`Répertoire des agents : ${rosterError.message}`);
 const canonical=rows.map(r=>{
  const sale=index.resolve(r);
  const agent=sale?qualitySaleAgent(sale.agent):r.agent_name;
  const site=sale?.centre||r.agent_centre||'';
  const person=agents?.find(a=>norm(a.centre)===norm(site)&&[a.agent_ref,a.display_name].some(n=>norm(n)===norm(agent)));
  return {...r,sale_reference:sale?.key||r.sale_reference,agent_name:person?.agent_ref||agent,agent_centre:person?.centre||site};
 });
 const global=aggregateQualityScores(canonical);
 const summaries=global.agentSummaries;
 const scored=new Map(summaries.map(a=>[identity(a.centre,a.agent),a]));
 const known=new Set((agents||[]).flatMap(a=>[identity(a.centre,a.agent_ref),identity(a.centre,a.display_name)]));
 const reviewedKeys=new Set(canonical.flatMap(r=>[r.sale_key,r.sale_reference].filter((key):key is string=>!!key)));
 const baseCards=[
  ...(agents||[]).map(a=>{
   const score=scored.get(identity(a.centre,a.agent_ref))||scored.get(identity(a.centre,a.display_name));
   return {key:a.id,agent:a.display_name,ref:a.agent_ref,centre:a.centre,active:a.is_active,sales:score?.sales||0,score:score?.score??null};
  }),
  ...summaries.filter(a=>!known.has(identity(a.centre,a.agent))).map(a=>({key:identity(a.centre,a.agent),agent:a.agent,ref:a.agent,centre:a.centre,active:true,sales:a.sales,score:a.score})),
 ];
 const cardKeys=new Set(baseCards.flatMap(a=>[identity(a.centre,a.ref),identity(a.centre,a.agent)]));
 for(const sale of contracts){const ref=qualitySaleAgent(sale.agent),key=identity(sale.centre,ref);if(cardKeys.has(key))continue;const score=scored.get(key);baseCards.push({key,agent:ref,ref,centre:sale.centre,active:true,sales:score?.sales||0,score:score?.score??null});cardKeys.add(key);}
 const cards=baseCards.map(a=>{const related=contracts.filter(c=>norm(c.centre)===norm(a.centre)&&[a.ref,a.agent].some(alias=>norm(qualitySaleAgent(c.agent))===norm(alias)));return {...a,total:related.length,pending:related.filter(c=>c.supplier==='MEGA'&&['Elec','Gaz'].includes(c.energy)&&isQualityEligibleSale(c.status_class)&&!reviewedKeys.has(c.key)).length};})
  .sort((a,b)=>a.centre.localeCompare(b.centre,'fr')||a.agent.localeCompare(b.agent,'fr'));
 const query=q.trim().toLocaleLowerCase('fr-FR');
 const matchesCentre=(site:string)=>!centre||norm(site)===norm(centre);
 const visible=cards.filter(a=>matchesCentre(a.centre)&&[a.agent,a.ref,a.centre].some(value=>value.toLocaleLowerCase('fr-FR').includes(query)));
 const centres=[...new Map(cards.map(a=>[norm(a.centre),a.centre])).values()].filter(Boolean);
 const selected=aggregateQualityScores(canonical.filter(r=>matchesCentre(r.agent_centre)));
 const eligible=contracts.filter(c=>matchesCentre(c.centre)&&c.supplier==='MEGA'&&['Elec','Gaz'].includes(c.energy)&&isQualityEligibleSale(c.status_class));
 const pending=eligible.filter(c=>!reviewedKeys.has(c.key));
 const effective=pending.filter(c=>qualityStage(c.status_class)==='Effectif').length;
 const percent=(n:number|null)=>n===null?'—':n.toLocaleString('fr-FR',{maximumFractionDigits:1})+' %';
 const coverage=eligible.length?100*(eligible.length-pending.length)/eligible.length:null;
 return <main className="mx-auto max-w-[1500px] space-y-6 px-6 py-8">
  <header className="flex flex-wrap items-end justify-between gap-3">
   <div><Link href="/qualite" className="text-sm text-star-600 underline">← Tableau qualité</Link><h1 className="mt-2 font-display text-2xl font-bold text-navy-900">Centres et agents</h1><p className="mt-1 text-sm text-grey-brand">{visible.length} agents · {centre||'Tous les centres'}</p></div>
   <form className="flex flex-wrap gap-2">
    <select name="centre" aria-label="Centre" defaultValue={centre} className="h-10 rounded-lg border border-navy-200 bg-white px-3 text-sm">
     <option value="">Tous les centres</option>{centres.map(site=><option key={site}>{site}</option>)}
    </select><label className="sr-only" htmlFor="agent-search">Rechercher un agent</label><input id="agent-search" name="q" defaultValue={q} placeholder="Rechercher un agent" className="h-10 rounded-lg border border-navy-200 bg-white px-3 text-sm"/><button className="rounded-lg bg-navy-800 px-4 text-sm font-semibold text-white">Filtrer</button></form>
  </header>
  <section aria-label="Indicateurs qualité" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
   <KpiTile label="Score global" value={percent(global.averageSaleScore)}/>
   <KpiTile label={centre?'Score du centre':'Ventes contrôlées'} value={centre?percent(selected.averageSaleScore):String(selected.saleCount)}/>
   <KpiTile label="Couverture des ventes" value={percent(coverage)}/>
   <KpiTile label="Salle d’attente à contrôler" value={String(pending.length-effective)}/>
   <KpiTile label="Effectives à contrôler" value={String(effective)}/>
  </section>
  <section className="crm-panel rounded-2xl border border-navy-100 bg-white p-5">
   <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Score moyen par centre</h2>
    <Link href="/qualite/agents" className="text-sm font-semibold text-star-700 underline">Tous les centres</Link>
   </div>
   <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
    {centres.map(site=>{
     const scores=aggregateQualityScores(canonical.filter(r=>norm(r.agent_centre)===norm(site)));
     const active=norm(centre)===norm(site);
     return <Link key={site} href={'/qualite/agents?'+new URLSearchParams({centre:site})} aria-current={active?'true':undefined}
      className={'rounded-xl border p-4 hover:border-star-500 '+(active?'border-star-500 bg-star-50':'border-navy-100')}>
      <div className="flex items-center justify-between gap-2"><span className="font-semibold">{site}</span><strong className="text-xl tabular-nums">{percent(scores.averageSaleScore)}</strong></div>
      <div className="my-3 h-2 overflow-hidden rounded-full bg-navy-100">{scores.averageSaleScore!==null&&<div className={'h-full '+color(scores.averageSaleScore).bar} style={{width:scores.averageSaleScore+'%'}}/>}</div>
      <span className="text-xs text-grey-brand">{scores.saleCount} ventes contrôlées · {scores.agentSummaries.length} agents évalués</span>
     </Link>;
    })}
   </div>
   <p className="mt-4 text-xs leading-5 text-grey-brand">Chaque vente évaluée compte une fois dans la moyenne. La couverture mesure les ventes déjà contrôlées parmi les ventes en salle d’attente et les effectives. La recherche d’un agent filtre uniquement les fiches ci-dessous.</p>
  </section>
  <h2 className="font-semibold">Agents · {centre||'Tous les centres'}</h2>
  <section aria-label="Scores individuels" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
   {visible.map(a=>{const tone=a.score===null?null:color(a.score);return <article key={a.key} className="rounded-xl border border-navy-100 bg-white p-5 shadow-sm">
    <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 className="break-words font-semibold text-navy-900">{a.agent}</h2><p className="mt-1 text-xs text-grey-brand">{a.centre}{a.agent!==a.ref?` · ${a.ref}`:''}{!a.active?' · Inactif':''}</p></div><span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${tone?.badge||'bg-navy-50 text-navy-600'}`}>{a.score===null?'À évaluer':a.score>=90?'Conforme':a.score>=75?'À consolider':'Insuffisant'}</span></div>
    <div className="mt-4 font-display text-4xl font-bold text-navy-900">{a.score===null?'—':<>{a.score.toFixed(1)} <span className="text-xl">%</span></>}</div>
    <div role="img" aria-label={a.score===null?'Aucun score':`Score ${a.score.toFixed(1)} %`} className="mt-3 h-2 overflow-hidden rounded-full bg-navy-100">{tone&&<div className={`h-full rounded-full ${tone.bar}`} style={{width:`${Math.max(0,Math.min(100,a.score!))}%`}}/>}</div>
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-grey-brand"><span>{a.pending} à contrôler</span><span>{a.sales} vente{a.sales>1?'s':''} contrôlée{a.sales>1?'s':''}</span><span>{a.total} vente{a.total>1?'s':''} au total</span></div><Link href={'/qualite/agents/ventes?'+new URLSearchParams({ref:a.ref,name:a.agent,centre:a.centre,vue:'a_controler'})} className="mt-3 inline-block text-sm font-semibold text-star-600 underline">Ouvrir les ventes et contrôles →</Link>
   </article>})}
  </section>
  {!cards.length&&<p className="rounded-xl border border-navy-100 bg-white p-6 text-sm text-grey-brand">Aucun agent enregistré.</p>}
  {!!cards.length&&!visible.length&&<p className="rounded-xl border border-navy-100 bg-white p-6 text-sm text-grey-brand">Aucun agent ne correspond à cette recherche.</p>}
 </main>;
}
