"use server";

import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";

export async function saveIdentity(kind:"prospect"|"affaire", id:string, revision:string, input:FormData) {
  const author = await requireProfile();
  if (author.must_change_password || !hasAnyPermission(author,["crm","terrain","administration"]) ||
      !["prospect","affaire"].includes(kind) || !id || !revision) return "Accès refusé.";
  const read = (key:string) => String(input.get(key) ?? "").trim() || null;
  const raison_sociale=read("raison_sociale"), prenom=read("prenom"), nom=read("nom"), mail=read("mail");
  const phone=read("phone"), fixed=read("fixed"), ville=read("ville"), code=read("code_postal"), address=read("address");
  if (!raison_sociale && (kind==="affaire" || input.get("companyPresent")==="1")) return "Indiquez le nom de l’entreprise.";
  if (!raison_sociale && !prenom && !nom && !mail && !phone && !fixed) return "Renseignez au moins une entreprise ou un contact.";
  if (mail && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(mail)) return "Vérifiez l’adresse e-mail.";
  for (const [k,max] of Object.entries({raison_sociale:200,prenom:120,nom:120,phone:50,fixed:50,mail:254,ville:120,code_postal:15,address:350})) {
    const field=read(k);
    if (!input.has(k) && (kind==="prospect" || !["fixed","ville","code_postal"].includes(k))) return "Formulaire incomplet.";
    if (field && (field.length>max || /[\r\n]/.test(field))) return "Vérifiez les coordonnées saisies.";
  }
  const db=await createClient();
  const common={prenom,nom,mail};
  // Une seule mise à jour sous RLS. L'étape, l'attribution et les pièces restent inchangées.
  const result=kind==="affaire"
    ? await db.from("affaires").update({...common,raison_sociale:raison_sociale!,telephone:phone,adresse_conso:address})
      .eq("id",id).eq("updated_at",revision).is("deleted_at",null).select("id").maybeSingle()
    : await db.from("prospects").update({...common,raison_sociale,tel_mobile:phone,tel_fixe:fixed,
        adresse_entreprise:address,ville,code_postal:code,last_action_at:new Date().toISOString()})
      .eq("id",id).eq("updated_at",revision).is("deleted_at",null).select("id").maybeSingle();
  if(result.error) return "Enregistrement impossible. Vérifiez les informations et vos droits.";
  if(!result.data) return "La fiche a changé ou vous n’y avez plus accès. Actualisez-la avant de réessayer.";
  for(const path of ["/prospection","/prospection/terrain","/mes-clients","/conversion","/journee","/suivi-acd","/email",
      (kind==="affaire"?"/conversion/":"/prospection/")+id]) revalidatePath(path);
  return null;
}
