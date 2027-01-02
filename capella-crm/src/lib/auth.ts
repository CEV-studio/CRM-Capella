import { hasPermission, hasAnyPermission } from '@/lib/permissions';
import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/domain/database.types";

/**
 * Renvoie le profil de l'utilisateur connecté, ou redirige vers la connexion.
 * Un compte désactivé est traité comme non connecté.
 *
 * Enveloppé dans `cache()` de React : au sein d'une même requête (layout +
 * page + éventuels composants), la vérification d'identité et la lecture du
 * profil ne se font qu'UNE fois, puis sont réutilisées.
 */
export const requireProfile = cache(async function requireProfile(): Promise<Profile> {
  const [supabase, requestHeaders] = await Promise.all([createClient(), headers()]);
  const readProfile = (id: string) => supabase.from("profiles").select("*").eq("id", id).single();
  // L'indication du proxy sert uniquement à anticiper la lecture sous RLS.
  // Seul le sujet de la session vérifiée détermine le profil utilisé.
  const hint = requestHeaders.get("x-atlas-profile-hint");
  const [{ data: token }, early] = await Promise.all([
    supabase.auth.getClaims(),
    hint && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(hint) ? readProfile(hint) : null,
  ]);
  const userId = typeof token?.claims?.sub === "string" ? token.claims.sub : null;

  if (!userId) redirect("/connexion");

  const { data: profile } = early && hint === userId ? early : await readProfile(userId);
  if (!profile || profile.id !== userId || !profile.is_active) {
    await supabase.auth.signOut();
    redirect("/connexion?motif=compte-desactive");
  }

  return profile as Profile;
});

/** Vrai si ce profil a des droits d'administration (fondateur ou délégué). */
export function estAdmin(profile: Profile): boolean {
  return hasPermission(profile,'administration');
}

/** Autorisation de traitement, distincte des droits d’administration. */
export function peutTraiterAdv(profile: Profile): boolean {
  return profile.is_active && hasAnyPermission(profile,['administration','adv']);
}

export async function requireAccounting(): Promise<Profile> {
  const profile = await requireProfile();
  if (!hasAnyPermission(profile,['administration','comptabilite'])) redirect('/?motif=acces-refuse');
  return profile;
}

export async function requireAdv(): Promise<Profile> {
  const profile = await requireProfile();
  if (!peutTraiterAdv(profile)) redirect("/?motif=acces-refuse");
  return profile;
}

/** Vrai si ce profil peut gérer l'équipe (admin ou droit « gérer l'équipe »). */
export function peutGerer(profile: Profile): boolean {
  return hasAnyPermission(profile,['administration','crm_gestion']);
}

/** Vrai si ce profil voit les données de toute l'équipe. */
export function voitTout(profile: Profile): boolean {
  return hasPermission(profile,'administration') || (hasPermission(profile,'crm') && hasPermission(profile,'crm_lecture_globale'));
}

/** Vrai si ce profil peut supprimer des leads (même droit que la gestion). */
export function peutSupprimer(profile: Profile): boolean {
  return peutGerer(profile);
}

/**
 * Garde-fou pour les opérations strictement réservées au fondateur.
 * À appeler AVANT chaque usage du client d'administration.
 */
export async function requireAdmin(): Promise<Profile> {
  const profile = await requireProfile();
  if (!estAdmin(profile)) {
    redirect("/?motif=acces-refuse");
  }
  return profile;
}

/**
 * Garde-fou pour la gestion d'équipe : création de comptes, réservoir,
 * attribution, corbeille. Admin OU commercial avec « gérer l'équipe ».
 */
export async function requireManage(): Promise<Profile> {
  const profile = await requireProfile();
  if (!peutGerer(profile)) {
    redirect("/?motif=acces-refuse");
  }
  return profile;
}

/** Garde-fou pour l'export CSV : admin OU commercial avec « exporter ». */
export async function requireExport(): Promise<Profile> {
  const profile = await requireProfile();
  if (!estAdmin(profile) && !hasPermission(profile,'export')) {
    redirect("/?motif=acces-refuse");
  }
  return profile;
}
