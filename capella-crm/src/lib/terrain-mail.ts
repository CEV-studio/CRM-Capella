import "server-only";
import {createClient} from "@/lib/supabase/server";
import {validEmail} from "@/lib/ovh-connection";
import {prospectTarget} from "@/lib/mail-target";
import {mailVariables} from "@/lib/mail-merge";
import type {Profile} from "@/lib/domain/database.types";

export const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function terrainRecipients(profile:Profile,key:"id"|"batch_id",value:string,worker?:Awaited<ReturnType<typeof createClient>>){
 const db=worker??await createClient();
 const {data:items,error}=await db.from("terrain_mail_items").select("id,prospect_id,recipient,state,attempt_at")
  .eq("owner_id",profile.id).eq(key,value).order("recipient").limit(100);
 if(error)throw new Error("Lecture du lot impossible.");
 if(!items?.length)return [];
 const ids=items.map(i=>i.prospect_id);
 const [leads,history,outgoing]=await Promise.all([
  db.from("prospects")
   .select("id,mail,tel_mobile,tel_fixe,ville,code_postal,fournisseur_electricite,fournisseur_gaz,prenom,nom,raison_sociale,ref,siren,pdl,pce,date_fin_contrat,stage,updated_at,field_visits!inner(author_id)")
   .eq("assigned_to",profile.id).eq("field_visits.author_id",profile.id).is("deleted_at",null).in("id",ids),
  db.from("terrain_mail_items").select("id,prospect_id,state").eq("owner_id",profile.id).in("prospect_id",ids).in("state",["sent","uncertain","sending"]).order("created_at",{ascending:false}),
  db.from("email_messages").select("prospect_id").eq("direction","outgoing").in("prospect_id",ids)
 ]);
 if(leads.error||history.error||outgoing.error)throw new Error("Vérification des destinataires impossible.");
 const prior=new Set(outgoing.data.map(r=>r.prospect_id));
 const map=new Map(leads.data.map(p=>[p.id,p]));
 return items.map(({id,prospect_id,recipient,state,attempt_at})=>{
  const p=map.get(prospect_id);
  const eligible=!!p&&p.mail?.trim().toLowerCase()===recipient&&validEmail.test(recipient)&&["Rappels","NRP","Demande de facture"].includes(p.stage);
  const previous=history.data.some(i=>i.id!==id&&i.prospect_id===prospect_id)||prior.has(prospect_id);
  return {id,prospect_id,recipient,state,eligible,previous,attempt_at,version:p?.updated_at||"",
   fields:mailVariables(eligible&&p?prospectTarget(p):{},profile.full_name)};
 });
}
export type Recipient=Awaited<ReturnType<typeof terrainRecipients>>[number];
