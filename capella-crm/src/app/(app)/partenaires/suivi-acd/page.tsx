/**
 * Wrapper apporteur du suivi des ACD : re-rend le même composant serveur que
 * /suivi-acd sous /partenaires, pour garder l'accès apporteur dans son
 * application (la garde de route /partenaires autorise apporteur et adv).
 *
 * C13 : requireProfile() explicite en tête de page, indépendamment de la page
 * d'origine, pour prouver l'accès avant tout rendu (canAccessPath('/suivi-acd')
 * autorise crm+apporteur+adv ; la garde de route /partenaires autorise
 * apporteur+adv ; la page d'origine n'a pas de garde restrictive supplémentaire).
 */
import { requireProfile } from "@/lib/auth";
import SuiviAcdPage from "@/app/(app)/suivi-acd/page";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireProfile();
  return <SuiviAcdPage />;
}
