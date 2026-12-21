import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { activeDocuments, parseFile } from "../src/lib/harvey/documents.mjs";
export { activeDocuments, parseFile };

const app = dirname(dirname(fileURLToPath(import.meta.url)));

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
