/**
 * Wrapper ADV de la page dossier apporteur : re-rend le même composant serveur
 * que /partenaires/dossiers/[id] sous /adv, pour conserver la sidebar ADV.
 * `base="/adv/apporteurs"` garde les liens internes dans l'application ADV.
 *
 * C7 : garde inline alignée sur la porte route canAccessPath('/adv'), qui exige
 * la permission `adv` (administration passe toujours) : transposition exacte
 * hasAnyPermission(profile, ['administration', 'adv']). `apporteur` est retiré
 * de cette garde : un apporteur sans `adv` n'atteint jamais /adv. La garde
 * partenaire (apporteur inclus) reste portée par le composant /partenaires.
 *
 * C18 : l'ancien appel partnerContext() (lib/partners/server.ts) ne faisait que
 * requireProfile() + garde hasAnyPermission(administration, adv, apporteur) +
 * createClient() — aucune initialisation n'est perdue en le remplaçant par la
 * garde inline ci-dessous (le db partenaire est créé dans le composant re-rendu).
 */
import { PartnerDossierPage } from "@/app/(app)/partenaires/dossiers/[id]/page";
import { requireProfile } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permissions";
import { notFound } from "next/navigation";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string; compteur?: string; alerte?: string }> }) {
  const profile = await requireProfile();
  // C7 : exacte transposition de canAccessPath match('/adv') → permission adv
  // (administration passe toujours) ; apporteur seul n'atteint pas /adv.
  if (!hasAnyPermission(profile, ["administration", "adv"])) notFound();
  return <PartnerDossierPage params={params} searchParams={searchParams} base="/adv/apporteurs" />;
}

export const dynamic = "force-dynamic";
