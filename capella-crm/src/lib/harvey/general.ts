import "server-only";
import { belgium, fold, guard, restricted } from "./filters.mjs";
import { asksForHelp, search } from "./search";
import type { Question, Reply } from "./types";

// Le modèle ne reçoit que des libellés de notions publiques. Tout complément libre
// (dossier, nom, adresse, tarif, année, clause...) rend la demande inéligible.
const topics = [
  "courant alternatif", "courant continu", "tension électrique", "puissance électrique",
  "puissance apparente", "puissance active", "puissance réactive", "énergie réactive",
  "énergie électrique", "facteur de puissance", "puissance souscrite", "puissance appelée",
  "compteur électrique", "réseau électrique", "triphasé", "monophasé", "déphasage",
  "kVA", "kW", "kWh", "MW", "MWh", "volt", "ampère", "watt", "hertz", "joule",
  "énergie renouvelable", "autoconsommation", "gaz naturel", "biogaz", "photovoltaïque",
  "effacement électrique", "éolien", "solaire", "énergie hydraulique", "intermittence",
];
const concepts = new Map<string,string>(topics.map(topic => [fold(topic),topic]));
const concept = (s: string) => concepts.get(s.replace(/^(?:(?:les?|la|des?|du|un|une|l|d) )+/, "").trim());

export function generalQuestion(input: Question): string | undefined {
  const { question } = input;
  if (input.record || question.length > 200 || guard(question) || asksForHelp(question)) return;
  const { draft, rules } = search([], input);
  if (draft || rules.trv || rules.gas) return;
  const subject = fold(question).replace(/['’?!.,-]+/g, " ").replace(/\s+/g, " ").trim()
    .replace(/^(?:(?:bonjour|salut|harvey) )+/, "")
    .replace(/^(?:(?:peux tu|tu peux) )?(?:(?:m )?expliquer?|explique moi|definis|compare|definition|c est|cest|qu est ce|que veut dire|que signifie|quelle est|a quoi sert|comment fonctionne|quoi|uqoi|qoui|que) /g, "")
    .replace(/^(?:quoi|uqoi|qoui|que|moi) /, "")
    .replace(/^(?:la )?(?:difference|distinction|diff) entre /, "")
    .replace(/ (?:stp|svp|s il te plait)$/, "");
  const terms = subject.split(/ (?:et|vs|versus|ou) /);
  if (terms.length > 2) return;
  const [a,b] = terms.map(concept);
  if (!a || (terms.length === 2 && (!b || b === a))) return;
  return b ? "Compare simplement " + a + " et " + b + "." : "Explique simplement la notion de " + a + ".";
}

export async function withGeneralAnswer(
  input: Question, local: Reply, ask: (question: string) => Promise<string | null>,
): Promise<Reply> {
  if (local.sources.length || local.draft) return local;
  const question = generalQuestion(input);
  if (!question) return local;
  try {
    const text = (await ask(question))?.trim();
    if (!text || text.length > 1400 || restricted(text) || belgium(text) ||
        /HORS_PERIMETRE|Notion|Capella|CRM|https?:|www\.|€|%|<|>|garanti|promet|contrat|facture|prix|taxe/i.test(text)) return local;
    return {
      text: "Explication générale de Luna, hors fiches Courtage France.\n\n" + text,
      sources: [],
    };
  } catch {
    return local;
  }
}
