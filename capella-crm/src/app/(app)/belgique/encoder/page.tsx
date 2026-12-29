import {BelgianEntry} from '@/components/atlas/belgian-entry';
import { hasPermission, hasAnyPermission } from '@/lib/permissions';
import { createClient } from '@/lib/supabase/server';
import { redirect } from 'next/navigation';
import { requireProfile } from '@/lib/auth';
import { loadBelgiumProduction } from '@/lib/belgium/server';
export const metadata={title:'Encoder une vente — Capella CRM'};
export default async function EncoderPage(){
 const profile=await requireProfile();if(!hasAnyPermission(profile,['belgique_encodage','belgique_centre']))redirect('/belgique');
 const db=await createClient();
 const manager=hasPermission(profile,'belgique_centre');
 const delegated=manager&&hasPermission(profile,'administration');
 async function listAgents(){
  if(!manager)return [];
  if(!delegated){
   const {data,error}=await db.rpc('be_centre_agents');
   if(error)throw new Error('Lecture des agents impossible.');
   return (data||[]).map(a=>({...a,centre:''}));
  }
  const [roster,sites]=await Promise.all([
   db.from('be_sales_agents').select('id,centre,display_name,agent_ref').eq('is_active',true).is('archived_at',null).order('centre').order('display_name'),
   db.from('be_centres').select('name,archived_at')
  ]);
  if(roster.error||sites.error)throw new Error('Lecture des agents impossible.');
  const archived=new Set(sites.data.filter(s=>s.archived_at).map(s=>s.name.toLowerCase()));
  return roster.data.filter(a=>!archived.has(a.centre.toLowerCase())).map(a=>({
   agent_id:a.id,display_name:a.display_name+' · '+a.agent_ref,centre:a.centre
  }));
 }
 const [{encoding,contracts},{data:products,error},agents]=await Promise.all([
  loadBelgiumProduction(),db.from('be_products').select('*').eq('is_active',true).order('sort_order').order('label'),listAgents()
 ]);
 if(error)throw new Error('Lecture des produits impossible.');
 if(!encoding&&!agents.length||!products?.length)return <main className="wrap"><section className="panel bePanel">
  <h1>Encoder une vente</h1><p>{!products?.length?'Aucun produit actif.':'Aucun agent actif disponible pour ce compte.'}</p>
  {hasPermission(profile,'administration')?<a className="secondary" href={products?.length?'/admin/centres':'/admin/produits'}>{products?.length?'Gérer les centres et agents':'Gérer les produits'}</a>:<p>Contactez votre responsable pour vérifier votre accès.</p>}
 </section></main>;
 return <BelgianEntry products={products} agents={agents} user={profile.full_name} centre={encoding?.centre||''} uid={profile.id}
  recent={contracts.filter(c=>c.encoded_at).sort((a,b)=>String(b.encoded_at).localeCompare(String(a.encoded_at))).slice(0,3)
   .map(c=>({name:c.client,stage:c.status_class,product:c.energy,key:c.key,id:c.client_id||c.mega_id}))}/>;
}
