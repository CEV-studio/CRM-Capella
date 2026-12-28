"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, BookOpen, Check, Copy, Mail, MessageCircleMore, RotateCcw, X } from "lucide-react";
import { CapellaStar } from "@/components/brand";
import { conversationLifetime, type Reply, type Turn } from "@/lib/harvey/types";

const storageKey = "harvey.open";
type Exchange = { at: number; question: string; reply: Reply };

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
  const { question, reply } = entry;
  return <div data-exchange className="space-y-3">
    <div className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-br-sm bg-star-700 px-3.5 py-2.5 text-white">
      <p className="whitespace-pre-wrap">{question}</p>
    </div>
    <div className="rounded-2xl rounded-bl-sm border border-navy-200 bg-white p-3.5">
      <p className="whitespace-pre-wrap">{reply.text}</p>
      {reply.draft && <Draft draft={reply.draft}/>}
    </div>
  </div>;
}

export function CopilotBubble() {
  const [open, setOpen] = useState(false);
  const [entries, setEntries] = useState<Exchange[]>([]);
  const [pending, setPending] = useState("");
  const [question, setQuestion] = useState("");
  const [mail, setMail] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const feed = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const preparedAt = useRef(0);
  const [expires, setExpires] = useState(0);

  useEffect(() => {
    if (!expires) return;
    const expire = () => {
      if (Date.now() < expires) return;
      request.current?.abort();
      request.current = null;
      setEntries([]);
      setPending("");
      setQuestion("");
      setMail(false);
      setExpires(0);
    };
    const timer = window.setTimeout(expire, Math.max(0,expires - Date.now()));
    document.addEventListener("visibilitychange",expire);
    window.addEventListener("pageshow",expire);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange",expire);
      window.removeEventListener("pageshow",expire);
    };
  },[expires]);

  useEffect(() => {
    const restore = requestAnimationFrame(() => {
      try { setOpen(sessionStorage.getItem(storageKey) === "1"); } catch { /* Mode mémoire */ }
    });
    return () => { cancelAnimationFrame(restore); request.current?.abort(); };
  }, []);

  useEffect(() => {
    // Anticiper la lecture dès que le CRM est visible. L'ouverture de la
    // bulle reste prioritaire et réutilise la même préparation, sans modèle.
    const prepare = () => {
      if (document.hidden || Date.now() - preparedAt.current < 5 * 60_000) return;
      preparedAt.current = Date.now();
      void fetch("/api/harvey", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prepare: true }),
      }).then(r => { if (!r.ok) preparedAt.current = 0; })
        .catch(() => { preparedAt.current = 0; });
    };
    if (open) prepare();
    const timer = window.setTimeout(prepare, 1500);
    document.addEventListener("visibilitychange", prepare);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", prepare);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !feed.current) return;
    const last = feed.current.querySelector("[data-exchange]:last-of-type");
    // Un brouillon long doit se lire depuis le début de la réponse.
    if (!pending && entries.length && last) last.scrollIntoView({block:"start"});
    else feed.current.scrollTop = feed.current.scrollHeight;
  }, [open, entries, pending]);

  function toggle(value: boolean) {
    setOpen(value);
    try { sessionStorage.setItem(storageKey, value ? "1" : "0"); } catch { /* Mode mémoire */ }
    requestAnimationFrame(() => (value ? field : launcher).current?.focus());
  }

  function reset() {
    setExpires(0);
    request.current?.abort();
    request.current = null;
    setEntries([]);
    setQuestion("");
    setPending("");
    setMail(false);
    field.current?.focus();
  }

  async function submit() {
    if (!question.trim() || request.current) return;
    const prompt = (mail ? "Brouillon de mail — " : "") + question.trim();
    const at = Date.now();
    const fresh = !expires || at >= expires;
    const until = fresh ? at + conversationLifetime : expires;
    if (fresh) { setEntries([]); setExpires(until); }
    // Aucune réponse, aucun brouillon ni identifiant dans le contexte.
    const history: Turn[] = [];
    if (!fresh) for (const entry of entries.slice(-3).reverse()) {
      if (!entry.reply.remember) break;
      history.unshift({ role:"user", text:entry.question, at:entry.at });
    }
    const controller = new AbortController();
    request.current = controller;
    setQuestion("");
    setMail(false);
    setPending(prompt);
    let reply: Reply;
    let answered=false;
    try {
      const response = await fetch("/api/harvey", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ question: prompt, history }),
      });
      const result = await response.json();
      answered=response.ok&&!!result.text;
      reply = result.text ? result : { text: "Accès à Harvey refusé.", sources: [] };
    } catch {
      reply = { text: "Impossible de joindre Harvey. Vérifiez votre connexion et votre session.", sources: [] };
    }
    if (controller.signal.aborted) return;
    request.current = null;
    if (Date.now() >= until) { reset(); return; }
    // Only fixed codes and elapsed milliseconds. No content or identifiers.
    void fetch('/api/notifications/health',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({metric:answered?'harvey_response':'harvey_error',path:'/harvey',ms:Date.now()-at}),
      keepalive:true
    }).catch(()=>{});
    setEntries(previous => [...previous.slice(-5), { at, question: prompt, reply }]);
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
        <h3 className="text-lg font-semibold">Sur quoi veux-tu avancer ?</h3>
        <p className="text-navy-600">Je peux t’expliquer une notion, t’aider à répondre à un client ou préparer un mail. Décris le cas sans nom ni coordonnées.</p>
        <p className="text-xs text-navy-600">Je garde le fil dans cet onglet pendant 24 h maximum. Tu peux l’effacer à tout moment.</p>
        {[[false, "Poser une question métier"], [true, "Préparer un brouillon de mail"]].map(([value, label]) =>
          <button key={String(label)} type="button" aria-pressed={mail === value}
            className="flex w-full items-center gap-3 rounded-xl border border-navy-200 bg-white px-3.5 py-3 text-left font-medium hover:border-star-500 aria-pressed:border-star-600 aria-pressed:bg-star-50 aria-pressed:text-star-900"
            onClick={() => { setMail(Boolean(value)); field.current?.focus(); }}>
            {value ? <Mail size={18}/> : <BookOpen size={18}/>} {label}
          </button>)}
      </div>}
      {entries.map((entry) => <ExchangeView key={entry.at} entry={entry}/>)}
      {entries.length > 0 && !pending && !question && <button type="button"
        className="text-xs font-semibold text-star-800 hover:underline"
        onClick={() => {
          const previous = entries[entries.length-1].question;
          const prefix = "Brouillon de mail — ";
          setMail(previous.startsWith(prefix));
          setQuestion(previous.startsWith(prefix) ? previous.slice(prefix.length) : previous);
          field.current?.focus();
        }}>Compléter ma dernière question</button>}
      {pending && <><p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl bg-star-700 px-3 py-2 text-white">{pending}</p>
        <div className="harvey-typing" role="status">
          <span className="sr-only">Harvey écrit…</span>
          <i aria-hidden="true"/><i aria-hidden="true"/><i aria-hidden="true"/>
        </div></>}
    </div>
    <form className="space-y-2 border-t border-navy-200 p-3" onSubmit={e => { e.preventDefault(); void submit(); }}>
      <div className="flex items-end gap-2 rounded-xl border border-navy-300 p-2 focus-within:border-star-600">
        <textarea ref={field} rows={2} maxLength={540} value={question} aria-label="Message pour Harvey"
          className="min-w-0 flex-1 resize-none px-1 py-0.5 text-base outline-none sm:text-sm"
          placeholder={mail ? "Quel mail veux-tu préparer ?" : "Ta question à Harvey…"}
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
      <p className="flex justify-between gap-2 text-xs text-navy-600">
        <span>{mail ? "Mode brouillon · Relis avant d’envoyer." : "Ne saisis aucune donnée personnelle."}</span>
        <span>{question.length}/540</span>
      </p>
    </form>
  </section>;
}
