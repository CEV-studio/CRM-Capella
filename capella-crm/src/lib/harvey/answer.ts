import "server-only";
import { belgium, fold, restricted } from "./filters.mjs";
import { asksForHelp, hasGasRates, search, tokens, type Document } from "./search";
import type { Question, Reply } from "./types";

export function message(text: string): Reply {
  return { text, sources: [] };
}

export function draftFrom(text: string): Reply["draft"] | undefined {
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

function explanationScore(extract: string, keys: string[]) {
  const s = fold(extract);
  const words = tokens(s);
  if (!keys.every(k => words.has(k))) return 0;
  // Une mention dans un barème ou une liste de frais ne définit pas une unité.
  const unitsOnly = keys.every(k => k === "kva" || k === "kwh");
  if (unitsOnly && keys.includes("kva") && !/puissance|kilovolt/.test(s)) return 0;
  if (unitsOnly && keys.includes("kwh") && !/consomm|energie|kilowatt/.test(s)) return 0;
  if (unitsOnly && /\d\s*k(?:va|wh)\b/.test(s)) return 0;
  if (keys.length === 1 && keys[0] === "turpe" && !/reseau|acheminement|utilisation/.test(s)) return 0;
  return 1 + Number(/\b(est|designe|correspond|signifie|mesure|finance|represente)\b/.test(s))
    + Number(keys.some(k => s.startsWith(k + " ") || s.startsWith("le " + k + " ") || s.startsWith("la " + k + " ")))
    + Number(unitsOnly && words.has("kva") && words.has("kwh"));
}

export function answer(documents: Document[], input: Question): Reply {
  if (asksForHelp(input.question)) {
    return message("Je peux parcourir les fiches validées de Courtage France, comparer plusieurs passages et te proposer un argument, une vérification ou une prochaine étape. Je cite mes sources et je signale les informations manquantes.\n\nPose une question, par exemple « Quelle différence entre kVA et kWh ? » ou « À quoi sert le TURPE ? »\n\nJe peux aussi préparer un brouillon à partir du playbook. Décris le cas sans identifiant client. Je n’envoie rien et je ne modifie pas le CRM.");
  }
  const result = search(documents, input);
  const missing = message(result.draft
    ? "Je n’ai pas trouvé de modèle de mail validé pour ce cas dans le playbook Courtage France."
    : "Je n’ai pas trouvé de réponse dans les fiches validées de Courtage France.");
  if (!result.passages.length) return missing;
  if (result.rules.gas && !result.period) return message("À quelle date débute la période d’abonnement au gaz concernée ?");
  const query = result.rules.gas
    ? result.query.replace(/\b(?:janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre|\d{4})\b/g, " ")
    : result.query;
  const keys = [...tokens(query)];
  if (!keys.length) return missing;
  let best = missing;
  let score = 0;
  for (const { source, text } of result.passages) {
    if (result.draft) {
      const draft = draftFrom(text);
      if (!draft) return missing;
      return { text: "Brouillon à relire. Complétez les champs entre crochets avant toute utilisation.", draft, sources: [source] };
    }
    for (const line of text.split(/\n+/)) {
      if (/^(source|statut|version|date)\s*[:|]/i.test(line)) continue;
      const candidates = result.rules.gas || result.rules.trv ? [line] : line.split(/(?<=[.!?])\s+/);
      for (const candidate of candidates) {
        const extract = candidate.trim();
        if (extract.length < 12 || extract.length > 900 || restricted(extract) || belgium(extract)) continue;
        if (result.rules.gas && !hasGasRates(extract)) continue;
        if (result.rules.trv && !/2025/.test(extract)) continue;
        const rank = explanationScore(extract, keys);
        if (rank <= score) continue;
        score = rank;
        best = { text: extract, sources: [source] };
      }
    }
  }
  return best;
}
