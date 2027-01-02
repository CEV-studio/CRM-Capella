import 'server-only';
import {agentKey} from './monitoring';
import {qualityIndex} from '@/lib/quality';
import {createClient} from '@/lib/supabase/server';
import type {ProductionContract} from './clients';

// Repeated reviews count only once for a sale. Use the same aliases as Quality.
export async function agentQuality(contracts:ProductionContract[],scoped:ProductionContract[]){
 const db=await createClient();
 const index=qualityIndex(contracts);
 const included=new Set(scoped.map(s=>s.key));
 const reviewSales=new Map<string,Map<string,{sum:number;count:number}>>();
 for(let offset=0;;offset+=1000){
  const {data,error:reviewError}=await db.from('quality_reviews').select('sale_key,sale_reference,score_percent').order('reviewed_at',{ascending:false}).order('id').range(offset,offset+999);
  if(reviewError)throw new Error('Lecture des scores qualité impossible.');
  for(const review of data||[]){const match=index.resolve(review);if(!match||!included.has(match.key))continue;const agent=agentKey(match.centre,match.agent);
   const sales=reviewSales.get(agent)||new Map<string,{sum:number;count:number}>();
   const sale=sales.get(match.key)||{sum:0,count:0};sale.sum+=Number(review.score_percent);sale.count++;sales.set(match.key,sale);reviewSales.set(agent,sales);
  }
  if(!data||data.length<1000)break;
 }

 return (key:string)=>{
  const scores=[...(reviewSales.get(key)?.values()||[])].map(v=>v.sum/v.count);
  return {count:scores.length,mean:scores.length?scores.reduce((n,v)=>n+v,0)/scores.length:null};
 };
}
