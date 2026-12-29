'use server';
import { hasPermission, hasAnyPermission } from '@/lib/permissions';

import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { ActionResult } from '@/lib/action-result';

export async function encoderVente(_prev:ActionResult|null,form:FormData):Promise<ActionResult>{
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['belgique_encodage','belgique_centre'])||profile.must_change_password)return {ok:false,message:'Accès encodage refusé.'};
 const fields=['first_name','last_name','phone','email','comment'] as const;
 const payload=Object.fromEntries(fields.map(k=>[k,String(form.get(k)||'').trim()]));
 const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
 const agent=String(form.get('agent_id')||'');
 if(agent&&!hasPermission(profile,'belgique_centre'))return {ok:false,message:'Accès encodage refusé.'};
 if(agent&&!uuid.test(agent)||!agent&&!hasPermission(profile,'belgique_encodage'))return {ok:false,message:'Sélectionnez un agent de votre centre.'};
 let items:{submission_id:string;product_id:string;energy:string}[];
 try{
  items=JSON.parse(String(form.get('items')||'[]'));
  if(!Array.isArray(items)||!items.length||items.length>50||items.some(x=>!uuid.test(x.submission_id)||!uuid.test(x.product_id)||!['Elec','Gaz',''].includes(x.energy)))throw Error();
 }catch{return {ok:false,message:'Vérifiez les produits sélectionnés.'}}
 if(!payload.first_name||!payload.last_name||payload.first_name.length>100||payload.last_name.length>100)return {ok:false,message:'Nom et prénom requis (100 caractères maximum).'};
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email)||payload.email.length>254||payload.phone.length<6||payload.phone.length>40)return {ok:false,message:'Téléphone et email valides requis.'};
 if(payload.comment.length>5000)return {ok:false,message:'Un champ dépasse la longueur autorisée.'};
 const db=await createClient();
 const {data,error}=await db.rpc('atlas_be_submit',{p_client:payload,p_items:items,p_agent_id:agent||null});
 if(error||data?.length!==items.length){
  const message=error?.code==='23505'?'Saisie déjà enregistrée. Consultez les encodages avant de réessayer.':
   error?.code==='42501'?'Vérifiez vos accès et l’agent sélectionné.':
   error?.code==='P0001'?error.message:'Enregistrement non confirmé. Consultez les encodages avant de réessayer.';
  return {ok:false,message};
 }
 revalidatePath('/belgique','layout');
 return {ok:true,message:'Vente enregistrée en salle d’attente.',venteClientId:'CRM:'+data[0]};
}

export async function sauvegarderCommentaire(_prev:ActionResult|null,form:FormData):Promise<ActionResult>{
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['administration','qualite','belgique_lecture','belgique_centre','belgique_encodage'])||profile.must_change_password)return {ok:false,message:'Accès refusé.'};
 const body=String(form.get('body')||'').trim(),mega=String(form.get('mega_id')||''),centre=String(form.get('centre')||''),id=String(form.get('id')||'')||null;
 if(!body||body.length>5000||!(/^[0-9]{1,20}$/.test(mega)||/^CRM:[0-9a-f-]{36}$/i.test(mega))||!centre||id&&!/^[0-9a-f-]{36}$/i.test(id))return {ok:false,message:'Commentaire invalide (5 000 caractères maximum).'};
 const db=await createClient();const {error}=await db.rpc('be_save_comment',{p_id:id,p_mega:mega,p_centre:centre,p_body:body});
 if(error)return {ok:false,message:'Enregistrement du commentaire refusé.'};
 revalidatePath('/belgique');return {ok:true,message:'Commentaire enregistré.'};
}
