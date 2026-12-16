'use server';
import { hasPermission, hasAnyPermission } from '@/lib/permissions';

import { revalidatePath } from 'next/cache';
import { requireProfile } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { ActionResult } from '@/lib/action-result';

export async function encoderVente(_prev:ActionResult|null,form:FormData):Promise<ActionResult>{
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['belgique_encodage','belgique_centre'])||profile.must_change_password)return {ok:false,message:'Accès encodage refusé.'};
 const fields=['submission_id','first_name','last_name','phone','email','energy','product_id','comment'] as const;
 const payload=Object.fromEntries(fields.map(k=>[k,String(form.get(k)||'').trim()]));
 if(!/^[0-9a-f-]{36}$/i.test(payload.submission_id))return {ok:false,message:'Formulaire expiré : recharge la page.'};
 if(!/^[0-9a-f-]{36}$/i.test(payload.product_id)||payload.energy&&!['Elec','Gaz'].includes(payload.energy))return {ok:false,message:'Sélectionne un produit et une énergie valide.'};
 if(!payload.first_name||!payload.last_name||payload.first_name.length>100||payload.last_name.length>100)return {ok:false,message:'Nom et prénom requis (100 caractères maximum).'};
 if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email)||payload.email.length>254||payload.phone.length<6||payload.phone.length>40)return {ok:false,message:'Téléphone et email valides requis.'};
 if(payload.comment.length>5000)return {ok:false,message:'Un champ dépasse la longueur autorisée.'};
 const agentId=String(form.get('agent_id')||'');
 if(hasPermission(profile,'belgique_centre')&&!/^[0-9a-f-]{36}$/i.test(agentId))return {ok:false,message:'Sélectionne un agent de ton centre.'};
 const db=await createClient();const {data,error}=hasPermission(profile,'belgique_centre')?await db.rpc('be_encode_sale_for_agent',{p_data:payload,p_agent_id:agentId}):await db.rpc('be_encode_sale',{p_data:payload});
 if(error)return {ok:false,message:error.code==='23505'?'Cette vente a déjà été encodée.':error.message};
 revalidatePath('/belgique');return {ok:true,message:'Vente enregistrée en salle d’attente.',venteClientId:'CRM:'+data};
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
