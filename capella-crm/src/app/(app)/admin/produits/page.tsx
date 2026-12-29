import { requireAdmin } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import {Heading,Panel} from '@/components/atlas/ops';
import { ColorBadge } from '../../belgique/badges';
import { CreerProduitForm,ActivationProduit,Bareme } from './forms';
export const metadata={title:'Produits — Capella CRM'};
export const dynamic='force-dynamic';
export default async function ProduitsPage(){
 await requireAdmin();const db=await createClient();const {data,error}=await db.from('be_products').select('*').order('sort_order').order('label');
 if(error)throw new Error('Lecture du catalogue impossible.');
 const {data:rates,error:rateError}=await db.from('be_product_commissions').select('*');
 if(rateError)throw new Error('Lecture des commissions impossible.');
 const missing=data.filter(p=>p.is_active&&!rates.some(r=>r.product_id===p.id));
 return <main className="wrap"><Heading title="Produits" sub="Barème de référence par contrat, hors bonus et reprises. Les relevés du fournisseur restent la référence pour la facturation."/>{!!missing.length&&<section className="panel bePanel" role="status"><h3>Barèmes à renseigner</h3><p>{missing.map(p=>p.label).join(' · ')}</p><p>Complétez la commission brute et la part du centre ci-dessous.</p></section>}<Panel title="Ajouter un produit"><div className="native"><CreerProduitForm/></div></Panel><Panel title="Produits disponibles"><div className="native"><div className="divide-y">{data.map(p=><article key={p.id} className="flex flex-wrap items-center justify-between gap-4 p-5"><div><h2 className="font-semibold">{p.label}</h2><p className="text-sm text-grey-brand">{{energy:'Énergie',telecom:'Télécom',other:'Autre'}[p.kind]}{p.supplier?' · '+p.supplier:''}</p></div><ColorBadge label={p.is_active?'Actif':'Désactivé'} tone={p.is_active?'emerald':'slate'}/>{p.is_active&&!rates.some(r=>r.product_id===p.id)&&<strong className="text-sm text-amber-800">Barème manquant</strong>}<ActivationProduit id={p.id} active={p.is_active}/><Bareme id={p.id} rate={rates.find(r=>r.product_id===p.id)}/></article>)}</div></div></Panel></main>;
}
