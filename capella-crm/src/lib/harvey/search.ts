import { fold, restricted, belgium } from "./filters.mjs";
import type { Question, Source } from "./types";

export type Document = Source & {
  perimetre: "fr-pro";
  statut: "valide" | "corrige" | "archive";
  situation: string;
  body: string;
};

export type Passage = { source: Source; text: string };
const stop = new Set("que quoi qui quel quelle quels quelles est sont comment pour dans les une des aux sur ses du avec par cette ces puis dois mon mes nous vous faire peux client pro professionnel france mail email courriel brouillon redige ecrire prepare modele moi aide explique expliquez donner veux sais savoir fait concernant cas situation playbook merci besoin".split(" "));

export function tokens(value: string): Set<string> {
  const words = fold(value).replace(/\btrve?\b/g, "tarif reglemente").replace(/\belec\b/g, "electricite")
    .replace(/\b(?:envoye|fourni|transmis|recu|manque|manquante?s?|demander|rediger|envoyer|obtenir|suivant|veux|son|plus|quand|definir|definition|signifie|sert|entreprise|aussi|cela|celui|donne|rapport|peut)\b/g, " ")
    .match(/[a-z0-9]{3,}/g) ?? [];
  return new Set(words.filter((w: string) => !stop.has(w)).map((w: string) => w.replace(/s$/, "")));
}

const trv = /\btrve?s?\b|tarifs? reglementes?/;
const gasTax = (s: string) => /\btva\b/.test(s) && /\bgaz\b/.test(s) && /abonnement|part fixe/.test(s);

// Une note ancienne ne doit pas revenir par une autre requête ou via le titre.
function verifiedRules(doc: Document, text: string) {
  const s = fold(doc.titre + " " + text);
  const ceiling = /36\s*kva/.test(s);
  const corrected = trv.test(s) && ceiling && doc.statut === "corrige" &&
    /2025/.test(s) && /supprim|sans plafond|fin du plafond|plus (?:de |limite|conditionn)|levee du plafond/.test(s);
  const rates = gasTax(s) && hasGasRates(s);
  return { corrected, rates, unsafe: (trv.test(s) && ceiling && !corrected) || (gasTax(s) && !rates) };
}

// Exiger les deux taux associés aux bonnes bornes dans le passage sélectionné.
export function hasGasRates(text: string) {
  const normalized = fold(text).replace(/31 juillet 2025/g, "31/07/2025")
    .replace(/1(?:er)? aout 2025/g, "01/08/2025").replace(/\s+/g, " ");
  return /5[,.]5\s*%[^%]{0,120}31[./ -]0?7[./ -]2025[^%]{0,100}20\s*%[^%]{0,120}0?1[./ -]0?8[./ -]2025/.test(normalized)
    || /31[./ -]0?7[./ -]2025[^%]{0,100}5[,.]5\s*%[^%]{0,120}0?1[./ -]0?8[./ -]2025[^%]{0,100}20\s*%/.test(normalized);
}

export function gasPeriod(query: string) {
  const years = query.match(/\b(?:19|20)\d{2}\b/g);
  if (!years || years.length !== 1) return;
  const year = Number(years[0]);
  if (year !== 2025) return year < 2025 ? "before" : "after";
  const months = "janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre".split(" ");
  const number = query.match(/\b(0?[1-9]|1[012])[./-]2025\b|\b2025-(0[1-9]|1[012])\b/);
  const month = number ? Number(number[1] || number[2]) : months.findIndex(m => query.includes(m)) + 1;
  if (month) return month < 8 ? "before" : "after";
}

function chunks(body: string) {
  const parts: string[] = [];
  let current = "";
  for (const paragraph of body.split(/\n\s*\n/)) {
    if (current && current.length + paragraph.length > 2000) {
      parts.push(current);
      current = "";
    }
    for (let i = 0; i < paragraph.length; i += 2000) {
      if (i) { parts.push(current); current = ""; }
      current += (current ? "\n\n" : "") + paragraph.slice(i, i + 2000);
    }
  }
  if (current) parts.push(current);
  return parts;
}

export function search(documents: Document[], input: Question) {
  const previous = input.history.filter(t => t.role === "user").at(-1)?.text;
  const current = fold(input.question);
  const followup = previous && (/^(?:et |pour |en |c[1-5]\b|t[1-4]\b|fixe|indexe|gaz$|electricite$|\d)/.test(current)
    || input.history.at(-1)?.text.endsWith("?"));
  const query = fold(followup ? previous + " " + input.question : input.question);
  const draft = /\b(?:e-?mail|courriel|brouillon|relance[rz]?|repondre|prospection|playbook|manque|manquant\w*)\b|n'a (?:envoye|fourni|transmis) que/.test(query);
  const rules = { trv: trv.test(query), gas: gasTax(query) };
  const keywords = tokens(query);
  const matches: (Passage & { score: number })[] = [];
  for (const doc of documents) {
    if (doc.perimetre !== "fr-pro" || !["valide", "corrige"].includes(doc.statut) ||
        (!doc.date && !doc.version) || draft !== (doc.type === "playbook") ||
        restricted(JSON.stringify(doc)) || belgium(doc.body)) continue;
    const { titre, type, date, version, source, url, effet } = doc;
    const citation = { titre, type, date, version, source, url, effet };
    for (const text of draft ? [doc.body] : chunks(doc.body)) {
      const flags = verifiedRules(doc, text);
      if (flags.unsafe || (rules.trv && !flags.corrected) || (rules.gas && !flags.rates)) continue;
      if (draft && !/^(?:Bonjour|Madame|Monsieur)\b/im.test(text)) continue;
      const terms = tokens(text);
      const heading = tokens(draft ? doc.situation : titre);
      let score = 0;
      let matched = 0;
      for (const term of keywords) {
        if (terms.has(term) || heading.has(term)) matched++;
        if (terms.has(term)) score += 1;
        if (heading.has(term)) score += 2;
      }
      if (!score || (draft && (!doc.situation || matched < Math.max(1, Math.ceil(keywords.size * 0.65))))) continue;
      if (doc.statut === "corrige") score += 1;
      matches.push({ source: citation, text, score });
    }
  }
  matches.sort((a, b) => b.score - a.score);
  if (draft && matches.length > 1 && matches[0].score === matches[1].score) matches.length = 0;
  const passages = matches.slice(0, draft ? 1 : 3)
    .map(({source, text}) => ({source, text}));
  return { passages, draft, rules, query, period: gasPeriod(current) ?? gasPeriod(query) };
}
