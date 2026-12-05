/**
 * Wrapper apporteur du suivi des ACD : re-rend le même composant serveur que
 * /suivi-acd sous /partenaires, pour garder l'accès apporteur dans son
 * application (la garde de route /partenaires autorise apporteur et adv).
 */
export { default } from "@/app/(app)/suivi-acd/page";

export const dynamic = "force-dynamic";
