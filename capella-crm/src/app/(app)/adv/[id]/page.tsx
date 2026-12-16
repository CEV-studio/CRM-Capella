import { AdvRecord } from "@/components/adv-record";

export const dynamic = "force-dynamic";

/**
 * Fiche affaire dans le contexte ADV : même contenu que la vue ADV de
 * /conversion/[id], servie sous /adv pour conserver la sidebar ADV.
 */
export default async function AdvAffairePage({ params,searchParams }: { params: Promise<{ id: string }>;searchParams:Promise<{vue?:string}> }) {
  const { id } = await params;
  return <AdvRecord id={id} scope={(await searchParams).vue==='contact'?'prospect':'affaire'} />;
}
