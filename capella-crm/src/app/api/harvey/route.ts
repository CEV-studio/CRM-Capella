import { requireProfile } from "@/lib/auth";
import { canAccessPath, canUseHarvey } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { affaireStage, prospectStage, TYPES_ENERGIE } from "@/lib/domain/stages";
import { guard } from "@/lib/harvey/filters.mjs";
import { answer, configuration, message } from "@/lib/harvey/answer";
import { parseQuestion, type RecordRef, type Reply } from "@/lib/harvey/types";

const respond = (reply: Reply, status = 200) =>
  Response.json(reply, { status, headers: { "Cache-Control": "private, no-store" } });

async function readContext(ref: RecordRef) {
  const client = await createClient();
  // RLS de l'utilisateur sur la ligne exacte, comme dans les deux pages détail.
  if (ref.kind === "prospect") {
    const { data, error } = await client.from("prospects")
      .select("stage,segment,puissance,sans_engagement")
      .eq("id", ref.id).is("deleted_at", null).maybeSingle();
    if (error || !data) return null;
    return {
      stage: prospectStage(data.stage)?.label,
      segment: data.segment?.match(/^(?:C[1-5]|T[1-4]|TPE|PME|ETI|BT|HTA)$/i)?.[0],
      puissance: data.puissance?.match(/^\d{1,4}(?:[.,]\d{1,2})?\s*(?:kVA|kW)?$/i)?.[0],
      sans_engagement: data.sans_engagement,
    };
  }
  const { data, error } = await client.from("affaires")
    .select("stage,type_energie,sans_engagement")
    .eq("id", ref.id).is("deleted_at", null).maybeSingle();
  if (error || !data) return null;
  return {
    stage: affaireStage(data.stage)?.label,
    type_energie: TYPES_ENERGIE.find(value => value === data.type_energie),
    sans_engagement: data.sans_engagement,
  };
}

export async function POST(request: Request) {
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
  const config = configuration();
  if (!config) return respond(message("Le fournisseur IA de Harvey n’est pas encore activé."));
  input.history = input.history.filter(turn => !guard(turn.text));
  try {
    let context = null;
    if (input.record) {
      const prefix = input.record.kind === "prospect" ? "/prospection/" : "/conversion/";
      if (!canAccessPath(profile, prefix + input.record.id)) return denied;
      context = await readContext(input.record);
      if (!context) return denied;
    }
    return respond(await answer(config, input, context));
  } catch {
    return respond(message("Harvey est momentanément indisponible. Réessayez plus tard."), 503);
  }
}
