import 'server-only';
import {createAdminClient} from './supabase/admin';

const sections=['harvey','prospection','terrain','conversion','partenaires','adv','admin','commissions','comptabilite','belgique','qualite','notifications','email','journee','agenda','connexion','api'];
export function areaFor(path:string){
 const key=path.startsWith('/prospection/terrain')?'terrain':path.split('/')[1];
 return sections.includes(key)?key:'atlas';
}
export type Signal='serveur'|'interface'|'navigateur'|'promesse'|'mail'|'push'|'LCP'|'INP'|'harvey_response'|'harvey_error'|'harvey_access'|'harvey_library'|'harvey_definition'|'harvey_once'|'harvey_multiple';
const build=(process.env.VERCEL_GIT_COMMIT_SHA||'local').slice(0,8);

// Only send a fixed event code, area and build. Never forward a request,
// user, stack trace, exception text or CRM data to a third party.
async function reportIncident(area:string,metric:Signal){
 const dsn=process.env.SENTRY_DSN;
 if(!dsn||process.env.VERCEL_ENV!=='production')return;
 const url=new URL(dsn);
 const project=url.pathname.split('/').pop();
 if(url.protocol!=='https:'||!project||!/^\d+$/.test(project)||!url.username)return;
 const event_id=crypto.randomUUID().replaceAll('-','');
 const body=[{event_id,dsn,sent_at:new Date().toISOString()},{type:'event'},
  {event_id,level:'error',platform:'javascript',timestamp:Date.now()/1000,release:build,environment:'production',
   message:'Atlas · '+area+' · '+metric,fingerprint:[area,metric]}].map(line=>JSON.stringify(line)).join('\n')+'\n';
 await fetch(url.origin+'/api/'+project+'/envelope/',{method:'POST',body,redirect:'error',signal:AbortSignal.timeout(2500),
  headers:{'content-type':'application/x-sentry-envelope'}});
}
export async function sample(path:string,metric:Signal,duration=0){
 const area=areaFor(path),ms=Math.max(0,Math.min(120000,Math.round(duration)||0));
 try{
  if(process.env.VERCEL_ENV && process.env.VERCEL_ENV!=='production')return;
  const db=createAdminClient();
  const {error}=await db.rpc('atlas_sample',{p_area:area,p_metric:metric,p_ms:ms,p_build:build});
  if(error)console.warn('Atlas · mesure indisponible',area,metric);
  if(['serveur','interface','mail','push'].includes(metric))await reportIncident(area,metric);
 }catch{console.warn('Atlas · supervision indisponible',area,metric);}
}
