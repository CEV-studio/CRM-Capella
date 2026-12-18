import Link from 'next/link';
import {requireAdmin} from '@/lib/auth';
import {createAdminClient} from '@/lib/supabase/admin';

async function loadHealth(){
 await requireAdmin();
 const db=createAdminClient();
 const since=new Date(Date.now()-6*86400000).toISOString().slice(0,10);
 const counts=(state:string)=>db.from('crm_notifications').select('id',{head:true,count:'exact'}).eq('email_status',state);
 const [health,pending,failed,blocked]=await Promise.all([
  db.from('atlas_health').select('*').gte('day',since).order('last_at',{ascending:false}).limit(150),
  counts('pending'),counts('failed'),counts('sending').lt('email_attempt_at',new Date(Date.now()-600000).toISOString())
 ]);
 return {health,pending,failed,blocked};
}
export default async function Health(){
 const {health,pending,failed,blocked}=await loadHealth();
 const unavailable=[health,pending,failed,blocked].some(r=>r.error);
 const metrics:Record<string,string>={LCP:'Affichage principal',INP:'Réactivité',interface:'Page interrompue',navigateur:'Erreur navigateur',serveur:'Erreur serveur',promesse:'Erreur asynchrone',mail:'Alerte e-mail',push:'Notification mobile'};
 return <main className="mx-auto max-w-6xl space-y-6 p-5 sm:p-8">
  <header><h1 className="text-2xl font-bold text-navy-900">Supervision</h1>
   <p className="mt-1 text-sm text-navy-600">Version {process.env.NEXT_PUBLIC_ATLAS_VERSION} · Indicateurs des sept derniers jours · Heure de Paris</p>
  </header>
  {unavailable&&<p role="alert" className="rounded-xl bg-amber-50 p-4">Certaines mesures sont indisponibles. Vérifiez la configuration serveur.</p>}
  <section className="grid gap-3 sm:grid-cols-3">
   {[[pending.count,'Mails en attente'],[failed.count,'Envois en échec'],[blocked.count,'Envois à vérifier après 10 min']].map(([value,label])=>
    <div key={label} className="rounded-2xl border border-navy-100 bg-white p-5"><p className="text-sm">{label}</p><strong className="mt-2 block text-3xl">{value??'—'}</strong></div>)}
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
