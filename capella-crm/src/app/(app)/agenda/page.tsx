import {Art,Jump,Empty} from '@/components/atlas/ui';
import {paris} from '@/components/atlas/sales-data';
import {Plus} from 'lucide-react';
import {hasAnyPermission} from '@/lib/permissions';
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { getCalendarAccount } from "@/lib/calendar";
import { fmtDateHeure } from "@/lib/format";
import { nomComplet } from "@/lib/domain/noms";
import type { CalendarEvent } from "@/lib/domain/database.types";

export const dynamic = "force-dynamic";

function eventClasses(kind: CalendarEvent["kind"]) {
  return kind === "rappel"
    ? "border-amber-200 bg-amber-50/80"
    : "border-sky-200 bg-sky-50/80";
}

export default async function AgendaPage({ searchParams }: {
  searchParams: Promise<{ vue?:string; calendar?: string; message?: string }>;
}) {
  const query = await searchParams;
  const profile = await requireProfile();
  const supabase = await createClient();
  const now = new Date();
  const since = new Date(now.getTime() - 12 * 60 * 60 * 1000).toISOString();

  const detail=!!query.calendar||!!query.message||query.vue==='detail';
  const shared=query.vue==='comparatifs'&&hasAnyPermission(profile,['administration','crm_gestion']);
  const source=supabase.from("calendar_events").select("id, prospect_id, profile_id, kind, title, start_at, end_at, location, invite_client, html_link, status");
  const [account, { data: eventData }] = await Promise.all([
    detail ? getCalendarAccount(profile.id).catch(() => null) : null,
    (shared?source.eq('kind','rdv'):source.eq('profile_id',profile.id))
      .eq("status", "confirmed")
      .gte("end_at", since)
      .order("start_at", { ascending: true })
      .limit(100),
  ]);

  const events = (eventData ?? []) as CalendarEvent[];
  const tab=query.vue==='comparatifs'?2:query.vue==='avenir'?1:0;
  const today=paris();
  const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'});
  const visible=detail?events:events.filter(e=>{
    if(tab===2)return e.kind==='rdv';
    const date=day.format(new Date(e.start_at));
    return tab===0?date<=today:date>today;
  });
  const prospectIds = [...new Set(visible.map(e=>e.prospect_id))];
  const [{data:prospects},{data:owners}]=await Promise.all([
    prospectIds.length
      ? supabase.from("prospects").select("id, raison_sociale, nom, prenom").in("id",prospectIds).is("deleted_at",null)
      : {data:[]},
    !detail&&shared&&visible.length
      ? supabase.from('profiles').select('id,full_name').in('id',[...new Set(visible.map(e=>e.profile_id))])
      : {data:[]},
  ]);
  const prospectMap=new Map((prospects??[]).map(p=>[p.id,p]));
  const ownerNames=new Map((owners??[]).map(p=>[p.id,p.full_name]));

  if(!detail){
    return <main className="wrap">
      <div className="title row between"><div><h1>Agenda</h1><p>{shared?'Vue des rendez-vous accessibles à votre équipe. Aucune invitation automatique.':'Vos rappels et rendez-vous confirmés.'}</p></div><div className="row"><Jump to="/agenda?vue=detail" css="secondary">Google Agenda</Jump><Jump to="/prospection" css="primary">Planifier un rappel <Plus size={17}/></Jump></div></div>
      <div className="bar row switches">{['Aujourd’hui','À venir','RDV comparatifs'].map((l,i)=><Jump key={l} css={tab===i?'selected':''} to={['/agenda','/agenda?vue=avenir','/agenda?vue=comparatifs'][i]}>{l}</Jump>)}</div>
      <div className="panel table">{visible.length?visible.map(e=>{
        const prospect=prospectMap.get(e.prospect_id),name=prospect?.raison_sociale||nomComplet(prospect?.nom||'',prospect?.prenom||'')||e.title;
        return <Jump key={e.id} to={prospect?'/prospection/'+e.prospect_id:'/agenda?vue=detail'} css="event"><Art name="mark" id={e.prospect_id}/><span>{name}<sub>{[e.title,ownerNames.get(e.profile_id)].filter(Boolean).join(' · ')}</sub></span><span className="end">{fmtDateHeure(e.start_at)}{new Date(e.end_at)<now&&<sub className="late">À statuer</sub>}</span></Jump>
      }):<Empty>Aucune action dans cette vue.</Empty>}</div>
    </main>;
  }
  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy-800">Mon agenda</h1>
          
          <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
            <span className="rounded-full border border-sky-200 bg-sky-50 px-3 py-1 text-sky-800">● RDV comparatif</span>
            <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-amber-800">● Rappel</span>
          </div>
        </div>
        {account ? (
          <form action="/api/calendar/disconnect" method="post">
            <input type="hidden" name="returnTo" value="/agenda" />
            <button className="h-9 rounded-lg border border-navy-200 bg-white px-3 text-xs font-semibold text-navy-700 hover:bg-navy-50">Déconnecter Google Calendar</button>
          </form>
        ) : (
          <a href="/api/calendar/connect?returnTo=%2Fagenda" className="inline-flex h-9 items-center rounded-lg bg-star-500 px-4 text-xs font-semibold text-white hover:bg-star-600">Connecter Google Calendar</a>
        )}
      </div>

      {query.calendar === "connecte" ? <div className="mt-5 rounded-lg bg-green-50 px-4 py-3 text-sm font-medium text-green-800">Google Calendar connecté.</div> : null}
      {query.calendar === "deconnecte" ? <div className="mt-5 rounded-lg bg-navy-50 px-4 py-3 text-sm font-medium text-navy-700">Google Calendar déconnecté du CRM.</div> : null}
      {query.calendar === "erreur" ? <div className="mt-5 rounded-lg bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Connexion impossible : {query.message || "erreur inconnue"}</div> : null}

      <section className="mt-6 rounded-xl border border-navy-100 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold text-navy-800">Google Calendar</h2>
            
          </div>
          {account ? <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-semibold text-green-700">● Connecté</span> : <span className="rounded-full bg-grey-100 px-3 py-1 text-xs font-semibold text-grey-brand">Non connecté</span>}
        </div>
      </section>

      <section className="mt-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-bold text-navy-800">Prochains événements</h2>
          <span className="text-xs text-grey-brand">{events.length} événement{events.length > 1 ? "s" : ""}</span>
        </div>

        {events.length ? (
          <div className="space-y-3">
            {events.map((event) => {
              const prospect = prospectMap.get(event.prospect_id);
              const label = prospect ? (prospect.raison_sociale || nomComplet(prospect.nom, prospect.prenom)) : "Prospect";
              return (
                <article key={event.id} className={`flex flex-wrap items-center justify-between gap-4 rounded-xl border p-4 ${eventClasses(event.kind)}`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span aria-hidden>{event.kind === "rappel" ? "⏰" : "📅"}</span>
                      <span className={event.kind === "rappel" ? "rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800" : "rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800"}>{event.kind === "rappel" ? "Rappel" : "RDV comparatif"}</span>
                      <h3 className="truncate text-sm font-semibold text-navy-800">{event.title}</h3>
                    </div>
                    <div className="mt-1 text-xs font-bold text-navy-700">{fmtDateHeure(event.start_at)}</div>
                    <div className="mt-1 flex flex-wrap gap-x-3 text-xs text-grey-brand">
                      {prospect ? <Link href={`/prospection/${event.prospect_id}`} className="font-medium text-navy-700 underline underline-offset-2">{label}</Link> : <span>{label}</span>}
                      {event.location ? <span>{event.location}</span> : null}
                      {event.invite_client ? <span>Client invité</span> : null}
                    </div>
                  </div>
                  {event.html_link ? <a href={event.html_link} target="_blank" rel="noreferrer" className="shrink-0 text-xs font-semibold text-navy-700 underline underline-offset-2">Ouvrir dans Google Calendar ↗</a> : null}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-navy-200 bg-white px-5 py-10 text-center">
            <p className="text-sm font-semibold text-navy-700">Aucun événement Capella à venir.</p>
            
            <Link href="/prospection" className="mt-4 inline-flex h-9 items-center rounded-lg bg-navy-800 px-4 text-xs font-semibold text-white hover:bg-navy-700">Aller à la prospection</Link>
          </div>
        )}
      </section>
    </main>
  );
}
