import "server-only";
import { createCipheriv, createDecipheriv, publicEncrypt, randomBytes, randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { createClient } from "@/lib/supabase/server";
import { harveyProduction, previewCredentials } from "./preview";
import { isGeneralPrompt } from "./general";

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

export async function askHermes(question: string): Promise<string | null> {
  if (!isGeneralPrompt(question)) return null;
  const rpc = previewCredentials() ? "harvey_preview_crm" : harveyProduction() ? "harvey_pilot_crm" : null;
  if (!rpc) return null;
  const client = await createClient();
  const deadline = AbortSignal.timeout(42_000);
  const exchange = async (action: "info" | "ask" | "result", ticket?: string, data?: string) => {
    const response = await client.rpc(rpc, { action, ticket, data }).abortSignal(deadline);
    if (response.error) throw Error("Relais indisponible");
    return response.data;
  };
  const info = await exchange("info");
  if (!info?.key || info.mode !== "continuous") return null;
  const id = randomUUID();
  const packet = envelope(info.key, id, question);
  if (!(await exchange("ask", id, packet.payload))?.accepted) return null;
  while (!deadline.aborted) {
    await wait(800, undefined, { signal: deadline });
    const data = await exchange("result", id);
    if (!data?.reply) continue;
    const result = packet.open(data.reply);
    if (result === "HORS_PERIMETRE") return null;
    return result;
  }
  return null;
}
