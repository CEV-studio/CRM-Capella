import {hasPermission} from '@/lib/permissions';
import {AdvRecord} from '@/components/adv-record';
import {notFound} from 'next/navigation';
import {requireProfile} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
import {AffaireSheet} from './sheet';

export const dynamic="force-dynamic";
export default async function FicheAffairePage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{espace?:string;retour?:string}>}){
 const {espace,retour}=await searchParams;
 const terrain=espace==='terrain';
 const origin=['opportunites','visites','acd','cotations','contrats','portefeuille','commissions','retours'].find(v=>v===retour)||'cotations';
 const {id}=await params;
 const profil=await requireProfile();
 if(!terrain&&hasPermission(profil,'adv')&&!hasPermission(profil,'crm')&&!hasPermission(profil,'administration'))return <AdvRecord id={id} scope="affaire"/>;
 const supabase=await createClient();
 const {data:affaire}=await supabase.from("affaires").select("*").eq("id",id).is("deleted_at",null).maybeSingle();
 if(!affaire)notFound();
 return <AffaireSheet affaire={affaire} profil={profil} terrain={terrain} origin={origin}/>;
}
