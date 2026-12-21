import "server-only";
import { answer, draftFrom, message } from "./answer";
import { belgium, fold, guard, restricted } from "./filters.mjs";
import { asksForHelp, search, tokens, verifiedRules, type Document, type Passage } from "./search";
import type { Question, Reply, Source } from "./types";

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

// Les identifiants sont locaux à cette question. Seuls les titres et les pages
// explicitement demandées traversent le relais, jamais les liens ou les UUID.
type Card = { source: Source; pages: string[]; draft?: Reply["draft"] };
type Title = [number,string,number];
type Page = [number,number,number,string];
export type Evidence = {
  v: 2; question: string; tours: number; catalogue: Title[]; passages: Page[];
  suite?: number;
};
const bytes = (s:string) => new TextEncoder().encode(s).length;
const integer = (n: unknown) => Number.isSafeInteger(n) && Number(n) > 0;
const safe = (s:unknown, max:number) => typeof s === "string" && s.trim().length > 0 &&
  s.length <= max && !confidential(s);

export function encodeRequest(input: Evidence) {
  const {v, question, tours, catalogue, passages, suite} = input;
  if (v !== 2 || !safe(question,560) || guard(question) ||
      !Number.isInteger(tours) || tours < 0 || tours > 3 ||
      (suite !== undefined && !integer(suite)) ||
      !Array.isArray(catalogue) || !Array.isArray(passages) ||
      (!catalogue.length && !passages.length) ||
      !catalogue.every(r => Array.isArray(r) && r.length === 3 && integer(r[0]) && safe(r[1],120) && integer(r[2])) ||
      !passages.every(r => Array.isArray(r) && r.length === 4 && integer(r[0]) && integer(r[1]) &&
        integer(r[2]) && r[1] <= r[2] && safe(r[3],680))) return;
  const raw = JSON.stringify({v,question,tours,catalogue,passages,suite});
  if (bytes(raw) <= 2900) return raw;
}

function splitPages(text:string) {
  const pages:string[] = [];
  let page = "";
  for (const raw of text.split(/\n+/)) {
    const line = compact(raw);
    if (!line || confidential(line) || /^(source|statut|version|date)\s*[:|]/i.test(line)) continue;
    for (const sentence of line.split(/(?<=[.!?])\s+/)) {
      if (sentence.length > 680 || bytes(sentence)>1000) continue;
      const next = compact(page + " " + sentence);
      if (page && (next.length>440 || bytes(next)>740)) {
        pages.push(page);
        page = sentence;
      } else page = next;
    }
  }
  if (page) pages.push(page);
  return pages;
}

function library(docs:Document[], input:Question, mail=false) {
  const cards:Card[] = [];
  const {rules} = search([],input);
  for (const doc of docs) {
    const { titre, type, date, version, source, url, effet } = doc;
    if (doc.origin!=="notion" || !/^Notion(?: ·|$)/.test(source) || doc.perimetre!=="fr-pro" ||
        !["valide","corrige"].includes(doc.statut) || (!date && !version) ||
        !safe(titre,120) || restricted(doc.body) || belgium(doc.body)) continue;
    const draft = mail && type==="playbook" && !confidential(doc.body) ? draftFrom(doc.body) : undefined;
    if (mail && !draft) continue;
    const pages = splitPages(doc.body).filter(text => {
      const flags = verifiedRules(doc,text);
      return !flags.unsafe && (!rules.trv || flags.corrected) && (!rules.gas || flags.rates);
    });
    if (pages.length) cards.push({source:{titre,type,date,version,source,url,effet},pages,draft});
  }
  return cards;
}

function listing(cards:Card[], question:string, start:number, tours:number) {
  const packet:Evidence={v:2,question,tours,catalogue:[],passages:[]};
  for (let id=start; id<=cards.length; id++) {
    const {source,pages}=cards[id-1];
    packet.catalogue.push([id,source.titre,pages.length]);
    if (bytes(JSON.stringify(packet))>2850) {
      packet.catalogue.pop();
      packet.suite=id;
      break;
    }
  }
  return packet;
}

type Plan = { lire?: [number,number][]; chercher?: string[]; garder?:number[]; suite?:number };

function read(cards:Card[], previous:Evidence, plan:Plan, shown:Set<number>, visited:Set<string>) {
  const packet:Evidence={v:2,question:previous.question,tours:previous.tours-1,catalogue:[],passages:[]};
  if (plan.suite && previous.suite===plan.suite) return listing(cards,packet.question,plan.suite,packet.tours);
  const add = (row:Page) => {
    if (packet.passages.some(p=>p[0]===row[0] && p[1]===row[1])) return;
    packet.passages.push(row);
    if (bytes(JSON.stringify(packet))>2880) packet.passages.pop();
  };
  if (Array.isArray(plan.garder)) for (const n of plan.garder) {
    if (integer(n) && previous.passages[n-1]) add(previous.passages[n-1]);
  }
  const retained = packet.passages.length;
  if (Array.isArray(plan.lire)) for (const pair of plan.lire) {
    if (!Array.isArray(pair) || pair.length!==2) continue;
    const [id,n] = pair;
    if (!integer(id) || !integer(n) || !shown.has(id)) continue;
    const pages=cards[id-1]?.pages;
    if (pages?.[n-1] && !visited.has(id+"/"+n)) add([id,n,pages.length,pages[n-1]]);
  }
  // Les mots de recherche viennent de Harvey. Recherche locale dans les fiches
  // autorisées uniquement, sans requête vers une adresse fournie par le modèle.
  if (Array.isArray(plan.chercher)) {
    const keys = plan.chercher.filter(k=>safe(k,60)).map(k=>fold(k).trim()).slice(0,8);
    const matches:{row:Page;score:number}[]=[];
    for (let i=0;i<cards.length && keys.length;i++) {
      const {pages}=cards[i];
      pages.forEach((text,j)=>{
        if (visited.has((i+1)+"/"+(j+1))) return;
        const words=fold(text);
        const score=keys.filter(k=>words.includes(k)).length;
        if (score) matches.push({row:[i+1,j+1,pages.length,text],score});
      });
    }
    for (const hit of matches.sort((a,b)=>b.score-a.score)) add(hit.row);
  }
  if (packet.passages.length===retained) return;
  return packet;
}

function formatReply(raw: string, passages: Passage[]): Reply | undefined {
  const result = JSON.parse(raw);
  if (result?.absent === true) return missing();
  const { reponse, initiative, citations } = result;
  if (typeof reponse !== "string" || !reponse.trim() || reponse.length > 700 ||
      typeof initiative !== "string" || initiative.length < 12 || initiative.length > 360 ||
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
  if (confidential(combined) ||
      /garanti|promet|(?:j[’']ai|nous avons|je vais) (?:envoy|modifi|cré|valid|contact|enregistr|relanc)|(?:mail|message|devis) envoyé|fiche modifiée|https?|www\.|internet|hors fiches|selon mes connaissances/i.test(combined)) return;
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

function wantsMail(question:string) {
  return /^(?:brouillon de mail|redige (?:un |le )?(?:mail|courriel)|prepare (?:un |le )?(?:mail|courriel|brouillon))/i.test(fold(question));
}

export async function groundedAnswer(documents:Document[], input:Question, ask:Ask):Promise<Reply> {
  const docs = documents.filter(d => d.origin === "notion" && /^Notion(?: ·|$)/.test(d.source));
  if (input.record || guard(input.question)) return message("Reformulez sans fiche ni donnée confidentielle.");
  if (asksForHelp(input.question)) return answer(docs,input);
  if (!safe(input.question,560)) return message("Posez une question courte, sans nom, coordonnées, identifiant ni lien externe.");
  const local = answer(docs,input);
  const {rules,period} = search([],input);
  if (rules.gas && !period) return local;
  const mail = wantsMail(input.question) || !!local.draft;
  const cards=library(docs,input,mail);
  if (!cards.length) return local;
  const shown=new Set<number>();
  const visited=new Set<string>();
  let packet=listing(cards,compact(input.question),1,3);
  const fallback = () => local.sources.length || mail ? local :
    message("Je n’ai pas pu vérifier la réponse dans Courtage France. Réessayez ou précisez votre demande.");
  try {
    while (encodeRequest(packet)) {
      packet.catalogue.forEach(([id])=>shown.add(id));
      packet.passages.forEach(([id,n])=>{shown.add(id);visited.add(id+"/"+n);});
      const raw=await ask(packet);
      if (!raw) return fallback();
      const action=JSON.parse(raw);
      if (action?.absent===true) return missing();
      if (action?.citations) {
        const passages=packet.passages.map(([id,,,text])=>({source:cards[id-1].source,text}));
        const response=formatReply(raw,passages);
        if (!response) return fallback();
        if (mail) {
          const chosen=cards.find(card=>card.draft && response.sources.includes(card.source));
          if (!chosen) return fallback();
          return {...response, draft:chosen.draft};
        }
        return response;
      }
      if (!packet.tours || !action || typeof action!=="object") return missing();
      const next=read(cards,packet,action,shown,visited);
      if (!next) return missing();
      packet=next;
    }
  } catch {
    return fallback();
  }
  return fallback();
}
