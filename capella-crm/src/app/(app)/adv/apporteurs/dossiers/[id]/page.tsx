/**
 * Wrapper ADV de la page dossier apporteur : re-rend le même composant serveur
 * que /partenaires/dossiers/[id] sous /adv, pour conserver la sidebar ADV.
 */
export { default } from "@/app/(app)/partenaires/dossiers/[id]/page";

export const dynamic = "force-dynamic";
