import "server-only";
import { belgium, restricted } from "./filters.mjs";
import { hasGasRates, search, tokens, type Document } from "./search";
import type { Question, Reply } from "./types";

export function message(text: string): Reply {
  return { text, sources: [] };
}

function draftFrom(text: string): Reply["draft"] | undefined {
  // Un seul modèle complet. Ne pas joindre les notes qui suivent le message.
  const greetings = [...text.matchAll(/^(?:Bonjour|Madame|Monsieur)\b/gim)];
  if (greetings.length !== 1 || (text.match(/^Objet\s*[:|]/gim) ?? []).length > 1) return;
  const start = greetings[0].index!;
  const subject = text.slice(0, start).match(/^Objet\s*[:|]\s*([^\n]+)/im)?.[1]?.trim() || "[Objet à compléter]";
  let body = text.slice(start).split(/\n\s*(?:Objet|Note|Consigne|Situation|Source|Version|Statut|Variante|Relance|Modèle|Conseil|Contexte|À savoir)\b/i)[0].trim();
  const closing = /^(?:(?:Bien |Très )?cordialement|Bien à vous|Sincères salutations|Bonne journée)[, .!]*$/im.exec(body);
  if (closing) body = body.slice(0, closing.index + closing[0].length).trim();
  if (subject.length > 180 || body.length < 25 || body.length > 2800 ||
      /https?:|www\.|€|%|garanti|promet|engageons|sans frais|gratuit|sous \w+ (?:jour|heure)/i.test(body + " " + subject) ||
      /^(?:[-#*]|\w+\s*:)/m.test(body) || restricted(body + " " + subject) || belgium(body + " " + subject)) return;
  body = body.replace(/^Bonjour[ \t]*([,!]|$)/im, "Bonjour [Nom du destinataire]$1");
  if (!/[\[{][^\n]*signature/i.test(body)) body += "\n[Signature]";
  return { subject, body };
}

function excerpt(text: string, query: string) {
  const keys = tokens(query);
  const candidates = text.split(/\n+/).flatMap(line => line.length <= 640 ? [line] : line.split(/(?<=[.!?])\s+/));
  let best = "";
  let score = 0;
  for (const candidate of candidates) {
    if (candidate.length < 12 || candidate.length > 900 || /^(source|statut|version|date)\s*[:|]/i.test(candidate)) continue;
    const words = tokens(candidate);
    const hits = [...keys].filter(k => words.has(k)).length;
    if (hits > score) { best = candidate; score = hits; }
  }
  return score >= Math.max(1, keys.size) ? best.trim() : "";
}

export function answer(documents: Document[], input: Question): Reply {
  const result = search(documents, input);
  const missing = message(result.draft
    ? "Je n’ai pas trouvé de modèle de mail validé pour ce cas dans le playbook Courtage France."
    : "Je n’ai pas trouvé de réponse dans les fiches validées de Courtage France.");
  if (!result.passages.length) return missing;
  if (result.rules.gas && !result.period) return message("À quelle date débute la période d’abonnement au gaz concernée ?");
  for (const { source, text } of result.passages) {
    if (result.draft) {
      const draft = draftFrom(text);
      if (!draft) return missing;
      return { text: "Brouillon à relire. Complétez les champs entre crochets avant toute utilisation.", draft, sources: [source] };
    }
    const query = result.rules.gas
      ? result.query.replace(/\b(?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|\d{4})\b/g, " ")
      : result.query;
    const extract = excerpt(text, query);
    if (!extract || !text.includes(extract) || restricted(extract) || belgium(extract)) continue;
    if (result.rules.gas && !hasGasRates(extract)) continue;
    if (result.rules.trv && !/2025/.test(extract)) continue;
    return { text: extract, sources: [source] };
  }
  return missing;
}
