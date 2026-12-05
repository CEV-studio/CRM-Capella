/**
 * Wrapper ADV des demandes de cotation apporteurs : re-rend le composant serveur
 * de /partenaires/cotations sous /adv, pour conserver la sidebar ADV.
 * `base="/adv/apporteurs"` garde les liens internes dans l'application ADV.
 */
import { PartnerCotationsPage } from "@/app/(app)/partenaires/cotations/page";
import type { PartnerSearch } from "@/components/partner-list";
import { partnerContext } from "@/lib/partners/server";

export default async function Page({ searchParams }: { searchParams: Promise<PartnerSearch> }) {
  // C7 : garde hasAnyPermission(administration, adv, apporteur) visible dans le diff.
  await partnerContext();
  return <PartnerCotationsPage searchParams={searchParams} base="/adv/apporteurs" />;
}

export const dynamic = "force-dynamic";
