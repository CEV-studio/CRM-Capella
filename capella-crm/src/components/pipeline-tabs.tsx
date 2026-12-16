import Link from 'next/link';

export function PipelineTabs({active}:{active:'acd'|'affaires'|'clients'}){
 return <nav aria-label="Pipeline commercial" className="mb-5 flex flex-wrap gap-1 rounded-xl border border-navy-100 bg-white p-1.5 shadow-sm">
  {([['acd','Demandes d’ACD','/suivi-acd'],['affaires','Cotations et contrats','/conversion'],['clients','Portefeuille','/mes-clients']] as const).map(([id,label,href])=>
   <Link key={id} href={href} aria-current={active===id?'page':undefined} className={'rounded-lg px-4 py-2 text-sm font-semibold '+(active===id?'bg-star-600 text-white':'text-navy-600 hover:bg-navy-50')}>{label}</Link>)}
 </nav>;
}
