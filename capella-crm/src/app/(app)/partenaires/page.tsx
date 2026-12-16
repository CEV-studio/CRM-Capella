import {SalesPage} from '@/components/atlas/sales-page';
import { PartnerHome } from "@/components/partner-home";

export const metadata = { title: "Tableau de bord apporteur — Capella CRM" };
export const dynamic = "force-dynamic";

export default async function PartenairesPage({searchParams}:{searchParams:Promise<{vue?:string;etape?:string}>}){
 const params=await searchParams;

 if(params.vue==='detail'||params.vue==='commissions')return <FullView/>;
 return <SalesPage section="partenaires" vue={params.vue} group={Number(params.etape)}/>;
}
async function FullView() {
  return <PartnerHome />;
}
