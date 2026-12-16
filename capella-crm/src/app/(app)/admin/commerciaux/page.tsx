import {AccountList} from '@/components/atlas/account-list';
import { hasPermission } from '@/lib/permissions';
import Link from 'next/link';
import { requireManage } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, CardHeader } from "@/components/ui";
import { CreerCommercialForm } from "./creer-form";
import { LigneCommercial } from "./ligne-commercial";
import type { Profile } from "@/lib/domain/database.types";

export const metadata = { title: "Comptes et permissions — Capella CRM" };
export const dynamic = "force-dynamic";

export default async function CommerciauxPage() {
  const moi = await requireManage();

  // Lecture avec la session admin : la politique RLS lui donne accès à tous
  // les profils, sans avoir besoin de la clé de service.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .is("archived_at", null)

    .order("is_active", { ascending: false })
    .order("full_name");

  const profils = (data ?? []) as Profile[];
  const {data:equipes} = hasPermission(moi,'administration') ? await supabase.from('partner_teams').select('id,name').eq('is_active',true).order('name') : {data:[]};
  const actifs = profils.filter((p) => p.is_active);

  if(error)throw new Error('Lecture des comptes impossible.');
  return <AccountList profiles={profils.map(p=>({id:p.id,name:p.full_name,email:p.email,active:p.is_active,setup:p.must_change_password,labels:p.labels,permissions:p.permissions}))}
    create={<CreerCommercialForm estAdmin={hasPermission(moi,'administration')} />}
    editors={profils.map(p=><LigneCommercial key={p.id} profil={hasPermission(moi,'administration')?p:{...p,commission_rate:0}} estMoi={p.id===moi.id} estAdmin={hasPermission(moi,'administration')} equipes={equipes??[]}/>)}/>;
}
