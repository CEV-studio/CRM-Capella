"use server";
import {scheduleNotifications} from '@/lib/partners/notifications';
import { hasPermission } from '@/lib/permissions';


import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireManage, requireProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import type { ProspectInsert } from "@/lib/domain/database.types";
import { PROSPECT_STAGES } from "@/lib/domain/stages";

function messageLisible(brut: string): string {
  if (brut.includes("DFF trop éloigné")) {
    return "Renseigne d'abord la « Date fin contrat » sur la fiche avant de passer en « DFF trop éloigné ».";
  }
  return brut;
}

export async function modifierVuesRapides(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireManage();
  const choisies = new Set(formData.getAll("etapes").map(String));
  const admin = createAdminClient();
  for (const s of PROSPECT_STAGES) {
    const { error } = await admin.from("prospect_stages").update({ quick_filter: choisies.has(s.label) }).eq("label", s.label);
    if (error) return { ok: false, message: `Échec : ${error.message}` };
  }
  revalidatePath("/prospection");
  revalidatePath("/clients");
  return { ok: true, message: "Vues rapides mises à jour." };
}

export async function changerEtape(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const requester=await requireProfile();
  const id = String(formData.get("id") ?? "");
  const stage = String(formData.get("stage") ?? "");
  const koReason = String(formData.get("ko_reason") ?? "").trim();
  if (!id || !stage) return { ok: false, message: "Prospect introuvable." };
  if (stage === "KO" && !koReason) return { ok: false, message: "Explique pourquoi ce dossier est KO." };

  const supabase = await createClient();
  if (stage === "Demande de cotation") {
    const { data: affaireId, error } = await supabase.rpc("transfer_prospect_to_quote", { p_prospect_id: id });
    if (error) return { ok: false, message: messageLisible(error.message) };
    scheduleNotifications(requester,'quote');
    revalidatePath("/prospection");
    revalidatePath("/clients");
    revalidatePath("/conversion");
    revalidatePath("/adv");
    revalidatePath(`/prospection/${id}`);
    return { ok: true, message: "Dossier transmis à l’ADV.", affaireId };
  }

  if (["Rappels","NRP","Demande de facture"].includes(stage)) {
    const {data}=await supabase.from("prospects").select("next_action,next_action_date").eq("id",id).maybeSingle();
    if(!data?.next_action?.trim()||!data.next_action_date)return {ok:false,message:"Précisez la prochaine action et sa date sur la fiche avant de modifier ce statut."};
  }
  if(stage==="Demande ACD")return {ok:false,message:"Utilisez le formulaire de demande d’ACD pour préciser les compteurs et le signataire."};
  const patch: { stage: string; ko_reason?: string } = { stage };
  if (stage === "KO") patch.ko_reason = koReason;
  const { error } = await supabase.from("prospects").update(patch).eq("id", id);
  if (error) return { ok: false, message: messageLisible(error.message) };

  revalidatePath("/prospection");
  revalidatePath("/clients");
  revalidatePath("/conversion");
  revalidatePath("/adv");
  revalidatePath(`/prospection/${id}`);
  return { ok: true, message: stage === "Demande de cotation" ? "Client basculé dans Cotations." : stage === "KO" ? "Dossier passé en KO avec motif." : `Étape : ${stage}` };
}

export async function enregistrerProchaineAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireProfile();
  const id = String(formData.get("id") ?? "");
  const texte = String(formData.get("next_action") ?? "").trim();
  const date = String(formData.get("next_action_date") ?? "").trim();
  if(!texte||!date)return {ok:false,message:"Précisez la prochaine action et sa date."};
  const supabase = await createClient();
  const { error } = await supabase.from("prospects").update({ next_action: texte, next_action_date: date }).eq("id", id);
  if (error) return { ok: false, message: messageLisible(error.message) };
  revalidatePath("/prospection");
  revalidatePath("/clients");
  return { ok: true, message: "Enregistré." };
}

export async function enregistrerNotes(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireProfile();
  const id = String(formData.get("id") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  if (!id) return { ok: false, message: "Prospect introuvable." };
  const supabase = await createClient();
  const { error } = await supabase.from("prospects").update({ notes: notes || null }).eq("id", id);
  if (error) return { ok: false, message: messageLisible(error.message) };
  revalidatePath("/prospection");
  revalidatePath("/clients");
  revalidatePath(`/prospection/${id}`);
  return { ok: true, message: "Note enregistrée." };
}

const CHAMPS_FICHE = [
  "nom", "prenom", "mail", "tel_mobile", "tel_fixe",
  "raison_sociale", "siren", "naf", "code_postal", "segment",
  "pdl", "pce", "puissance", "option_tarifaire",
  "fournisseur_electricite", "fournisseur_gaz", "notes", "next_action", "ko_reason",
] as const;
const CHAMPS_DATE = ["date_fin_contrat", "next_action_date"] as const;
const CHAMPS_NOMBRE = ["nb_sites", "score"] as const;
const CHAMPS_DECIMAL = ["car_electricite", "car_gaz"] as const;

function lireFormulaire(formData: FormData): ProspectInsert {
  const patch: Record<string, unknown> = {};
  for (const champ of CHAMPS_FICHE) {
    if(!formData.has(champ))continue;
    const v = String(formData.get(champ) ?? "").trim();
    patch[champ] = v || null;
  }
  for (const champ of CHAMPS_DATE) {
    if(!formData.has(champ))continue;
    const v = String(formData.get(champ) ?? "").trim();
    patch[champ] = v || null;
  }
  for (const champ of CHAMPS_NOMBRE) {
    if(!formData.has(champ))continue;
    const v = String(formData.get(champ) ?? "").trim();
    patch[champ] = v ? Number(v) : null;
  }
  for (const champ of CHAMPS_DECIMAL) {
    if(!formData.has(champ))continue;
    const v = String(formData.get(champ) ?? "").replace(",", ".").trim();
    patch[champ] = v ? Number(v) : null;
  }
  const stage = String(formData.get("stage") ?? "").trim();
  if (stage) patch.stage = stage;
  const source = String(formData.get("source_id") ?? "").trim();
  patch.source_id = source || null;
  patch.sans_engagement = formData.get("sans_engagement") === "on";
  if (patch.sans_engagement) patch.date_fin_contrat = null;
  const champsPerso: Record<string, string> = {};
  for (const [nom, valeur] of formData.entries()) {
    if (!nom.startsWith("perso_")) continue;
    const v = String(valeur).trim();
    if (v) champsPerso[nom.slice("perso_".length)] = v;
  }
  patch.champs_perso = champsPerso;
  return patch as ProspectInsert;
}

export async function enregistrerFiche(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const requester=await requireProfile();
  const id = String(formData.get("id") ?? "");
  if (!id) return { ok: false, message: "Prospect introuvable." };
  const patch = lireFormulaire(formData);
  if (patch.stage === "KO" && !String(patch.ko_reason ?? "").trim()) return { ok: false, message: "Le motif du KO est obligatoire." };
  const supabase = await createClient();
  if(patch.stage&&["Rappels","NRP","Demande de facture"].includes(patch.stage)&&(!patch.next_action||!patch.next_action_date)){
    const {data}=await supabase.from("prospects").select("stage,next_action,next_action_date").eq("id",id).maybeSingle();
    if(data?.stage!==patch.stage||data.next_action!==patch.next_action||data.next_action_date!==patch.next_action_date)
      return {ok:false,message:"Précisez la prochaine action et sa date."};
  }
  if(patch.stage==="Demande ACD"){
    const {data}=await supabase.from("prospects").select("stage").eq("id",id).maybeSingle();
    if(data?.stage!==patch.stage)return {ok:false,message:"Utilisez le formulaire de demande d’ACD."};
  }
  const transferer = patch.stage === "Demande de cotation";
  if (transferer) delete patch.stage;
  const { error } = await supabase.from("prospects").update(patch).eq("id", id);
  if (error) return { ok: false, message: messageLisible(error.message) };

  let affaireId: string | undefined;
  if (transferer) {
    const { data, error: transferError } = await supabase.rpc("transfer_prospect_to_quote", { p_prospect_id: id });
    if (transferError) return { ok: false, message: messageLisible(transferError.message) };
    scheduleNotifications(requester,'quote');
    affaireId = data;
  }

  revalidatePath("/prospection");
  revalidatePath("/clients");
  revalidatePath("/conversion");
  revalidatePath("/adv");
  revalidatePath(`/prospection/${id}`);
  return { ok: true, message: transferer ? "Dossier transmis à l’ADV." : "Fiche enregistrée.", affaireId };
}

export async function creerProspect(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const profil = await requireProfile();
  const patch = lireFormulaire(formData);
  if (!patch.raison_sociale && !patch.nom && !patch.prenom) return { ok: false, message: "Renseigne au moins une raison sociale ou un nom." };
  if (patch.stage === "KO" && !String(patch.ko_reason ?? "").trim()) return { ok: false, message: "Le motif du KO est obligatoire." };
  const supabase = await createClient();
  const proprietaire = hasPermission(profil,'administration') ? String(formData.get("assigned_to") ?? "").trim() || null : profil.id;
  if(["Rappels","NRP","Demande de facture"].includes(patch.stage||"Rappels")&&(!patch.next_action||!patch.next_action_date))
    return {ok:false,message:"Précisez la prochaine action et sa date."};
  if(["Demande ACD","Demande de cotation","RDV comparatif","RIB"].includes(patch.stage||""))
    return {ok:false,message:"Créez la fiche, puis complétez la demande d’ACD pour entrer dans le pipeline."};
  const { data, error } = await supabase.from("prospects").insert({ ...patch, assigned_to: proprietaire, created_by: profil.id }).select("id").single();
  if (error) return { ok: false, message: messageLisible(error.message) };
  revalidatePath("/prospection");
  revalidatePath("/clients");
  redirect(`/prospection/${data.id}`);
}
