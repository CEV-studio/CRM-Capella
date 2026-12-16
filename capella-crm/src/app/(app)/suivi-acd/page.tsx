import {SalesPage} from '@/components/atlas/sales-page';
import { PipelineTabs } from '@/components/pipeline-tabs';
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fmtDateHeure } from "@/lib/format";
import { hasPermission } from "@/lib/permissions";
import { DemanderCotationButton } from "@/components/demander-cotation-button";

export const dynamic = "force-dynamic";
type RequestRow = { id: string; prospect_id: string; raison_sociale: string; status: string; submitted_at: string; processed_at: string | null };
const statusLabel: Record<string, string> = {
  a_traiter: "ACD demandée · prise en charge ADV",
  en_cours: "ACD en cours · envoi attendu",
  envoyee: "ACD envoyée — en attente de signature",
  terminee: "ACD signée",
  annulee: "Demande annulée",
};
const statusStyle: Record<string, string> = {
  a_traiter: "bg-amber-50 text-amber-800",
  en_cours: "bg-sky-capella-50 text-sky-capella-700",
  envoyee: "bg-violet-100 text-violet-800",
  terminee: "bg-emerald-50 text-emerald-800",
  annulee: "bg-rose-100 text-rose-800",
};

export default async function SuiviAcdPage() {
 const user=await requireProfile();
 if(hasPermission(user,'crm')||hasPermission(user,'administration'))return <SalesPage section="suivi-acd" group={0}/>;
 return <FullView/>;
}
async function FullView() {
  const profile = await requireProfile();
  const supabase = await createClient();
  // La RLS limite ces lignes aux demandes créées par l’utilisateur ou à ses dossiers attribués.
  const { data, error } = await (supabase as any)
    .from("acd_requests")
    .select("id, prospect_id, raison_sociale, status, submitted_at, processed_at")
    .order("submitted_at", { ascending: false });
  const rows = (data ?? []) as RequestRow[];
  const peutTransferer = hasPermission(profile, "crm") || hasPermission(profile, "administration");

  // Après signature (ACD « terminee »), on propose la création de l'affaire de cotation
  // dès qu'aucune affaire n'existe déjà pour le prospect (le RPC reste idempotent).
  const termineeIds = rows.filter((r) => r.status === "terminee").map((r) => r.prospect_id);
  const { data: affairesLiees } = termineeIds.length
    ? await (supabase as any).from("affaires").select("prospect_id").in("prospect_id", termineeIds).is("deleted_at", null)
    : { data: [] };
  const prospectsAvecAffaire = new Set<string>((affairesLiees ?? []).map((a: { prospect_id: string }) => a.prospect_id));

  return <main className="mx-auto w-full max-w-6xl px-6 py-8">
    <header className="mb-6">
      <h1 className="font-display text-2xl font-bold text-navy-900">Pipeline commercial</h1>
      
    </header>{peutTransferer&&<PipelineTabs active="acd"/>}
    {error ? <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Impossible de charger le suivi des demandes pour le moment.</div> : null}
    {rows.length === 0 ? <div className="rounded-2xl border border-navy-100 bg-white p-6 text-sm text-grey-brand">Aucune demande d’ACD à afficher.</div> :
      <div className="overflow-hidden rounded-2xl border border-navy-100 bg-white shadow-[var(--crm-shadow-sm)]">
        <div className="grid grid-cols-[minmax(0,1fr)_190px_170px] gap-4 border-b border-navy-100 bg-navy-50/70 px-5 py-3 text-xs font-semibold uppercase tracking-wide text-grey-brand">
          <span>Entreprise</span><span>Étape</span><span>Dernière mise à jour</span>
        </div>
        <div className="divide-y divide-navy-100">
          {rows.map(row => <article key={row.id} className="grid grid-cols-1 gap-2 px-5 py-4 sm:grid-cols-[minmax(0,1fr)_190px_170px] sm:items-center sm:gap-4">
            <div className="min-w-0"><h2 className="truncate text-sm font-semibold text-navy-900">{peutTransferer?<a className="hover:underline" href={'/prospection/'+row.prospect_id}>{row.raison_sociale}</a>:row.raison_sociale}</h2><p className="mt-1 text-xs text-grey-brand">Demande transmise le {fmtDateHeure(row.submitted_at)}</p></div>
            <span className={`w-fit rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle[row.status] ?? "bg-navy-100 text-navy-700"}`}>{statusLabel[row.status] ?? "Statut inconnu"}</span>
            <time className="text-xs text-grey-brand">{fmtDateHeure(row.processed_at ?? row.submitted_at)}</time>
            {row.status === "terminee" && peutTransferer && !prospectsAvecAffaire.has(row.prospect_id) ? <div className="flex items-center justify-end gap-2 border-t border-navy-100 pt-3 sm:col-span-3"><DemanderCotationButton prospectId={row.prospect_id} /></div> : null}
          </article>)}
        </div>
      </div>}
  </main>;
}
