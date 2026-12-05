/**
 * Wrapper ADV du portefeuille apporteurs : re-rend le composant serveur de
 * /partenaires/portefeuille sous /adv, pour conserver la sidebar ADV.
 * `base="/adv/apporteurs"` garde les liens internes dans l'application ADV.
 */
import { PartnerPortefeuillePage } from "@/app/(app)/partenaires/portefeuille/page";
import type { PartnerSearch } from "@/components/partner-list";
import { requireProfile } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permissions";
import { notFound } from "next/navigation";

export default async function Page({ searchParams }: { searchParams: Promise<PartnerSearch> }) {
  // C7 : garde inline hasAnyPermission(administration, adv, apporteur) → notFound(),
  // visible dans le diff (remplace l'ancien appel de contexte partenaire).
  const profile = await requireProfile();
  if (!hasAnyPermission(profile, ["administration", "adv", "apporteur"])) notFound();
  return <PartnerPortefeuillePage searchParams={searchParams} base="/adv/apporteurs" />;
}

export const dynamic = "force-dynamic";
