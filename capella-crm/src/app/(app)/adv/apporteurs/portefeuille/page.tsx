/**
 * Wrapper ADV du portefeuille apporteurs : re-rend le composant serveur de
 * /partenaires/portefeuille sous /adv, pour conserver la sidebar ADV.
 * `base="/adv/apporteurs"` garde les liens internes dans l'application ADV.
 */
import { PartnerPortefeuillePage } from "@/app/(app)/partenaires/portefeuille/page";
import type { PartnerSearch } from "@/components/partner-list";

export default function Page({ searchParams }: { searchParams: Promise<PartnerSearch> }) {
  return <PartnerPortefeuillePage searchParams={searchParams} base="/adv/apporteurs" />;
}

export const dynamic = "force-dynamic";
