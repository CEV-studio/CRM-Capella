import { after } from "next/server";
import { sample } from "@/lib/health";
import { requireProfile } from "@/lib/auth";
import { hasHarveyAccess } from "@/lib/harvey/access";
import { documents } from "@/lib/harvey/index";
import { guard } from "@/lib/harvey/filters.mjs";
import { message } from "@/lib/harvey/answer";
import { canRemember, groundedAnswer } from "@/lib/harvey/grounded";
import { askHermes } from "@/lib/harvey/relay";
import { parseQuestion, type Reply } from "@/lib/harvey/types";

const respond = (reply: Reply, status = 200, remember = false) =>
  // Garder le tableau vide pour les onglets ouverts avant la mise à jour.
  Response.json({ text: reply.text, draft: reply.draft, remember, sources: [] }, { status, headers: { "Cache-Control": "private, no-store" } });

export const maxDuration = 180;

export async function POST(request: Request) {
  const start = performance.now();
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
  try {
    const until = Date.now() + 165_000;
    const authorized = performance.now();
    const library = await documents();
    const loaded = performance.now();
    const timings:string[] = [];
    let relayMs=0;
    let instant=false;
    const reply = await groundedAnswer(library,input,async packet => {
      if (request.signal.aborted || Date.now()+43_000 > until) return null;
      const sent = performance.now();
      const result = await askHermes(packet);
      const elapsed=performance.now()-sent;
      relayMs+=elapsed;
      timings.push("relay"+(timings.length+1)+";dur="+Math.round(elapsed));
      return result;
    },profile.id,()=>{instant=true;});
    const totalMs=performance.now()-start;
    // Aggregate timings after the response. No prompt, user or passage is recorded.
    after(async()=>{
      await Promise.all([
        ...(instant?[sample("/harvey","harvey_definition",totalMs)]:[]),
        sample("/harvey","harvey_library",loaded-authorized),
        sample("/harvey","harvey_access",authorized-start),
        ...(timings.length?[sample("/harvey",timings.length===1?"harvey_once":"harvey_multiple",relayMs)]:[]),
      ]);
    });
    const response = respond(reply,200,canRemember(input.question));
    response.headers.set("Server-Timing",[
      "access;dur="+Math.round(authorized-start),
      "library;dur="+Math.round(loaded-authorized),
      ...timings,
    ].join(", "));
    return response;
  } catch {
    return respond(message("Harvey est momentanément indisponible. Réessayez plus tard."), 503);
  }
}
