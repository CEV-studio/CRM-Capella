'use server';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {createClient} from '@/lib/supabase/server';
import {revalidatePath} from 'next/cache';

export async function registerVisit(_: {ok:boolean;message:string}|null, form:FormData){
 const actor=await requireProfile();
 if(!hasAnyPermission(actor,['administration','terrain']))return {ok:false,message:'Accès refusé.'};
 const field=(k:string)=>String(form.get(k)??'').trim();
 const id=field('id')||null;
 const emails=[...new Set(field('emails').toLowerCase().split(/[\s,;]+/).filter(Boolean))];
 if(!id&&(!emails.length||emails.length>100||emails.some(s=>!/^\S+@[^@\s]+\.[^@\s]+$/.test(s)||s.length>254)))
  return {ok:false,message:'Vérifiez les adresses. Un lot contient de 1 à 100 contacts.'};
 const db=await createClient();
 const {data,error}=await db.rpc('atlas_visit',{p_emails:emails,p_prospect:id,p_day:field('day'),p_outcome:id?field('outcome'):'À contacter',p_note:field('note'),p_action:field('action'),p_due:field('due')||null});
 if(error)return {ok:false,message:error.code==='P0001'?error.message:'Enregistrement impossible. Vérifiez les adresses et les dates.'};
 for(const path of ['/prospection/terrain','/prospection','/journee'])revalidatePath(path);
 return {ok:true,message:id?'Suivi enregistré.':data+' contacts ajoutés · '+(emails.length-data)+' déjà présents. Aucun e-mail envoyé.'};
}
