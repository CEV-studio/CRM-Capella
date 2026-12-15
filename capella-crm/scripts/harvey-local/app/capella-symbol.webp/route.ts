import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

export async function GET() {
  const symbol = await readFile(resolve(process.cwd(), "public/capella-symbol.webp"));
  return new Response(new Uint8Array(symbol), { headers: { "Content-Type": "image/webp" } });
}
