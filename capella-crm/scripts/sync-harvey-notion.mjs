import { fileURLToPath, pathToFileURL } from "node:url";
import { setTimeout as wait } from "node:timers/promises";
import { activeDocuments, publishIndex } from "./index-harvey.mjs";
import { readNotion } from "../src/lib/harvey/notion.mjs";

const output = fileURLToPath(new URL("../.harvey/index.json", import.meta.url));

export async function syncNotion({ token, index = output, request = fetch, sleep = wait, audit = false }) {
  const { documents, excluded, reasons } = await readNotion({ token, request, sleep });
  if (audit) {
    const indexed = activeDocuments(documents).length;
    const replaced = documents.length - indexed;
    if (replaced) reasons["Fiche remplacée"] = replaced;
    return { indexed, excluded: excluded + replaced, reasons };
  }
  const active = await publishIndex(index, documents, "notion");
  return { indexed: active.length, excluded: excluded + documents.length - active.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const audit = process.argv.includes("--audit");
    const { indexed, excluded, reasons } = await syncNotion({ token: process.env.HARVEY_NOTION_TOKEN, audit });
    if (audit) {
      console.log("Fiches admissibles : %d\nFiches exclues : %d", indexed, excluded);
      for (const [label, count] of Object.entries(reasons)) console.log("%s : %d", label, count);
    } else console.log("Fiches indexées : %d\nFiches exclues : %d", indexed, excluded);
  } catch {
    // Les erreurs réseau peuvent contenir des URL, en-têtes ou corps de réponse.
    console.error("Synchronisation impossible. Index inchangé.");
    process.exitCode = 1;
  }
}
