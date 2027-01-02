import {Art,Jump,Empty} from '@/components/atlas/ui';
import {Search} from 'lucide-react';
import { requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { DeadlinePage } from "@/lib/domain/database.types";

export const metadata = { title: "Échéances — Capella CRM" };
export const dynamic = "force-dynamic";

type ProspectRow = DeadlinePage["rows"][number]["prospect"];
type Period = "toutes" | "retard" | "0_12" | "12_18" | "18_plus";
type SearchParams = Promise<{ q?: string; periode?: string; vue?:string; page?: string }>;

function companyName(prospect: ProspectRow) {
  return prospect.raison_sociale || [prospect.prenom, prospect.nom].filter(Boolean).join(" ") || "Dossier sans nom";
}

const dateLabel=new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "long", year: "numeric" });
function formatDate(value: string) {
  return dateLabel.format(new Date(`${value.slice(0, 10)}T12:00:00Z`));
}

function reminder(value:string){
  const d=new Date(value.slice(0,10)+'T12:00Z'),day=d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth()-7,0);
  d.setUTCDate(Math.min(day,d.getUTCDate()));
  return d.toISOString().slice(0,10);
}
function hrefFor(period: Period, q: string, page = 1, vue='') {
  const params = new URLSearchParams();
  if (period !== "toutes") params.set("periode", period);
  if(vue)params.set("vue",vue);
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/echeances${query ? `?${query}` : ""}`;
}

export default async function EcheancesPage({ searchParams }: { searchParams: SearchParams }) {
  await requireProfile();
  const supabase = await createClient();
  const params = await searchParams;
  const period: Period = ["toutes", "retard", "0_12", "12_18", "18_plus"].includes(params.periode ?? "") ? (params.periode as Period) : "toutes";
  const q = (params.q ?? "").trim().slice(0, 120);
  const requestedPage = Number(params.page ?? 1);
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(requestedPage, 2147483647)) : 1;
  const detail=params.vue==='detail',view=detail?'detail':params.vue==='avenir'?'avenir':params.vue==='veille'?'veille':'actives';
  const scope=detail||period!=='toutes'?period:view;
  const { data, error } = await supabase.rpc("crm_deadlines_page", { p_period: scope, p_query: q, p_page:page });
  if (error || !data) throw new Error(`Impossible de charger les échéances : ${error?.message ?? "réponse vide"}`);
  const {counts,today}=data;
  const filters: Array<{ value: Period; label: string; count: number }> = [
    { value: "toutes", label: "Toutes les échéances", count: counts.toutes },
    { value: "retard", label: "Dépassées", count: counts.retard },
    { value: "0_12", label: "Dans les 12 mois", count: counts.zeroDouze },
    { value: "12_18", label: "Dans 12 à 18 mois", count: counts.douzeDixHuit },
    { value: "18_plus", label: "Au-delà de 18 mois", count: counts.plusTard },
  ];


  let {rows:visible,total,totalPages,page:currentPage}=data;
  // An older RPC treats a new scope as "toutes". Preserve complete results
  // during rollout and for old bookmarks that combine a period with a tab.
  if(!detail&&data.scope!==view){
    const matches:DeadlinePage['rows']=[];
    for(let n=1;n<=data.totalPages;n+=4){
      const pages=await Promise.all(Array.from({length:Math.min(data.totalPages-n+1,4)},(_,i)=>
        n+i===data.page?{data,error:null}:supabase.rpc('crm_deadlines_page',{p_period:period,p_query:q,p_page:n+i})));
      for(const result of pages){
        if(result.error||!result.data)throw new Error('Impossible de charger toutes les échéances.');
        matches.push(...result.data.rows.filter(item=>view==='veille'?item.prospect.stage==='DDF trop éloignée':
          view==='avenir'?reminder(item.date)>today:reminder(item.date)<=today));
      }
    }
    total=matches.length;
    totalPages=Math.max(1,Math.ceil(total/50));
    currentPage=Math.min(page,totalPages);
    visible=matches.slice((currentPage-1)*50,currentPage*50);
  }
  return <main className="wrap">
    <div className="title row between"><div><h1>Échéances</h1><p>Alerte huit mois avant chaque fin de contrat. La date de rappel convenue reste indépendante.</p></div>
      <form className="psearch"><Search size={16}/><input name="q" type="search" defaultValue={q} aria-label="Rechercher" placeholder="Rechercher…"/><input type="hidden" name="vue" value={view}/>{detail&&<input type="hidden" name="periode" value={period}/>}</form></div>
    <div className="bar row between"><div className="row switches">{['Alertes actives','À venir','En veille','Toutes'].map((l,i)=>{
       const v=['actives','avenir','veille','detail'][i];
       return <Jump key={l} css={view===v?'selected':''} to={hrefFor('toutes',q,1,v)}>{l}</Jump>
    })}</div><span>{total} résultat{total>1?'s':''}</span></div>
    {detail&&<div className="flowTabs">{filters.map(f=><Jump key={f.value} css={period===f.value?'primary':'secondary'} to={hrefFor(f.value,q,1,'detail')}>{f.label} · {f.count}</Jump>)}</div>}
    <div className="panel table">{visible.length?visible.map(item=>{
      const alert=reminder(item.date),late=item.date<today,active=alert<=today;
      return <Jump key={item.key} css="event" to={'/prospection/'+item.prospect.id}><Art name="mark" id={item.prospect.id}/><span>{companyName(item.prospect)}<sub>{[item.prospect.ref,item.kind,item.identifier,item.supplier,'Fin le '+formatDate(item.date)].filter(Boolean).join(' · ')}</sub></span><span className="end"><span className={'pill '+(late?'red':active?'gold':'blue')}>{late?'Dépassée':active?'À anticiper':'Prévue'}</span><sub>Alerte le {formatDate(alert)}</sub></span></Jump>
    }):<Empty>Aucune échéance dans cette vue.</Empty>}</div>
    {totalPages>1&&<div className="atlasPager"><span>Page {currentPage} sur {totalPages}</span>{currentPage>1&&<Jump css="secondary" to={hrefFor(period,q,currentPage-1,view)}>Précédent</Jump>}{currentPage<totalPages&&<Jump css="secondary" to={hrefFor(period,q,currentPage+1,view)}>Suivant</Jump>}</div>}
  </main>;
}
