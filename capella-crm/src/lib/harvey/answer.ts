import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { belgium, belgiumMessage, fold, restricted } from "./filters.mjs";
import { hasGasRates, search, type Document } from "./search";
import { SYSTEM } from "./prompt";
import type { Question, Reply } from "./types";

export function message(text: string): Reply {
  return { text, sources: [] };
}

const questions = {
  segment: "Quel est le segment du client professionnel ?",
  puissance: "Quelle est la puissance souscrite en kVA ?",
  contrat: "Le contrat est-il à prix fixe ou indexé ?",
  periode: "À quelle date débute la période d’abonnement au gaz concernée ?",
  energie: "La demande concerne-t-elle le gaz, l’électricité ou les deux ?",
};

const refusal = message("Je peux uniquement vous aider sur l’énergie des professionnels en France, en lecture seule et sans engagement financier.");

function missing(draft: boolean) {
  return message(draft
    ? "Je n’ai trouvé aucune fiche du playbook correspondant à cette situation dans les documents indexés."
    : "Les documents indexés ne couvrent pas cette règle. Vérifiez auprès de la CRE ou, pour une question fiscale, dans le BOFiP.");
}

export function configuration() {
  const { HARVEY_APPROVED, HARVEY_PROVIDER, HARVEY_MODEL, HARVEY_API_KEY } = process.env;
  const endpoint = HARVEY_PROVIDER === "openai" ? "https://api.openai.com/v1/chat/completions"
    : HARVEY_PROVIDER === "mistral" ? "https://api.mistral.ai/v1/chat/completions" : null;
  if (HARVEY_APPROVED !== "true" || !endpoint || !HARVEY_API_KEY?.trim() || !HARVEY_MODEL?.trim()) return null;
  return { endpoint, model: HARVEY_MODEL, key: HARVEY_API_KEY };
}

async function loadDocuments(): Promise<Document[]> {
  const file = join(process.cwd(), ".harvey", "index.json");
  try {
    const data = await readFile(file, "utf8");
    return JSON.parse(data);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

function validatedDraft(draft: Reply["draft"], text: string) {
  if (!draft || typeof draft.subject !== "string" || typeof draft.body !== "string" ||
      !draft.subject.trim() || !draft.body.trim() || draft.subject.length > 180 ||
      draft.body.length > 3000 || /[\r\n]/.test(draft.subject) ||
      !/\bobjet\b/i.test(text) || !/\b(?:corps|bonjour|madame|monsieur)\b/i.test(text)) return;
  const content = draft.subject + "\n" + draft.body;
  const template = fold(text.slice(text.search(/\bobjet\b/i)));
  if (restricted(content) || belgium(content) ||
      /https?:|www\.|€|%|garanti|promet|engageons|sous \w+ (?:jour|heure)|sans frais|gratuit/i.test(content) ||
      (content.match(/\d+(?:[,.]\d+)?/g) ?? []).some(n => !template.includes(n))) return;
  // Les termes métier du brouillon doivent provenir du mail validé.
  const allowed = new Set<string>(template.match(/[a-z]{5,}/g) ?? []);
  const words: string[] = fold(content).match(/[a-z]{5,}/g) ?? [];
  if (words.some(w => !allowed.has(w))) return;
  return { subject: draft.subject, body: draft.body };
}

export function validateAnswer(raw: string, result: ReturnType<typeof search>): Reply {
  const data = JSON.parse(raw);
  if (data?.kind === "belgium") return message(belgiumMessage);
  if (data?.kind === "refuse") return refusal;
  if (data?.kind === "clarify" && typeof data.field === "string" && Object.hasOwn(questions, data.field)) {
    return message(questions[data.field as keyof typeof questions]);
  }
  const fallback = missing(result.draft);
  if (data?.kind !== "answer" || !Number.isInteger(data.index)) return fallback;
  const passage = result.passages[data.index];
  const extract = data.extract;
  if (!passage || typeof extract !== "string" || !extract.trim() || extract.length > 1200 ||
      !passage.text.includes(extract) || restricted(extract) || belgium(extract)) return fallback;

  const normalized = fold(extract);
  if (result.rules.trv && (!/2025/.test(normalized) || !/supprim|sans plafond|fin du plafond|plus (?:de |limite|conditionn)|levee du plafond/.test(normalized))) return fallback;
  if (result.rules.gas && !hasGasRates(extract)) return fallback;

  const draft = result.draft ? validatedDraft(data.draft, passage.text) : undefined;
  if (result.draft && (data.draft || /\bobjet\b/i.test(passage.text)) && !draft) return fallback;
  let text = extract;
  if (result.rules.gas) {
    const period = result.period;
    if (!period) return message(questions.periode);
    const rate = period === "before" ? extract.match(/5[,.]5\s*%/) : extract.match(/20\s*%/);
    if (!rate) return fallback;
    text = "Pour cette période, le taux est de " + rate[0] + ".\n\n" + extract;
  }
  return { text, sources: [passage.source], draft };
}

export async function answer(
  config: NonNullable<ReturnType<typeof configuration>>,
  input: Question,
  context: object | null,
): Promise<Reply> {
  const result = search(await loadDocuments(), input);
  const { passages, draft, query, rules } = result;
  if (!passages.length) {
    if (!/energie|gaz|electri|turpe|taxe|contrat|facture|tva|trv|tarif|offre|kva|kwh|compteur|enedis|grdf|pdl|pce|cre\b|bofip|capella|courtage|acd|prospect|fournisseur|abonnement|marche|accise|acheminement|cta\b|client/.test(query) && !draft) return refusal;
    return missing(draft);
  }
  if (rules.gas && !result.period) return message(questions.periode);
  const payload = { question: input.question, history: input.history, context, passages, draft };
  const response = await fetch(config.endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "Bearer " + config.key },
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(20000),
    body: JSON.stringify({
      model: config.model, response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: JSON.stringify(payload) },
      ],
    }),
  });
  if (!response.ok) throw Error("Fournisseur indisponible");
  const responseBody = await response.json();
  return validateAnswer(responseBody.choices[0].message.content, result);
}
