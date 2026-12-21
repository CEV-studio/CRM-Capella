import "server-only";
import { readNotion } from "./notion.mjs";
import { activeDocuments } from "./documents.mjs";
import { harveyProduction } from "./preview";
import type { Document } from "./search";

// Une instance chaude partage une seule lecture et ne publie jamais un arbre partiel.
let snapshot: Document[] | undefined;
let refreshAt = 0;
let reading: Promise<Document[]> | undefined;

export async function documents(): Promise<Document[]> {
  const token = process.env.HARVEY_NOTION_TOKEN;
  if (!token || !harveyProduction()) throw Error("Configuration Harvey absente");
  if (snapshot && Date.now() < refreshAt) return snapshot;
  reading ??= readNotion({ token })
    .then(({ documents }) => {
      const next: Document[] = activeDocuments(documents);
      snapshot = next;
      refreshAt = Date.now() + 15 * 60_000;
      return next;
    })
    .catch(() => {
      // Une fiche peut avoir été retirée. Ne jamais prolonger un cache expiré.
      snapshot = undefined;
      throw Error("Synchronisation indisponible");
    })
    .finally(() => { reading = undefined; });
  return reading;
}
