import {PartnerList,type PartnerSearch} from '@/components/partner-list';
export const dynamic='force-dynamic';

/**
 * Composant serveur partagé. `base` permet au wrapper /adv/apporteurs de garder
 * les liens internes dans l'application ADV (défaut : /partenaires).
 */
export async function PartnerCotationsPage({searchParams,base='/partenaires'}:{searchParams:Promise<PartnerSearch>;base?:string}){
  return <PartnerList mode="cotations" base={base} search={await searchParams}/>;
}

export default function Page({searchParams}:{searchParams:Promise<PartnerSearch>}){
  return <PartnerCotationsPage searchParams={searchParams}/>;
}
