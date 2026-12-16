import {requireAdv} from '@/lib/auth';
import {createClient} from '@/lib/supabase/server';
import {fmtEuros} from '@/lib/format';
import {collect} from './sales-data';
import {Jump,Empty} from './ui';

export async function AdvCommissions(){
 await requireAdv();
 const db=await createClient();
 const [sales,quotes,directory]=await Promise.all([
  collect(i=>db.from('affaires').select('id,ref,raison_sociale,commercial_id,commission,date_signature,stage').is('deleted_at',null).neq('stage','KO').order('date_signature',{ascending:false,nullsFirst:false}).order('id').range(i,i+499)),
  collect(i=>db.from('partner_quotes').select('affaire_id,partner_commission,dossier_id').order('id').range(i,i+499)),
  db.rpc('adv_directory')
 ]);
 if(directory.error)throw new Error('Lecture des commissions impossible.');
 const people=new Map(directory.data.map(p=>[p.id,p]));
 const partners=new Map(quotes.filter(q=>q.affaire_id).map(q=>[q.affaire_id,q]));
 const rows=sales.map(a=>{
   const partner=partners.get(a.id),owner=people.get(a.commercial_id);
   const commission=partner?partner.partner_commission:owner?Number(owner.commission_rate)*Number(a.commission||0):null;
   return {...a,owner:owner?.full_name||'—',commission,partner:!!partner};
 });
 const total=(signed:boolean)=>rows.filter(r=>(r.stage==='Signé')===signed).reduce((n,r)=>n+Number(r.commission||0),0);
 return <main className="wrap">
  <div className="title row between"><div><h1>Commissions</h1><p>Vente, Terrain et Apporteurs · Consultation ADV</p></div><Jump to="/adv" css="secondary">File de traitement</Jump></div>
  <div className="duo"><article className="panel padded"><h3>En attente</h3><h2>{fmtEuros(total(false))}</h2></article><article className="panel padded"><h3>Validées</h3><h2>{fmtEuros(total(true))}</h2></article></div>
  <section className="panel table" style={{marginTop:18}}>
   {rows.length?rows.map(r=><Jump key={r.id} to={'/adv/'+r.id} css="event"><span>{r.raison_sociale}<sub>{[r.ref,r.owner,r.partner?'Apporteur':'Commercial'].filter(Boolean).join(' · ')}</sub></span><span className="end">{r.commission===null?'—':fmtEuros(r.commission)}<sub>{r.stage}</sub></span></Jump>):<Empty>Aucune commission à consulter.</Empty>}
  </section>
 </main>
}
