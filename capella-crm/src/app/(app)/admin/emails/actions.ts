"use server";

import { redirect } from "next/navigation";
import { personalize,sampleFields } from "@/lib/mail-merge";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

function texte(formData: FormData, name: string): string {
  return String(formData.get(name) ?? "").trim();
}

async function saveTemplate(data:FormData,edit:boolean) {
 const profile=await requireAdmin();
 const fields={name:texte(data,"name"),subject:texte(data,"subject"),body:texte(data,"body"),
   is_active:data.get("is_active")==="on",sort_order:Number(data.get("sort_order")||0)};
 const id=texte(data,"id");
 if((edit&&!id)||!fields.name||fields.name.length>120||fields.subject.length>500||fields.body.length>20000||
   !Number.isInteger(fields.sort_order)||personalize(fields,sampleFields).invalid)redirect("/admin/emails?modele=invalide");
 const db=await createClient();
 const result=edit?await db.from("email_templates").update(fields).eq("id",id).select("id").single():
   await db.from("email_templates").insert({...fields,created_by:profile.id}).select("id").single();
 revalidatePath("/admin/emails");
 revalidatePath("/prospection/terrain");
 revalidatePath("/popup/email/[id]","page");
 redirect("/admin/emails?modele="+(result.error?"erreur":"ok"));
}
export async function creerTemplate(formData:FormData){await saveTemplate(formData,false);}
export async function modifierTemplate(formData:FormData){await saveTemplate(formData,true);}

export async function supprimerTemplate(formData: FormData) {
 await requireAdmin();
 const db=await createClient();
 const result=await db.from("email_templates").delete().eq("id",texte(formData,"id")).select("id").single();
 revalidatePath("/admin/emails");
 revalidatePath("/prospection/terrain");
 revalidatePath("/popup/email/[id]","page");
 redirect("/admin/emails?modele="+(result.error?"erreur":"supprime"));
}

export async function enregistrerSignature(formData: FormData) {
  const admin = await requireAdmin();
  const profileIdRaw = texte(formData, "profile_id");
  const profileId = profileIdRaw && profileIdRaw !== "default" ? profileIdRaw : null;
  const html = String(formData.get("html") ?? "").trim();
  const name = texte(formData, "name") || (profileId ? "Signature commerciale" : "Signature par défaut");
  const supabase = await createClient();

  let query = supabase.from("email_signatures").select("id").limit(1);
  query = profileId ? query.eq("profile_id", profileId) : query.is("profile_id", null);
  const { data: existing } = await query.maybeSingle();

  if (existing?.id) {
    await supabase.from("email_signatures").update({
      name,
      html,
      is_active: true,
    }).eq("id", existing.id);
  } else {
    await supabase.from("email_signatures").insert({
      profile_id: profileId,
      name,
      html,
      is_active: true,
      created_by: admin.id,
    });
  }

  revalidatePath("/admin/emails");
}

export async function supprimerSignature(formData: FormData) {
  await requireAdmin();
  const id = texte(formData, "id");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("email_signatures").delete().eq("id", id);
  revalidatePath("/admin/emails");
}
