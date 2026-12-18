import Link from 'next/link';
import {notFound} from 'next/navigation';
import {hasAnyPermission} from '@/lib/permissions';
import {partnerContext} from '@/lib/partners/server';
import {OpportunityForm} from '@/components/partner-forms';

export default async function Page(){
 const {profile}=await partnerContext();
 if(!hasAnyPermission(profile,['apporteur','administration']))notFound();
 return <main className="mx-auto max-w-6xl space-y-5 px-6 py-8">
  <h1 className="text-2xl font-bold">Nouvelle opportunité</h1>
  {hasAnyPermission(profile,['terrain','administration'])&&<aside className="rounded-xl border border-navy-100 bg-white p-4 text-sm">
   Vous avez recueilli des adresses en visite ? Passez dans Terrain pour <Link className="font-semibold text-star-700" href="/prospection/terrain?vue=nouvelle">créer une fiche</Link> ou <Link className="font-semibold text-star-700" href="/prospection/terrain?vue=lot">importer plusieurs contacts</Link>.
  </aside>}
  <OpportunityForm/>
 </main>;
}
