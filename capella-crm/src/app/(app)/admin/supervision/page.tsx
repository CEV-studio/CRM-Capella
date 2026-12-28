import {Suspense} from 'react';
import {hasHarveyAccess} from '@/lib/harvey/access';
import {librarySummary} from '@/lib/harvey/index';
import Link from 'next/link';
import {requireAdmin} from '@/lib/auth';
import {createAdminClient} from '@/lib/supabase/admin';

async function loadHealth(){
 await requireAdmin();
 const db=createAdminClient();
 const since=new Date(Date.now()-6*86400000).toISOString().slice(0,10);
 const counts=(state:string)=>db.from('crm_notifications').select('id',{head:true,count:'exact'}).eq('email_status',state);
 const [health,pending,failed,blocked,queue,late,legacy]=await Promise.all([
  db.from('atlas_health').select('*').gte('day',since).order('last_at',{ascending:false}).limit(150),
  counts('pending').eq('delivery_enabled',true),counts('failed').eq('delivery_enabled',true),counts('sending').lt('email_attempt_at',new Date(Date.now()-600000).toISOString()),
  db.from('crm_notifications').select('id,title,created_at,email_status,delivery_enabled,acd_request_id,acd_attempts')
    .in('email_status',['pending','failed','sending']).order('delivery_enabled',{ascending:false}).order('created_at').limit(100),
  counts('pending').eq('delivery_enabled',true).lt('created_at',new Date(Date.now()-300000).toISOString()),
  counts('pending').eq('delivery_enabled',false)
 ]);
 return {health,pending,failed,blocked,queue,late,legacy,now:Date.now()};
}
export default async function Health(){
 const {health,pending,failed,blocked,queue,late,legacy,now}=await loadHealth();
 const unavailable=[health,pending,failed,blocked,queue,late,legacy].some(r=>r.error);
 const metrics:Record<string,string>={harvey_access:'Harvey · contrôle des accès',harvey_library:'Harvey · lecture Notion',harvey_definition:'Harvey · définition rapide (durée serveur)',harvey_once:'Harvey · un échange',harvey_multiple:'Harvey · plusieurs échanges',harvey_response:'Harvey · réponse reçue',harvey_error:'Harvey · erreur de requête',LCP:'Affichage principal',INP:'Réactivité',interface:'Page interrompue',navigateur:'Erreur navigateur',serveur:'Erreur serveur',promesse:'Erreur asynchrone',mail:'Alerte e-mail',push:'Notification mobile'};
 return <main className="mx-auto max-w-6xl space-y-6 p-5 sm:p-8">
  <header><h1 className="text-2xl font-bold text-navy-900">Supervision</h1>
   <p className="mt-1 text-sm text-navy-600">Version {process.env.NEXT_PUBLIC_ATLAS_VERSION} · Indicateurs des sept derniers jours · Heure de Paris</p>
  </header>
  <Suspense fallback={null}><HarveyLibrary/></Suspense>
  {unavailable&&<p role="alert" className="rounded-xl bg-amber-50 p-4">Certaines mesures sont indisponibles. Vérifiez la configuration serveur.</p>}
  <section className="grid gap-3 sm:grid-cols-3">
   {[[pending.count,'Mails en attente'],[failed.count,'Envois en échec'],[blocked.count,'Envois à vérifier après 10 min']].map(([value,label])=>
    <div key={label} className="rounded-2xl border border-navy-100 bg-white p-5"><p className="text-sm">{label}</p><strong className="mt-2 block text-3xl">{value??'—'}</strong></div>)}
  </section>
  <section className="space-y-3 rounded-2xl border border-navy-100 bg-white p-5">
   <h2 className="text-lg font-bold">Suivi des notifications</h2>
   {!!late.count&&<p role="alert" className="rounded-lg bg-amber-50 p-3">{late.count} en attente depuis plus de 5 minutes. Vérifiez la boîte d’envoi et le traitement automatique.</p>}
   <p className="text-sm">{legacy.count??'—'} anciens mails en attente bloqués. Seules les nouvelles alertes ACD bénéficient d’une reprise automatique, dans la limite de trois tentatives. Vérifiez les messages envoyés en cas de confirmation manquante.</p>
   {queue.data?.map(n=>{
    const minutes=Math.max(0,Math.floor((now-Date.parse(n.created_at))/60000));
    const age=minutes>=1440?Math.floor(minutes/1440)+' j':minutes>=60?Math.floor(minutes/60)+' h':minutes+' min';
    const state=!n.delivery_enabled?'Historique bloqué':n.email_status==='sending'?'Confirmation en attente':n.email_status==='failed'?'Échec':'En attente';
    return <div key={n.id} className="flex flex-wrap justify-between gap-2 border-t border-navy-100 py-2 text-sm">
     {n.acd_request_id?<Link className="underline" href={'/admin/acd?fiche='+n.acd_request_id}>{n.title}</Link>:<span>{n.title}</span>}
     <span>{state} · {age}{n.acd_request_id?' · '+n.acd_attempts+'/3':''}</span></div>;
   })}
   {queue.data?.length===100&&<p>Les 100 premières notifications sont affichées.</p>}
  </section>
  <div className="flex flex-wrap justify-between gap-3 text-sm"><Link className="font-semibold text-star-700" href="/notifications">Gérer les notifications →</Link>
   <span>{process.env.SENTRY_DSN?'Sentry configuré':'Suivi interne actif'}</span></div>
  <section className="rounded-2xl border border-navy-100 bg-white p-5">
   <h2 className="font-semibold">Incidents et temps de réponse</h2>
   <p className="my-2 text-sm text-navy-600">Les durées proviennent d’un échantillon de navigations. Les noms et les contenus des dossiers sont exclus.</p>
   <div className="overflow-auto"><table className="w-full whitespace-nowrap text-left text-sm">
    <thead><tr>{['Dernier relevé','Espace','Indicateur','Volume','Moyenne','Maximum','Version'].map(x=><th className="p-3" key={x}>{x}</th>)}</tr></thead>
    <tbody>{health.data?.map(row=><tr className="border-t border-navy-100" key={[row.day,row.area,row.metric,row.build].join('-')}>
     <td className="p-3">{new Date(row.last_at).toLocaleString('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'short'})}</td>
     <td className="p-3 capitalize">{row.area}</td><td className="p-3">{metrics[row.metric]||row.metric}</td><td className="p-3">{row.count}</td>
     <td className="p-3">{row.max_ms?Math.round(row.total_ms/row.count)+' ms':'—'}</td>
     <td className="p-3">{row.max_ms?row.max_ms+' ms':'—'}</td><td className="p-3">{row.build}</td></tr>)}</tbody>
   </table></div>
   {!unavailable&&!health.data?.length&&<p className="py-6 text-center text-sm">En attente des premiers relevés.</p>}
  </section>
 </main>;
}

async function HarveyLibrary(){
 const actor=await requireAdmin();
 if(!await hasHarveyAccess(actor))return null;
 const info=await librarySummary().catch(()=>null);
 return <section className="space-y-2 rounded-2xl border border-navy-100 bg-white p-5">
  <h2 className="text-lg font-bold">Harvey · Bibliothèque Notion</h2>
  {!info?.cards?<p role="alert" className="text-sm text-amber-900">Aucune fiche disponible. Vérifiez la connexion et les validations dans Notion.</p>:
   <>
    <p className="text-sm">Courtage France · <strong>{info.cards} fiches utilisables</strong> · {info.passages} passages</p>
    <p className="text-sm text-navy-600">Lecture du {new Date(info.refreshedAt).toLocaleString('fr-FR',{timeZone:'Europe/Paris',dateStyle:'short',timeStyle:'short'})} (Paris) · Actualisation par tranche de 15 minutes.</p>
    <a className="text-sm font-semibold underline" href="https://www.notion.so/4309137cd10181c79807c8b49517d3c2" target="_blank" rel="noopener noreferrer">Ouvrir Courtage France dans Notion ↗</a>
   </>}
 </section>;
}
