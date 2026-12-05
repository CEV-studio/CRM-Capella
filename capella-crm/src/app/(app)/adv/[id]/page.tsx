import { AdvRecord } from "@/components/adv-record";

export const dynamic = "force-dynamic";

/**
 * Fiche affaire dans le contexte ADV : même contenu que la vue ADV de
 * /conversion/[id], servie sous /adv pour conserver la sidebar ADV.
 */
export default async function AdvAffairePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AdvRecord id={id} scope="affaire" />;
}
