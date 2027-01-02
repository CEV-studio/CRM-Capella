import { requireAccounting } from "@/lib/auth";
import {PaymentEditor,LedgerExport} from '@/components/atlas/settlement';
import {Heading,Panel,Grid,Stats} from '@/components/atlas/ops';
import {Users,ReceiptText,Wallet,Clock3} from 'lucide-react';
import { createClient } from "@/lib/supabase/server";
import { Card, CardHeader } from "@/components/ui";
import { fmtEuros, fmtPourcent, MOIS, MOIS_COURTS } from "@/lib/format";
import { anneesDisponibles, filtrerAffaires } from "@/lib/domain/commissions";
import { FiltresPeriode } from "../filtres-periode";

import type { Affaire } from "@/lib/domain/database.types";

export const metadata = { title: "Commissions — Capella CRM" };
export const dynamic = "force-dynamic";

type Recherche = { vue?:string; annee?: string; mois?: string; commercial?: string; apporteur?: string };
const TH = "px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-navy-300";

export default async function CommissionsPage({ searchParams }: { searchParams: Promise<Recherche> }) {
  await requireAccounting();
  const filtres=await searchParams;
  const supabase=await createClient();
  const {data,error}=await supabase.rpc('atlas_france_ledger');
  if(error||!data)throw Error('Chargement du registre français impossible.');
  const toutesAffaires=data.affaires as Affaire[];
  const listeProfils=data.profils;
  const listeApporteurs=data.apporteurs;
  const profilParId = new Map(listeProfils.map((p) => [p.id, p]));
  const annees = anneesDisponibles(toutesAffaires);
  const annee = Number(filtres.annee) || annees[0];
  const mois = Number(filtres.mois) || undefined;

  const affairesFiltrees = filtrerAffaires(toutesAffaires, { annee, mois, commercialId: filtres.commercial, apporteurId: filtres.apporteur });
  const affairesValidees = affairesFiltrees.filter((a) => a.stage === "Signé" && a.date_signature);
  const enAttente = affairesFiltrees.filter((a) => a.stage !== "Signé" && a.stage !== "KO" && Number(a.commission ?? 0) > 0);

  type LigneCommercial = { id: string; nom: string; taux: number; parMois: number[]; caTotal: number; nbTotal: number };
  const parCommercial = new Map<string, LigneCommercial>();
  for (const p of listeProfils) parCommercial.set(p.id, { id: p.id, nom: p.full_name, taux: Number(p.commission_rate), parMois: Array(12).fill(0), caTotal: 0, nbTotal: 0 });

  for (const a of affairesValidees) {
    const ligne = parCommercial.get(a.commercial_id);
    if (!ligne) continue;
    const d = new Date(a.date_signature!);
    if (d.getUTCFullYear() !== annee) continue;
    const montant = Number(a.commission ?? 0);
    ligne.parMois[d.getUTCMonth()] += montant;
    ligne.caTotal += montant;
    ligne.nbTotal += 1;
  }

  const lignesCommerciaux = [...parCommercial.values()].filter((l) => l.nbTotal > 0).sort((a, b) => b.caTotal - a.caTotal);
  const totalCa = lignesCommerciaux.reduce((s, l) => s + l.caTotal, 0);
  const totalCommissions = lignesCommerciaux.reduce((s, l) => s + l.caTotal * l.taux, 0);
  const totalParMois = Array.from({ length: 12 }, (_, m) => lignesCommerciaux.reduce((s, l) => s + l.parMois[m], 0));

  const volumes = new Map<string,{nb:number;ca:number}>();
  const apporteurNames = new Map(listeApporteurs.map(a=>[a.id,a.name]));
  for (const a of affairesValidees) {
    if(!a.apporteur_id)continue;
    const amounts=volumes.get(a.apporteur_id)??{nb:0,ca:0};
    amounts.nb++;
    amounts.ca+=Number(a.commission??0);
    volumes.set(a.apporteur_id,amounts);
  }
  const parApporteur = listeApporteurs.map((ap) => {
    const {nb,ca}=volumes.get(ap.id)??{nb:0,ca:0};
    return { ...ap, nb, ca, du: ca * Number(ap.commission_rate) };
  }).filter((a) => a.nb > 0);

  const periode = mois ? `${MOIS[mois - 1]} ${annee}` : `Année ${annee}`;
  const totalAttenteGlobal = enAttente.reduce((s, a) => s + Number(a.commission ?? 0), 0);
  const totalAttenteCommercial = enAttente.reduce((s, a) => s + Number(a.commission ?? 0) * Number(profilParId.get(a.commercial_id)?.commission_rate ?? 0), 0);

  if(filtres.vue==='reglements')return <main className="wrap">
    <Heading title="Règlements des apporteurs" sub="France · Le statut de paiement s’applique à l’apporteur, toutes périodes confondues."/>
    <Panel title="Suivi des paiements">{listeApporteurs.length?<Grid heads={['Apporteur','Taux','Statut','Mettre à jour']}>
      {listeApporteurs.map(a=><tr key={a.id}><td>{a.name}</td><td>{fmtPourcent(Number(a.commission_rate))}</td><td>{a.payment_status}</td><td><PaymentEditor key={a.payment_status} id={a.id} previous={a.payment_status}/></td></tr>)}
    </Grid>:<p>Aucun apporteur enregistré.</p>}</Panel></main>;
  const exportRows=affairesFiltrees.map(a=>[a.ref,a.raison_sociale,a.stage,a.date_signature,profilParId.get(a.commercial_id)?.full_name,a.commission,apporteurNames.get(a.apporteur_id||'')].map(x=>String(x??'')));
  return <main className="wrap">
    <Heading title="Commissions France" sub={periode+' · Suivi des dossiers commerciaux et des apporteurs'}><LedgerExport rows={exportRows}/></Heading>
    <Stats items={[[ 'Montant validé',fmtEuros(totalCa),<ReceiptText key="ReceiptText" size={20}/>],['Commerciaux',fmtEuros(totalCommissions),<Users key="Users" size={20}/>],['Apporteurs',fmtEuros(parApporteur.reduce((n,a)=>n+a.du,0)),<Wallet key="Wallet" size={20}/>,'/commissions?vue=reglements'],['En attente',fmtEuros(totalAttenteGlobal),<Clock3 key="Clock3" size={20}/>]]}/>
    <div className="native">

    <div className="mb-5"><FiltresPeriode chemin="/commissions" annees={annees} commerciaux={listeProfils.map((p) => ({ value: p.id, label: p.full_name }))} apporteurs={listeApporteurs.map((a) => ({ value: a.id, label: a.name }))}/></div>

    <Card className="mb-6 overflow-hidden">
      <CardHeader title="Commissions en attente" hint={`${fmtEuros(totalAttenteGlobal)} de commission globale Capella · ${fmtEuros(totalAttenteCommercial)} dus aux commerciaux après validation ADV.`}/>
      {enAttente.length === 0 ? <p className="px-5 py-6 text-sm text-grey-brand">Aucune commission en attente.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[44rem] border-collapse text-sm"><thead className="bg-navy-800"><tr><th className={TH}>Dossier</th><th className={TH}>Commercial</th><th className={`${TH} text-right`}>Commission globale</th><th className={`${TH} text-right`}>Commission commerciale</th><th className={TH}>Étape</th></tr></thead><tbody>{enAttente.map((a) => { const p=profilParId.get(a.commercial_id); const due=Number(a.commission??0)*Number(p?.commission_rate??0); return <tr key={`${a.commercial_id}-${a.ref}`} className="border-b border-navy-100"><td className="px-3 py-2"><div className="font-medium text-navy-800">{a.raison_sociale}</div><div className="text-[11px] text-grey-brand">{a.ref}</div></td><td className="px-3 py-2">{p?.full_name??"—"}</td><td className="tabular px-3 py-2 text-right font-semibold">{fmtEuros(Number(a.commission??0))}</td><td className="tabular px-3 py-2 text-right font-bold text-star-600">{fmtEuros(due)}</td><td className="px-3 py-2">{a.stage}</td></tr>; })}</tbody></table></div>}
    </Card>

    <Card className="mb-6 overflow-hidden">
      <CardHeader title="Commissions validées par commercial" hint={`Dossiers validés par l’ADV — ${periode}.`}/>
      <div className="scroll-slim overflow-x-auto"><table className="w-full min-w-[64rem] border-collapse text-sm"><thead className="bg-navy-800"><tr><th className={TH}>Commercial</th><th className={TH}>Taux</th>{MOIS_COURTS.map((m)=><th key={m} className={`${TH} text-right`}>{m}</th>)}<th className={`${TH} text-right`}>Montant validé</th><th className={`${TH} text-right`}>Commission due</th></tr></thead><tbody>
        {lignesCommerciaux.length === 0 ? <tr><td colSpan={16} className="px-3 py-8 text-center text-sm text-grey-brand">Aucun dossier validé sur cette période.</td></tr> : lignesCommerciaux.map((l)=><tr key={l.id} className="border-b border-navy-100"><td className="px-3 py-2 font-medium text-navy-800">{l.nom}</td><td className="tabular px-3 py-2 text-grey-brand">{fmtPourcent(l.taux)}</td>{l.parMois.map((v,i)=><td key={i} className={v>0?"tabular px-3 py-2 text-right text-navy-800":"tabular px-3 py-2 text-right text-navy-200"}>{v>0?Math.round(v).toLocaleString("fr-FR"):"—"}</td>)}<td className="tabular px-3 py-2 text-right font-semibold text-navy-800">{fmtEuros(l.caTotal)}</td><td className="tabular px-3 py-2 text-right font-bold text-star-600">{fmtEuros(l.caTotal*l.taux)}</td></tr>)}
        {lignesCommerciaux.length>0?<tr className="bg-navy-800 font-bold text-white"><td className="px-3 py-2">Total</td><td className="px-3 py-2"/>{totalParMois.map((v,i)=><td key={i} className="tabular px-3 py-2 text-right">{v>0?Math.round(v).toLocaleString("fr-FR"):"—"}</td>)}<td className="tabular px-3 py-2 text-right">{fmtEuros(totalCa)}</td><td className="tabular px-3 py-2 text-right">{fmtEuros(totalCommissions)}</td></tr>:null}
      </tbody></table></div>
    </Card>

    <Card className="overflow-hidden"><CardHeader title="Par apporteur d'affaires" hint="Ce que tu dois à tes apporteurs sur les dossiers validés." />{parApporteur.length===0?<p className="px-5 py-6 text-sm text-grey-brand">Aucun dossier validé avec un apporteur sur cette période.</p>:<table className="w-full border-collapse text-sm"><thead className="bg-navy-800"><tr><th className={TH}>Apporteur</th><th className={TH}>Taux</th><th className={`${TH} text-right`}>Affaires</th><th className={`${TH} text-right`}>Montant généré</th><th className={`${TH} text-right`}>Commission due</th><th className={TH}>Statut</th></tr></thead><tbody>{parApporteur.map((a)=><tr key={a.id} className="border-b border-navy-100"><td className="px-3 py-2 font-medium text-navy-800">{a.name}</td><td className="tabular px-3 py-2 text-grey-brand">{fmtPourcent(Number(a.commission_rate))}</td><td className="tabular px-3 py-2 text-right">{a.nb}</td><td className="tabular px-3 py-2 text-right">{fmtEuros(a.ca)}</td><td className="tabular px-3 py-2 text-right font-bold text-star-600">{fmtEuros(a.du)}</td><td className="px-3 py-2">{a.payment_status}</td></tr>)}</tbody></table>}</Card>
    </div>
  </main>;
}
