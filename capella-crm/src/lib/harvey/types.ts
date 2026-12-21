export type Source = {
  titre: string;
  type: "marche" | "procedure" | "playbook";
  date?: string;
  version?: string;
  source: string;
  url?: string;
  effet?: string;
};

export type Reply = {
  remember?: boolean;
  text: string;
  sources: Source[];
  draft?: { subject: string; body: string };
};

export type RecordRef = { kind: "prospect" | "affaire"; id: string };
export const conversationLifetime = 24 * 60 * 60_000;
export type Turn = { at?: number; role: "user" | "assistant"; text: string };
export type Question = { question: string; history: Turn[]; record?: RecordRef };

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function currentRecord(path: string): RecordRef | undefined {
  const match = path.match(/^\/(prospection|popup\/prospect|conversion)\/([^/]+)\/?$/);
  if (!match || !uuid.test(match[2])) return;
  return { kind: match[1] === "conversion" ? "affaire" : "prospect", id: match[2] };
}

export function parseQuestion(input: unknown): Question | null {
  if (!input || typeof input !== "object") return null;
  const { question, history = [], useRecord, record } = input as Record<string, unknown>;
  if (typeof question !== "string" || !question.trim() || question.length > 1500 ||
      !Array.isArray(history) || history.length > 4 ||
      history.some(t => !t || !["user", "assistant"].includes(t.role) ||
        typeof t.text !== "string" || t.text.length > 1500)) return null;
  const now = Date.now();
  const recent = history.slice(-3).map(({role, text, at}) => ({role, text, at}));
  // Une rupture de chronologie invalide le fil plutôt que de rattacher une ancienne question.
  const valid = recent.every((t,i) => t.role === "user" && Number.isSafeInteger(t.at) &&
    t.at <= now && now - t.at < conversationLifetime && (!i || t.at >= recent[i-1].at));
  const parsed: Question = { question: question.trim(), history: valid ? recent : [] };
  if (useRecord === true) {
    if (!record || typeof record !== "object") return null;
    const { kind, id } = record as RecordRef;
    if ((kind !== "prospect" && kind !== "affaire") || typeof id !== "string" || !uuid.test(id)) return null;
    parsed.record = { kind, id };
  } else if (record !== undefined) return null;
  return parsed;
}
