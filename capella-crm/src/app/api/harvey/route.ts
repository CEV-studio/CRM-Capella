import { requireProfile } from "@/lib/auth";
import { canAccessPath, canUseHarvey } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { guard } from "@/lib/harvey/filters.mjs";
import { answer, configuration, message } from "@/lib/harvey/answer";
import { parseQuestion, type RecordRef, type Reply } from "@/lib/harvey/types";

const respond = (reply: Reply, status = 200) =>
  Response.json(reply, { status, headers: { "Cache-Control": "private, no-store" } });

async function canReadRecord(ref: RecordRef) {
  const client = await createClient();
  // Maintenir la vérification RLS sans charger le contenu du dossier pendant l’essai.
  const { data, error } = await client.from(ref.kind === "prospect" ? "prospects" : "affaires")
    .select("id")
    .eq("id", ref.id).is("deleted_at", null).maybeSingle();
  return !error && data?.id === ref.id;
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
    if (input.record) {
      const prefix = input.record.kind === "prospect" ? "/prospection/" : "/conversion/";
      if (!canAccessPath(profile, prefix + input.record.id) || !await canReadRecord(input.record)) return denied;
      return respond(message("Cet essai exclut les données CRM. Décochez « Utiliser la fiche en cours » pour continuer."));
    }
    return respond(await answer(config, input));
  } catch {
    return respond(message("Harvey est momentanément indisponible. Réessayez plus tard."), 503);
  }
}
