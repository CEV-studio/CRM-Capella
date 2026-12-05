/**
 * Wrapper ADV du portefeuille apporteurs : re-rend le composant serveur de
 * /partenaires/portefeuille sous /adv, pour conserver la sidebar ADV.
 * `base="/adv/apporteurs"` garde les liens internes dans l'application ADV.
 */
import { PartnerPortefeuillePage } from "@/app/(app)/partenaires/portefeuille/page";
import type { PartnerSearch } from "@/components/partner-list";
import { partnerContext } from "@/lib/partners/server";

export default async function Page({ searchParams }: { searchParams: Promise<PartnerSearch> }) {
  // C7 : garde hasAnyPermission(administration, adv, apporteur) visible dans le diff.
  await partnerContext();
  return <PartnerPortefeuillePage searchParams={searchParams} base="/adv/apporteurs" />;
}

export const dynamic = "force-dynamic";
