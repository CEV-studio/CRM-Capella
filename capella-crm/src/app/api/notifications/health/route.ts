import {canUseHarvey} from '@/lib/permissions';
import {after} from 'next/server';
import {requireProfile} from '@/lib/auth';
import {sample,type Signal} from '@/lib/health';

const allowed:Signal[]=['interface','navigateur','promesse','LCP','INP','harvey_response','harvey_error'];
const recent=new Map<string,number>();
export async function POST(request:Request){
 if(request.headers.get('sec-fetch-site')!=='same-origin'||Number(request.headers.get('content-length')||0)>512)
  return new Response(null,{status:403});
 const actor=await requireProfile();
 const body=await request.json().catch(()=>null);
 if(!body||!allowed.includes(body.metric)||typeof body.path!=='string')return new Response(null,{status:400});
 if(body.metric.startsWith('harvey_')&&(!canUseHarvey(actor)||body.path!=='/harvey'))return new Response(null,{status:403});
 const key=actor.id+':'+body.metric;
 if((recent.get(key)||0)<Date.now()){
  if(recent.size>2000)recent.clear();
  recent.set(key,Date.now()+15000);
  after(()=>sample(body.path,body.metric,Number(body.ms)));
 }
 return new Response(null,{status:204});
}
