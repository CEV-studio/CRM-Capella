import { belgium, fold, restricted } from "./filters.mjs";

const clean = value => value.replace(/[*_#]/g, "").trim();
const key = value => fold(value).replace(/[^a-z0-9]+/g, " ").trim();

function metadata(text) {
  if (!text.startsWith("---\n")) return [{}, text];
  const header = text.match(/^---\n([\s\S]*?)\n---[ \t]*\n/);
  if (!header) throw Error("en-tête incomplet");
  const fields = Object.create(null);
  for (const line of header[1].split("\n")) {
    if (!line.trim() || line.trim().startsWith("#")) continue;
    const match = line.match(/^([^:]+):\s*(.+)$/);
    if (!match || key(match[1]) in fields) throw Error("en-tête non scalaire ou ambigu");
    fields[key(match[1])] = match[2].trim().replace(/^(['"])(.*)\1$/, "$2");
  }
  return [fields, text.slice(header[0].length).trim()];
}

export function parseFile(file, text, fields) {
  if (restricted(file + "\n" + text) || /!\[.*?\]\(|<img\b|data:image/i.test(text))
    throw Error("contenu sensible, instruction suspecte ou image");
  if (/[\u0000-\u0008\u000e-\u001f\ufffd]/.test(text)) throw Error("texte illisible");
  const [meta, body] = fields ? [fields, text] : metadata(text);
  const name = file.split("/").pop().replace(/\.[^.]+$/, "");
  const title = meta.titre || clean(body.match(/^#\s+(.+)$/m)?.[1] || name);
  const path = key(file);
  const playbook = /courtage france|prospection et playbook|templates de mails|\bplaybook\b/.test(path);
  const type = key(meta.type || (playbook ? "playbook" :
    /procedure|fiches (?:pratiques|solutions)|catalogue offres|guide interne/.test(path) ? "procedure" : "marche"));
  const status = key(meta.statut || "valide");
  if (!body || !title || title.length > 200 || !["marche", "procedure", "playbook"].includes(type)
      || !["valide", "corrige", "archive"].includes(status)) throw Error("fiche invalide");
  if (status === "archive") throw Error("archive");
  if ((meta.perimetre && key(meta.perimetre) !== "fr pro") || belgium(file + "\n" + text)) throw Error("hors périmètre");
  const date = meta.date || body.match(/^(?:date|mis[e]? à jour)\s*:\s*([^\n]+)/im)?.[1]
    || name.match(/\b20\d\d-\d\d-\d\d\b/)?.[0];
  const version = meta.version || body.match(/^version\s*:\s*([^\n]+)/im)?.[1] || name.match(/\bv\d+(?:\.\d+)*\b/i)?.[0];
  if (!date && !version) throw Error("date ou version absente");
  const source = meta.source || file.split("/")[0].replace(/\.[^.]+$/, "");
  const url = meta.url || meta["source url"];
  if (url && !/^https:\/\/[^/\s]+(?:\/\S*)?$/.test(url)) throw Error("URL de source invalide");
  if (/^(?:cre|bofip)\b/i.test(source)) {
    if (!url) throw Error("URL officielle absente");
    const domain = /^cre\b/i.test(source) ? "cre.fr" : "bofip.impots.gouv.fr";
    const { hostname } = new URL(url);
    if (hostname !== domain && !hostname.endsWith("." + domain)) throw Error("URL non officielle");
  }
  const replaces = meta.remplace;
  if (status === "corrige" && !replaces) throw Error("ancienne fiche non précisée");
  const situation = meta.situation || clean(body.match(/^[#* \t]*situation\b[* \t:]*\n?([\s\S]*?)(?=\n(?:#|\*\*|\s*\n|contexte|infos? |marche |objet|mail|corps)|$)/im)?.[1] || "");
  if (type === "playbook" && !situation) throw Error("situation absente");
  if (type === "playbook" && body.length > 6000) throw Error("séparer les fiches du playbook");
  return {
    file, titre: title, type, perimetre: "fr-pro", date, version, source, url,
    statut: status, remplace: replaces, effet: meta.effet || meta["date effet"], situation, body,
  };
}

export function activeDocuments(documents) {
  const replaced = new Set(documents.filter(d => d.statut === "corrige").map(d => key(d.remplace)));
  return documents.filter(d =>
    !replaced.has(key(d.file)) && (d.statut === "corrige" || !replaced.has(key(d.titre))));
}
