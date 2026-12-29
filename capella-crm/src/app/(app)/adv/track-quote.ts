'use server';
import {revalidatePath} from 'next/cache';
import {requireAdv} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';

export async function trackSupplierQuote(id:string,state:'new'|'waiting',revision:number){
 await requireAdv();
 if(typeof id!=='string'||!/^([a-f0-9]{8})-([a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)||
  (state!=='new'&&state!=='waiting')||!Number.isSafeInteger(revision)||revision<0)
  return {error:'Demande invalide.'};
 const db=await createClient();
 const {error}=await db.rpc('atlas_track_quote',{p_deal:id,p_state:state,p_revision:revision});
 if(error)return {error:error.code==='40001'?'Cette demande vient d’être mise à jour. Actualisez la page.':
  'Impossible de modifier ce suivi. Vérifiez vos accès et la présence du comparatif.'};
 for(const path of ['/adv','/adv/'+id,'/pilotage'])revalidatePath(path);
 return {error:null};
}
