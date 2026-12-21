import { requireProfile } from "@/lib/auth";
import { hasHarveyAccess } from "@/lib/harvey/access";
import { documents } from "@/lib/harvey/index";
import { guard } from "@/lib/harvey/filters.mjs";
import { message } from "@/lib/harvey/answer";
import { groundedAnswer } from "@/lib/harvey/grounded";
import { askHermes } from "@/lib/harvey/relay";
import { parseQuestion, type Reply } from "@/lib/harvey/types";

const respond = (reply: Reply, status = 200) =>
  // Garder le tableau vide pour les onglets ouverts avant la mise à jour.
  Response.json({ text: reply.text, draft: reply.draft, sources: [] }, { status, headers: { "Cache-Control": "private, no-store" } });

export const maxDuration = 180;

export async function POST(request: Request) {
  const profile = await requireProfile();
  const denied = respond(message("Accès refusé à Harvey ou à cette fiche."), 403);
  if (!await hasHarveyAccess(profile)) return denied;
  const invalid = respond(message("Demande invalide. Vérifiez votre message."), 400);
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      Number(request.headers.get("content-length")) > 36000) return invalid;
  const body = await request.json().catch(() => null);
  if (body?.prepare === true && Object.keys(body).length === 1) {
    // Aucune donnée documentaire ni requête au modèle pendant la préparation.
    const ready = await documents().then(() => true, () => false);
    return new Response(null, { status: ready ? 204 : 503, headers: { "Cache-Control":"private, no-store" } });
  }
  const input = parseQuestion(body);
  if (!input) return invalid;
  const blocked = guard(input.question);
  if (blocked) return respond(message(blocked));
  if (input.record) return respond(message("Harvey ne peut consulter aucune fiche client. Pose ta question sans donnée personnelle."), 403);
  input.history = input.history.filter(turn => turn.role === "user" && !guard(turn.text)).slice(-1);
  try {
    const until = Date.now() + 165_000;
    return respond(await groundedAnswer(await documents(), input, packet =>
      request.signal.aborted || Date.now()+43_000 > until ? Promise.resolve(null) : askHermes(packet), profile.id));
  } catch {
    return respond(message("Harvey est momentanément indisponible. Réessayez plus tard."), 503);
  }
}
