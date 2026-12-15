import type { Passage } from "./search";

// Constructeur commun au serveur et à l'aperçu hors ligne. Aucun accès aux clés.
export function lunaRequest(instructions: string, question: string, passage: Passage, draft: boolean) {
  const input = JSON.stringify({ question, draft, passage: { type: passage.source.type, text: passage.text } });
  if (Buffer.byteLength(instructions) + Buffer.byteLength(input) > 8192) return null;
  return {
    model: "gpt-6-luna",
    reasoning: { effort: "medium" },
    store: false,
    max_output_tokens: 1200,
    text: { format: { type: "json_object" } },
    instructions, input,
  };
}

export function outputText(response: unknown): string | null {
  if (!response || typeof response !== "object" || !("status" in response) ||
      response.status !== "completed" || !("output" in response) || !Array.isArray(response.output)) return null;
  const messages = response.output.filter(item => item?.type === "message" && item.role === "assistant");
  if (messages.length !== 1 || !Array.isArray(messages[0].content) || messages[0].content.length !== 1) return null;
  const part = messages[0].content[0];
  return part?.type === "output_text" && typeof part.text === "string" ? part.text : null;
}
