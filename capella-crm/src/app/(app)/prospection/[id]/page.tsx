import {QuoteReadiness} from '@/components/atlas/quote-readiness';
import {RecordSheet} from '@/components/atlas/record-sheet';
import { hasPermission } from '@/lib/permissions';
import { AdvRecord } from '@/components/adv-record';
import { telephone } from "@/lib/telephone";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  AlarmClock,
  CalendarDays,
  ChevronRight,
  Flame,
  Phone,
} from "lucide-react";
import { peutGerer, requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ProspectStageEditor } from "@/components/prospect-stage-editor";
import { ProspectContactHeader } from "@/components/prospect-contact-header";
import { isTransferable } from "@/lib/domain/stages";
import { fmtDateHeure } from "@/lib/format";
import { nomComplet } from "@/lib/domain/noms";
import { BoutonSupprimer } from "../../admin/corbeille/bouton-supprimer";
import { ProspectInfoSidebar } from "@/components/prospect-info-sidebar";
import { ProspectActivity } from "@/components/prospect-activity";
import { ProspectTopbar } from "@/components/prospect-topbar";
import { CalendarPanel } from "@/components/calendar-panel";
import { ProspectToolsModal } from "@/components/prospect-tools-modal";
import { RelationContractHistory } from "@/components/relation-contract-history";
import { AcdRequestForm } from "@/components/acd-request-form";
import { DemanderCotationButton } from "@/components/demander-cotation-button";
import { chargerSources, chargerChampsPersonnalises } from "@/lib/referentiels";
import { getCalendarAccount } from "@/lib/calendar";
import type { CalendarEvent, ContactEntreprise, ContratEnergie, CrmContact, Entreprise, PieceJointe, Prospect, ProspectCompteur, Profile } from "@/lib/domain/database.types";

export const dynamic = "force-dynamic";

type ActivityEmail = {
  id: string;
  direction: "incoming" | "outgoing";
  subject: string | null;
  snippet: string | null;
  sent_at: string | null;
  from_email: string | null;
};

function contactNom(p: Prospect): string {
  return nomComplet(p.nom, p.prenom) || "Contact non renseigné";
}

function calendarLabel(event: CalendarEvent): string {
  const date = new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(event.start_at)).replace(",", " à");
  return event.kind === "rappel" ? `Rappel · ${date}` : `Présentation comparatif · ${date}`;
}

function formatCreated(value: string): string {
  try {
    return new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(value));
  } catch { return value; }
}

function qualification(score: number | null): { label: string; className: string } | null {
  if (score == null) return null;
  if (score >= 4) return { label: "Chaud", className: "text-star-600" };
  if (score >= 3) return { label: "Tiède", className: "text-amber-600" };
  return { label: "Froid", className: "text-sky-capella-700" };
}

export default async function FicheProspectPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ acd?: string; calendar?: string; message?: string; popup?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const isPopup = query.popup === "1";
  const profil = await requireProfile();
if(hasPermission(profil,'adv')&&!hasPermission(profil,'crm')&&!hasPermission(profil,'administration'))return <AdvRecord id={id} scope="prospect"/>;
  const estAdmin = hasPermission(profil,'administration');
  const supabase = await createClient();

  const { data: prospect } = await supabase.from("prospects").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!prospect) notFound();

  const p = prospect as Prospect;
  const navigationSelection = "id, raison_sociale, nom, prenom";
  const plusRecent = `created_at.gt.${p.created_at},and(created_at.eq.${p.created_at},id.gt.${p.id})`;
  const plusAncien = `created_at.lt.${p.created_at},and(created_at.eq.${p.created_at},id.lt.${p.id})`;
  // La page est explicitement dynamique : cette borne doit suivre l'heure de la requête.
  // eslint-disable-next-line react-hooks/purity
  const calendarSince = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();

  const [
    sources,
    { data: profils },
    { data: affaireLiee },
    { data: piecesData },
    champsPerso,
    calendarAccount,
    { data: calendarEventData },
    { data: activityEmailData },
    { data: fichePrecedente },
    { data: ficheSuivante },
    { data: entrepriseData },
    { data: contactsLiesData },
    { data: compteursData },
    { data: contratsData },
    { data: activeAcdRequest },
  ] = await Promise.all([
    chargerSources(),
    estAdmin ? supabase.from("profiles").select("id, full_name").eq("is_active", true).order("full_name") : Promise.resolve({ data: [] as Pick<Profile, "id" | "full_name">[] }),
    supabase.from("affaires").select("id, ref").eq("prospect_id", id).is("deleted_at", null).maybeSingle(),
    supabase.from("pieces_jointes").select("*").eq("prospect_id", id).order("created_at", { ascending: false }),
    chargerChampsPersonnalises(),
    getCalendarAccount(profil.id).catch(() => null),
    supabase.from("calendar_events").select("*").eq("prospect_id", id).eq("profile_id", profil.id).gte("end_at", calendarSince).order("start_at", { ascending: true }).limit(20),
    supabase.from("email_messages").select("id, direction, subject, snippet, sent_at, from_email").eq("prospect_id", id).order("sent_at", { ascending: false }).limit(20),
    isPopup ? Promise.resolve({ data: null }) : supabase.from("prospects").select(navigationSelection).is("deleted_at", null).or(plusRecent).order("created_at", { ascending: true }).order("id", { ascending: true }).limit(1).maybeSingle(),
    isPopup ? Promise.resolve({ data: null }) : supabase.from("prospects").select(navigationSelection).is("deleted_at", null).or(plusAncien).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    // Les relations viennent d'être ajoutées au miroir manuel des types ; les
    // jointures PostgREST seront régénérées lors du prochain type pull.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    p.entreprise_id ? (supabase as any).from("entreprises").select("*").eq("id", p.entreprise_id).is("archived_at", null).maybeSingle() : Promise.resolve({ data:null }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    p.entreprise_id ? (supabase as any).from("contact_entreprises").select("*, contact:crm_contacts(*)").eq("entreprise_id", p.entreprise_id).is("archived_at", null).order("is_primary", { ascending:false }) : Promise.resolve({ data:[] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    p.entreprise_id ? (supabase as any).from("prospect_compteurs").select("*").eq("entreprise_id", p.entreprise_id).is("archived_at", null).order("created_at") : Promise.resolve({ data:[] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    p.entreprise_id ? (supabase as any).from("contrats_energie").select("*").eq("entreprise_id", p.entreprise_id).is("archived_at", null).order("date_debut") : Promise.resolve({ data:[] }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    p.stage === "Demande ACD" ? (supabase as any).from("acd_requests").select("id, status, submitted_at, siret, signatory_first_name, signatory_last_name").eq("prospect_id", p.id).order("submitted_at", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const pretATransferer = isTransferable(p.stage);
  const pieces = (piecesData ?? []) as PieceJointe[];
  const piecesVisibles = estAdmin ? pieces : pieces.filter((x) => x.type !== "ACD");
  const calendarEvents = (calendarEventData ?? []) as CalendarEvent[];
  const activityEmails = (activityEmailData ?? []) as ActivityEmail[];
  const ownerName = estAdmin ? ((profils ?? []).find((x) => x.id === p.assigned_to)?.full_name ?? (p.assigned_to === profil.id ? profil.full_name : null)) : null;
  const sourceName = sources.find((s) => s.id === p.source_id)?.name ?? null;
  const phone = telephone(p.tel_mobile || p.tel_fixe);
  const prospectLabel = p.raison_sociale?.trim() || "Entreprise à renseigner";
  const prochaineAction = calendarEvents[0] ?? null;
  const nextComparatif = calendarEvents.find((event) => event.kind === "rdv") ?? null;
  const prochaineActionManuelle = !prochaineAction && p.next_action && !/^(Rappel|Présentation comparatif)/.test(p.next_action) ? p.next_action : null;
  const initials = (p.raison_sociale || p.nom || "C").split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x.slice(0, 1)).join("").toUpperCase();
  const qualif = qualification(p.score);
  // eslint-disable-next-line react-hooks/purity
  const relanceEnRetard = prochaineAction ? new Date(prochaineAction.start_at).getTime() < Date.now() : Boolean(p.next_action_date && p.next_action_date < new Date().toISOString().slice(0, 10));
  const contactRows = (contactsLiesData ?? []) as Array<ContactEntreprise & { contact:CrmContact }>;
  const contactIds = contactRows.map((row) => row.contact_id);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: toutesRelationsContact } = contactIds.length ? await (supabase as any).from("contact_entreprises").select("contact_id").in("contact_id", contactIds).is("archived_at", null) : { data:[] };
  const contactCounts = new Map<string,number>();
  for (const relation of toutesRelationsContact ?? []) contactCounts.set(relation.contact_id, (contactCounts.get(relation.contact_id) ?? 0) + 1);
  const contactsLies = contactRows.map((row) => ({ ...row, entreprises_count:contactCounts.get(row.contact_id) ?? 1 }));
  const acdProspect={id:p.id,raison_sociale:p.raison_sociale,siren:p.siren,siret:((compteursData??[]) as ProspectCompteur[]).find(c=>c.siret)?.siret??null,company_address:(entrepriseData as Entreprise|null)?.adresse??null,company_postal_code:(entrepriseData as Entreprise|null)?.code_postal??p.code_postal,company_city:(entrepriseData as Entreprise|null)?.ville??null,prenom:p.prenom,nom:p.nom,mail:p.mail,telephone:p.tel_mobile||p.tel_fixe,pdl:p.pdl,pce:p.pce,meters:((compteursData??[]) as ProspectCompteur[]).map(c=>({type_energie:c.type_energie,numero:c.numero,date_echeance:c.date_echeance,adresse:c.adresse,code_postal:c.code_postal,ville:c.ville}))};

  const acdStatut = (activeAcdRequest as { status?: string } | null)?.status ?? null;
  const acdSignee = acdStatut === "terminee";
  const acdEnvoyee = acdStatut === "envoyee";
  const actionProgrammee = Boolean(prochaineAction || prochaineActionManuelle || p.next_action_date);

  return (
    <RecordSheet identity={p.assigned_to===profil.id||peutGerer(profil)?{kind:"prospect" as const,id:p.id,revision:p.updated_at,company:p.raison_sociale,first:p.prenom,last:p.nom,email:p.mail,phone:p.tel_mobile,fixed:p.tel_fixe,address:p.adresse_entreprise,postcode:p.code_postal,city:p.ville}:undefined} mailTarget={p.id} name={prospectLabel} person={contactNom(p)} phone={p.tel_mobile||p.tel_fixe||''} mail={p.mail||''} refCode={[p.ville,p.ref].filter(Boolean).join(' · ')} stage={acdSignee?'ACD signée':acdEnvoyee?'ACD envoyée':p.stage} group={p.entered_conversion_at?2:acdStatut||p.stage==='Demande ACD'?1:0} next={prochaineAction?calendarLabel(prochaineAction):p.next_action||p.stage} due={p.next_action_date||''} energy={p.pce?p.pdl?'Électricité et gaz':'Gaz':p.pdl?'Électricité':'Énergie à préciser'} volume={Number(p.car_electricite||0)+Number(p.car_gaz||0)} expiry={p.date_fin_contrat||''} notes={p.notes||''} files={piecesVisibles.map(x=>({id:x.id,name:x.file_name}))} back={acdStatut?'/suivi-acd':'/prospection'} expanded={!!(query.acd||query.calendar||query.popup||query.message)} action={acdSignee&&!p.entered_conversion_at?<><QuoteReadiness acd={activeAcdRequest} contact={p} attachments={pieces} contracts={contratsData??[]} meters={compteursData??[]}/><DemanderCotationButton prospectId={p.id}/></>:null}>
    <main className="crm-fiche mx-auto w-full max-w-[1760px] px-4 py-5 sm:px-6 lg:px-7">
      {!isPopup && <ProspectTopbar previousId={fichePrecedente?.id} nextId={ficheSuivante?.id} />}

      {query.acd === "transmise" ? <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">Demande ACD transmise à l’administrateur.</div> : null}
      {query.calendar === "connecte" ? <div className="mb-4 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm font-medium text-green-800">Google Calendar connecté à ton compte CRM.</div> : null}
      {query.calendar === "erreur" ? <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">Connexion Google Calendar impossible : {query.message || "erreur inconnue"}</div> : null}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px] xl:items-start 2xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          <section className="crm-fiche-hero rounded-xl border border-navy-200 bg-white p-4 sm:p-5 lg:p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-start gap-4">
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-star-100 font-display text-base font-semibold text-star-800 sm:h-14 sm:w-14 sm:text-lg" aria-hidden>{initials}</div>
                <div className="min-w-0 flex-1">
                  {p.ref && <div className="mb-1 tabular text-xs font-medium text-grey-brand">{p.ref}</div>}
                  <h1 data-page-title tabIndex={-1} className="mb-2 break-words font-display text-2xl font-semibold leading-tight text-navy-900 sm:text-[1.875rem]">{prospectLabel}</h1>
                  <div className="flex flex-wrap items-center gap-2">
                    <ProspectStageEditor prospectId={p.id} stage={p.stage} />{p.stage!=="Demande ACD"?<AcdRequestForm prospect={acdProspect} hiddenTrigger/>:null}
                    {p.segment ? <span className="rounded-full bg-navy-50 px-2.5 py-1 text-[11px] font-semibold text-navy-600">{p.segment}</span> : null}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-grey-brand">
                    <span>Créé le {formatCreated(p.created_at)}</span>
                    {p.last_action_at && <span>Dernière action le {fmtDateHeure(p.last_action_at)}</span>}
                  </div>
                  <ProspectContactHeader prospectId={p.id} prenom={p.prenom} nom={p.nom} mail={p.mail} mobile={p.tel_mobile} fixe={p.tel_fixe} key={p.updated_at} />
                </div>
              </div>

              <dl className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-navy-200 bg-navy-50 px-3 py-2 text-xs">
                <dt className="font-medium text-grey-brand">Score</dt>
                <dd className="inline-flex items-center gap-2 font-semibold text-navy-900">
                  {p.score == null ? "Non renseigné" : <><span className="tabular">{p.score}/5</span>{qualif && <span className={`inline-flex items-center gap-0.5 ${qualif.className}`}>{qualif.label}{qualif.label === "Chaud" && <Flame size={13} aria-hidden />}</span>}</>}
                </dd>
              </dl>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-navy-100 pt-4">
              {phone && <a href={phone.href} className="crm-action crm-action-primary"><Phone size={15} aria-hidden />Appeler</a>}
              <ProspectToolsModal prospectId={p.id} prospectLabel={prospectLabel} />
              <CalendarPanel prospectId={p.id} prospectEmail={p.mail} prospectLabel={prospectLabel} connected={Boolean(calendarAccount)} accountEmail={calendarAccount?.email || null} events={calendarEvents} />
            </div>
          </section>

          <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-navy-200 bg-white px-4 py-3.5 sm:px-5">
            <div className="flex min-w-0 items-center gap-4">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${relanceEnRetard ? "bg-amber-100 text-amber-800" : "bg-star-50 text-star-700"}`}>{prochaineAction?.kind === "rdv" ? <CalendarDays size={18} aria-hidden /> : <AlarmClock size={18} aria-hidden />}</div>
              <div className="min-w-0">
                <h2 className="text-xs font-medium text-grey-brand">Prochaine action</h2>
                <div className="mt-0.5 text-sm font-semibold text-navy-900">{prochaineAction ? calendarLabel(prochaineAction) : prochaineActionManuelle || (actionProgrammee ? "Relance à effectuer" : "Aucune action programmée")}</div>
                {!prochaineAction && p.next_action_date && <div className="mt-0.5 text-xs text-grey-brand">RDV comparatif le {formatCreated(p.next_action_date)}</div>}
                {relanceEnRetard && <span className="mt-1 inline-block rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">En retard</span>}
              </div>
            </div>
            <Link href="/journee" className="crm-action crm-action-secondary">Voir Ma journée<ChevronRight size={14} aria-hidden /></Link>
          </section>

          {affaireLiee ? <Link href={`/conversion/${affaireLiee.id}`} className="flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900 hover:bg-green-100"><span><strong>Demande de cotation transmise</strong><span className="ml-2 text-xs">{affaireLiee.ref}</span></span><ChevronRight size={17}/></Link> : pretATransferer ? <section className="flex flex-col gap-3 rounded-xl border border-sky-capella-200 bg-sky-capella-50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"><div><strong className="text-sm text-navy-900">Prêt pour une demande de cotation</strong></div><Link href={`/conversion/nouvelle?prospect=${p.id}`} className="inline-flex h-9 items-center justify-center rounded-xl bg-navy-900 px-4 text-xs font-bold text-white hover:bg-navy-700">Demander une cotation</Link></section> : null}

          {p.stage === "Demande ACD" ? <section className="rounded-xl border border-star-200 bg-star-50 px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-3"><div><div className="text-sm font-bold text-navy-900">Demande d&apos;ACD</div><div className="mt-0.5 text-xs text-navy-500">{acdSignee ? "ACD signée — prête pour la cotation." : acdEnvoyee ? "ACD envoyée — en attente de signature." : acdStatut === "annulee" ? "Demande annulée." : activeAcdRequest ? `Demande transmise · ${activeAcdRequest.status === "en_cours" ? "en cours de traitement" : "à traiter"}` : "Transmets à l’administrateur toutes les informations nécessaires pour Volto et YouSign."}</div></div>{acdSignee ? <DemanderCotationButton prospectId={p.id} /> : acdStatut === "annulee" ? <AcdRequestForm prospect={acdProspect}/> : activeAcdRequest ? <span className="rounded-full bg-green-100 px-3 py-1.5 text-xs font-bold text-green-800">✓ Transmise</span> : <AcdRequestForm prospect={acdProspect}/>}</div></section> : null}

          <RelationContractHistory prospectId={p.id} entreprise={(entrepriseData as Entreprise|null) ?? null} contacts={contactsLies} compteurs={(compteursData ?? []) as ProspectCompteur[]} contrats={(contratsData ?? []) as ContratEnergie[]} />
          <ProspectActivity prospectId={p.id} emails={activityEmails} events={calendarEvents} pieces={piecesVisibles} />
          {peutGerer(profil) ? <div className="px-1"><BoutonSupprimer cible="prospect" id={p.id} libelle={prospectLabel} retour="/prospection" /></div> : null}
        </div>

        <aside aria-label="Informations du prospect" className="min-w-0 space-y-3">
          <ProspectInfoSidebar prospect={p} ownerName={ownerName} sourceName={sourceName} nextComparatif={nextComparatif} isAdmin={estAdmin} champsPerso={champsPerso.map((c) => ({ cle: c.cle, libelle: c.libelle }))} />
        </aside>
      </div>
    </main></RecordSheet>
  );
}
