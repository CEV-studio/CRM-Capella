import { randomUUID } from "node:crypto";
import { studyRecipient } from "@/lib/harvey/study";
import { studyCards } from "@/lib/harvey/grounded";
import { harveyProduction } from "@/lib/harvey/preview";
import { documents } from "@/lib/harvey/index";
import { envelope } from "@/lib/harvey/relay";

export const maxDuration = 120;
const headers = { "Cache-Control":"private, no-store" };

export async function POST(request:Request) {
  const target = harveyProduction() && studyRecipient(request);
  if (!target) return new Response(null,{status:403,headers});
  try {
    // Aucun paramètre de lecture, ni lien, identifiant Notion ou donnée CRM.
    const book = studyCards(await documents());
    const text = JSON.stringify(book);
    if (!book.pages.length || Buffer.byteLength(text)>1_000_000) throw Error();
    const id = randomUUID();
    const {payload} = envelope(target,id,text);
    return Response.json({id,payload},{headers});
  } catch {
    return new Response(null,{status:503,headers});
  }
}
