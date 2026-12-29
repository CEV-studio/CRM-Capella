import Link from "next/link";
import {
  ArrowUpRight, BarChart3, BriefcaseBusiness, Building2, Calculator,
  CheckCircle2, ClipboardList, Euro, FileCheck2, Landmark,
  Search, ShieldCheck, Users, Wallet,
} from "lucide-react";
import { fmtEuros, fmtNombre, MOIS } from "@/lib/format";

type MoisStats = { mois: number; france: number; belgique: number };
type AdminHomeProps = {
  prenom: string;
  annee: number;
  caGlobalAnnuel: number;
  megaEffectifsMois: number;
  dossiersFranceEnCours: number;
  caFranceMois: number;
  mois: MoisStats[];
  moisCourant: number;
};

const categories = [
  { title: "Suivi commercial", description: "Commerciaux, clients et suivi des dossiers.", icon: Users, href: "/pilotage?vue=dossiers", links: [
    ["/pilotage?vue=dossiers&canal=crm", "Ventes"], ["/pilotage?vue=dossiers&canal=terrain", "Terrain"], ["/pilotage?vue=dossiers&canal=apporteur", "Apporteurs"], ["/journee", "Suivi de la journée"],
  ] },
  { title: "Suivi des apporteurs", description: "Comptes, dossiers et signatures par apporteur.", icon: Building2, href: "/pilotage?vue=apporteurs", links: [
    ["/pilotage?vue=apporteurs", "Tous les apporteurs"], ["/pilotage?vue=apporteurs&etape=active", "Dossiers en cours"], ["/pilotage?vue=apporteurs&etape=signed", "Signés"],
  ] },
  { title: "Prospection", description: "Leads, relances et demandes entrantes.", icon: Search, href: "/prospection", links: [
    ["/prospection", "Espace prospection"], ["/conversion", "Demandes de cotation"],
  ] },
  { title: "ADV", description: "Validation et traitement administratif.", icon: FileCheck2, href: "/adv", links: [
    ["/adv?vue=cotations", "Demandes de cotation"], ["/adv?vue=attente-cotation", "Attente de cotation"], ["/adv", "Dossiers ADV"], ["/admin/acd", "Demandes d’ACD"],
  ] },
  { title: "Comptabilité / KPI", description: "Chiffres par compte et facturation.", icon: Calculator, href: "/commissions", links: [
    ["/commissions", "Commissions et comptes"], ["/admin/export", "Exports"], ["/belgique?tab=billing", "Facturation"],
  ] },
  { title: "Belgique", description: "Inscriptions, contrats et clawbacks.", icon: Landmark, href: "/belgique", links: [
    ["/belgique", "Vue Belgique"], ["/belgique?tab=cycles", "Cycles et clawbacks"],
  ] },
  { title: "Admin", description: "Comptes, accès et outils de gestion.", icon: ShieldCheck, href: "/admin/commerciaux", links: [
    ["/admin/commerciaux", "Création de comptes"], ["/admin/reservoir", "Réservoir"], ["/admin/emails", "Modèles e-mail"], ["/admin/boites-email", "Boîtes e-mail"], ["/admin/corbeille", "Corbeille"],
  ] },
] as const;

const moneyCompact = (value: number) => new Intl.NumberFormat("fr-FR", {
  style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 1,
}).format(value);

function Mensuel({ mois }: { mois: MoisStats[] }) {
  const max = Math.max(1, ...mois.map(row => row.france + row.belgique));
  const width = 1000, height = 210, left = 38, right = 16, top = 14, bottom = 30;
  const x = (i: number) => left + i * (width - left - right) / Math.max(1, mois.length - 1);
  const y = (value: number) => top + (height - top - bottom) * (1 - value / max);
  const points = mois.map((row, i) => `${x(i)},${y(row.france + row.belgique)}`).join(" ");
  return <div>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Évolution mensuelle du chiffre d’affaires France et Belgique" className="h-56 w-full overflow-visible" preserveAspectRatio="none">
      {[0, .25, .5, .75, 1].map(f => <line key={f} x1={left} x2={width-right} y1={y(max*f)} y2={y(max*f)} stroke="#E2E8F0" strokeDasharray="4 5" />)}
      <polyline points={points} fill="none" stroke="var(--color-star-500)" strokeWidth="3" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      {mois.map((row,i) => <g key={row.mois}><circle cx={x(i)} cy={y(row.france + row.belgique)} r="4" fill="var(--color-star-500)"><title>{`${MOIS[row.mois - 1]} : ${fmtEuros(row.france + row.belgique)} · France : ${fmtEuros(row.france)} · Belgique : ${fmtEuros(row.belgique)}`}</title></circle><text x={x(i)} y={height-4} textAnchor="middle" fill="#475569" fontSize="12">{MOIS[row.mois - 1].slice(0, 3)}</text></g>)}
    </svg>
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-navy-200 pt-4 text-xs text-navy-600">
      <span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full bg-[var(--color-star-500)]" aria-hidden /> France + Belgique</span>
      <span className="tabular font-semibold text-navy-900">Total annuel · {moneyCompact(mois.reduce((total, row) => total + row.france + row.belgique, 0))}</span>
    </div>
  </div>;
}

function Indicateur({ label, value, note, icon: Icon }: { label: string; value: string; note: string; icon: typeof Euro }) {
  return <article className="flex min-h-36 flex-col justify-between rounded-2xl border border-navy-200 bg-white p-5">
    <div className="flex items-start justify-between gap-3">
      <div className="text-[11px] font-bold uppercase leading-5 tracking-[.1em] text-navy-500">{label}</div>
      <Icon size={18} strokeWidth={1.7} className="shrink-0 text-star-600" aria-hidden />
    </div>
    <div className="mt-4">
      <div className="font-display text-3xl font-bold tracking-tight text-navy-900 tabular">{value}</div>
      <p className="mt-1 text-xs leading-5 text-grey-brand">{note}</p>
    </div>
  </article>;
}

export function AdminHome(props: AdminHomeProps) {
  const kpisParApplication: { label: string; value: string; note: string; icon: typeof Euro }[] = [
    { label: `CA global généré en ${props.annee}`, value: fmtEuros(props.caGlobalAnnuel), note: "France pro signé + MEGA énergie Belgique", icon: Euro },
    { label: "Contrats MEGA effectifs ce mois", value: fmtNombre(props.megaEffectifsMois), note: "Contrats inscrits ce mois, actuellement effectifs", icon: CheckCircle2 },
    { label: "Dossiers courtage énergie pro en cours", value: fmtNombre(props.dossiersFranceEnCours), note: "France · hors dossiers signés et perdus", icon: BriefcaseBusiness },
    { label: "CA courtage pro France ce mois", value: fmtEuros(props.caFranceMois), note: MOIS[props.moisCourant - 1] + " · dossiers signés", icon: Wallet },
  ];
  return <main data-crm-main className="crm-pilotage mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-8">
    <header className="mb-6 rounded-3xl bg-navy-900 px-6 py-7 text-white sm:px-8 sm:py-9">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.16em] text-star-300"><BarChart3 size={15} /> Pilotage · {props.annee}</div>
          <h1 data-page-title tabIndex={-1} className="mt-3 font-display text-4xl font-bold leading-[1.05] tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-star-400 sm:text-5xl">Bonjour {props.prenom}<span className="text-star-400">.</span></h1>
          <Link className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-navy-900" href="/pilotage?vue=dossiers">Statistiques et dossiers des équipes <ArrowUpRight size={16}/></Link>
          <p className="mt-2 text-sm text-navy-300">Toute l’activité de Capella · année {props.annee}</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-white/20 px-3 py-2 text-xs font-medium text-navy-200"><CheckCircle2 size={15} /> Vue administrateur complète</span>
      </div>
    </header>

    <section aria-label="Indicateurs globaux" className="mb-8">
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-navy-200 pb-3">
        <div className="flex items-center gap-2"><ClipboardList size={16} className="text-navy-500" /><h2 className="font-display text-lg font-semibold text-navy-900">Les chiffres clés</h2></div>
        <span className="text-xs font-medium text-grey-brand">Exercice {props.annee}</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {kpisParApplication.map(({ label, value, note, icon: Icon }) => (
          <Indicateur key={label} label={label} value={value} note={note} icon={Icon} />
        ))}
      </div>
    </section>

    <div className="mb-8 grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      <section aria-label="Chiffre d’affaires mensuel" className="min-w-0 rounded-2xl border border-navy-200 bg-white p-5 sm:p-6">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3 border-b border-navy-200 pb-4">
          <div><h2 className="font-display text-lg font-semibold text-navy-900">Évolution du chiffre d’affaires</h2><p className="mt-1 text-sm text-grey-brand">France et Belgique · {props.annee}</p></div>
          <span className="rounded-md border border-navy-200 bg-white px-2.5 py-1 text-xs font-semibold text-navy-600 tabular">{props.annee}</span>
        </div>
        <Mensuel mois={props.mois}/>
      </section>
      <section aria-label="Accès directs" className="rounded-2xl border border-navy-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3 border-b border-navy-200 pb-4"><h2 className="font-display text-lg font-semibold text-navy-900">Accès directs</h2><span className="text-[11px] font-bold uppercase tracking-[.1em] text-grey-brand">Espace</span></div>
        <div className="mt-2 divide-y divide-navy-100">{categories.map(category=>{const Icon=category.icon;return <Link prefetch={false} key={category.title} href={category.href} className="group flex items-center gap-3 py-3 text-sm font-semibold text-navy-800 hover:text-star-700"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-navy-50 text-navy-700"><Icon size={17}/></span><span className="min-w-0 flex-1">{category.title}</span><ArrowUpRight size={15} className="text-navy-500 group-hover:text-star-700"/></Link>})}</div>
      </section>
    </div>

    <section aria-label="Sections principales">
      <div className="mb-4 flex items-center justify-between gap-3 border-b border-navy-200 pb-3"><h2 className="font-display text-lg font-semibold text-navy-900">Espaces de travail</h2><span className="text-xs font-medium text-grey-brand">{categories.length} espaces</span></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {categories.map(category=>{const Icon=category.icon;return <article key={category.title} className="flex min-w-0 flex-col rounded-2xl border border-navy-200 bg-white p-5">
          <Link prefetch={false} href={category.href} className="group flex items-center gap-3 border-b border-navy-200 pb-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-navy-50 text-navy-700"><Icon size={19}/></span><span className="min-w-0 flex-1 font-display font-semibold text-navy-900">{category.title}</span><ArrowUpRight size={16} className="text-navy-500 group-hover:text-star-700"/></Link>
          <p className="mt-3 text-xs leading-5 text-grey-brand">{category.description}</p>
          <ul className="mt-2 grid grid-cols-1 gap-0.5 sm:grid-cols-2">{category.links.map(([href,label])=><li key={href}><Link prefetch={false} href={href} className="block rounded-md px-2 py-2 text-sm text-navy-600 hover:bg-navy-50 hover:text-navy-900">{label}</Link></li>)}</ul>
        </article>})}
      </div>
    </section>
  </main>;
}
