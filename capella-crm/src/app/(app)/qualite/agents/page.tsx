import { hasAnyPermission } from '@/lib/permissions';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { loadBelgiumProduction } from '@/lib/belgium/server';
import { norm } from '@/lib/belgium/domain';
import {Stats,Heading,Panel,Grid} from '@/components/atlas/ops';
import {Jump,Empty} from '@/components/atlas/ui';
import {ChartColumn,Users,ClipboardCheck,Headset} from 'lucide-react';
import {qualityCoverage} from '@/lib/quality-coverage';
import { qualityIndex, qualityStage, aggregateQualityScores, qualityPopulation, qualitySaleAgent, type QualityScoreRow } from '@/lib/quality';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Qualité par agent — Capella CRM' };

const identity = (centre:string,ref:string) => `${norm(centre)}\u0000${norm(ref)}`;
export default async function AgentQualityScores({searchParams}:{searchParams:Promise<{q?:string;centre?:string}>}) {
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['administration','qualite']))redirect('/?motif=acces-refuse');
 const {q='',centre=''}=await searchParams;
 const db=await createClient();
 async function loadReviews(){
  const rows:(QualityScoreRow&{sale_key:string|null})[]=[];
  for(let offset=0;;offset+=1000){
   const {data,error}=await db.from('quality_reviews')
    .select('id,activity_name,agent_name,agent_centre,sale_key,sale_reference,score_percent')
    .order('reviewed_at',{ascending:false}).order('id').range(offset,offset+999);
   if(error)throw new Error(`Scores des agents : ${error.message}`);
   rows.push(...(data||[]));
   if(!data||data.length<1000)break;
  }
  return rows;
 }
 const rosterRequest=db.from('be_sales_agents').select('id,centre,agent_ref,display_name,is_active').order('centre').order('display_name');
 const [rows,{contracts},{data:agents,error:rosterError}]=await Promise.all([
  loadReviews(),loadBelgiumProduction(),rosterRequest
 ]);
 const index=qualityIndex(contracts);


 if(rosterError)throw new Error(`Répertoire des agents : ${rosterError.message}`);
 const agentsByAlias=new Map<string,NonNullable<typeof agents>[number]>();
 for(const person of agents??[]){
  for(const alias of [person.agent_ref,person.display_name]){
   const key=identity(person.centre,alias);
   if(!agentsByAlias.has(key))agentsByAlias.set(key,person);
  }
 }
 const canonical=rows.map(r=>{
  const sale=index.resolve(r);
  const agent=sale?qualitySaleAgent(sale.agent):r.agent_name;
  const site=sale?.centre||r.agent_centre||'';
  const person=agentsByAlias.get(identity(site,agent));
  return {...r,sale_reference:sale?.key||r.sale_reference,agent_name:person?.agent_ref||agent,agent_centre:person?.centre||site};
 });
 const global=aggregateQualityScores(canonical);
 const summaries=global.agentSummaries;
 const scored=new Map(summaries.map(a=>[identity(a.centre,a.agent),a]));
 const known=new Set((agents||[]).flatMap(a=>[identity(a.centre,a.agent_ref),identity(a.centre,a.display_name)]));
 const reviewedKeys=new Set(canonical.map(r=>r.sale_reference));
 const population=qualityPopulation(contracts);
 const rate=(sales:typeof population)=>qualityCoverage(sales.length,sales.filter(s=>reviewedKeys.has(s.key)).length);
 const baseCards=[
  ...(agents||[]).map(a=>{
   const score=scored.get(identity(a.centre,a.agent_ref))||scored.get(identity(a.centre,a.display_name));
   return {key:a.id,agent:a.display_name,ref:a.agent_ref,centre:a.centre,active:a.is_active,sales:score?.sales||0,score:score?.score??null};
  }),
  ...summaries.filter(a=>!known.has(identity(a.centre,a.agent))).map(a=>({key:identity(a.centre,a.agent),agent:a.agent,ref:a.agent,centre:a.centre,active:true,sales:a.sales,score:a.score})),
 ];
 const cardKeys=new Set(baseCards.flatMap(a=>[identity(a.centre,a.ref),identity(a.centre,a.agent)]));
 for(const sale of contracts){const ref=qualitySaleAgent(sale.agent),key=identity(sale.centre,ref);if(cardKeys.has(key))continue;const score=scored.get(key);baseCards.push({key,agent:ref,ref,centre:sale.centre,active:true,sales:score?.sales||0,score:score?.score??null});cardKeys.add(key);}
 // Count each sale once per distinct alias, including identical references and display names.
 const totals=new Map<string,number>();
 const eligibleByAgent=new Map<string,typeof population>();
 for(const c of contracts){
  const key=identity(c.centre,qualitySaleAgent(c.agent));
  totals.set(key,(totals.get(key)??0)+1);
 }
 for(const c of population){
  const key=identity(c.centre,qualitySaleAgent(c.agent));
  if(!eligibleByAgent.has(key))eligibleByAgent.set(key,[]);
  eligibleByAgent.get(key)!.push(c);
 }
 const cards=baseCards.map(a=>{
   const keys=[...new Set([identity(a.centre,a.ref),identity(a.centre,a.agent)])];
   const coverage=rate(keys.flatMap(key=>eligibleByAgent.get(key)??[]));
   const total=keys.reduce((sum,key)=>sum+(totals.get(key)??0),0);
   return {...a,total,pending:coverage.total-coverage.checked,coverage};
  })
  .sort((a,b)=>a.centre.localeCompare(b.centre,'fr')||a.agent.localeCompare(b.agent,'fr'));
 const query=q.trim().toLocaleLowerCase('fr-FR');
 const matchesCentre=(site:string)=>!centre||norm(site)===norm(centre);
 const visible=cards.filter(a=>matchesCentre(a.centre)&&[a.agent,a.ref,a.centre].some(value=>value.toLocaleLowerCase('fr-FR').includes(query)));
 const centres=[...new Map(cards.map(a=>[norm(a.centre),a.centre])).values()].filter(Boolean);
 const selected=aggregateQualityScores(canonical.filter(r=>matchesCentre(r.agent_centre)));
 const eligible=population.filter(c=>matchesCentre(c.centre));
 const pending=eligible.filter(c=>!reviewedKeys.has(c.key));
 const effective=pending.filter(c=>qualityStage(c.status_class)==='Effectif').length;
 const percent=(n:number|null)=>n===null?'—':n.toLocaleString('fr-FR',{maximumFractionDigits:1})+' %';
 const coverage=rate(eligible);
 return <main className="wrap">
  <Heading title="Suivi des agents" sub={visible.length+' agents · '+(centre||'Tous les centres')}><Jump to="/qualite" css="primary">Ventes à contrôler</Jump></Heading>
  <Stats items={[[ 'Score global',percent(global.averageSaleScore),<ChartColumn key="ChartColumn" size={20}/>],[centre?'Score du centre':'Ventes contrôlées',centre?percent(selected.averageSaleScore):selected.saleCount,<Users key="Users" size={20}/>],[coverage.label,coverage.formatted,<ClipboardCheck key="ClipboardCheck" size={20}/>],['À contrôler',pending.length,<Headset key="Headset" size={20}/>,'/qualite']]}/>
  <Panel title="Score moyen par centre" action={<Jump to="/qualite/agents" css="secondary">Tous les centres</Jump>}>
    {centres.map(site=>{
     const scores=aggregateQualityScores(canonical.filter(r=>norm(r.agent_centre)===norm(site)));
     const goal=rate(population.filter(c=>norm(c.centre)===norm(site)));
     return <Jump key={site} to={'/qualite/agents?'+new URLSearchParams({centre:site})} css="beMonth"><span>{site}<sub>Contrôle · {goal.formatted} ({goal.checked} / {goal.total}) · {goal.hint||goal.label}</sub></span><span className={'pill '+(norm(centre)===norm(site)?'blue':'mint')}>{percent(scores.averageSaleScore)}</span></Jump>
    })}
  </Panel>
  <form className="beFilters"><label className="psearch"><input type="search" name="q" defaultValue={q} aria-label="Agent" placeholder="Rechercher un agent…"/></label>
    <select name="centre" aria-label="Centre" defaultValue={centre}><option value="">Tous les centres</option>{centres.map(site=><option key={site}>{site}</option>)}</select><button className="secondary">Filtrer</button></form>
  <Panel title="Score par agent" action={<span>{pending.length-effective} en salle d’attente · {effective} effectives à contrôler</span>}>
    {visible.length?<Grid heads={['Agent','Centre','Score','Ventes','Évaluées','Taux de contrôle · cible 20 %','À contrôler','']}>{visible.map(a=>
     <tr key={a.key}><td><b>{a.agent}</b><sub>{a.ref}{!a.active?' · Inactif':''}</sub></td><td>{a.centre}</td><td><span className={'pill '+(a.score===null?'blue':a.score>=90?'mint':a.score>=75?'gold':'red')}>{percent(a.score)}</span></td><td>{a.total}</td><td>{a.sales}</td><td><b>{a.coverage.formatted}</b> · {a.coverage.checked} / {a.coverage.total}<sub>{a.coverage.hint||a.coverage.label}</sub></td><td>{a.pending}</td><td><Link href={'/qualite/agents/ventes?'+new URLSearchParams({ref:a.ref,name:a.agent,centre:a.centre,vue:'a_controler'})}>Voir les ventes →</Link></td></tr>)}</Grid>:<Empty>Aucun agent dans cette vue.</Empty>}
  </Panel>
 </main>;
}
