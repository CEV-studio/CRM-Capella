import {quoteView} from '@/lib/domain/supplier-quote';
import {requireAdv} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
import {AdvDesk,LiveQuoteDesk,type QueueDocument,type QuoteFacts} from './adv-desk';
import {collect,paris,pipelineData} from './sales-data';

export async function readAdvQueue(vue:string){
 const db=await createClient();
 const rows=await pipelineData(true);
 const board=quoteView(vue);
 const step=board?2:({acd:1,contrats:3} as Record<string,number>)[vue];
 const visible=rows.filter(d=>vue==='historique'?d.step>=4:d.step<4&&(!step||d.step===step));
 const documents=new Map<string,QueueDocument>();
 const errors:string[]=[];
 async function pieces(column:'prospect_id'|'affaire_id',ids:(string|null)[]){
  const keys=[...new Set(ids.filter((k):k is string=>!!k))];
  for(let n=0;n<keys.length;n+=80){
   const found=await collect(i=>db.from('pieces_jointes').select('id,prospect_id,affaire_id,type,file_name')
    .in(column,keys.slice(n,n+80)).order('id').range(i,i+499));
   for(const doc of found)documents.set(doc.id,doc);
  }
 }
 async function readMeters(){
  const keys=[...new Set(visible.flatMap(d=>d.acdId?[d.acdId]:[]))];
  const result=[];
  for(let n=0;n<keys.length;n+=80){
   const found=await collect(i=>db.from('acd_request_meters').select('request_id,energy_type,identifier,contract_expiry,city')
    .in('request_id',keys.slice(n,n+80)).order('request_id').order('position').order('id').range(i,i+499));
   result.push(...found);
  }
  return result;
 }
 async function quotationFacts(){
  const ids=visible.filter(d=>d.step===2).map(d=>d.id);
  const facts:Record<string,QuoteFacts>={};
  for(let n=0;n<ids.length;n+=80){
   const batch=ids.slice(n,n+80);
   const [deals,quotes,followup]=await Promise.all([
    db.from('affaires').select('id,date_debut,date_echeance,pdl_elec,pce_gaz').in('id',batch).is('deleted_at',null),
    db.from('partner_quotes').select('affaire_id,dossier_id,start_date,end_date,quote_date,meters,is_regie,offer_market,offer_other,comment').in('affaire_id',batch),
    db.from('atlas_quote_followup').select('affaire_id,state,revision,changed_at').in('affaire_id',batch)
   ]);
   if(followup.error)throw new Error('Suivi des cotations indisponible.');
   if(deals.error||quotes.error)errors.push('Certaines informations de cotation sont indisponibles.');
   for(const a of deals.data||[])facts[a.id]={start:a.date_debut,end:a.date_echeance,
    points:[a.pdl_elec&&'PDL '+a.pdl_elec,a.pce_gaz&&'PCE '+a.pce_gaz].filter((s):s is string=>!!s)};
   for(const q of quotes.data||[])facts[q.affaire_id]={
    start:q.start_date,end:q.end_date,due:q.quote_date,partner:q.dossier_id,
    points:(q.meters||[]).map(m=>(m.energy_type==='gaz'?'PCE ':'PDL ')+m.identifier),
    options:[q.is_regie?'Régie':'',q.offer_market?'Marché':'',q.offer_other?'Autre':''].filter(Boolean).join(' · '),comment:q.comment
   };
   for(const t of followup.data||[]){
    facts[t.affaire_id]??={start:null,end:null,points:[]};
    facts[t.affaire_id].tracking=t;
   }
  }
  return facts;
 }
 const [meters,facts]=await Promise.all([
  readMeters().catch(()=>{errors.push('Compteurs indisponibles.');return []}),
  quotationFacts(),
  // The quote board reads the PDF from the pipeline. Other files are listed on the detail page.
  !board&&Promise.allSettled([pieces('prospect_id',visible.map(d=>d.lead)),pieces('affaire_id',visible.filter(d=>!d.request).map(d=>d.id))])
   .then(results=>{if(results.some(r=>r.status==='rejected'))errors.push('Certaines pièces sont indisponibles. Consultez le dossier complet.')})
 ]);
 return {rows:visible,meters,facts,documents:[...documents.values()],warning:errors.join(' '),today:paris()};
}

export async function AdvQueue({vue='',query='',focus=''}:{vue?:string;query?:string;focus?:string}){
 const data=await readAdvQueue(vue);
 if(quoteView(vue)){
  const {id}=await requireAdv();
  return <LiveQuoteDesk key={id} initial={data} account={id}/>;
 }
 return <AdvDesk key={JSON.stringify([vue,query,focus])} focus={focus} vue={vue} query={query} {...data}/>;
}
