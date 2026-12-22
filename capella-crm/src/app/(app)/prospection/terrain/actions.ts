'use server';
import {randomUUID} from 'node:crypto';
import {redirect} from 'next/navigation';
import {createAdminClient} from '@/lib/supabase/admin';
import {validEmail} from '@/lib/ovh-connection';
import {parseVisitRows} from './contacts';
import {requireProfile} from '@/lib/auth';
import {hasAnyPermission} from '@/lib/permissions';
import {createClient} from '@/lib/supabase/server';
import {revalidatePath} from 'next/cache';

export async function registerVisit(_: {ok:boolean;message:string;lead?:string}|null, form:FormData){
 const actor=await requireProfile();
 if(!hasAnyPermission(actor,['administration','terrain']))return {ok:false,message:'Accès refusé.'};
 const field=(k:string)=>String(form.get(k)??'').trim();
 const id=field('id')||null;
 const {emails,rows,error:invalid}=parseVisitRows(field('emails'));
 if(!id&&invalid)return {ok:false,message:invalid};
 if(!id&&field('mode')==='single'&&emails.length!==1)return {ok:false,message:'Utilisez la saisie en lot pour plusieurs contacts.'};
 const db=await createClient();
 const common={p_day:field('day'),p_note:field('note'),p_action:field('action'),p_due:field('due')||null};
 const entries=field('mode')==='single'?rows.map(row=>({...row,single:true,company:field('company'),
  first:field('first'),last:field('last'),phone:field('phone'),city:field('city')})):rows;
 const {data:result,error}=!id
  ?await db.rpc('terrain_mail_import',{...common,p_rows:entries})
  :await db.rpc('atlas_visit',{...common,p_emails:emails,p_prospect:id,p_outcome:id?field('outcome'):'À contacter'});
 const data=typeof result==='number'?result:result?.count??0;
 const batch=result&&typeof result==='object'?result.batch:null;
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
 return {ok:true,lead,batch,message:created+existing+' Aucun e-mail envoyé.'};
}


export async function prepareVisits(_:string,form:FormData){
 const actor=await requireProfile();
 if(!hasAnyPermission(actor,['administration','terrain']))return 'Accès refusé.';
 const db=await createClient();
 const ids=new Set(form.getAll('lead').map(String));
 if(form.get('all')==='yes'){
  const filters={p_status:String(form.get('status')||''),p_search:String(form.get('q')||'').trim().slice(0,100),p_contact:null,p_home:false};
  for(let page=1;page<=4;page++){
   const {data}=await db.rpc('atlas_visits_page',{...filters,p_page:page});
   if(!data||data.matches>100)return 'Précisez la recherche pour sélectionner au plus 100 visites.';
   for(const c of data.items)if(c.open&&c.mail)ids.add(c.id);
   if(page>=data.pages)break;
  }
 }
 if(!ids.size||ids.size>100||[...ids].some(id=>!/^[a-f0-9-]{36}$/i.test(id)))return 'Sélectionnez de 1 à 100 fiches ouvertes.';
 const {data,error}=await db.from('prospects').select('id,mail,field_visits!inner(author_id)')
   .eq('field_visits.author_id',actor.id).eq('assigned_to',actor.id).in('id',[...ids])
   .in('stage',['Rappels','NRP','Demande de facture']).is('deleted_at',null);
 if(error||data.length!==ids.size)return 'Une fiche a changé. Actualisez vos visites.';
 const batch=randomUUID(),seen=new Set<string>();
 const items=[];
 for(const p of data){
  const recipient=p.mail?.trim().toLowerCase()||'';
  if(!validEmail.test(recipient)||recipient.length>254)return 'Vérifiez l’adresse de la fiche '+(recipient||'sans adresse')+'.';
  if(seen.has(recipient))return 'Plusieurs fiches utilisent '+recipient+'. Sélectionnez-en une seule.';
  seen.add(recipient);
  items.push({owner_id:actor.id,batch_id:batch,prospect_id:p.id,recipient});
 }
 const saved=await createAdminClient().from('terrain_mail_items').insert(items);
 if(saved.error)return 'Impossible de préparer la sélection. Aucun envoi effectué.';
 redirect('/prospection/terrain?vue=mails&id='+batch);
}
