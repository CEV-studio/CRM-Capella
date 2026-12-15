import { guard } from "@/lib/harvey/filters.mjs";
import { parseQuestion } from "@/lib/harvey/types";

// Serveur local isolé. Aucun import de la route CRM, des clés ou de l’index.
export async function POST(request: Request) {
  const input = parseQuestion(await request.json().catch(() => null));
  if (!input || input.record) return Response.json({ text: "Demande invalide.", sources: [] }, { status: 400 });
  const text = guard(input.question) || "Le fournisseur IA de Harvey n’est pas encore activé.";
  return Response.json({ text, sources: [] }, { headers: { "Cache-Control": "no-store" } });
}
