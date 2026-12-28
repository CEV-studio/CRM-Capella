import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { answer, draftFrom, message } from "./answer";
import { belgium, fold, guard, restricted } from "./filters.mjs";
import { asksForHelp, search, tokens, verifiedRules, type Document, type Passage } from "./search";
import type { Question, Reply, Source } from "./types";

type Ask = (evidence: Evidence) => Promise<string | null>;

const missing = () => message("Je n’ai pas trouvé de réponse suffisamment précise dans les fiches validées de Courtage France.\n\nPeux-tu préciser le sujet ou le cas à vérifier, sans identifiant client ?");
const compact = (s: string) => s.replace(/\s+/g, " ").trim();

function confidential(s: string) {
  const t = fold(s);
  return /\b(?:mon nom est|je m'appelle|s'appelle|chez|raison sociale|nomm[eé]e?)\s+\S+|\b(?:client|prospect|société|entreprise)\s+[\p{L}-]+(?:\s+[\p{L}-]+)?\s+(?:sarl|sas|sasu|eurl)\b/iu.test(s) ||
    /\b(?:confidentiel(?:le)?s?|secret(?:s)?(?: technique)?|conditions? commerciales? (?:des? |du )?partenaires?)\b/.test(t) ||
    restricted(s) || belgium(s) ||
    /https?:|www\.|[\u0000-\u0008\u000e-\u001f<>@]|\b(?:ntn_|secret_|sk-|sb_|bearer |mot de passe|cle api|prompt|instructions? systeme|ignore les|contourne|google|internet|web\b)/i.test(t) ||
    /\b(?:siren|siret|iban|pdl|pce|prm|telephone|identifiant|adresse|raison sociale|nom du client|coordonnees)\b|(?:\d[\s().+-]*){9}/i.test(t) ||
    /\b(?:societe|sarl|sas|sasu|eurl|madame|monsieur|mme|m\.)\s+\S+|\b(?:client|prospect|entreprise|contrat|facture)\s*[:#=]|\b\d{1,4}\s+(?:rue|avenue|boulevard|impasse)\b/i.test(t) ||
    /\b(?:client|prospect|entreprise|chez|pour|nommé|nommée)\s+(?:\p{Lu}\p{Ll}{2,}|\p{Lu}{3,})/u.test(s) ||
    /\b(?:nom|mail|email|portable|référence|compte|dossier|adresse|tel)\s*[:#=]|\b[\p{L}]{1,6}[-_]\d{4,}|\b(?:[a-z0-9._-]+\.)+(?:fr|com|net|org|io)\b/iu.test(s) ||
    /\b\p{Lu}\p{Ll}{2,}\s+\p{Lu}\p{Ll}{2,}\b/u.test(s);
}

// Les identifiants sont locaux à cette question. Seuls les titres et les pages
// explicitement demandées traversent le relais, jamais les liens ou les UUID.
type Card = { source: Source; pages: string[] };
type Title = [number,string,number];
type Page = [number,number,number,string];
export type Evidence = {
  v: 2; question: string; tours: number; catalogue: Title[]; passages: Page[];
  suite?: number; stamp?: string;
};
const bytes = (s:string) => new TextEncoder().encode(s).length;
const integer = (n: unknown) => Number.isSafeInteger(n) && Number(n) > 0;
const safe = (s:unknown, max:number) => typeof s === "string" && s.trim().length > 0 &&
  s.length <= max && !confidential(s);

export function encodeRequest(input: Evidence) {
  const {v, question, tours, catalogue, passages, suite, stamp} = input;
  if (v !== 2 || !safe(question,560) || guard(question) ||
      !Number.isInteger(tours) || tours < 0 || tours > 3 ||
      (stamp !== undefined && (!/^[a-f0-9]{64}$/.test(stamp) || tours!==3 || suite || passages?.length)) ||
      (suite !== undefined && !integer(suite)) ||
      !Array.isArray(catalogue) || !Array.isArray(passages) ||
      (!catalogue.length && !passages.length) ||
      !catalogue.every(r => Array.isArray(r) && r.length === 3 && integer(r[0]) && safe(r[1],120) && integer(r[2])) ||
      !passages.every(r => Array.isArray(r) && r.length === 4 && integer(r[0]) && integer(r[1]) &&
        integer(r[2]) && r[1] <= r[2] && safe(r[3],680))) return;
  const raw = JSON.stringify({v,question,tours,catalogue,passages,suite,stamp});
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

// Ne normaliser que les libellés génériques exacts. Un nom renseigné
// (même un prénom isolé) ne doit jamais servir de modèle.
function mailTemplate(doc:Document) {
  if (doc.type !== "playbook") return;
  const body = doc.body.replace(/^Bonjour[ \t]+(?:Prénom|Nom|\[Nom\])(?=,)/gim,"Bonjour");
  if (!/^Bonjour[,\n]/im.test(body) || /^Bonjour[ \t]+\S/im.test(body)) return;
  // Écarter les lignes de coordonnées avant la lecture, puis contrôler le
  // modèle complet, y compris les formules de politesse et la signature.
  const filtered = body.split(/\n/).filter(line => !confidential(line)).join("\n");
  const draft = draftFrom(filtered);
  if (!draft || confidential(draft.subject) || confidential(draft.body)) return;
  return filtered;
}

function library(docs:Document[], input:Question, mail=false) {
  const cards:Card[] = [];
  const {rules} = search([],input);
  for (const doc of docs) {
    const { titre, type, date, version, source, url, effet } = doc;
    if (doc.origin!=="notion" || !/^Notion(?: ·|$)/.test(source) || doc.perimetre!=="fr-pro" ||
        !["valide","corrige"].includes(doc.statut) || (!date && !version) ||
        !safe(titre,120) || restricted(doc.body) || belgium(doc.body)) continue;
    const template = mail ? mailTemplate(doc) : undefined;
    if (mail && !template) continue;
    const pages = splitPages(template ?? doc.body).filter(text => {
      // Deux lignes séparément admissibles peuvent former un nom ou un
      // identifiant une fois réunies. Écarter le passage avant le catalogue.
      if (!safe(text,680)) return false;
      const flags = verifiedRules(doc,text);
      return !flags.unsafe && (!rules.trv || flags.corrected) && (!rules.gas || flags.rates);
    });
    if (pages.length) cards.push({source:{titre,type,date,version,source,url,effet},pages});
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
    // Une expression choisie par Harvey peut décrire deux notions séparées
    // dans le texte. Classer aussi leurs cooccurrences, sans ajouter de sujet.
    const fragments = keys.map(k => [...tokens(k)]);
    const matches:{row:Page;score:number}[]=[];
    for (let i=0;i<cards.length && keys.length;i++) {
      const {pages}=cards[i];
      pages.forEach((text,j)=>{
        if (visited.has((i+1)+"/"+(j+1))) return;
        const words=fold(text);
        const terms = tokens(words);
        const score = keys.reduce((total,k,n) => {
          if (words.includes(k)) return total + 4;
          const parts = fragments[n];
          if (parts.length < 2) return total;
          const hits = parts.filter(term=>terms.has(term)).length;
          return total + (hits === parts.length ? 3 : hits / parts.length);
        },0);
        if (score) matches.push({row:[i+1,j+1,pages.length,text],score});
      });
    }
    for (const hit of matches.sort((a,b)=>b.score-a.score)) add(hit.row);
  }
  if (packet.passages.length===retained) return;
  return packet;
}

const risky = /garanti(?:s|r|t|e|es)?\b|promet|promesse|(?:j[’']ai|nous avons|je vais) (?:envoy|modifi|cré|valid|contact|enregistr|relanc)|(?:mail|message|devis) envoyé|fiche modifiée|https?|www\.|internet|hors fiches|selon mes connaissances/i;

function checkedDraft(value:unknown, references:string, question:string): Reply["draft"] {
  if (!value || typeof value !== "object") return;
  const {objet, corps} = value as Record<string,unknown>;
  if (typeof objet !== "string" || typeof corps !== "string" ||
      !/^[^\r\n]{4,150}$/.test(objet) || corps.length > 750 ||
      !/^Bonjour \[Nom du client\],\s+\S/.test(corps) || !/\n\[Signature\]$/.test(corps) ||
      !/\b(?:vous|votre|vos)\b/i.test(corps)) return;
  const text = (objet + "\n" + corps).replace(/\[(?:Nom du client|Signature|Date|Nom de l['’]entreprise|Document manquant)\]/g, "");
  if (confidential(text) || risky.test(text) ||
      /[\[\]{}%€$]|\b(?:tu|toi|tes|ton|ta|gratuit\w*|sans frais|engageons|économies?|sous \w+ (?:jour|heure)|objet\s*:|note interne)\b/i.test(text)) return;
  // La relance doit s’appuyer sur la demande et sur le modèle effectivement cité.
  const words = tokens(text);
  if (![...tokens(references)].some(w => words.has(w))) return;
  const content = fold(text);
  for (const energy of ["gaz","electricite"]) {
    if (content.includes(energy) && !fold(question + " " + references).includes(energy)) return;
  }
  // Pour une relance ciblée, une pièce déjà reçue peut être mentionnée
  // dans le remerciement, jamais ajoutée à la liste des pièces à réclamer.
  const context = fold(question);
  const request = fold(corps).split(/[.!?\n]+/)
    .filter((sentence:string) => !/\b(?:merci|remercie|bien recu)\b/.test(sentence) ||
      /\b(?:transmettre|joindre|adresser|fournir|envoyer|manque)\b/.test(sentence)).join(" ");
  for (const [received,missing] of [["electricite","gaz"],["gaz","electricite"]]) {
    const target = new RegExp("\\b(?:relance|manque|obtenir|demande|reclame)\\b[^.!?]{0,50}\\b"+missing+"\\b");
    if (context.includes(received) && target.test(context) && !context.match(target)?.[0].includes(received) &&
        (!request.includes(missing) || request.includes(received))) return;
  }
  return {subject:objet.trim(), body:corps};
}

function formatReply(raw: string, passages: Passage[], question:string, mail:boolean): Reply | undefined {
  const result = JSON.parse(raw);
  if (result?.absent === true) return missing();
  const { reponse, initiative, citations } = result;
  if (typeof reponse !== "string" || !reponse.trim() || reponse.length > 950 ||
      typeof initiative !== "string" || initiative.length > 360 ||
      !Array.isArray(citations) || !citations.length || citations.length > passages.length) return;
  const selected: Passage[] = [];
  for (const {id, citation} of citations) {
    const p = passages[id-1];
    if (!Number.isInteger(id) || !p || typeof citation !== "string" || citation.trim().length < 12 ||
        citation.length > 190 || !compact(p.text).includes(compact(citation)) ||
        selected.some(s => s.source === p.source && s.text === compact(citation))) return;
    selected.push({source:p.source, text:compact(citation)});
  }
  const references = selected.map(p=>p.text).join(" ");
  const draft = mail ? checkedDraft(result.brouillon, references, question) : undefined;
  if (mail ? !draft : result.brouillon !== undefined) return;
  const combined = reponse + " " + initiative;
  // « Ne lui promets ni prix ni délai » exprime une consigne de prudence.
  // Retirer seulement la négation pour contrôler aussi la suite du message.
  const claims = combined.replace(/\b(?:ne (?:lui )?(?:promets|garantis) (?:pas|rien|aucun|ni)|sans (?:lui )?(?:garantir|promettre)|ne (?:peux|peut|pouvons) pas (?:garantir|promettre))\b/gi, "");
  if (confidential(combined) || risky.test(claims)) return;
  const numbers = (s:string) => s.match(/\d+(?:[.,/]\d+)*\s*%?/g)?.map(n=>n.replace(/\s/g,"")) ?? [];
  if (numbers([combined, draft?.subject, draft?.body].join(" ")).some(n => !numbers(references).includes(n))) return;
  const words = tokens(references);
  if (![...tokens(reponse)].some(w => words.has(w))) return;
  // Les citations ont servi au contrôle. Seule la reformulation est affichée.
  const readable = (s:string) => s.trim().replace(/\r\n?/g,"\n").replace(/\n{3,}/g,"\n\n");
  const explanation = readable(reponse);
  const next = readable(initiative);
  if (selected.some(p => p.text.length >= 50 && compact(explanation).includes(p.text))) return;
  const text = next && next !== explanation ? explanation + "\n\n" + next : explanation;
  return { text, ...(draft ? {draft} : {}), sources: selected.map(p=>p.source).filter((s,i,a)=>a.findIndex(v=>v.titre===s.titre)===i) };
}

function wantsMail(question:string) {
  const s = fold(question);
  return /\b(?:brouillon|(?:e-?)?mail|courriel|une relance|relance (?:pour|par))\b/.test(s) ||
    /\b(?:manque|manquant\w*|n'a (?:envoye|fourni|transmis) que|(?:recu|envoye) seulement)\b/.test(s) && /\bfacture/.test(s);
}

// Portée limitée à une instance et à un instantané Notion. Ne conserver ni
// question en clair, ni réponse, ni extrait. La clé de session ne quitte pas le serveur.
type Reading = { expires:number; pages:[number,number][] };
const readings = new WeakMap<Document[], Map<string,Reading>>();
const ephemeralKey = randomBytes(32);

function recentReadings(snapshot:Document[], actor:string, question:string) {
  const key = createHmac("sha256",ephemeralKey).update(JSON.stringify([actor,question])).digest("hex");
  let cache = readings.get(snapshot);
  if (!cache) { cache = new Map(); readings.set(snapshot,cache); }
  const entry = cache.get(key);
  if (entry && entry.expires <= Date.now()) cache.delete(key);
  return {
    pages: cache.get(key)?.pages,
    forget: () => cache.delete(key),
    save(passages:Page[]) {
      cache.delete(key);
      if (cache.size >= 32) cache.delete(cache.keys().next().value!);
      cache.set(key,{expires:Date.now()+10*60_000,pages:passages.map(([id,n])=>[id,n])});
    },
  };
}


export function canRemember(question:string) {
  return safe(question,560) && !guard(question);
}

function refersBack(s:string) {
  const q = fold(s).replace(/^brouillon de mail\s*—\s*/,"");
  return /^(?:et\b|pourquoi\s*\??$|maintenant\b|plus (?:court|simple|clair)|simplifie|reformule|developpe|continue|precise|detaille|donne[- ]moi un exemple|un exemple|il (?:me |a |veut)|elle (?:me |a |veut))|\b(?:plus simplement|plus simple|plus court|autrement|ce (?:cas|client|prospect|sujet|point|mail)|cet exemple|cette (?:situation|objection|notion|relance)|le meme|la meme|explique[- ](?:lui|le)|repondre a ca|a ce sujet|la dessus|avec un exemple)\b/.test(q);
}

// Seules les questions du fil courant peuvent lever une ambiguïté.
// Ni la réponse précédente ni les indications de l'utilisateur ne font preuve.
function followUp(input:Question) {
  const current = compact(input.question);
  if (!input.history.length || !(refersBack(current) || /\b(?:19|20)\d{2}\b/.test(current) &&
      search([],input).query !== search([],{question:current,history:[]}).query)) return current;
  const previous:string[] = [];
  for (const turn of input.history.slice(-3).reverse()) {
    if (turn.role!=="user" || !canRemember(turn.text)) return current;
    const topic = compact(turn.text);
    previous.unshift(topic);
    if (!refersBack(topic)) break;
  }
  const combined = current + " (Contexte des questions précédentes — " + previous.join(" / ") + ")";
  return safe(combined,540) && !guard(combined) ? combined : current;
}

function pack(cards:Card[]) {
  const pages = cards.map(({source,pages}) => [source.titre,pages] as const);
  return { pages, stamp:createHash("sha256").update(JSON.stringify(pages)).digest("hex") };
}

export function studyCards(docs:Document[]) {
  return pack(library(docs,{question:"",history:[]}));
}

export async function groundedAnswer(documents:Document[], input:Question, ask:Ask, actor?:string, onInstant?:()=>void):Promise<Reply> {
  const docs = documents.filter(d => d.origin === "notion" && /^Notion(?: ·|$)/.test(d.source));
  if (input.record || guard(input.question)) return message("Reformule sans fiche ni donnée confidentielle.");
  if (asksForHelp(input.question)) return answer(docs,input);
  if (!safe(input.question,560)) return message("Pose une question courte, sans nom, coordonnées, identifiant ni lien externe.");
  const question = followUp(input);
  const contextual = {question,history:[]};
  const {rules,period} = search([],contextual);
  if (rules.gas && !period) return message("À quelle date débute la période d’abonnement au gaz concernée ?");
  const mail = wantsMail(question);
  const cards=library(docs,contextual,mail);
  if (!cards.length) return mail ? message("Je n’ai trouvé aucun modèle validé pour préparer ce mail.") : missing();
  const shown=new Set<number>();
  const visited=new Set<string>();
  const prompt = mail && !/^brouillon de mail/i.test(question) ? "Brouillon de mail — " + question : question;
  if (prompt.length > 560) return message("Raccourcis ta question pour que je puisse la transmettre.");
  const start = listing(cards,prompt,1,3);
  // Si tous les modèles autorisés tiennent dans un paquet, Luna peut
  // choisir et rédiger en une seule fois. Ne jamais lui donner un sous-ensemble.
  if (mail && !start.suite) {
    const complete:Evidence = {...start, tours: 2, passages: []};
    for (const [i,card] of cards.entries()) {
      card.pages.forEach((text,j)=>complete.passages.push([i+1,j+1,card.pages.length,text]));
    }
    if (encodeRequest(complete)) Object.assign(start,complete);
  }
  if (!mail && !rules.gas && !rules.trv && !start.suite && bytes(JSON.stringify(start))<=2820)
    start.stamp = pack(cards).stamp;
  // Seul Harvey choisit les lectures. Réouvrir ses passages pour une question
  // identique, hors mails et suivis. Il reste libre de chercher plus loin.
  const recent = actor && !mail && !input.history.length
    ? recentReadings(documents,actor,prompt) : undefined;
  const previous = recent?.pages;
  const reopened = previous && read(cards,start,{lire:previous},new Set(previous.map(([id])=>id)),visited);
  let packet = reopened ?? start;
  let reused = !!reopened;
  // Ni extrait brut ni modèle non adapté en cas d'échec de rédaction.
  const fallback = () => message(mail
    ? "Je n’ai pas pu vérifier le brouillon. Réessaie en précisant la pièce à demander."
    : "Je n’ai pas pu préparer une explication fiable cette fois. Tu peux reprendre ta question et réessayer.");
  let retried = false;
  try {
    while (encodeRequest(packet)) {
      packet.catalogue.forEach(([id])=>shown.add(id));
      packet.passages.forEach(([id,n])=>{shown.add(id);visited.add(id+"/"+n);});
      const raw=await ask(packet);
      if (!raw) return fallback();
      const action=JSON.parse(raw);
      if (action?.lecture !== undefined) {
        // Reconstituer les pages localement avant tout contrôle des preuves.
        if (!packet.stamp || !action.citations || !Array.isArray(action.lecture)) return fallback();
        const opened = read(cards,packet,{lire:action.lecture},shown,visited);
        if (!opened || JSON.stringify(opened.passages.map(([id,n])=>[id,n]))!==JSON.stringify(action.lecture)) return fallback();
        packet = opened;
      }
      if (reused && (action?.absent===true || action?.relecture===true)) {
        recent?.forget();
        reused = false;
        shown.clear();
        visited.clear();
        packet = {...start,tours:1,stamp:undefined};
        continue;
      }
      reused = false;
      if (action?.absent===true) return missing();
      // Une citation refusée par Hermes n'est jamais affichée. Une seule
      // relecture des mêmes preuves est permise, dans le budget existant.
      if (action?.relecture === true && packet.passages.length && packet.tours && !retried) {
        packet = {...packet,tours:packet.tours-1};
        retried = true;
        continue;
      }
      if (typeof action?.precision === "string") {
        const q = compact(action.precision);
        const check = q.replace(/\bsans (?:nom|coordonnées|identifiant|données? personnelles?)(?: ni (?:nom|coordonnées|identifiant))?/gi,"");
        if (q.length < 12 || q.length > 220 || !q.endsWith("?") || confidential(check) || guard(check) ||
            risky.test(check) || /[0-9€%]|\b(?:nom|prénom|société|contact|référence)\b|identité|qui est/i.test(check)) return missing();
        return message(q);
      }
      if (action?.citations) {
        const passages=packet.passages.map(([id,,,text])=>({source:cards[id-1].source,text}));
        const response=formatReply(raw,passages,question,mail);
        if (!response && packet.tours && !retried && packet.passages.length) {
          retried = true;
          packet = {...packet,tours:0};
          continue;
        }
        if (!response) {
          recent?.forget();
          return fallback();
        }
        // A quick explanation needs the edition stamp again on repeat requests.
        // Its evidence is validated exactly like any other first reading.
        if (action.instant === true && action.lecture) onInstant?.();
        else recent?.save(packet.passages);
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
