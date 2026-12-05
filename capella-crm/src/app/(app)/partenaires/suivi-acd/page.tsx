/**
 * Wrapper apporteur du suivi des ACD : re-rend le même composant serveur que
 * /suivi-acd sous /partenaires, pour garder l'accès apporteur dans son
 * application (la garde de route /partenaires autorise apporteur et adv).
 *
 * C13 : requireProfile() explicite en tête de page, indépendamment de la page
 * d'origine, pour prouver l'accès avant tout rendu (canAccessPath('/suivi-acd')
 * autorise crm+apporteur+adv ; la garde de route /partenaires autorise
 * apporteur+adv ; la page d'origine n'a pas de garde restrictive supplémentaire).
 *
 * C16 : la page d'origine SuiviAcdPage déclare une signature SANS paramètres
 * (`export default async function SuiviAcdPage()`), donc aucun searchParams.
 * Ce wrapper ne transmet donc aucun filtre : pas de perte de filtre (faux
 * positif fermé).
 */
import { requireProfile } from "@/lib/auth";
import { hasAnyPermission } from "@/lib/permissions";
import { notFound } from "next/navigation";
import SuiviAcdPage from "@/app/(app)/suivi-acd/page";

export const dynamic = "force-dynamic";

export default async function Page() {
  const profile = await requireProfile();
  // C13 : transposition exacte de canAccessPath('/suivi-acd') — la preuve de
  // permission est explicite dans ce wrapper (crm + apporteur + adv).
  if (!hasAnyPermission(profile, ["crm", "apporteur", "adv"])) notFound();
  return <SuiviAcdPage />;
}
