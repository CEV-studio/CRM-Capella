import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { belgium, fold, restricted } from "../src/lib/harvey/filters.mjs";

const app = dirname(dirname(fileURLToPath(import.meta.url)));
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

export async function buildIndex(root, output) {
  const ignored = [];
  const documents = [];
  const seen = new Set();
  async function visit(dir) {
    for (const entry of (await readdir(dir, { withFileTypes: true })).sort((a,b) => a.name.localeCompare(b.name))) {
      const path = join(dir, entry.name);
      const file = relative(root, path).split(sep).join("/");
      if (entry.isDirectory()) { await visit(path); continue; }
      if (!entry.isFile() || !/\.(md|markdown|txt)$/i.test(file) || entry.name.startsWith(".")) {
        ignored.push({ file, reason: "format exclu ou lien" });
        continue;
      }
      const bytes = await readFile(path);
      try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/\r\n?/g, "\n").trim();
        const doc = parseFile(file, text);
        const hash = createHash("sha256").update(JSON.stringify({ ...doc, file: undefined })).digest("hex");
        if (seen.has(hash)) throw Error("doublon");
        seen.add(hash);
        documents.push(doc);
      } catch (error) {
        ignored.push({ file, reason: error.message });
      }
    }
  }
  const stat = await lstat(root).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (stat?.isDirectory()) await visit(root);
  else ignored.push({ file: "corpus/", reason: stat ? "lien ou chemin invalide" : "absent" });

  const active = await publishIndex(output, documents, "local");
  for (const doc of documents) {
    if (!active.includes(doc)) ignored.push({ file: doc.file, reason: "remplacée" });
  }
  return { indexed: active.map(d => d.file), ignored };
}

export function activeDocuments(documents) {
  const replaced = new Set(documents.filter(d => d.statut === "corrige").map(d => key(d.remplace)));
  return documents.filter(d =>
    !replaced.has(key(d.file)) && (d.statut === "corrige" || !replaced.has(key(d.titre))));
}

// Chaque import remplace sa propre collection. Les anciennes fiches sans
// marqueur sont celles du corpus local. Ne rien publier en cas d'erreur.
export async function publishIndex(output, documents, origin) {
  const previous = await readFile(output, "utf8").then(JSON.parse, error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const retained = previous.filter(d => (d.origin ?? "local") !== origin);
  const active = activeDocuments(documents);
  await mkdir(dirname(output), { recursive: true, mode: 0o700 });
  const temp = output + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temp, JSON.stringify([...retained, ...active]), { mode: 0o600, flag: "wx" });
    await rename(temp, output);
  } finally {
    await unlink(temp).catch(() => {});
  }
  return active;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await buildIndex(join(app, "..", "corpus"), join(app, ".harvey", "index.json"));
  console.log(JSON.stringify(result, null, 2));
}
