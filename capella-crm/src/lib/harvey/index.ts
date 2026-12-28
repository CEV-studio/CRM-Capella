import "server-only";
import { unstable_cache } from "next/cache";
import { readNotion } from "./notion.mjs";
import { activeDocuments } from "./documents.mjs";
import { harveyProduction } from "./preview";
import type { Document } from "./search";

const interval = 15 * 60_000;
type Edition = { slot: number; refreshedAt:number; documents: Document[] };
let snapshot: Edition | undefined;
let reading: { slot: number; promise: Promise<Edition> } | undefined;

// /veille and /harvey may run on different instances. Share the filtered
// Notion library only. Never cache credentials, questions or replies.
function edition(slot:number){
  return unstable_cache(async ():Promise<Edition> => {
    const token = process.env.HARVEY_NOTION_TOKEN;
    if (!token || !harveyProduction()) throw Error("Configuration Harvey absente");
    const {documents} = await readNotion({token});
    const selected:Document[]=activeDocuments(documents);
    return {slot,refreshedAt:Date.now(),documents:selected};
  },["harvey-notion-fr-v1",process.env.VERCEL_DEPLOYMENT_ID || "local",String(slot)],
    {revalidate:interval/1000})();
}

async function currentEdition():Promise<Edition>{
  if(!harveyProduction())throw Error("Configuration Harvey absente");
  // A new key at each boundary prevents stale-while-revalidate from
  // exposing a withdrawn page. Never serve a prior edition on failure.
  for(let n=0;n<2;n++){
    const slot=Math.floor(Date.now()/interval);
    if(snapshot?.slot===slot)return snapshot;
    if(reading?.slot!==slot){
      snapshot=undefined;
      const promise=edition(slot).finally(()=>{
        if(reading?.slot===slot)reading=undefined;
      });
      reading={slot,promise};
    }
    try{
      const data=await reading.promise;
      if(data.slot!==slot||!Number.isFinite(data.refreshedAt)||!Array.isArray(data.documents))throw Error();
      if(Math.floor(Date.now()/interval)!==slot)continue;
      snapshot=data;
      return data;
    }catch{throw Error("Synchronisation indisponible");}
  }
  throw Error("Synchronisation indisponible");
}

export async function documents():Promise<Document[]>{
  return (await currentEdition()).documents;
}

export async function librarySummary(){
  const {documents,refreshedAt}=await currentEdition();
  const {studyCards}=await import("./grounded");
  const {pages}=studyCards(documents);
  return {refreshedAt,cards:pages.length,passages:pages.reduce((n,[,parts])=>n+parts.length,0)};
}
