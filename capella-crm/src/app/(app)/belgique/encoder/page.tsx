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
 const [{encoding,contracts},{data:products,error},agentsResult]=await Promise.all([loadBelgiumProduction(),db.from('be_products').select('*').eq('is_active',true).order('sort_order').order('label'),hasPermission(profile,'belgique_centre')?db.rpc('be_centre_agents') : Promise.resolve({data:null,error:null})]);
 if(error||agentsResult.error)throw new Error('Lecture des produits ou agents impossible.');
 if(encoding||agentsResult.data?.length)return <BelgianEntry products={products||[]} agents={agentsResult.data||[]} user={profile.full_name} centre={encoding?.centre||''} uid={profile.id}
  recent={contracts.slice().sort((a,b)=>String(b.registered_date).localeCompare(String(a.registered_date))).slice(0,3).map(c=>({name:c.client,stage:c.status_class,product:c.energy,key:c.key,id:c.client_id||c.mega_id}))}/>;
 return <main className="wrap"><p className="panel padded">Aucun agent ou centre actif affecté à ce compte.</p></main>;
}
