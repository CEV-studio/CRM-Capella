import {RecordSheet} from '@/components/atlas/record-sheet';
import { hasPermission } from '@/lib/permissions';
import { AdvRecord } from '@/components/adv-record';
import Link from "next/link";
import { notFound } from "next/navigation";
import { peutGerer, requireProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { StageBadge } from "@/components/ui";
import { stageColor } from "@/lib/domain/stages";
import { fmtDate } from "@/lib/format";
import { BoutonSupprimer } from "../../admin/corbeille/bouton-supprimer";
import { PiecesJointes } from "@/components/pieces-jointes";
import { AffaireForm } from "../affaire-form";
import { chargerApporteurs } from "@/lib/referentiels";
import type { Affaire, PieceJointe, Profile, Prospect } from "@/lib/domain/database.types";

export const dynamic="force-dynamic";
export default async function FicheAffairePage({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{espace?:string;retour?:string}>}){
 const {espace,retour}=await searchParams;
 const terrain=espace==='terrain';
 const origin=['opportunites','visites','acd','cotations','contrats','portefeuille','commissions','retours'].find(v=>v===retour)||'cotations';
 const back=terrain?'/prospection/terrain?vue='+origin:'/conversion';const {id}=await params;const profil=await requireProfile();if(!terrain&&hasPermission(profil,'adv')&&!hasPermission(profil,'crm')&&!hasPermission(profil,'administration'))return <AdvRecord id={id} scope="affaire"/>;
const estAdmin=hasPermission(profil,'administration');const supabase=await createClient();const {data:affaire}=await supabase.from("affaires").select("*").eq("id",id).is("deleted_at",null).maybeSingle();if(!affaire)notFound();const a=affaire as Affaire;
 const [apporteurs,{data:profils},{data:origine},{data:piecesData}]=await Promise.all([chargerApporteurs(),estAdmin?supabase.from("profiles").select("id, full_name").eq("is_active",true).order("full_name"):Promise.resolve({data:[] as Pick<Profile,"id"|"full_name">[]}),a.prospect_id?supabase.from("prospects").select("id, ref, raison_sociale").eq("id",a.prospect_id).is("deleted_at",null).maybeSingle():Promise.resolve({data:null}),supabase.from("pieces_jointes").select("*").or(a.prospect_id?`affaire_id.eq.${a.id},prospect_id.eq.${a.prospect_id}`:`affaire_id.eq.${a.id}`).order("created_at")]);
 const prospect=origine as Pick<Prospect,"id"|"ref"|"raison_sociale">|null;const toutesPieces=(piecesData??[]) as PieceJointe[];const piecesAffaire=toutesPieces.filter(p=>p.affaire_id===a.id);const piecesHeritees=toutesPieces.filter(p=>p.affaire_id!==a.id&&p.prospect_id===a.prospect_id);
 return <RecordSheet identity={a.commercial_id===profil.id||peutGerer(profil)?{kind:"affaire",id:a.id,revision:a.updated_at,company:a.raison_sociale,first:a.prenom,last:a.nom,email:a.mail,phone:a.telephone,address:a.adresse_conso}:undefined} mailTarget={'affaire-'+a.id} name={a.raison_sociale} person={[a.prenom,a.nom].filter(Boolean).join(' ')} phone={a.telephone||''} mail={a.mail||''} refCode={a.ref||''} stage={a.stage} group={a.stage==='Signé'?4:a.stage==='RIB'?3:2} next={a.stage==='KO'?a.ko_reason||'Clôturée':a.stage} due={a.date_relance||''} energy={a.type_energie||''} volume={a.car_mwh||0} expiry={a.date_echeance||''} notes={a.notes||''} files={toutesPieces.map(x=>({id:x.id,name:x.file_name}))} back={back}>
 <main className="mx-auto w-full max-w-5xl px-6 py-8"><Link href={back} className="text-sm text-grey-brand underline">← Retour au suivi</Link><header className="mt-3 mb-6"><h1 className="font-display text-2xl font-bold text-navy-800">{a.raison_sociale}</h1><div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-grey-brand"><StageBadge label={a.stage} color={stageColor(a.stage,"affaire")}/><span>{a.ref}</span><span>· entrée le {fmtDate(a.date_entree)}</span>{prospect?<span>· client <Link href={terrain?"/prospection/terrain?vue=fiche&id="+prospect.id+"&retour="+origin:`/prospection/${prospect.id}`} className="text-star-600 underline">{prospect.ref}</Link></span>:null}</div>{peutGerer(profil)?<div className="mt-3"><BoutonSupprimer cible="affaire" id={a.id} libelle={a.raison_sociale} retour={back}/></div>:null}</header><AffaireForm affaire={estAdmin ? a : {...a, commission: 0}} estAdmin={estAdmin} apporteurs={apporteurs.filter(x=>x.is_active).map(x=>({value:x.id,label:x.name}))} commerciaux={(profils??[]).map(c=>({value:c.id,label:c.full_name}))}/><div className="mt-6"><PiecesJointes scope="affaire" parentId={a.id} pieces={piecesAffaire} heritees={piecesHeritees}/></div></main></RecordSheet>;
}
