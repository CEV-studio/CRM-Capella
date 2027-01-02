import {collect,ownVisits} from '@/components/atlas/sales-data';
import {hasAnyPermission} from '@/lib/permissions';
import {SalesDay} from '@/components/atlas/sales-day';
import Link from "next/link";
import { AlarmClock, ArrowRight, CalendarDays, CircleAlert, Flame, Zap } from "lucide-react";
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatParisDateTime, type DisciplineEvent } from "@/lib/domain/discipline";
import type { Prospect } from "@/lib/domain/database.types";
import { ProspectFichePopup } from "@/components/prospect-fiche-popup";
import { WorkspaceHeader } from "@/components/ui";

export const metadata = { title: "Ma journée — Capella CRM" };
export const dynamic = "force-dynamic";

type Row = Pick<Prospect, "id" | "entered_conversion_at" | "raison_sociale" | "nom" | "prenom" |
  "tel_mobile" | "tel_fixe" | "stage" | "next_action" | "next_action_date" | "date_fin_contrat" |
  "segment" | "car_electricite" | "car_gaz">;
type WorkItem = {
  key: string;
  prospect: Row;
  event: DisciplineEvent | null;
  priority: number;
  bucket: "comparatifs" | "retards" | "rappelsJour";
  reason: string;
  detail: string | null;
  urgent: boolean;
  anomaly: boolean;
};
type ExpiryItem = { prospect: Row; date: string; meter: string | null; days: number };

function label(p: Row) {
  return p.raison_sociale || [p.prenom, p.nom].filter(Boolean).join(" ") || "Prospect sans nom";
}

const dateLabel = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric" });
function formatDate(value: string) {
  return dateLabel.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

function energySummary(p: Row) {
  const bits: string[] = [];
  if (p.segment) bits.push(p.segment);
  if (p.car_electricite) bits.push(`${p.car_electricite} MWh élec`);
  if (p.car_gaz) bits.push(`${p.car_gaz} MWh gaz`);
  if (p.date_fin_contrat) bits.push(`DDF ${formatDate(p.date_fin_contrat)}`);
  return bits.join(" · ");
}

const dateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
function dateKeyParis(value: Date | string): string {
  return dateKey.format(typeof value === "string" ? new Date(value) : value);
}

function dayDifference(from: string, to: string) {
  const a = new Date(`${from.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${to.slice(0, 10)}T12:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

function dateAfterMonths(date: string, months: number) {
  const [year, month, day] = date.split("-").map(Number);
  const monthIndex = year * 12 + month - 1 + months;
  const targetYear = Math.floor(monthIndex / 12);
  const targetMonth = monthIndex % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

function WorkCard({ item, rank }: { item: WorkItem; rank?: number }) {
  const p = item.prospect;
  const phone = p.tel_mobile || p.tel_fixe;
  return (
    <article className={`group rounded-2xl border bg-white p-4 shadow-[var(--crm-shadow-sm)] transition hover:-translate-y-0.5 hover:shadow-[var(--crm-shadow-hover)] ${item.urgent ? "border-star-200" : "border-navy-100"}`}>
      <div className="flex items-start gap-3">
        {rank ? <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-black ${rank === 1 ? "bg-star-500 text-white" : "bg-navy-50 text-navy-500"}`}>{rank}</div> : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <ProspectFichePopup prospectId={p.id} prospectLabel={label(p)} className="truncate text-left font-display text-base font-bold text-navy-900 hover:text-sky-capella-700">{label(p)}</ProspectFichePopup>
            <span className="rounded-full bg-navy-50 px-2 py-0.5 text-[10px] font-bold text-navy-600">{p.stage}</span>
            {item.anomaly ? <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700"><CircleAlert size={11}/>À corriger</span> : null}
          </div>
          <div className={`mt-2 text-sm font-bold ${item.urgent ? "text-star-700" : "text-navy-800"}`}>{item.reason}</div>
          {item.detail ? <div className="mt-1 text-xs leading-5 text-navy-500">{item.detail}</div> : null}
          {item.event ? <div className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-sky-capella-50 px-2.5 py-1.5 text-[11px] font-semibold text-sky-capella-700">{item.event.kind === "rdv" ? <CalendarDays size={13}/> : <AlarmClock size={13}/>} {formatParisDateTime(item.event.start_at)}</div> : null}
          {energySummary(p) ? <div className="mt-2 flex items-center gap-1.5 text-[11px] text-grey-brand"><Zap size={12} className="text-star-500"/>{energySummary(p)}</div> : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {phone ? <a href={`tel:${phone}`} className="inline-flex h-9 items-center rounded-xl bg-navy-900 px-3 text-xs font-bold text-white hover:bg-navy-700">Appeler</a> : null}
          <ProspectFichePopup prospectId={p.id} prospectLabel={label(p)} className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-navy-200 bg-white text-navy-700 hover:bg-sky-capella-50" ariaLabel="Ouvrir la fiche"><ArrowRight size={16}/></ProspectFichePopup>
        </div>
      </div>
    </article>
  );
}

export default async function JourneePage({searchParams}:{searchParams:Promise<{vue?:string;lot?:string}>}) {
  const profile = await requireProfile();
  const supabase = await createClient();
  const now = new Date();
  const today = dateKeyParis(now);
  const {vue,lot}=await searchParams;
  const detail=!!vue;
  const limit=40*Math.max(1,Math.floor(Number(lot)||1));
  // La section « Échéances à anticiper » est masquée dans la vue détaillée.
  const showExpiries = false;
  const includeExpiries = detail && showExpiries;
  const prospectColumns = "id, entered_conversion_at, raison_sociale, nom, prenom, tel_mobile, tel_fixe, stage, next_action, next_action_date, date_fin_contrat, segment, car_electricite, car_gaz";

  const ownedProspects = () => supabase
    .from("prospects")
    .select(prospectColumns)
    .is("deleted_at", null)
    .eq("assigned_to", profile.id).order("id");
  const prospectsQuery = includeExpiries ? ownedProspects() : ownedProspects()
    .is("entered_conversion_at", null)
    .in("stage", ["Rappels", "RDV comparatif"])
    .lte("next_action_date", today);
  let reminderEventsQuery = supabase
    .from("calendar_events")
    .select("prospect_id, kind, title, start_at, end_at")
    .eq("status", "confirmed")
    .eq("kind", "rappel")
    // Rappels passés (non traités) + rappels du jour : on borne à now + 24 h
    // (pas à la fin de la journée civile), le classement se fait ensuite par
    // date (Paris). Un rappel échu aujourd’hui reste « passé non traité ».
    .lt("start_at", new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString())
    .order("start_at", { ascending: false }).order("id");
  let comparisonEventsQuery = supabase
    .from("calendar_events")
    .select("prospect_id, kind, title, start_at, end_at")
    .eq("status", "confirmed")
    .eq("kind", "rdv")
    .gte("start_at", new Date(now.getTime() - 36 * 60 * 60 * 1000).toISOString())
    .lt("start_at", new Date(now.getTime() + 36 * 60 * 60 * 1000).toISOString())
    .order("start_at", { ascending: true }).order("id");
  reminderEventsQuery = reminderEventsQuery.eq("profile_id", profile.id);
  comparisonEventsQuery = comparisonEventsQuery.eq("profile_id", profile.id);

  const [all,reminderEventData,comparisonEventData,visited]=await Promise.all([
    collect<Row>(i=>prospectsQuery.range(i,i+499)),
    collect<DisciplineEvent>(i=>reminderEventsQuery.range(i,i+499)),
    collect<DisciplineEvent>(i=>comparisonEventsQuery.range(i,i+499)),
    hasAnyPermission(profile,['administration','terrain'])?ownVisits(profile.id):new Set<string>()
  ]);
  const events = [...reminderEventData, ...comparisonEventData].filter(event => {
    const day = dateKeyParis(event.start_at);
    return day === today || (event.kind === "rappel" && day < today);
  });
  // Un RDV peut concerner un dossier déjà converti, sans relance sur la fiche.
  // Compléter uniquement ces contacts, avec les mêmes restrictions de propriété.
  if (!includeExpiries && events.length) {
    const known = new Set(all.map(p => p.id));
    const missing = [...new Set(events.map(e => e.prospect_id))]
      .filter(id => !known.has(id) && !visited.has(id));
    for (let i = 0; i < missing.length; i += 100) {
      const {data, error} = await ownedProspects().in("id", missing.slice(i, i + 100));
      if (error) throw new Error(error.message);
      all.push(...data);
    }
  }
  const sales=all.filter(p=>!visited.has(p.id));
  const prospects=sales.filter(p=>!p.entered_conversion_at);
  const prospectIds = includeExpiries ? prospects.map((prospect) => prospect.id) : [];
  const meterChunks = Array.from({ length: Math.ceil(prospectIds.length / 200) }, (_, index) => prospectIds.slice(index * 200, (index + 1) * 200));
  const meterResults = meterChunks.length
    ? await Promise.all(meterChunks.map((ids) => supabase.from("prospect_compteurs").select("prospect_id,type_energie,numero,date_echeance").in("prospect_id", ids).is("archived_at", null).not("date_echeance", "is", null)))
    : [];
  const meterData = meterResults.flatMap((result) => result.data ?? []);
  const meterError = meterResults.find((result) => result.error)?.error ?? null;
  const alertHorizon = dateAfterMonths(today, 18);
  const expiryItems: ExpiryItem[] = [];
  const prospectsWithMeterExpiry = new Set<string>();
  if (includeExpiries) {
    const prospectsById = new Map(prospects.map((prospect) => [prospect.id, prospect]));
    for (const meter of (meterData ?? []) as Array<{prospect_id:string;type_energie:"electricite"|"gaz";numero:string;date_echeance:string|null}>) {
      if (!meter.date_echeance) continue;
      const days = dayDifference(today, meter.date_echeance);
      const prospect = prospectsById.get(meter.prospect_id);
      if (!prospect) continue;
      prospectsWithMeterExpiry.add(prospect.id);
      if (meter.date_echeance <= alertHorizon) expiryItems.push({ prospect, date: meter.date_echeance, meter: `${meter.type_energie === "gaz" ? "PCE" : "PDL"} ${meter.numero}`, days });
    }
    for (const prospect of prospects) {
      if (prospectsWithMeterExpiry.has(prospect.id) || !prospect.date_fin_contrat) continue;
      const days = dayDifference(today, prospect.date_fin_contrat);
      if (prospect.date_fin_contrat <= alertHorizon) expiryItems.push({ prospect, date: prospect.date_fin_contrat, meter: null, days });
    }
    expiryItems.sort((a, b) => a.days - b.days || label(a.prospect).localeCompare(label(b.prospect), "fr"));
  }
  const prospectsIndex = new Map(sales.map((prospect) => [prospect.id, prospect]));

  const eventItems = events.map((event): WorkItem | null => {
    const prospect = prospectsIndex.get(event.prospect_id);
    if (!prospect || (prospect.entered_conversion_at && event.kind!=='rdv')) return null;
    const jour = dateKeyParis(event.start_at);
    const passe = new Date(event.start_at).getTime() < now.getTime();
    if (event.kind === "rappel") {
      // Un rappel échu est « passé non traité » même s’il est daté d’aujourd’hui :
      // on teste donc overdue avant le jour courant.
      if (passe) {
        return { key: `retard-${event.prospect_id}-${event.start_at}`, prospect, event, priority: 3, bucket: "retards", reason: "Rappel en retard", detail: event.title, urgent: true, anomaly: true };
      }
      if (jour === today) {
        return { key: `rappeljour-${event.prospect_id}-${event.start_at}`, prospect, event, priority: 2, bucket: "rappelsJour", reason: "Rappel du jour", detail: event.title, urgent: false, anomaly: false };
      }
      return null;
    }
    if (event.kind === "rdv" && jour === today) {
      return { key: `comparatif-${event.prospect_id}-${event.start_at}`, prospect, event, priority: 2, bucket: "comparatifs", reason: "Comparatif prévu aujourd’hui", detail: event.title, urgent: false, anomaly: false };
    }
    return null;
  }).filter((item): item is WorkItem => Boolean(item))
    .sort((a, b) => b.priority - a.priority || (a.event?.start_at ?? "").localeCompare(b.event?.start_at ?? "") || label(a.prospect).localeCompare(label(b.prospect), "fr"));
  const eventProspectIds=new Set(eventItems.map(item=>item.prospect.id));
  const crmItems=prospects.map((prospect):WorkItem|null=>{
    if(eventProspectIds.has(prospect.id))return null;
    const isReminder=prospect.stage==="Rappels";
    const isComparatif=prospect.stage==="RDV comparatif";
    if(!isReminder&&!isComparatif)return null;
    // Même priorité : overdue d’abord, puis « du jour » seulement si non overdue.
    const overdue=Boolean(isReminder&&prospect.next_action_date&&prospect.next_action_date<today);
    const rappelAujourdhui=Boolean(isReminder&&!overdue&&prospect.next_action_date===today);
    const comparatifAujourdhui=Boolean(isComparatif&&prospect.next_action_date===today);
    if(!overdue&&!rappelAujourdhui&&!comparatifAujourdhui)return null;
    const bucket:WorkItem["bucket"]=overdue?"retards":rappelAujourdhui?"rappelsJour":"comparatifs";
    const reason=overdue?"Rappel en retard":rappelAujourdhui?"Rappel du jour":"Comparatif prévu aujourd’hui";
    const scheduled=prospect.next_action_date?`Prévu le ${formatDate(prospect.next_action_date)}`:null;
    return {key:`crm-${bucket}-${prospect.id}`,prospect,event:null,priority:overdue?3:2,bucket,reason,detail:[prospect.next_action,scheduled].filter(Boolean).join(" · ")||null,urgent:overdue,anomaly:overdue};
  }).filter((item):item is WorkItem=>Boolean(item));
  const items=[...eventItems,...crmItems].sort((a,b)=>b.priority-a.priority||label(a.prospect).localeCompare(label(b.prospect),"fr"));
  if(!detail){
   return <SalesDay today={today} name={profile.full_name.split(' ')[0]} tasks={items.map(x=>({
    key:x.key,id:x.prospect.id,name:label(x.prospect),person:[x.prospect.prenom,x.prospect.nom].filter(Boolean).join(' '),
    next:x.detail||x.prospect.next_action||x.reason,reason:x.reason,phone:x.prospect.tel_mobile||x.prospect.tel_fixe||'',
    late:x.bucket==='retards',meeting:x.bucket==='comparatifs',time:x.event?formatParisDateTime(x.event.start_at):x.prospect.next_action_date?formatDate(x.prospect.next_action_date):''
   }))}/>;
  }
  const comparatifs = items.filter((x) => x.bucket === "comparatifs");
  const retards = items.filter((x) => x.bucket === "retards");
  const rappelsJour = items.filter((x) => x.bucket === "rappelsJour");
  const top = retards[0] ?? rappelsJour[0] ?? comparatifs[0] ?? null;

  return (
    <main className="mx-auto w-full max-w-[1580px] px-4 py-6 lg:px-7 lg:py-8">
      <WorkspaceHeader title="Ma journée" description="Vos rappels et rendez-vous commerciaux."
        actions={top && <Link href={`/prospection/${top.prospect.id}`} className="crm-action crm-action-primary"><Flame size={16} aria-hidden />Traiter le prospect prioritaire<ArrowRight size={15} aria-hidden /></Link>}
      />

      {meterError ? <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">Lecture impossible : {meterError.message}</div> : null}

      {/* STAND-BY : section « Échéances à anticiper » et lien /echeances masqués (retour prévu). Code conservé ci-dessous, non rendu.
      <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50/60 p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div><h2 className="font-display text-lg font-bold text-navy-900">Échéances à anticiper</h2></div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">{expiryItems.length} échéance{expiryItems.length > 1 ? "s" : ""}</span>
        </div>
        {expiryItems.length ? <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{expiryItems.slice(0, 30).map((item, index) => <article key={`${item.prospect.id}-${item.meter ?? "contrat"}-${item.date}-${index}`} className="flex items-center gap-3 rounded-xl border border-amber-100 bg-white p-3">
          <div className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl text-[10px] font-bold leading-tight ${item.days < 0 ? "bg-red-100 text-red-700" : item.days <= 30 ? "bg-orange-100 text-orange-800" : "bg-amber-100 text-amber-800"}`}><span className="text-base">{item.days < 0 ? Math.abs(item.days) : item.days}</span><span>{item.days < 0 ? "j retard" : "jours"}</span></div>
          <div className="min-w-0 flex-1"><ProspectFichePopup prospectId={item.prospect.id} prospectLabel={label(item.prospect)} className="block truncate text-sm font-bold text-navy-900 hover:text-sky-capella-700">{label(item.prospect)}</ProspectFichePopup><div className="mt-0.5 truncate text-xs text-navy-500">{item.meter ? `${item.meter} · ` : "Contrat · "}{formatDate(item.date)}</div></div>
          <ProspectFichePopup prospectId={item.prospect.id} prospectLabel={label(item.prospect)} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-navy-200 text-navy-600 hover:bg-sky-capella-50" ariaLabel="Ouvrir le dossier"><ArrowRight size={15}/></ProspectFichePopup>
        </article>)}</div> : <div className="rounded-xl border border-dashed border-amber-200 bg-white/70 p-5 text-center text-sm text-grey-brand">Aucune échéance à anticiper dans les 18 prochains mois.</div>}
        <Link href="/echeances" className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-sky-capella-700 hover:text-sky-capella-900">Voir toutes les échéances <ArrowRight size={13}/></Link>
      </section>
      */}

      {([
        ["Rappels passés non traités", retards],
        ["Rappels du jour", rappelsJour],
        ["RDV comparatif du jour", comparatifs],
      ] as const).map(([title, list]) => (
        <section key={title} className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-navy-900">{title}</h2>
            <span className="rounded-full bg-navy-50 px-2.5 py-1 text-xs font-bold text-navy-700">{list.length}</span>
          </div>
          {list.length
            ? <div className="space-y-3">{list.slice(0, limit).map((item, i) => <WorkCard key={item.key} item={item} rank={title === "Rappels passés non traités" ? i + 1 : undefined}/>)}</div>
            : <div className="rounded-2xl border border-dashed border-navy-200 bg-white p-6 text-center text-sm text-grey-brand">Aucun élément.</div>}
          {list.length>limit&&<Link prefetch={false} scroll={false} className="crm-action crm-action-secondary mt-3"
            href={`/journee?vue=detail&lot=${limit/40+1}`}>Afficher la suite · {limit} sur {list.length}</Link>}
        </section>
      ))}
    </main>
  );
}
