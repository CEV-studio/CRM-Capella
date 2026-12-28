import {DeviceAlerts} from '@/components/atlas/device-alerts';
import { canAccessPath,hasPermission } from '@/lib/permissions';
import Link from 'next/link';
import {requireProfile} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
import {fmtDateHeure} from '@/lib/format';
import {NotificationActions} from '@/components/partner-forms';
function target(p:{permissions:readonly string[]},href:string){
 if(!href?.startsWith('/')||href.startsWith('//')||href.includes('\\'))return null;
 const url=new URL(href,'https://crm.capellaenergy.fr');
 if(url.origin!=='https://crm.capellaenergy.fr')return null;
 if(url.pathname.startsWith('/partenaires/dossiers/')&&hasPermission(p,'adv')&&!hasPermission(p,'apporteur'))url.pathname=url.pathname.replace('/partenaires/','/adv/apporteurs/');
 if(url.pathname.startsWith('/conversion/')&&hasPermission(p,'adv')&&!hasPermission(p,'crm'))url.pathname=url.pathname.replace('/conversion/','/adv/');
 return canAccessPath(p,url.pathname)?url.pathname+url.search:null;
}
export default async function Page(){const p=await requireProfile();const db=await createClient();const {data,error}=await db.from('crm_notifications').select('*').eq('recipient_id',p.id).order('created_at',{ascending:false}).limit(100);return <main className="mx-auto max-w-4xl space-y-5 px-6 py-8"><h1 className="text-2xl font-bold">Notifications</h1>{['administration','apporteur','adv'].some(k=>p.permissions.some(x=>x===k))&&<DeviceAlerts user={p.id}/>}{hasPermission(p,'administration')?<Link className="underline" href="/admin/supervision">Suivre les envois dans Supervision</Link>:null}{error?<p>Notifications indisponibles : vérifiez la migration de base.</p>:null}{(data??[]).map(n=><article key={n.id} className={`space-y-2 rounded-xl border p-4 ${n.read_at?'border-navy-100 bg-white':'border-star-300 bg-star-50'}`}>{target(p,n.href)?<Link href={target(p,n.href)!} className="font-semibold text-navy-900">{n.title}</Link>:<b>{n.title}</b>}<p className="text-sm">{n.body}</p><p className="text-xs text-grey-brand">{fmtDateHeure(n.created_at)}</p>{hasPermission(p,'administration')&&n.email_status!=='none'?<p className="text-xs">Mail : {n.email_status==='sent'?'envoyé':!n.delivery_enabled?'historique bloqué':n.email_status==='sending'?'confirmation en attente':n.email_status==='failed'?'échec':'en attente'}</p>:null}{!n.read_at?<NotificationActions id={n.id}/>:null}</article>)}{!error&&!data?.length?<p>Aucune notification pour le moment.</p>:null}</main>;}
