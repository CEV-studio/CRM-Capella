import "server-only";
import { createClient } from "@/lib/supabase/server";
import type { EmailMessage } from "@/lib/domain/database.types";

export type Targets = { prospect_id:string|null; affaire_id:string|null };
export type MailTarget = Targets & {
  mail:string|null; name:string; prenom?:string|null; nom?:string|null; ref?:string|null;
  siren?:string|null; pdl?:string|null; pce?:string|null; fournisseur?:string|null; expiry?:string|null;
  message?:Pick<EmailMessage,"id"|"email_account_id"|"gmail_thread_id"|"header_message_id">;
};

export function targetIds(key:string|null):Targets {
  if(!key)return {prospect_id:null,affaire_id:null};
  return key.startsWith("affaire-") ? {affaire_id:key.slice(8),prospect_id:null} : {prospect_id:key,affaire_id:null};
}

// Chaque lecture passe par la session du commercial et les politiques du dossier.
export async function resolveMailTarget(key:string):Promise<MailTarget|null> {
  const db=await createClient();
  if(!/^(?:message-|affaire-)?[a-f0-9-]{36}$/i.test(key))return null;
  if(key.startsWith("message-")){
    const {data:m}=await db.from("email_messages")
      .select("id,email_account_id,prospect_id,affaire_id,direction,from_email,to_emails,gmail_thread_id,header_message_id")
      .eq("id",key.slice(8)).maybeSingle();
    if(!m)return null;
    const mail=m.direction==="incoming"?m.from_email:m.to_emails?.[0]||null;
    return {prospect_id:m.prospect_id,affaire_id:m.affaire_id,mail,name:mail||"Message",message:m};
  }
  if(key.startsWith("affaire-")){
    const {data:a}=await db.from("affaires").select("id,prospect_id,mail,prenom,nom,ref,siren,raison_sociale,fournisseur,pdl_elec,pce_gaz,date_echeance")
      .eq("id",key.slice(8)).is("deleted_at",null).maybeSingle();
    if(!a)return null;
    const source=a.prospect_id?await resolveMailTarget(a.prospect_id):null;
    return {prospect_id:source?.prospect_id||null,affaire_id:source?null:a.id,
      mail:a.mail?.trim()||source?.mail||null,name:a.raison_sociale,prenom:a.prenom,nom:a.nom,ref:a.ref,siren:a.siren,
      fournisseur:a.fournisseur,pdl:a.pdl_elec,pce:a.pce_gaz,expiry:a.date_echeance};
  }
  const {data:p}=await db.from("prospects")
    .select("id,mail,fournisseur_electricite,fournisseur_gaz,prenom,nom,raison_sociale,ref,siren,pdl,pce,date_fin_contrat")
    .eq("id",key).is("deleted_at",null).maybeSingle();
  if(!p)return null;
  return {prospect_id:p.id,affaire_id:null,mail:p.mail,name:p.raison_sociale||p.mail||"Contact",
    prenom:p.prenom,nom:p.nom,ref:p.ref,siren:p.siren,fournisseur:p.fournisseur_electricite||p.fournisseur_gaz,
    pdl:p.pdl,pce:p.pce,expiry:p.date_fin_contrat};
}
