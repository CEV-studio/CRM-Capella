import Link from 'next/link';
import {requireProfile} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
import {TransferProspectForm} from '@/components/transfer-prospect-form';

export default async function NouvelleAffairePage({searchParams}:{searchParams:Promise<{prospect?:string}>}){
 await requireProfile();
 const {prospect}=await searchParams;
 const db=await createClient();
 const signed=prospect?await db.from('acd_requests').select('id').eq('prospect_id',prospect).eq('status','terminee').limit(1).maybeSingle():null;
 return <main className="mx-auto max-w-5xl space-y-5 px-6 py-8">
  <Link href="/suivi-acd" className="text-sm font-semibold text-star-700">← Demandes d’ACD</Link>
  <h1 className="text-2xl font-bold">Nouvelle demande de cotation</h1>
  {prospect&&signed?.data?<TransferProspectForm prospectId={prospect}/>:<p className="rounded-xl border bg-white p-5">Sélectionnez une fiche avec une ACD signée dans le pipeline pour demander une cotation.</p>}
 </main>;
}
