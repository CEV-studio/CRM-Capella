/**
 * Wrapper ADV des demandes de cotation apporteurs : re-rend le composant serveur
 * de /partenaires/cotations sous /adv, pour conserver la sidebar ADV.
 * `base="/adv/apporteurs"` garde les liens internes dans l'application ADV.
 */
import { PartnerCotationsPage } from "@/app/(app)/partenaires/cotations/page";
import type { PartnerSearch } from "@/components/partner-list";

export default function Page({ searchParams }: { searchParams: Promise<PartnerSearch> }) {
  return <PartnerCotationsPage searchParams={searchParams} base="/adv/apporteurs" />;
}

export const dynamic = "force-dynamic";
