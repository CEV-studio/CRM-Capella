"use server";
import {scheduleNotifications} from '@/lib/partners/notifications';
import { hasPermission } from '@/lib/permissions';


import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { ActionResult } from "@/lib/action-result";
import type { AffaireInsert } from "@/lib/domain/database.types";

export async function changerEtapeAffaire(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const profil = await requireProfile();
  const id = String(formData.get("id") ?? "");
  const stage = String(formData.get("stage") ?? "");
  const koReason = String(formData.get("ko_reason") ?? "").trim();
  if (!id || !stage) return { ok: false, message: "Affaire introuvable." };
  if (stage === "KO" && !koReason) return { ok: false, message: "Explique pourquoi le dossier est KO." };

  const supabase = await createClient();
  const { data: actuelle } = await supabase.from("affaires").select("stage").eq("id", id).maybeSingle();

  if (!hasPermission(profil,'administration')) {
    if (stage === "Signé") return { ok: false, message: "La validation finale est réservée à l’ADV." };
    if (actuelle?.stage === "Signé") return { ok: false, message: "Ce dossier a déjà été validé par l’ADV." };
  }

  const patch: { stage: string; ko_reason?: string } = { stage };
  if (stage === "KO") patch.ko_reason = koReason;
  const { error } = await supabase.from("affaires").update(patch).eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/conversion");
  revalidatePath("/adv");
  return { ok: true, message: stage === "KO" ? "Dossier passé en KO avec motif." : `Étape : ${stage}` };
}

const CHAMPS_TEXTE = [
  "raison_sociale", "adresse_conso", "siren", "nom", "prenom", "mail",
  "telephone", "fournisseur", "contrat", "pdl_elec", "pce_gaz", "notes", "ko_reason",
] as const;
const CHAMPS_DATE = ["date_debut", "date_echeance", "date_entree", "date_signature", "date_relance"] as const;

function lireFormulaire(formData: FormData) {
  const patch: Record<string, unknown> = {};
  for (const champ of CHAMPS_TEXTE) {
    const v = String(formData.get(champ) ?? "").trim();
    patch[champ] = v || null;
  }
  for (const champ of CHAMPS_DATE) {
    const v = String(formData.get(champ) ?? "").trim();
    patch[champ] = v || null;
  }

  const typeEnergie = String(formData.get("type_energie") ?? "").trim();
  patch.type_energie = typeEnergie || null;
  const stage = String(formData.get("stage") ?? "").trim();
  if (stage) patch.stage = stage;
  const apporteur = String(formData.get("apporteur_id") ?? "").trim();
  patch.apporteur_id = apporteur || null;
  patch.sans_engagement = formData.get("sans_engagement") === "on";
  if (patch.sans_engagement) patch.date_echeance = null;
  const car = String(formData.get("car_mwh") ?? "").replace(",", ".").trim();
  patch.car_mwh = car ? Number(car) : null;

  if (formData.has("commission")) {
    const commission = String(formData.get("commission") ?? "").replace(",", ".").trim();
    patch.commission = commission ? Number(commission) : 0;
  }
  return patch;
}

function verifierMontants(patch: Record<string, unknown>): string | null {
  if (patch.car_mwh != null && !Number.isFinite(patch.car_mwh as number)) return "La CAR doit être un nombre (en MWh).";
  if (patch.commission != null && !Number.isFinite(patch.commission as number)) return "La commission doit être un montant en euros.";
  return null;
}

export async function enregistrerAffaire(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const profil = await requireProfile();
  const id = String(formData.get("id") ?? "");
  if (!id) return { ok: false, message: "Affaire introuvable." };

  const patch = lireFormulaire(formData);
  if (!hasPermission(profil,'administration')) {
    delete patch.commission;
    delete patch.date_signature;
    if (patch.stage === "Signé") delete patch.stage;
  }

  const souci = verifierMontants(patch);
  if (souci) return { ok: false, message: souci };
  if (!patch.raison_sociale) return { ok: false, message: "La raison sociale est obligatoire." };
  if (patch.stage === "KO" && !String(patch.ko_reason ?? "").trim()) return { ok: false, message: "Le motif du KO est obligatoire." };

  const supabase = await createClient();
  if (!hasPermission(profil,'administration')) {
    const { data: actuelle } = await supabase.from("affaires").select("stage").eq("id", id).maybeSingle();
    if (actuelle?.stage === "Signé") delete patch.stage;
  }

  const { error } = await supabase.from("affaires").update(patch as AffaireInsert).eq("id", id);
  if (error) return { ok: false, message: error.message };

  revalidatePath("/conversion");
  revalidatePath(`/conversion/${id}`);
  revalidatePath('/prospection/terrain');
  revalidatePath('/suivi-acd');
  revalidatePath("/adv");
  return { ok: true, message: "Affaire enregistrée." };
}

export async function creerAffaire(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const profil = await requireProfile();
  const patch = lireFormulaire(formData);
  if (!hasPermission(profil,'administration')) {
    delete patch.commission;
    delete patch.date_signature;
    if (patch.stage === "Signé") patch.stage = "Demande de cotation";
  }
  const souci = verifierMontants(patch);
  if (souci) return { ok: false, message: souci };
  if (!patch.raison_sociale) return { ok: false, message: "La raison sociale est obligatoire." };
  if (patch.stage === "KO" && !String(patch.ko_reason ?? "").trim()) return { ok: false, message: "Le motif du KO est obligatoire." };

  const commercial = hasPermission(profil,'administration') ? String(formData.get("commercial_id") ?? "").trim() || profil.id : profil.id;
  const prospectId = String(formData.get("prospect_id") ?? "").trim() || null;
  const sourceId = String(formData.get("source_id") ?? "").trim() || null;
  const supabase = await createClient();
  const { data, error } = await supabase.from("affaires").insert({
    ...(patch as AffaireInsert), commercial_id: commercial, prospect_id: prospectId, source_id: sourceId, created_by: profil.id,
  }).select("id").single();
  if (error) return { ok: false, message: error.message };

  revalidatePath("/conversion");
  revalidatePath("/prospection");
  redirect(`/conversion/${data.id}`);
}

export async function convertirProspect(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const requester=await requireProfile();
  const prospectId = String(formData.get("prospect_id") ?? "").trim();
  if (!prospectId) return { ok: false, message: "Prospect introuvable." };
  const supabase = await createClient();
  const { data: affaireId, error } = await supabase.rpc("transfer_prospect_to_quote", { p_prospect_id: prospectId });
  if (error) return { ok: false, message: error.message };

  scheduleNotifications(requester,'quote');
  revalidatePath("/conversion");
  revalidatePath("/prospection");
  revalidatePath("/clients");
  revalidatePath("/adv");
  revalidatePath('/suivi-acd');
  revalidatePath('/prospection/terrain');
  if(formData.get('espace')==='terrain'){
    const origin=formData.get('retour')==='opportunites'?'opportunites':'cotations';
    redirect('/prospection/terrain?vue=affaire&retour='+origin+'&id='+affaireId);
  }
  redirect(`/conversion/${affaireId}`);
}
