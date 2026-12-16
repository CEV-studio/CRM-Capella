import { hasAnyPermission } from '@/lib/permissions';
import { redirect } from 'next/navigation';
import Link from 'next/link';
import { requireProfile } from '@/lib/auth';
import { QualityForm } from '../nouveau-form';
import { loadBelgiumProduction } from '@/lib/belgium/server';
import { createClient } from '@/lib/supabase/server';
import { qualityIndex, isQualityEligibleSale } from '@/lib/quality';
import { createAdminClient } from '@/lib/supabase/admin';
export const metadata={title:'Nouveau contrôle qualité — Capella CRM'};
export default async function NewMegaQualityPage({searchParams}:{searchParams:Promise<{sale?:string}>}){const profile=await requireProfile();if(!hasAnyPermission(profile,['administration','qualite']))redirect('/?motif=acces-refuse');const {sale}=await searchParams;const production=await loadBelgiumProduction();const contract=production.contracts.find(c=>c.key===sale&&c.supplier==='MEGA'&&['Elec','Gaz'].includes(c.energy)&&isQualityEligibleSale(c.status_class));if(contract){
 const keys=qualityIndex(production.contracts).keys(contract.key);
 const db=await createClient();
 for(const column of ['sale_key','sale_reference'] as const){
  const {data,error}=await db.from('quality_reviews').select('id').in(column,keys).limit(1).maybeSingle();
  if(error)throw new Error('Contrôle existant indisponible.');
  if(data)redirect('/qualite/'+data.id);
 }
}
const {data:people,error}=contract?await createAdminClient().from('profiles').select('id,full_name,permissions').eq('is_active',true).order('full_name'):{data:[],error:null};if(error)throw new Error(error.message);return <main className="mx-auto max-w-5xl space-y-5 px-6 py-8"><Link href="/qualite" className="text-sm text-star-600 underline">← Tous les contrôles</Link><header><h1 className="font-display text-2xl font-bold text-navy-900">Nouveau contrôle qualité</h1><p className="mt-1 text-sm text-grey-brand">Contrôleur : {profile.full_name} · la date et l’heure sont enregistrées automatiquement.</p></header>{contract?<QualityForm sale={{key:contract.key,client:contract.client,agent:contract.agent,reference:contract.reference,megaId:contract.mega_id,energy:contract.energy,centre:contract.centre,registeredDate:contract.registered_date}} people={people||[]}/>:<section className="rounded-xl border bg-white p-5"><p className="text-sm">Sélectionnez un contrat MEGA en salle d’attente ou effectif et encore à contrôler avant de réaliser le contrôle.</p><Link href="/qualite/agents" className="mt-3 inline-block font-semibold text-star-600 underline">Choisir un agent et un appel</Link></section>}</main>;}
