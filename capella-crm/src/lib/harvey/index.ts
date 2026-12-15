import "server-only";
import { readNotion } from "./notion.mjs";
import { activeDocuments } from "./documents.mjs";
import { harveyProduction, previewCredentials } from "./preview";
import type { Document } from "./search";

// Une instance chaude partage une seule lecture et ne publie jamais un arbre partiel.
let snapshot: Document[] | undefined;
let refreshAt = 0;
let reading: Promise<Document[]> | undefined;

export async function documents(): Promise<Document[]> {
  const token = process.env.HARVEY_NOTION_TOKEN;
  if (!token || (!previewCredentials() && !harveyProduction())) throw Error("Configuration Harvey absente");
  if (snapshot && Date.now() < refreshAt) return snapshot;
  reading ??= readNotion({ token })
    .then(({ documents }) => {
      const next: Document[] = activeDocuments(documents);
      snapshot = next;
      refreshAt = Date.now() + 15 * 60_000;
      return next;
    })
    .catch(() => {
      if (!snapshot) throw Error("Synchronisation indisponible");
      refreshAt = Date.now() + 60_000;
      return snapshot;
    })
    .finally(() => { reading = undefined; });
  return reading;
}
