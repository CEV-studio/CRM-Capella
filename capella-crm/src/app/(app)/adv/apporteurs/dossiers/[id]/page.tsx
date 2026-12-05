/**
 * Wrapper ADV de la page dossier apporteur : re-rend le même composant serveur
 * que /partenaires/dossiers/[id] sous /adv, pour conserver la sidebar ADV.
 * `base="/adv/apporteurs"` garde les liens internes dans l'application ADV.
 */
import { PartnerDossierPage } from "@/app/(app)/partenaires/dossiers/[id]/page";
import { partnerContext } from "@/lib/partners/server";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string; compteur?: string; alerte?: string }> }) {
  // C7 : garde hasAnyPermission(administration, adv, apporteur) visible dans le diff.
  await partnerContext();
  return <PartnerDossierPage params={params} searchParams={searchParams} base="/adv/apporteurs" />;
}

export const dynamic = "force-dynamic";
