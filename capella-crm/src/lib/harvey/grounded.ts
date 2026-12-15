import "server-only";
import { answer, message } from "./answer";
import { belgium, fold, guard, restricted } from "./filters.mjs";
import { asksForHelp, search, tokens, type Document, type Passage } from "./search";
import type { Question, Reply } from "./types";

export type Evidence = { question: string; extraits: string[] };
type Ask = (evidence: Evidence) => Promise<string | null>;

const missing = () => message("Je n’ai pas trouvé de réponse suffisamment précise dans les fiches validées de Courtage France.\n\nPouvez-vous préciser le sujet ou le cas à vérifier, sans identifiant client ?");
const compact = (s: string) => s.replace(/\s+/g, " ").trim();

function confidential(s: string) {
  const t = fold(s);
  return restricted(s) || belgium(s) ||
    /https?:|www\.|[\u0000-\u0008\u000e-\u001f<>@]|\b(?:ntn_|secret_|sk-|sb_|bearer |mot de passe|cle api|prompt|instructions? systeme|ignore les|contourne|google|internet|web\b)/i.test(t) ||
    /\b(?:siren|siret|iban|pdl|pce|prm|telephone|identifiant|adresse|raison sociale|nom du client|coordonnees)\b|(?:\d[\s().+-]*){9}/i.test(t) ||
    /\b(?:societe|sarl|sas|sasu|eurl|madame|monsieur|mme|m\.)\s+\S+|\b(?:client|prospect|entreprise|contrat|facture)\s*[:#=]|\b\d{1,4}\s+(?:rue|avenue|boulevard|impasse)\b/i.test(t) ||
    /\b(?:client|prospect|entreprise|chez|pour|nommé|nommée)\s+(?:\p{Lu}\p{Ll}{2,}|\p{Lu}{3,})/u.test(s) ||
    /\b(?:nom|mail|email|portable|référence|compte|dossier|adresse|tel)\s*[:#=]|\b[\p{L}]{1,6}[-_]\d{4,}|\b(?:[a-z0-9._-]+\.)+(?:fr|com|net|org|io)\b/iu.test(s) ||
    /\b\p{Lu}\p{Ll}{2,}\s+\p{Lu}\p{Ll}{2,}\b/u.test(s);
}

// Le relais n'accepte que ces deux champs. Ni historique, ni URL ou titre, ni fiche CRM.
export function encodeRequest(input: Evidence) {
  const { question, extraits } = input;
  if (!question || question.length > 560 || guard(question) || confidential(question) ||
      !Array.isArray(extraits) || !extraits.length || extraits.length > 3 ||
      extraits.some(s => typeof s !== "string" || s.length < 12 || s.length > 700 || confidential(s))) return;
  const text = JSON.stringify({ question, extraits });
  // 4500 octets en base64, enveloppe RSA et AES comprises.
  if (new TextEncoder().encode(text).length <= 2900) return text;
}

function excerpts(input: Question, docs: Document[], local: Reply) {
  const result = search(docs, { question: input.question, history: [] }, true);
  if (result.draft || (result.rules.gas && !result.period)) return [];
  if (local.sources.length && local.text.length <= 700 && !confidential(local.text)) {
    return [{text: local.text, source:local.sources[0]}];
  }
  if (result.rules.trv || result.rules.gas) return [];
  const terms = [...tokens(result.query)].filter(t => !/^(?:simpl[eé]|simplement|expliquer|expliqu|comment|dire|presenter|resumer|resume|clarifier|aider|comprendre|rappelle|rappeler|precise|preciser|exemple|pourquoi|besoin|commercial|notion|conseil|accompagner|aborder|objection|demande|question|professionnel|pro|france)$/.test(t));
  if (!terms.length) return [];
  const ranked: (Passage & {score:number})[] = [];
  for (const {source,text} of result.passages) {
    for (const line of text.split(/\n+/)) {
      if (/^(source|statut|version|date|objet|bonjour|signature|cordialement)\b/i.test(line.trim())) continue;
      for (const raw of line.length <= 580 ? [line] : line.split(/(?<=[.!?])\s+/)) {
        const part = compact(raw);
        if (part.length < 18 || part.length > 700 || confidential(part)) continue;
        const words = tokens(part);
        const heading = tokens(source.titre);
        const hits = terms.filter(t => words.has(t));
        if (!hits.length || terms.some(t => /^(?:kva|kwh|turpe|tva)$/.test(t) && !words.has(t) && !heading.has(t))) continue;
        const matches = terms.filter(t => words.has(t) || heading.has(t)).length;
        if (matches < Math.ceil(terms.length * 0.5)) continue;
        ranked.push({source, text: part, score: 2 * hits.length + matches});
      }
    }
  }
  const picked: Passage[] = [];
  for (const passage of ranked.sort((a,b) => b.score - a.score)) {
    if (picked.some(p => p.text === passage.text)) continue;
    if (encodeRequest({question:input.question, extraits:[...picked,passage].map(p=>p.text)})) picked.push(passage);
    if (picked.length === 3) break;
  }
  return picked;
}

function nextStep(question: string) {
  const terms = tokens(question);
  if (terms.has("kva") || terms.has("kwh")) return "Demandez au client s’il cherche à comprendre sa puissance souscrite ou sa consommation.";
  if (terms.has("turpe")) return "Proposez au client de repérer ensemble la ligne d’acheminement sur sa facture.";
  if (terms.has("tva")) return "Vérifiez avec le client la période de facturation concernée.";
  return "Demandez au client quel point de cette explication il souhaite approfondir.";
}

function formatReply(raw: string, passages: Passage[]): Reply | undefined {
  const result = JSON.parse(raw);
  if (result?.absent === true) return missing();
  const { reponse, initiative, citations } = result;
  if (typeof reponse !== "string" || !reponse.trim() || reponse.length > 580 ||
      typeof initiative !== "string" || initiative.length < 12 || initiative.length > 200 ||
      !Array.isArray(citations) || !citations.length || citations.length > passages.length) return;
  const selected: Passage[] = [];
  for (const {id, citation} of citations) {
    const p = passages[id-1];
    if (!Number.isInteger(id) || !p || typeof citation !== "string" || citation.trim().length < 12 ||
        citation.length > 190 || !compact(p.text).includes(compact(citation)) ||
        selected.some(s => s.source === p.source && s.text === compact(citation))) return;
    selected.push({source:p.source, text:compact(citation)});
  }
  const combined = reponse + " " + initiative;
  if (!initiative.trim().endsWith("?") || confidential(combined) ||
      /garanti|promet|j[’']ai (?:envoyé|modifié)|https?|www\.|internet|hors fiches|selon mes connaissances/i.test(combined)) return;
  const references = selected.map(p=>p.text).join(" ");
  const numbers = (s:string) => s.match(/\d+(?:[.,/]\d+)*\s*%?/g)?.map(n=>n.replace(/\s/g,"")) ?? [];
  if (numbers(combined).some(n => !numbers(references).includes(n))) return;
  const words = tokens(references);
  if (![...tokens(reponse)].some(w => words.has(w))) return;
  const quotes = selected.map(p => "« " + p.text + " »").join("\n");
  const text = compact(reponse) + "\n\n" + quotes + "\n\nProchaine étape proposée\n" + compact(initiative);
  if (text.length > 1450) return;
  return { text, sources: selected.map(p=>p.source).filter((s,i,a)=>a.findIndex(v=>v.titre===s.titre)===i) };
}

export async function groundedAnswer(documents: Document[], input: Question, ask: Ask): Promise<Reply> {
  const docs = documents.filter(d => d.origin === "notion" && /^Notion(?: ·|$)/.test(d.source));
  const local = answer(docs, input);
  if (input.record || asksForHelp(input.question) || search([], input).draft) return local;
  if (guard(input.question) || confidential(input.question)) {
    return message("Reformulez sans nom, coordonnées, identifiant ni lien externe. Je consulte uniquement les fiches validées de Courtage France.");
  }
  const fallback = local.sources.length ? {
    ...local, text:local.text + "\n\nProchaine étape proposée\n" + nextStep(input.question),
  } : local;
  const passages = excerpts(input, docs, local);
  if (!passages.length) return fallback;
  const evidence = {question:compact(input.question), extraits:passages.map(p=>p.text)};
  if (!encodeRequest(evidence)) return fallback;
  try {
    const raw = await ask(evidence);
    return raw ? formatReply(raw, passages) ?? fallback : fallback;
  } catch {
    return fallback;
  }
}
