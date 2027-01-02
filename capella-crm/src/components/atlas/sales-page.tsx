import {Results} from './results';
import {pipelineData,paris,collect,offersForDeals,type Deal} from './sales-data';
import {Pipeline} from './pipeline';
import {partnerContext} from '@/lib/partners/server';
import {acdLabels} from '@/lib/partners/types';
async function partnerRows(){
 const {profile,db}=await partnerContext();
 const dossiers=await collect(i=>db.from('partner_dossiers').select('id,company_name,acd_status,details,siret,created_at').eq('owner_id',profile.id).neq('acd_status','archivee').order('id').range(i,i+499));
 const quotes:Pick<import('@/lib/partners/types').Quote,'id'|'dossier_id'|'affaire_id'|'status'|'signed_at'|'partner_commission'|'quote_date'|'end_date'>[]=[];
 for(let i=0;i<dossiers.length;i+=100){
  const res=await collect(n=>db.from('partner_quotes').select('id,dossier_id,affaire_id,status,signed_at,partner_commission,quote_date,end_date').in('dossier_id',dossiers.slice(i,i+100).map(d=>d.id)).order('created_at').order('id').range(n,n+499));
  quotes.push(...res);
 }
 const byDossier=new Map(quotes.map(q=>[q.dossier_id,q]));
 const offers=await offersForDeals([...byDossier.values()].map(q=>q.affaire_id).filter(Boolean));
 const latest=new Map([...offers].reverse().map(file=>[file.affaire_id,file]));
 const rows:Deal[]=dossiers.map(d=>{
  const q=byDossier.get(d.id),pdf=q?latest.get(q.affaire_id)||null:null;
  const step=q?q.signed_at?4:q.status==='KO'?5:/contrat|RIB|accord/i.test(q.status)?3:2:d.acd_status==='annulee'?5:1;
  return {id:d.id,name:d.company_name,step,stage:pdf&&step===2?'Comparatif transmis':q?.status||acdLabels[d.acd_status],ref:d.siret,lead:null,
   next:pdf&&step===2?'Présenter le comparatif':['',d.acd_status==='signee'?'Demander la cotation':'Suivre l’ACD','Suivre la cotation','Finaliser le contrat','Contrat signé','Clôturé'][step],
   owner:step===1?'ADV Capella':'À vous',person:'',city:String(d.details?.company_city||''),energy:'',mwh:0,
   hour:'',signed:q?.signed_at||'',date:q?.quote_date||'',expiry:q?.end_date||'',url:'/partenaires/dossiers/'+d.id,phone:'',mail:'',identifier:d.siret,notes:'',supplier:'',pdf,created:d.created_at,request:'',acdId:undefined};
 });
 return {rows,commission:quotes.reduce((acc,v)=>acc+Number(v.partner_commission||0),0)};
}
export async function SalesPage({section,vue,group}:{section:string;vue?:string;group:number}){
 const partner=section==='partenaires';
 const {rows,commission}=partner?await partnerRows():{rows:await pipelineData(),commission:0};
 if(!partner&&vue==='resultats')return <Results rows={rows} today={paris()}/>;
 const cards=rows.map(({id,name,city,person,ref,owner,energy,step,date,stage,mwh,request,hour,next,url,expiry,pdf})=>({
  id,name,city,person,ref,owner,energy,step,date,stage,mwh,request,hour,next,url,expiry,
  pdf:pdf&&{id:pdf.id,file_name:pdf.file_name,created_at:pdf.created_at}
 }));
 return <Pipeline key={section+vue+group} today={paris()} partner={partner} commission={commission} rows={cards} comparisons={vue==='comparatifs'} portfolio={section==='mes-clients'||vue==='portefeuille'} group={[1,2,3].includes(group)?group:0}/>;
}
