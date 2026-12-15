import { readFile, writeFile, rename, unlink } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { guard } from "../src/lib/harvey/filters.mjs";
import { search } from "../src/lib/harvey/search.ts";
import { lunaRequest } from "../src/lib/harvey/luna.ts";
import { SYSTEM } from "../src/lib/harvey/prompt.ts";

// Aucun import de la route réseau. Aucun argument libre dans l'historique du terminal.
const mail = process.argv[2] === "--mail";
const question = mail
  ? "Brouillon de mail — Le client n’a envoyé que sa facture d’électricité, il me manque le gaz."
  : "Qu’est-ce que le TURPE ?";
const directory = new URL("../.harvey/", import.meta.url);
const target = new URL(mail ? "luna-mail.txt" : "luna-question.txt", directory);
const temp = new URL(randomUUID() + ".tmp", directory);
try {
  const documents = JSON.parse(await readFile(new URL("index.json", directory), "utf8"));
  const { passages, draft } = search(documents, { question, history: [] });
  if (guard(question) || !passages.length || draft !== mail) throw Error();
  const request = lunaRequest(SYSTEM, question, passages[0], draft);
  if (!request) throw Error();
  await writeFile(temp, JSON.stringify(request, null, 2), { flag: "wx", mode: 0o600 });
  await rename(temp, target);
  console.log("Aperçu prêt sur ce poste. Aucun envoi.");
} catch {
  console.error("Aperçu non généré. Vérifiez l’index local et la présence d’une fiche adaptée.");
  process.exitCode = 1;
} finally {
  await unlink(temp).catch(() => {});
}
