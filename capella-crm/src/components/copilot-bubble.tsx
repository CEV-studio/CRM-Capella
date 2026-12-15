"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowUp, BookOpen, Check, Copy, FileText, Mail, MessageCircleMore, RotateCcw, X } from "lucide-react";
import { CapellaStar } from "@/components/brand";
import { currentRecord, type Reply, type Turn } from "@/lib/harvey/types";

const labels = { marche: "Règle de marché", procedure: "Procédure Capella", playbook: "Playbook" };
const storageKey = "harvey.open";
type Exchange = { question: string; reply: Reply; linked: boolean };

function Draft({ draft }: { draft: NonNullable<Reply["draft"]> }) {
  const [status, setStatus] = useState("Copier le brouillon");
  async function copy() {
    try {
      await navigator.clipboard.writeText("Objet : " + draft.subject + "\n\n" + draft.body);
      setStatus("Copié");
    } catch {
      setStatus("Sélectionnez le texte pour le copier");
    }
  }
  return <div className="mt-3 rounded-xl border border-navy-200 p-3">
    <strong className="block border-b border-navy-100 pb-2">{draft.subject}</strong>
    <p className="mt-2 whitespace-pre-wrap">{draft.body}</p>
    <button type="button" className="mt-3 flex items-center gap-2 text-xs font-semibold text-star-800" onClick={copy}>
      {status === "Copié" ? <Check size={15}/> : <Copy size={15}/>} {status}
    </button>
  </div>;
}

function ExchangeView({ entry }: { entry: Exchange }) {
  const { question, reply, linked } = entry;
  return <div className="space-y-3">
    <div className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-star-700 px-3.5 py-2.5 text-white">
      {linked && <span className="mb-1 flex items-center gap-1 text-xs"><FileText size={13}/> Contexte autorisé</span>}
      <p className="whitespace-pre-wrap">{question}</p>
    </div>
    <div className="rounded-2xl rounded-bl-sm border border-navy-200 bg-white p-3.5">
      <p className="whitespace-pre-wrap">{reply.text}</p>
      {reply.draft && <Draft draft={reply.draft}/>}
      {reply.sources.map(s => <div key={s.titre} className="mt-3 border-t border-navy-100 pt-2 text-xs leading-5 text-navy-600">
        <div className="font-semibold text-star-800">{labels[s.type]}</div>
        {s.titre} · {s.source} · {s.date || s.version}
        {s.effet && <div>En vigueur à partir du {s.effet}</div>}
      </div>)}
    </div>
  </div>;
}

export function CopilotBubble() {
  const path = usePathname();
  const record = currentRecord(path);
  const [open, setOpen] = useState(false);
  const [linkedTo, setLinkedTo] = useState("");
  const [entries, setEntries] = useState<Exchange[]>([]);
  const [pending, setPending] = useState("");
  const [question, setQuestion] = useState("");
  const [mail, setMail] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const linked = Boolean(record && linkedTo === path);

  useEffect(() => {
    const restore = requestAnimationFrame(() => {
      try { setOpen(sessionStorage.getItem(storageKey) === "1"); } catch { /* Mode mémoire */ }
    });
    return () => { cancelAnimationFrame(restore); request.current?.abort(); };
  }, []);

  useEffect(() => {
    if (open && feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [open, entries, pending]);

  // Le consentement ne suit jamais une navigation, même en revenant sur la fiche.
  const [lastPath, setLastPath] = useState(path);
  if (lastPath !== path) {
    setLastPath(path);
    setLinkedTo("");
  }

  function toggle(value: boolean) {
    setOpen(value);
    try { sessionStorage.setItem(storageKey, value ? "1" : "0"); } catch { /* Mode mémoire */ }
    requestAnimationFrame(() => (value ? field : launcher).current?.focus());
  }

  function reset() {
    request.current?.abort();
    request.current = null;
    setEntries([]);
    setQuestion("");
    setPending("");
    setLinkedTo("");
    setMail(false);
    field.current?.focus();
  }

  async function submit() {
    if (!question.trim() || request.current) return;
    const prompt = (mail ? "Brouillon de mail — " : "") + question.trim();
    const history: Turn[] = entries.slice(-2).filter(e => !e.linked).flatMap(e => [
      { role: "user", text: e.question },
      { role: "assistant", text: e.reply.text },
    ]);
    const controller = new AbortController();
    request.current = controller;
    setQuestion("");
    setMail(false);
    setPending(prompt);
    let reply: Reply;
    try {
      const response = await fetch("/api/harvey", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ question: prompt, history, useRecord: linked, record: linked ? record : undefined }),
      });
      const result = await response.json();
      reply = result.text ? result : { text: "Accès à Harvey refusé.", sources: [] };
    } catch {
      reply = { text: "Impossible de joindre Harvey. Vérifiez votre connexion et votre session.", sources: [] };
    }
    if (controller.signal.aborted) return;
    request.current = null;
    setEntries(previous => [...previous, { question: prompt, reply, linked }]);
    setPending("");
  }

  if (!open) return <button ref={launcher} type="button" aria-label="Ouvrir Harvey" title="Harvey · Copilote commercial"
    className="fixed right-4 bottom-4 z-40 grid size-14 place-items-center rounded-full bg-star-700 text-white shadow-lg ring-2 ring-white transition-colors hover:bg-star-800 sm:right-6 sm:bottom-6 print:hidden"
    onClick={() => toggle(true)}><MessageCircleMore size={27}/></button>;

  return <section role="dialog" aria-label="Harvey, copilote commercial"
    className="fixed right-2 bottom-2 z-50 flex h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-2xl border border-navy-200 bg-white text-sm text-navy-800 shadow-2xl sm:right-6 sm:bottom-6 sm:h-[min(560px,calc(100dvh-3rem))] sm:w-[380px] print:hidden"
    onKeyDown={e => { if (e.key === "Escape") toggle(false); }}>
    <header className="flex items-center gap-3 border-b border-navy-200 px-4 py-3">
      <CapellaStar className="size-9"/>
      <div className="grow">
        <h2 className="text-base font-bold">Harvey</h2>
        <p className="text-xs text-navy-600">Copilote<span className="hidden sm:inline"> commercial</span> · France pro</p>
      </div>
      <button type="button" aria-label="Effacer la conversation" title="Effacer la conversation" onClick={reset} className="rounded-lg p-2 text-navy-600 hover:bg-navy-100"><RotateCcw size={17}/></button>
      <button type="button" aria-label="Fermer Harvey" onClick={() => toggle(false)} className="rounded-lg p-2 hover:bg-navy-100"><X size={20}/></button>
    </header>
    <div ref={feed} role="log" aria-label="Conversation" className="scroll-slim min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-surface p-4 leading-relaxed wrap-anywhere">
      {!entries.length && !pending && <div className="space-y-3 pt-3">
        <h3 className="text-lg font-semibold">Comment puis-je vous aider ?</h3>
        <p className="text-navy-600">Je m’appuie sur les fiches Capella disponibles. Décrivez la situation sans nom ni référence client.</p>
        {[[false, "Poser une question métier"], [true, "Préparer un brouillon de mail"]].map(([value, label]) =>
          <button key={String(label)} type="button" aria-pressed={mail === value}
            className="flex w-full items-center gap-3 rounded-xl border border-navy-200 bg-white px-3.5 py-3 text-left font-medium hover:border-star-500 aria-pressed:border-star-600 aria-pressed:bg-star-50 aria-pressed:text-star-900"
            onClick={() => { setMail(Boolean(value)); field.current?.focus(); }}>
            {value ? <Mail size={18}/> : <BookOpen size={18}/>} {label}
          </button>)}
      </div>}
      {entries.map((entry, i) => <ExchangeView key={i} entry={entry}/>)}
      {pending && <><p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl bg-star-700 px-3 py-2 text-white">{pending}</p>
        <p role="status" className="text-navy-600">Harvey consulte les fiches…</p></>}
    </div>
    <form className="space-y-2 border-t border-navy-200 p-3" onSubmit={e => { e.preventDefault(); void submit(); }}>
      {record && <label className="flex items-center gap-2 text-xs font-medium">
        <input type="checkbox" className="size-4 accent-star-700" checked={linked} disabled={!!pending}
          onChange={e => setLinkedTo(e.target.checked ? path : "")}/>Utiliser la fiche en cours
      </label>}
      <div className="flex items-end gap-2 rounded-xl border border-navy-300 p-2 focus-within:border-star-600">
        <textarea ref={field} rows={2} maxLength={1450} value={question} aria-label="Message pour Harvey"
          className="min-w-0 flex-1 resize-none px-1 py-0.5 text-base outline-none sm:text-sm"
          placeholder={mail ? "Décrivez la situation du client…" : "Votre question à Harvey…"}
          onChange={e => setQuestion(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}/>
        <button type="submit" aria-label="Demander à Harvey" disabled={!!pending || !question.trim()}
          className="grid size-9 place-items-center rounded-full bg-star-700 text-white hover:bg-star-800 disabled:bg-navy-200 disabled:text-navy-600"><ArrowUp size={19}/></button>
      </div>
      <p className="text-center text-xs text-navy-600">Brouillon à relire, rien n’est envoyé.</p>
    </form>
  </section>;
}
