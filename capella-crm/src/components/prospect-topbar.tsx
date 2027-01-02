"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";

export function ProspectTopbar({ prospectId, account }: { prospectId: string; account: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState("");
  const [links, setLinks] = useState<{previousId?: string; nextId?: string} | null>(null);
  const [failed, setFailed] = useState(false);
  const { previousId, nextId } = links ?? {};

  // The arrows are inside the full record. Opening the summary needs no neighbour queries.
  useEffect(() => {
    const details = inputRef.current?.closest("details");
    const controller = new AbortController();
    let started = false;
    async function load() {
      if (started || (details && !details.open)) return;
      started = true;
      try {
        const response = await fetch('/api/prospects/'+prospectId+'/voisins', {
          cache: 'no-store', redirect: 'error', signal: controller.signal,
          headers: {'x-atlas-account': account},
        });
        if (!response.ok) throw Error();
        const data = await response.json();
        if (!controller.signal.aborted) {
          setLinks(data);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          started = false;
          setFailed(true);
        }
      }
    }
    details?.addEventListener('toggle', load);
    void load();
    return () => {
      controller.abort();
      details?.removeEventListener('toggle', load);
    };
  }, [prospectId, account]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && inputRef.current?.getClientRects().length) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim();
    router.push(value ? `/prospection?q=${encodeURIComponent(value)}` : "/prospection");
  }

  return (
    <nav aria-label="Navigation entre les prospects" className="mb-4 flex flex-wrap items-center gap-2 sm:gap-3">
      <Link href="/prospection" className="inline-flex shrink-0 items-center gap-1.5 rounded-md py-2 text-[13px] font-medium text-navy-600 hover:text-star-700">
        <ArrowLeft size={16} aria-hidden />
        <span>Prospects</span>
      </Link>

      <form onSubmit={submit} className="mx-auto hidden min-w-0 max-w-[360px] flex-1 lg:block">
        <div className="relative">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-navy-500" aria-hidden />
          <input
            ref={inputRef}
            type="search"
            aria-label="Rechercher des prospects"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Rechercher un prospect"
            className="h-10 w-full pl-9 pr-19 text-[13px] text-navy-900 placeholder:text-navy-500"
          />
          <kbd aria-hidden className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded border border-navy-200 bg-navy-50 px-1 py-0.5 text-[10px] text-navy-600">Ctrl/⌘ K</kbd>
        </div>
      </form>

      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        <Link href="/journee" className="crm-action crm-action-secondary w-9" aria-label="Voir Ma journée" title="Voir Ma journée">
          <CalendarDays size={16} className="shrink-0" aria-hidden />
        </Link>
        <Link href="/prospection/nouveau" className="crm-action crm-action-secondary w-9" aria-label="Créer un prospect" title="Créer un prospect">
          <Plus size={17} className="shrink-0" aria-hidden />
        </Link>
        {failed && <span role="status" className="text-xs">Navigation indisponible</span>}
        <div aria-busy={!links && !failed} className="ml-1 inline-flex divide-x divide-navy-200 rounded-lg border border-navy-200 bg-white">
          {previousId
            ? <Link href={`/prospection/${previousId}`} className="crm-top-control inline-flex h-9 w-8 items-center justify-center rounded-l-lg" aria-label="Prospect précédent" title="Prospect précédent"><ChevronLeft size={16} aria-hidden /></Link>
            : <span aria-hidden className="inline-flex h-9 w-8 items-center justify-center text-navy-300"><ChevronLeft size={16} /></span>}
          {nextId
            ? <Link href={`/prospection/${nextId}`} className="crm-top-control inline-flex h-9 w-8 items-center justify-center rounded-r-lg" aria-label="Prospect suivant" title="Prospect suivant"><ChevronRight size={16} aria-hidden /></Link>
            : <span aria-hidden className="inline-flex h-9 w-8 items-center justify-center text-navy-300"><ChevronRight size={16} /></span>}
        </div>
      </div>
    </nav>
  );
}
