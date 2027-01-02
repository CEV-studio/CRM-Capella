import {requireProfile} from '@/lib/auth';
import {canAccessPath} from '@/lib/permissions';
import {ovhOrigin} from '@/lib/ovh-origin';
import {clientDirectory} from '@/lib/belgium/clients';
import {loadBelgiumProduction} from '@/lib/belgium/server';
import {makeSheets,csv,excel,type DownloadSpec} from '@/lib/belgium/workbook';

export const dynamic='force-dynamic';
export const runtime='nodejs';
const path='/api/belgique/clients/export';
const privacy={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const fail=(status:number,error:string)=>Response.json({error},{status,headers:privacy});
const forbidden=()=>fail(403,'Export réservé à l’administration. Vérifiez votre session.');
const allowed=new Set(['production','encodages','rapprochements','clients','agents','dashboard']);
async function permitted(req:Request){
 const p=await requireProfile();
 return !p.archived_at&&!p.must_change_password&&canAccessPath(p,path,req.method)&&
  (req.method==='GET'||(!!ovhOrigin(req)&&req.headers.get('x-atlas-account')===p.id));
}
async function download(spec:DownloadSpec){
 const {contracts}=await loadBelgiumProduction();
 try{
  const sheets=await makeSheets(contracts,spec);
  if(!sheets[0]?.rows.length)return fail(422,'Aucune ligne à exporter pour cette sélection.');
  const xlsx=spec.format==='xlsx';
  const file='atlas-belgique-'+spec.view+(xlsx?'':'-'+sheets[0].title.toLowerCase())+'-'+new Date().toISOString().slice(0,10)+'.'+spec.format;
  return new Response(xlsx?await excel(sheets):csv(sheets[0]),{headers:{
   ...privacy,'Content-Disposition':'attachment; filename="'+file+'"',
   'Content-Type':xlsx?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':'text/csv; charset=utf-8'
  }});
 }catch{return fail(500,'Impossible de préparer le fichier. Réessayez dans quelques instants.')}
}

// Keep bookmarked links to the old directory CSV behind the same permission.
export async function GET(req:Request){
 if(!await permitted(req))return forbidden();
 const {contracts}=await loadBelgiumProduction();
 const clients=clientDirectory(contracts,Object.fromEntries(new URL(req.url).searchParams));
 const headers=['Client','Téléphone','Email','ID MEGA','Centre','Agent','Code agent','Fournisseur','Énergie','Produit','Référence contrat','EAN','Statut','Statut MEGA','Inscription','Effet observé','Mois de production','Dernier reporting'];
 const rows=clients.flatMap(client=>client.contracts.map(c=>[
  client.name,client.phone,c.email,c.mega_id,c.centre,c.agent,c.agent_reference,c.supplier,c.energy,
  c.product_family||c.product,c.reference,c.ean,c.status_class,c.status,c.registered_date,c.effect_date,c.period?.slice(0,7),c.report_date
 ]));
 return new Response(csv({title:'Clients',headers,rows}),{headers:{
  ...privacy,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="base-clients-belgique.csv"'
 }});
}
export async function POST(req:Request){
 if(!await permitted(req))return forbidden();
 const body=await req.json().catch(()=>null);
 if(!body||!allowed.has(body.view)||!['xlsx','csv'].includes(body.format)||!['sales','centres','agents'].includes(body.table)||
    typeof body.contacts!=='boolean'||!body.filters||typeof body.filters!=='object'||Array.isArray(body.filters)||
    Object.values(body.filters).some(value=>typeof value!=='string'))return fail(400,'Options d’export invalides.');
 return download(body);
}
