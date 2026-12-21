import "server-only";
import { createHash, createPublicKey, verify } from "node:crypto";

// Empreintes publiques du profil Harvey uniquement. Aucune clé privée dans Atlas.
const sign = "eecc07c4de40f3032d4a9720bd4afccdf36efa5702361e50dadfcab51aea6a30";
const receive = "cc719545baa4136cec4c9164caca5a3e5b15f84374f49ec474a934bb4148326d";

export function studyRecipient(request:Request) {
  const headers = request.headers;
  const time = headers.get("x-study-at") ?? "";
  if (request.method !== "POST" || Number(headers.get("content-length") ?? 0)!==0 || headers.has("cookie") ||
      headers.has("sec-fetch-site") || !/^\d{10}$/.test(time) ||
      Math.abs(Date.now()-Number(time)*1000)>60_000) return;
  const key = (name:string, fingerprint:string) => {
    const der = Buffer.from(headers.get(name) ?? "","base64");
    if (der.length>512 || createHash("sha256").update(der).digest("hex")!==fingerprint) throw Error();
    return createPublicKey({key:der,format:"der",type:"spki"});
  };
  try {
    const signature = Buffer.from(headers.get("x-study-proof") ?? "","base64");
    if (signature.length!==64 || !verify(null,Buffer.from("harvey:fr:study:v1:"+time),
      key("x-study-sign",sign),signature)) return;
    return key("x-study-receive",receive).export({format:"pem",type:"spki"}).toString();
  } catch { return; }
}
