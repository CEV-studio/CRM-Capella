import { requireProfile } from "@/lib/auth";
import { canUseHarvey } from "@/lib/permissions";
import { documents } from "@/lib/harvey/index";
import { harveyPreview } from "@/lib/harvey/preview";
import { guard } from "@/lib/harvey/filters.mjs";
import { answer, message } from "@/lib/harvey/answer";
import { withGeneralAnswer } from "@/lib/harvey/general";
import { askHermes } from "@/lib/harvey/relay";
import { parseQuestion, type Reply } from "@/lib/harvey/types";

const respond = (reply: Reply, status = 200) =>
  Response.json(reply, { status, headers: { "Cache-Control": "private, no-store" } });

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!harveyPreview()) return respond(message("Essai Harvey indisponible."), 403);
  const profile = await requireProfile();
  const denied = respond(message("Accès refusé à Harvey ou à cette fiche."), 403);
  if (!canUseHarvey(profile)) return denied;
  const invalid = respond(message("Demande invalide. Vérifiez votre message."), 400);
  if (request.headers.get("sec-fetch-site") === "cross-site" ||
      request.headers.get("content-type")?.split(";")[0] !== "application/json" ||
      Number(request.headers.get("content-length")) > 36000) return invalid;
  const input = parseQuestion(await request.json().catch(() => null));
  if (!input) return invalid;
  const blocked = guard(input.question);
  if (blocked) return respond(message(blocked));
  if (input.record) return respond(message("Cet essai exclut les données CRM. Décochez « Utiliser la fiche en cours » pour continuer."), 403);
  input.history = input.history.filter(turn => !guard(turn.text));
  try {
    const local = answer(await documents(), input);
    return respond(await withGeneralAnswer(input, local, askHermes));
  } catch {
    return respond(message("Harvey est momentanément indisponible. Réessayez plus tard."), 503);
  }
}
