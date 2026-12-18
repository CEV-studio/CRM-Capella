'use server';
import {parseContacts} from './contacts';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {createClient} from '@/lib/supabase/server';
import {revalidatePath} from 'next/cache';

export async function registerVisit(_: {ok:boolean;message:string;lead?:string}|null, form:FormData){
 const actor=await requireProfile();
 if(!hasAnyPermission(actor,['administration','terrain']))return {ok:false,message:'Accès refusé.'};
 const field=(k:string)=>String(form.get(k)??'').trim();
 const id=field('id')||null;
 const {emails,error:invalid}=parseContacts(field('emails'));
 if(!id&&invalid)return {ok:false,message:invalid};
 if(!id&&field('mode')==='single'&&emails.length!==1)return {ok:false,message:'Utilisez la saisie en lot pour plusieurs contacts.'};
 const db=await createClient();
 const {data,error}=await db.rpc('atlas_visit',{p_emails:emails,p_prospect:id,p_day:field('day'),p_outcome:id?field('outcome'):'À contacter',p_note:field('note'),p_action:field('action'),p_due:field('due')||null});
 if(error)return {ok:false,message:error.code==='P0001'?error.message:'Enregistrement impossible. Vérifiez les adresses et les dates.'};
 for(const path of ['/prospection/terrain','/prospection','/journee'])revalidatePath(path);
 if(id)return {ok:true,message:'Suivi enregistré.'};
 let lead:string|undefined;
 if(emails.length===1){
  const {data:record}=await db.from('prospects').select('id,field_visits!inner(author_id)')
   .eq('assigned_to',actor.id).eq('field_visits.author_id',actor.id).eq('mail',emails[0]).is('deleted_at',null).limit(1).maybeSingle();
  lead=record?.id;
 }
 const skipped=emails.length-data;
 const created=data===1?'1 fiche créée avec son rappel.':data>1?data+' fiches créées avec leurs rappels.':'Aucune nouvelle fiche.';
 const existing=skipped===1?' 1 adresse déjà enregistrée.':skipped?' '+skipped+' adresses déjà enregistrées.':'';
 return {ok:true,lead,message:created+existing+' Aucun e-mail envoyé.'};
}
