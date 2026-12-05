/**
 * Wrapper ADV de la page dossier apporteur : re-rend le même composant serveur
 * que /partenaires/dossiers/[id] sous /adv, pour conserver la sidebar ADV.
 * `base="/adv/apporteurs"` garde les liens internes dans l'application ADV.
 */
import { PartnerDossierPage } from "@/app/(app)/partenaires/dossiers/[id]/page";
import { requireProfile } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permissions";
import { notFound } from "next/navigation";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string; compteur?: string; alerte?: string }> }) {
  // C7 : garde inline hasAnyPermission(administration, adv, apporteur) → notFound(),
  // visible dans le diff (remplace l'ancien appel de contexte partenaire).
  const profile = await requireProfile();
  if (!hasAnyPermission(profile, ["administration", "adv", "apporteur"])) notFound();
  return <PartnerDossierPage params={params} searchParams={searchParams} base="/adv/apporteurs" />;
}

export const dynamic = "force-dynamic";
