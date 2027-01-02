import Link from 'next/link';
import {createClient} from '@/lib/supabase/server';

const path=(terrain:boolean,view:string,page=1)=>(terrain?'/prospection/terrain':'/prospection')+
 '?vue=suivi&status='+view+'&page='+page;
const date=(v:string)=>v.split('-').reverse().join('/');
async function readFollowUp(terrain:boolean,view:string,page?:string){
 const db=await createClient();
 const {data,error}=await db.rpc('atlas_follow_up',{p_terrain:terrain,p_view:view,p_page:Math.min(100000,Math.max(1,Number(page)||1))|0});
 return error ? null : data;
}
// Start the optional counters alongside the main query, without delaying the list.
export function followUpSummary(terrain=false){
 return readFollowUp(terrain,'summary').catch(()=>null);
}
export async function FollowUp({terrain=false,status,page,summary}:{
 terrain?:boolean;status?:string;page?:string;summary?:ReturnType<typeof followUpSummary>
}){
 const view=summary?'summary':status==='rappels'||status==='echeances'?status:'planning';
 const data=await (summary??readFollowUp(terrain,view,page));
 if(!data?.items)return <p className="p-3 text-sm">Suivi des relances momentanément indisponible.</p>;
 const filters=[['planning','À planifier',data.planning],['rappels','Rappels sans action ni date',data.reminders],['echeances','Échéances à 8 mois',data.renewals]] as const;
 const nav=<nav aria-label="Suivi commercial" className="flex flex-wrap gap-2">
  {filters.map(([id,label,n])=><Link key={id} href={path(terrain,id)} aria-current={id===view?'page':undefined}
    className={'rounded-xl border px-3 py-2 text-sm font-medium '+(view===id?'bg-navy-800 text-white':
      n&&id==='echeances'?'border-amber-300 bg-amber-50 text-amber-900':'border-navy-100 bg-white text-navy-800')}>
    {label} · <strong>{n}</strong></Link>)}
 </nav>;
 if(summary)return <div className="mx-auto max-w-7xl px-5 pt-4">{nav}</div>;
 const pages=Math.max(1,Math.ceil(data.total/40));
 return <main className="mx-auto max-w-6xl space-y-5 px-5 py-6 text-navy-900">
  <Link className="text-sm underline" href={terrain?'/prospection/terrain':'/prospection'}>← {terrain?'Terrain':'Prospection'}</Link>
  <h1 className="text-2xl font-bold">Relances et échéances</h1>
  {nav}
  <p className="text-sm">{view==='echeances'?'Une ligne par dossier. Chaque compteur apparaît huit mois avant la fin du contrat et sort de la liste au renouvellement ou à l’expiration.':
    'Fiches sans action ou date de suivi, hors rendez-vous confirmés. Ouvrez la fiche pour programmer la suite.'}</p>
  <section className="divide-y divide-navy-100 rounded-xl border border-navy-100 bg-white">
   {data.items.map(row=><Link key={row.id} href={terrain?'/prospection/terrain?vue=fiche&retour=suivi&id='+row.id:'/prospection/'+row.id}
    className="grid gap-2 p-4 text-sm hover:bg-navy-50 md:grid-cols-3">
    <div><b className="break-words">{row.name}</b><p>{row.owner}</p></div>
    <div>{row.stage}<p>{row.next_action||'Action à préciser'} · {row.next_action_date?date(row.next_action_date):'Date à fixer'}</p></div>
    <div>{row.meters?.map((m,i)=><p key={i}>{m.number?(m.energy==='gaz'?'PCE ':'PDL ')+m.number:'Contrat'} · fin le {date(m.end)}</p>)}
     <span className="font-semibold underline">Ouvrir la fiche →</span></div>
   </Link>)}
   {!data.total&&<p className="p-5">Aucune fiche à traiter dans cette liste.</p>}
  </section>
  {pages>1&&<nav aria-label="Pages" className="flex justify-between">
    {data.page>1&&<Link href={path(terrain,view,data.page-1)}>← Précédent</Link>}
    <span>{data.page} / {pages}</span>
    {data.page<pages&&<Link href={path(terrain,view,data.page+1)}>Suivant →</Link>}
  </nav>}
 </main>;
}
