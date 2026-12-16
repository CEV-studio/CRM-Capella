import {Heading,Panel,Grid} from '@/components/atlas/ops';
import {Reservoir} from '@/components/atlas/reservoir';
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { ImportForm } from "./import-form";
import {
  AttributionParPuissance,
  NouveauChampPerso,
  NouvelleSource,
  TableauReservoir,
  type LeadReservoir,
} from "./attribution";
import { filtrePuissance, puissancesDe } from "./puissances";
import { chargerSources, chargerChampsPersonnalises } from "@/lib/referentiels";

export const metadata = { title: "Réservoir — Capella CRM" };
export const dynamic = "force-dynamic";

const PAR_PAGE = 100;
async function chargerPuissances(supabase: Awaited<ReturnType<typeof createClient>>) {
  const counts = new Map<number, number>();
  let inconnues = 0, disponibles = 0;
  const {data,error} = await supabase.rpc('atlas_reservoir_powers');
  if (error || !data) throw new Error('Impossible de compter les puissances du réservoir.');
  for (const {puissance,total} of data) {
    disponibles+=total;
    if (!puissance?.trim()) inconnues += total;
    for (const n of puissancesDe(puissance)) counts.set(n, (counts.get(n) ?? 0) + total);
  }
  return { valeurs: [...counts.entries()].sort((a, b) => a[0] - b[0]), inconnues, disponibles };
}

export default async function ReservoirPage({
  searchParams,
}: {
  searchParams: Promise<{ vue?:string; q?:string; source?:string; kva?: string; page?: string; echeance?: string }>;
}) {
  await requireAdmin();
  const supabase = await createClient();
  const params = await searchParams;
  const requestedPage = Number(params.page ?? 1);
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(requestedPage, 1000000)) : 1;
  const reps = async () => {
    const {data,error}=await supabase.from('profiles').select('id, full_name').eq('is_active',true).overlaps('permissions',['crm','administration']).order('full_name');
    if(error)throw new Error('Liste des destinataires indisponible.');
    return data.map(p=>({value:p.id,label:p.full_name}));
  };
  if (params.vue==='attribuees') {
    const [{data,count,error},{data:people}]=await Promise.all([
      supabase.from('prospects').select('id,ref,raison_sociale,prenom,nom,assigned_to,stage',{count:'exact'})
        .not('assigned_to','is',null).is('deleted_at',null).order('raison_sociale').order('id')
        .range((page-1)*PAR_PAGE,page*PAR_PAGE-1),
      supabase.from('profiles').select('id,full_name')
    ]);
    if(error||!people)throw new Error('Lecture des fiches attribuées impossible.');
    const owners=new Map(people.map(p=>[p.id,p.full_name]));
    const pages=Math.max(1,Math.ceil((count??0)/PAR_PAGE));
    const pageUrl=(n:number)=>'/admin/reservoir?vue=attribuees&page='+n;
    if(page>pages)redirect(pageUrl(pages));
    return <main className="wrap">
      <Heading title="Fiches attribuées" sub={String(count??0)+' fiches · Page '+page+' / '+pages}>
        <Link className="secondary" href="/admin/reservoir">Retour au réservoir</Link>
      </Heading>
      <Panel title="Répartition des dossiers"><Grid heads={['Entreprise','Contact','Commercial','Étape']}>
        {data.map(d=><tr key={d.id}><td>{d.raison_sociale||d.ref}</td><td>{[d.prenom,d.nom].filter(Boolean).join(' ')||'—'}</td><td>{owners.get(d.assigned_to||'')||'—'}</td><td>{d.stage}</td></tr>)}
      </Grid></Panel>
      <nav className="row" style={{marginTop:16}}>{page>1&&<Link href={pageUrl(page-1)}>Précédent</Link>}{page<pages&&<Link href={pageUrl(page+1)}>Suivant</Link>}</nav>
    </main>;
  }
  if(params.vue==='import'||params.vue==='distribution'||params.vue==='sources'){
    const [listeSources,champsPerso,commerciaux,{valeurs:puissances,inconnues}]=await Promise.all([
      params.vue==='import'?chargerSources():[],
      params.vue!=='distribution'?chargerChampsPersonnalises():[],
      params.vue!=='sources'?reps():[],
      params.vue==='distribution'?chargerPuissances(supabase):{valeurs:[],inconnues:0},
    ]);
    return <main className="wrap">
    <div className="beTitle"><h1>{params.vue==='import'?'Importer des fiches':params.vue==='sources'?'Sources et champs':'Distribuer un lot'}</h1></div>
    {params.vue==='distribution'&&<section className="panel native atlasNative"><AttributionParPuissance
          puissances={[...puissances.map(([n, total]) => ({ value: String(n), label: `${n} kVA`, disponibles: total })), { value: "inconnue", label: "Puissance non renseignée", disponibles: inconnues }]}
          commerciaux={commerciaux}
        />

      </section>}
    {params.vue==='import'&&<section className="panel native atlasNative"><ImportForm
          sources={listeSources
            .filter((s) => s.is_active)
            .map((s) => ({ value: s.id, label: s.name }))}
          commerciaux={commerciaux}
          champsPerso={champsPerso.map((c) => ({ cle: c.cle, libelle: c.libelle }))}
        />

      </section>}
    {params.vue==='sources'&&<section className="panel native atlasNative"><NouvelleSource />

        <NouveauChampPerso
          champs={champsPerso.map((c) => ({ cle: c.cle, libelle: c.libelle }))}
        />
    </section>}</main>;
  }
  const { valeurs: puissances, inconnues, disponibles } = await chargerPuissances(supabase);
  const kva =
    params.kva === "inconnue"
      ? "inconnue"
      : puissances.some(([n]) => n === Number(params.kva))
        ? (params.kva ?? "")
        : "";

  const filtresEcheance = ["connues", "depassees", "6mois","8mois", "12mois", "18mois", "sans"];
  const echeance = filtresEcheance.includes(params.echeance ?? "") ? params.echeance! : "";
  const aujourdHui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  function dansMois(nombre: number) {
    const [annee, mois, jour] = aujourdHui.split("-").map(Number);
    const finMois = new Date(Date.UTC(annee, mois - 1 + nombre + 1, 0)).getUTCDate();
    return new Date(Date.UTC(annee, mois - 1 + nombre, Math.min(jour, finMois))).toISOString().slice(0, 10);
  }

  let requeteLeads = (supabase as any)
    .from("reservoir_echeances")
    .select("id,ref,raison_sociale,nom,prenom,tel_mobile,siren,source_id,created_at,puissance,echeance_reservoir", { count: "exact" })
    .is("assigned_to", null)
    .is("deleted_at", null);

  const term=(params.q||'').replace(/[^\p{L}\p{N} -]/gu,'').trim().slice(0,90);
  if(term)requeteLeads=requeteLeads.or(['raison_sociale','nom','prenom','tel_mobile','siren','ref'].map(k=>k+'.ilike.%'+term+'%').join(','));
  if(params.source&&/^[a-f0-9-]{36}$/i.test(params.source))requeteLeads=requeteLeads.eq('source_id',params.source);
  if (kva === "inconnue") {
    requeteLeads = requeteLeads.or("puissance.is.null,puissance.eq.");
  } else if (kva) {
    requeteLeads = requeteLeads.or(filtrePuissance(kva));
  }

  if (echeance === "sans") requeteLeads = requeteLeads.is("echeance_reservoir", null);
  else if (echeance === "connues") requeteLeads = requeteLeads.not("echeance_reservoir", "is", null);
  else if (echeance === "depassees") requeteLeads = requeteLeads.lt("echeance_reservoir", aujourdHui);
  else if (echeance === "8mois" || echeance === "6mois" || echeance === "12mois" || echeance === "18mois") {
    requeteLeads = requeteLeads.lte("echeance_reservoir", dansMois(Number.parseInt(echeance, 10)));
  }
  requeteLeads = echeance && echeance !== "sans"
    ? requeteLeads.order("echeance_reservoir", { ascending: true, nullsFirst: false }).order("id")
    : requeteLeads.order("created_at", { ascending: false }).order("id");

  const [
    { data: leadsBruts, count: totalReservoir, error: leadsError },
    sources,
    commerciaux,assigned,soon,
  ] = await Promise.all([
    requeteLeads
      .range((page - 1) * PAR_PAGE, page * PAR_PAGE - 1),
    chargerSources(),
    reps(),
    supabase.from('prospects').select('id',{head:true,count:'exact'}).not('assigned_to','is',null).is('deleted_at',null),
    (supabase as any).from('reservoir_echeances').select('id',{head:true,count:'exact'}).is('assigned_to',null).is('deleted_at',null).lte('echeance_reservoir',dansMois(8)),
  ]);

  const listeSources = sources;
  const nomParSource = new Map(listeSources.map((s) => [s.id, s.name]));

  if (leadsError) throw new Error(`Impossible de charger le réservoir : ${leadsError.message}`);
  const leads: LeadReservoir[] = (leadsBruts ?? []).map((l: LeadReservoir) => ({
    ...l, source: l.source_id ? (nomParSource.get(l.source_id) ?? null) : null,
  }));
  const totalPages = Math.max(1, Math.ceil((totalReservoir ?? 0) / PAR_PAGE));
  function lienPage(numero: number) {
    const query = new URLSearchParams();
    if(params.source)query.set('source',params.source);
    if(term)query.set('q',term);
    if (kva) query.set("kva", kva);
    if (echeance) query.set("echeance", echeance);
    query.set("page", String(numero));
    return `/admin/reservoir?${query}`;
  }



  if (page > totalPages) redirect(lienPage(totalPages));


  return <main className="wrap">
   <Reservoir key={lienPage(page)} rows={leads} reps={commerciaux} sources={sources.map(s=>({id:s.id,name:s.name}))} powers={puissances.map(([n])=>String(n))} counts={[disponibles,assigned.count,sources.length,soon.count]} total={totalReservoir??0} />
   <div className="lineup" style={{marginTop:16}}>Page {page} / {totalPages}<div className="row">{page>1&&<Link href={lienPage(page-1)}>Précédent</Link>}{page<totalPages&&<Link href={lienPage(page+1)}>Suivant</Link>}</div></div>
   <details className="native atlasNative"><summary>Attribution avancée et réattribution</summary>
   <TableauReservoir leads={leads} commerciaux={commerciaux} total={totalReservoir??0} kva={kva} echeance={echeance} aujourdHui={aujourdHui} puissancesKva={puissances} inconnues={inconnues}/></details>
  </main>
}
