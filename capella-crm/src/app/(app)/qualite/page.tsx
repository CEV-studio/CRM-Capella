import {QualityDesk} from '@/components/atlas/quality-desk';
import {paris} from '@/components/atlas/sales-data';
import {qualityPopulation,qualityStage,qualitySaleAgent} from '@/lib/quality';
import { hasPermission, hasAnyPermission } from '@/lib/permissions';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { Card, KpiTile } from '@/components/ui';
import type { QualityReview } from '@/lib/domain/database.types';
import { loadBelgiumProduction } from '@/lib/belgium/server';
import { qualityIndex, aggregateQualityScores, type QualityStatus } from '@/lib/quality';

export const dynamic='force-dynamic';
export const metadata={title:'Contrôles qualité — Capella CRM'};
type QualityListReview = Pick<QualityReview, 'id'|'controller_id'|'controller_name'|'reviewed_at'|'activity_name'|'agent_name'|'agent_centre'|'sale_key'|'sale_reference'|'score_percent'|'status'>;
const statuses:QualityStatus[]=['Conforme','À consolider','Insuffisant','Non conforme — faute grave'];
function parisBoundary(day:string,end=false){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return null;
 const probe=new Date(`${day}T${end?'23':'00'}:00:00Z`);
 if(Number.isNaN(probe.getTime()))return null;
 const zone=new Intl.DateTimeFormat('en-US',{timeZone:'Europe/Paris',timeZoneName:'shortOffset'}).formatToParts(probe).find(part=>part.type==='timeZoneName')?.value||'GMT+1';
 const hours=Number(zone.match(/GMT([+-]\d+)/)?.[1]||1);
 return `${day}T${end?'23:59:59.999':'00:00:00'}${hours<0?'-':'+'}${String(Math.abs(hours)).padStart(2,'0')}:00`;
}

export default async function QualityPage({searchParams}:{searchParams:Promise<{vue?:string;status?:string;from?:string;to?:string;activity?:string;agent?:string;centre?:string;sale?:string;controller?:string;page?:string}>}){
 const profile=await requireProfile();if(!hasAnyPermission(profile,['administration','qualite']))redirect('/?motif=acces-refuse');
 const params=await searchParams;const db=await createClient();

 async function loadReviews(){
  const rows:QualityListReview[]=[];
  for(let offset=0;;offset+=1000){let query=db.from('quality_reviews').select('id,controller_id,controller_name,reviewed_at,activity_name,agent_name,agent_centre,sale_key,sale_reference,score_percent,status').order('reviewed_at',{ascending:false}).order('id').range(offset,offset+999);
   if(statuses.includes(params.status as QualityStatus))query=query.eq('status',params.status as QualityStatus);
   if(params.from&&parisBoundary(params.from))query=query.gte('reviewed_at',parisBoundary(params.from)!);if(params.to&&parisBoundary(params.to,true))query=query.lte('reviewed_at',parisBoundary(params.to,true)!);
   if(params.activity)query=query.ilike('activity_name',`%${params.activity}%`);if(params.agent)query=query.ilike('agent_name',`%${params.agent}%`);if(params.centre)query=query.eq('agent_centre',params.centre);if(params.sale)query=query.ilike('sale_reference',`%${params.sale}%`);
   if(hasPermission(profile,'administration')&&params.controller)query=query.eq('controller_id',params.controller);
   const {data,error}=await query;if(error)throw new Error(`Contrôles qualité : ${error.message}`);rows.push(...(data||[]) as QualityListReview[]);if(!data||data.length<1000)break;
  }
  return rows;
 }
 const [rows,{contracts}]=await Promise.all([loadReviews(),loadBelgiumProduction()]);
 const index=qualityIndex(contracts);
 for(const row of rows){
  const sale=index.resolve(row);
  if(sale)row.sale_reference=sale.key;
 }
 const aggregates=aggregateQualityScores(rows);const averageReview=rows.length?rows.reduce((sum,r)=>sum+Number(r.score_percent),0)/rows.length:null;
 if(!Object.keys(params).length||params.vue==='coaching'||params.vue==='reviews'&&!params.page){
  const reviewed=new Set(rows.map(r=>r.sale_reference));
  const eligible=qualityPopulation(contracts);
  return <QualityDesk currentMonth={paris().slice(0,7)} score={aggregates.averageSaleScore} count={aggregates.saleCount} view={params.vue||'file'}
    sales={eligible.map(c=>({id:c.key,name:c.client,agent:qualitySaleAgent(c.agent),centre:c.centre,stage:qualityStage(c.status_class),month:c.registered_date?.slice(0,7)||'',ref:c.reference||c.ean||c.mega_id,energy:c.energy,done:reviewed.has(c.key)}))}
    reviews={rows.map(r=>({id:r.id,agent:r.agent_name,centre:r.agent_centre||'',name:index.resolve(r)?.client||r.sale_reference,score:Number(r.score_percent),date:r.reviewed_at}))}/>;
 }
 const grave=rows.filter(r=>r.status==='Non conforme — faute grave').length;
 // Admin activity is counted over the date range, independent of score, sale and agent filters.
 const activityByController=new Map<string,{count:number;last:string}>();
 let qualityManagers:{id:string;full_name:string;is_active:boolean}[]=[];
 if(hasPermission(profile,'administration')){
  const {data:managers,error:managersError}=await db.from('profiles').select('id,full_name,is_active').contains('permissions',['qualite']).order('full_name');
  if(managersError)throw new Error(`Responsables qualité : ${managersError.message}`);
  qualityManagers=managers||[];
  // Sans filtre métier, les lignes déjà chargées couvrent exactement la même
  // période que les compteurs d'activité : évite une deuxième lecture complète.
  const canReuseRows=!statuses.includes(params.status as QualityStatus)&&!params.activity&&!params.agent&&!params.centre&&!params.sale&&!params.controller;
  if(canReuseRows){
   for(const review of rows){const current=activityByController.get(review.controller_id);activityByController.set(review.controller_id,{count:(current?.count||0)+1,last:current?.last||review.reviewed_at});}
  }else for(let offset=0;;offset+=1000){let query=db.from('quality_reviews').select('controller_id,controller_name,reviewed_at').order('reviewed_at',{ascending:false}).range(offset,offset+999);
   if(params.from&&parisBoundary(params.from))query=query.gte('reviewed_at',parisBoundary(params.from)!);
   if(params.to&&parisBoundary(params.to,true))query=query.lte('reviewed_at',parisBoundary(params.to,true)!);
   const {data,error}=await query;if(error)throw new Error(`Activité qualité : ${error.message}`);
   for(const review of data||[]){const current=activityByController.get(review.controller_id);activityByController.set(review.controller_id,{count:(current?.count||0)+1,last:current?.last||review.reviewed_at});}
   if(!data||data.length<1000)break;
  }
 }
 const pages=Math.max(1,Math.ceil(rows.length/50));
 const page=Math.max(1,Math.min(pages,Math.floor(Number(params.page)||1)));
 const pageRows=rows.slice((page-1)*50,page*50);
 const pageHref=(number:number)=>'/qualite?'+new URLSearchParams({...Object.fromEntries(Object.entries(params).filter((entry):entry is [string,string]=>typeof entry[1]==='string'&&entry[0]!=='page')),page:String(number)});
 const managerKpis=qualityManagers.map(manager=>({id:manager.id,name:manager.full_name,active:manager.is_active,...(activityByController.get(manager.id)||{count:0,last:''})})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,'fr'));
 const adminControlCount=managerKpis.reduce((total,manager)=>total+manager.count,0);
 const controllerGroups=new Map<string,{id:string;name:string;reviews:QualityListReview[]}>();
 for(const review of rows){const group=controllerGroups.get(review.controller_id)||{id:review.controller_id,name:review.controller_name,reviews:[]};group.reviews.push(review);controllerGroups.set(review.controller_id,group);}
 const controllerStats=[...controllerGroups.values()].map(group=>{const sales=aggregateQualityScores(group.reviews);return {id:group.id,name:group.name,controls:group.reviews.length,sales:sales.saleCount,controlAverage:group.reviews.reduce((sum,r)=>sum+Number(r.score_percent),0)/group.reviews.length,saleAverage:sales.averageSaleScore,grave:group.reviews.filter(r=>r.status==='Non conforme — faute grave').length,last:group.reviews.reduce((latest,r)=>r.reviewed_at>latest?r.reviewed_at:latest,'')};}).sort((a,b)=>b.controls-a.controls);
 return <main className="mx-auto max-w-[1500px] space-y-6 px-6 py-8"><header className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="font-display text-2xl font-bold text-navy-900">Qualité des ventes</h1></div><Link href="/qualite/agents" className="rounded-lg bg-navy-800 px-4 py-2.5 text-sm font-semibold text-white">Centres et agents →</Link></header>
 <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6"><KpiTile label="Contrôles" value={String(rows.length)}/><KpiTile label="Score moyen des contrôles" value={averageReview===null?'—':`${averageReview.toFixed(1)} %`}/><KpiTile label="Ventes contrôlées" value={String(aggregates.saleCount)}/><KpiTile label="Score global des ventes" value={aggregates.averageSaleScore===null?'—':`${aggregates.averageSaleScore.toFixed(1)} %`}/><KpiTile label="Score moyen agent" value={aggregates.averageAgentScore===null?'—':`${aggregates.averageAgentScore.toFixed(1)} %`}/><KpiTile label="Anciennes fautes graves" value={String(grave)}/></div><p className="text-xs text-grey-brand">Score de vente : moyenne des contrôles liés à la même activité et référence. Score agent : moyenne de ses scores de vente, chaque vente comptant une fois. Les anciens contrôles conservent leur statut historique.</p>
 {hasPermission(profile,'administration')&&<Card><div className="border-b border-navy-100 p-4"><h2 className="font-semibold">Contrôles réalisés par responsable qualité</h2><p className="mt-1 text-xs text-grey-brand">{params.from||params.to?`Période du ${params.from||'début'} au ${params.to||'aujourd’hui'}`:'Toutes les dates'} · {adminControlCount} contrôle{adminControlCount>1?'s':''} au total. Les filtres de statut, d’agent et de vente ne modifient pas ces volumes.</p></div><div className="grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-4">{managerKpis.map(manager=><Link key={manager.id} href={'/qualite?'+new URLSearchParams({controller:manager.id,...(params.from?{from:params.from}:{}),...(params.to?{to:params.to}:{})})} className="rounded-xl border border-navy-100 bg-sky-50 p-4 hover:border-sky-300"><div className="text-sm font-semibold text-navy-900">{manager.name}{!manager.active&&<span className="ml-2 text-xs font-normal text-grey-brand">Inactif</span>}</div><div className="mt-2 font-display text-3xl font-bold text-navy-900">{manager.count}</div><div className="text-xs text-grey-brand">contrôle{manager.count>1?'s':''} réalisé{manager.count>1?'s':''}</div><div className="mt-2 text-xs text-grey-brand">Dernier : {manager.last?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeZone:'Europe/Paris'}).format(new Date(manager.last)):'—'}</div></Link>)}{!managerKpis.length&&<p className="text-sm text-grey-brand">Aucun responsable qualité enregistré.</p>}</div></Card>}
 <Card><form className="grid gap-3 border-b border-navy-100 p-4 sm:grid-cols-3 xl:grid-cols-6">{hasPermission(profile,'administration')&&<label className="text-sm">Responsable qualité<select name="controller" defaultValue={params.controller||''} className="mt-1 h-10 w-full rounded-lg border border-navy-200 px-3"><option value="">Tous les responsables</option>{controllerStats.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}<label className="text-sm">Activité / offre<input name="activity" defaultValue={params.activity} className="mt-1 h-10 w-full rounded-lg border border-navy-200 px-3"/></label><label className="text-sm">Agent<input name="agent" defaultValue={params.agent} className="mt-1 h-10 w-full rounded-lg border border-navy-200 px-3"/></label><label className="text-sm">Centre<input name="centre" defaultValue={params.centre} className="mt-1 h-10 w-full rounded-lg border border-navy-200 px-3"/></label><label className="text-sm">Référence vente<input name="sale" defaultValue={params.sale} className="mt-1 h-10 w-full rounded-lg border border-navy-200 px-3"/></label><label className="text-sm">Statut<select name="status" defaultValue={params.status||''} className="mt-1 h-10 w-full rounded-lg border border-navy-200 px-3"><option value="">Tous les statuts</option>{statuses.map(s=><option key={s}>{s}</option>)}</select></label><label className="text-sm">Du<input type="date" name="from" defaultValue={params.from} className="mt-1 h-10 w-full rounded-lg border border-navy-200 px-3"/></label><label className="text-sm">Au<input type="date" name="to" defaultValue={params.to} className="mt-1 h-10 w-full rounded-lg border border-navy-200 px-3"/></label><button className="rounded-lg border border-navy-200 px-4 py-2 text-sm font-semibold xl:col-span-6">Filtrer</button></form>
 {hasPermission(profile,'administration')&&<section className="border-b border-navy-100"><div className="p-4"><h2 className="font-semibold">Activité des responsables qualité</h2><p className="mt-1 text-xs text-grey-brand">Volume contrôlé, scores obtenus et alertes. Ouvrez un responsable pour consulter ses fiches.</p></div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-amber-50 text-navy-800"><tr>{['Responsable qualité','Contrôles réalisés','Ventes contrôlées','Score moyen contrôle','Score moyen vente','Anciennes fautes graves','Dernier contrôle'].map(h=><th className="px-4 py-3" key={h}>{h}</th>)}</tr></thead><tbody>{controllerStats.map(c=><tr key={c.id} className="border-t border-navy-100"><td className="px-4 py-3"><Link className="font-semibold text-star-600 underline" href={`/qualite?controller=${encodeURIComponent(c.id)}`}>{c.name}</Link></td><td className="px-4 py-3 font-semibold">{c.controls}</td><td className="px-4 py-3">{c.sales}</td><td className="px-4 py-3">{c.controlAverage.toFixed(1)} %</td><td className="px-4 py-3">{c.saleAverage?.toFixed(1)??'—'} %</td><td className="px-4 py-3">{c.grave}</td><td className="px-4 py-3">{c.last?new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(c.last)):'—'}</td></tr>)}</tbody></table>{!controllerStats.length&&<p className="p-4 text-sm text-grey-brand">Aucun contrôle réalisé sur cette période ou ces filtres.</p>}</div></section>}
 <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-navy-50 text-navy-800"><tr>{['Date','Responsable qualité','Activité','Agent évalué','Référence vente','Score contrôle','Score vente','Score agent','Statut'].map(h=><th className="px-4 py-3" key={h}>{h}</th>)}</tr></thead><tbody>{pageRows.map(r=>{const scores=aggregates.scoresFor(r);return <tr key={r.id} className="border-t border-navy-100 hover:bg-sky-50"><td className="px-4 py-3"><Link href={`/qualite/${r.id}`} className="font-semibold text-star-600 underline">{new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Paris'}).format(new Date(r.reviewed_at))}</Link></td><td className="px-4 py-3">{r.controller_name}</td><td className="px-4 py-3">{r.activity_name}</td><td className="px-4 py-3">{r.agent_name}<div className="text-xs text-grey-brand">{r.agent_centre||'—'}</div></td><td className="px-4 py-3">{r.sale_reference}</td><td className="px-4 py-3">{Number(r.score_percent).toFixed(1)} %</td><td className="px-4 py-3 font-semibold">{scores.sale?.toFixed(1)} %</td><td className="px-4 py-3 font-semibold">{scores.agent?.toFixed(1)} %</td><td className="px-4 py-3">{r.status}</td></tr>})}</tbody></table>{!rows.length&&<p className="p-6 text-center text-sm text-grey-brand">Aucun contrôle pour ces filtres.</p>}</div>{pages>1&&<nav aria-label="Pages des contrôles" className="flex items-center justify-between border-t border-navy-100 px-4 py-3 text-sm"><span>Page {page} / {pages} · {rows.length} contrôles</span><div className="flex gap-3">{page>1&&<Link href={pageHref(page-1)} className="underline">Précédent</Link>}{page<pages&&<Link href={pageHref(page+1)} className="underline">Suivant</Link>}</div></nav>}</Card>
 <Card><div className="border-b border-navy-100 p-4 font-semibold">Scores agents · moyenne des scores de vente</div><div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-navy-50"><tr><th className="px-4 py-3">Agent</th><th className="px-4 py-3">Ventes contrôlées</th><th className="px-4 py-3">Score agent</th></tr></thead><tbody>{aggregates.agentSummaries.map(a=><tr className="border-t border-navy-100" key={`${a.centre}:${a.agent}`}><td className="px-4 py-3">{a.agent}<div className="text-xs text-grey-brand">{a.centre||'—'}</div></td><td className="px-4 py-3">{a.sales}</td><td className="px-4 py-3 font-semibold">{a.score.toFixed(1)} %</td></tr>)}</tbody></table>{!aggregates.agentSummaries.length&&<p className="p-4 text-sm text-grey-brand">Les scores apparaîtront après les premiers contrôles.</p>}</div></Card>
 </main>;
}
