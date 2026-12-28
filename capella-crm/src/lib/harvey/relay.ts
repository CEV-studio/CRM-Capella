import "server-only";
import { createHash, createPublicKey, createCipheriv, createDecipheriv, publicEncrypt, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { createClient } from "@/lib/supabase/server";
import { harveyProduction } from "./preview";
import { encodeRequest, type Evidence } from "./grounded";

export function envelope(publicKey: string, ticket: string, content: string) {
  const key = randomBytes(32);
  const wrapped = publicEncrypt({ key: publicKey, oaepHash: "sha256" }, key);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from("request:" + ticket));
  const body = Buffer.concat([wrapped, iv, cipher.update(content, "utf8"), cipher.final(), cipher.getAuthTag()]);
  return {
    payload: body.toString("base64"),
    open(reply: string) {
      const bytes = Buffer.from(reply, "base64");
      if (bytes.length < 29 || bytes.length > 6500) throw Error("Taille de réponse invalide");
      const received = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
      received.setAAD(Buffer.from("reply:" + ticket));
      received.setAuthTag(bytes.subarray(-16));
      return Buffer.concat([received.update(bytes.subarray(12, -16)), received.final()]).toString("utf8");
    },
  };
}

// Ce signal est indicatif. Il ne contient ni ticket ni information métier.
// Seul le relais authentifié peut récupérer une requête chiffrée.
async function wake(key:string) {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/,"");
  const apikey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!base || !apikey) return;
  const der = createPublicKey(key).export({type:"spki",format:"der"});
  const topic = createHash("sha256").update("wake-v1:").update(der).digest("hex");
  await fetch(base+"/realtime/v1/api/broadcast",{
    method:"POST", signal:AbortSignal.timeout(1500), redirect:"error", cache:"no-store",
    headers:{apikey, "Content-Type":"application/json"},
    body:JSON.stringify({messages:[{topic,event:"wake",payload:{},private:false}]}),
  });
}

export async function askHermes(evidence: Evidence): Promise<string | null> {
  if (!harveyProduction()) return null;
  const content = encodeRequest(evidence);
  if (!content) return null;
  const client = await createClient();
  const deadline = AbortSignal.timeout(42_000);
  const exchange = async (action: "info" | "ask" | "result", ticket?: string, data?: string) => {
    const response = await client.rpc("harvey_pilot_crm", { action, ticket, data }).abortSignal(deadline);
    if (response.error) throw Error("Relais indisponible");
    return response.data;
  };
  const info = await exchange("info");
  if (!info?.key || info.mode !== "continuous") return null;
  const id = randomUUID();
  const packet = envelope(info.key, id, content);
  // Back off only when admission is refused. Never resubmit an accepted job.
  const admissionEnd=Date.now()+8500;
  for(let retry=0; ; retry++) {
    const status=await exchange("ask",id,packet.payload);
    if(status?.accepted===true) break;
    const hint=status?.retry_ms;
    const delay=typeof hint==='number'&&Number.isInteger(hint)&&hint>0
      ? Math.min(3000,Math.max(100,hint)) : Math.min(1000,250*(retry+1));
    if(retry>=11 || Date.now()+delay>admissionEnd) return null;
    await wait(delay,undefined,{signal:deadline});
  }
  void wake(info.key).catch(()=>undefined);
  // Réduire le délai d'affichage en fin de génération sans multiplier les
  // lectures sur un traitement long. Le délai entre demandes reste côté SQL.
  const started = Date.now();
  while (!deadline.aborted) {
    const elapsed = Date.now() - started;
    await wait(elapsed < 700 ? 145 : elapsed < 1800 ? 270 : elapsed < 8500 ? 420 : 800, undefined, { signal: deadline });
    const data = await exchange("result", id);
    if (!data?.reply) continue;
    const result = packet.open(data.reply);
    if (result === "HORS_PERIMETRE") return null;
    return result;
  }
  return null;
}
