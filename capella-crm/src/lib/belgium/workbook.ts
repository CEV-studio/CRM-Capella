import 'server-only';
import {agentKey,decision,filterSales,productionTotals,saleLines,scopedLines,sources,splitLines,type GroupMember,type Mode} from './monitoring';
import {clientDirectory,type ProductionContract} from './clients';
import {directory} from './directory';
import {agentQuality} from './agent-report';
import {cancellationStats} from './cancellations';

type Cell=string|number|Date|null|undefined;
export type Sheet={title:string;headers:string[];rows:Cell[][];total?:Cell[]};
export type DownloadSpec={
 view:Mode|'agents'|'dashboard'|'clients';
 filters:Record<string,string>;
 format:'csv'|'xlsx';
 table:'sales'|'centres'|'agents';
 contacts:boolean;
};
const decisions={confirmed:'Confirmée',cancelled:'Annulée',open:'En attente',terminated:'Résiliée',rejected:'Rejetée',outside:'Hors MEGA'};
const date=(v?:string|null)=>v&&/^\d{4}-\d{2}-\d{2}/.test(v)?new Date(v.slice(0,10)+'T00:00:00Z'):null;
const idText=(value:unknown)=>String(value??'');

export async function makeSheets(contracts:ProductionContract[],spec:DownloadSpec){
 const {view,filters:f,contacts,format,table}=spec;
 const registry=await directory();
 if(!registry)throw new Error('Registre indisponible');
 const all=view==='dashboard'?contracts.filter(c=>['Elec','Gaz'].includes(c.energy)):contracts;
 const isClients=view==='clients';
 const site=(isClients?f.centre:f.site)||'';
 const agent=isClients?'':f.agent||'';
 const mode=view==='encodages'||view==='rapprochements'?view:'production';
 const byKey=new Map(all.map(c=>[c.key,c]));
 const lines=isClients?
  saleLines(clientDirectory(all,f).flatMap(client=>client.contracts),registry.roster):
  filterSales(scopedLines(saleLines(all,registry.roster),mode,f.period||'',site,agent),mode,{query:f.query||'',bucket:f.bucket||'',status:f.status||''});
 const result:Sheet[]=[];
 if(format==='xlsx'||table==='sales'){
  const headers=['Client',...(contacts?['Téléphone','E-mail']:[]),'Centre','Agent','Code agent','Référence agent MEGA',
   'Énergie','Produit','Fournisseur','ID MEGA','Référence contrat','EAN','Saisie Atlas','Inscription','Statut Atlas',
   'Décision','Rapprochement','Statut MEGA','Dernier reporting','Effet observé','Mois de production'];
  result.push({title:'Ventes',headers,rows:lines.map(r=>{
   const c=byKey.get(r.key)!;
   const local=c.key.startsWith('SAISIE:');
   return [r.client,...(contacts?[idText(c.phone),c.email]:[]),r.centre,r.label,r.agent,r.ref,
    c.energy==='Elec'?'Électricité':c.energy,c.product_family||c.product||r.product,c.supplier,
    idText(c.mega_id),idText(c.reference),idText(c.ean),date(r.encoded),date(r.day),r.status,decisions[decision(r)],
    sources[r.source],local?null:c.status,local?null:date(c.report_date),date(c.effect_date),c.period?.slice(0,7)];
  })});
  if(format==='csv')return result;
 }

 const detailFilter=isClients||!!(f.bucket||f.status||f.query||agent);
 const visible:GroupMember[]=detailFilter?[]:registry.roster
  .filter(a=>(!site||a.centre===site)&&(view==='agents'||a.is_active&&!a.archived_at))
  .map(a=>({agent:a.agent_ref,label:a.display_name,centre:a.centre,agentState:a.is_active?'active':'inactive'}));
 const centres:GroupMember[]=detailFilter?[]:registry.branches.filter(b=>!b.archived&&(!site||b.name===site))
  .map(b=>({label:b.name,centre:b.name,agent:'',agentState:'hidden'}));
 const summary=productionTotals(lines);
 const headers=['Lignes','Encodées','Énergie MEGA','En attente','Confirmées','Annulées','Rejetées','Résiliées','Hors MEGA',
  'Part confirmée MEGA','Effectives','Sans retour','À vérifier','Rapprochées','MEGA sans saisie','Salle d’attente','À signer','Incomplètes'];
 const values=(s:typeof summary)=>{
  const o=s.outcomes;
  return [s.total,s.encoded,s.mega,o.open,o.confirmed,o.cancelled,o.rejected,o.terminated,o.outside,
   s.mega?o.confirmed/s.mega:null,s.active,s.n('pending'),s.n('verify'),s.n('matched'),s.n('report'),s.waiting,s.toSign,s.incomplete];
 };
 if(format==='xlsx'||table==='centres')result.push({
  title:'Centres',headers:['Centre',...headers],
  rows:splitLines(lines,false,centres).map(g=>[g.key,...values(g)]),
  total:['Total général',...values(summary)]
 });
 if(format==='xlsx'||table==='agents'){
  const quality=view==='agents'?await agentQuality(all,lines.map(l=>byKey.get(l.key)!)):null;
  const details=new Map<string,ProductionContract[]>();
  if(quality)for(const line of lines){
   const key=agentKey(line.centre,line.agent);
   const bucket=details.get(key)||[];
   bucket.push(byKey.get(line.key)!);
   details.set(key,bucket);
  }
  result.push({
   title:'Agents',
   headers:['Centre','Agent','Code agent',...headers,...(quality?['Annulations client','Terminé / clawback','Ventes contrôlées','Score qualité']:[])],
   rows:splitLines(lines,true,visible).map(g=>{
    const row:Cell[]=[g.first.centre,g.first.label,g.first.agent,...values(g)];
    if(quality){
     const score=quality(g.key),stats=cancellationStats(details.get(g.key)||[]);
     row.push(stats.cancelled.length,stats.terminated.length,score.count,score.mean===null?null:score.mean/100);
    }
    return row;
   }),total:['Total général','','',...values(summary)]
  });
 }
 return result;
}

const percentage=(header:string)=>header==='Part confirmée MEGA'||header==='Score qualité';
function csvText(v:Cell,header:string){
 if(v instanceof Date)return v.toISOString().slice(0,10);
 if(typeof v==='number')return percentage(header)?(v*100).toFixed(2).replace('.',',')+' %':String(v);
 const raw=String(v??'');
 // CSV quotes alone do not prevent spreadsheet formula evaluation.
 const value=/^[\s\u0000-\u001f]*[=+@-]/.test(raw)?"'"+raw:raw;
 return '"'+value.replace(/"/g,'""')+'"';
}
export function csv(sheet:Sheet){
 // CSV is a data interchange file. Keep the aggregate out of its data rows.
 return '\uFEFF'+[sheet.headers,...sheet.rows].map(row=>row.map((v,i)=>csvText(v,sheet.headers[i])).join(';')).join('\r\n')+'\r\n';
}

export async function excel(sheets:Sheet[]){
 const {default:ExcelJS}=await import('exceljs');
 const book=new ExcelJS.Workbook();
 book.creator='Capella Energy · Atlas';
 for(const [index,sheet] of sheets.entries()){
  const ws=book.addWorksheet(sheet.title,{views:[{state:'frozen',ySplit:1,xSplit:1}],
   properties:{tabColor:{argb:['FF245BDC','FF088062','FF6344B4'][index]}}});
  ws.columns=sheet.headers.map((name,i)=>({
   header:name,width:Math.max(name.length+4,name==='E-mail'?35:i===0||['Agent','Produit','Statut MEGA','Rapprochement','Référence contrat'].includes(name)?27:name==='EAN'?24:17),
   style:{numFmt:percentage(name)?'0.00%':/^(ID MEGA|EAN|Téléphone|Code agent|Référence)/.test(name)?'@':'General'}
  }));
  ws.autoFilter={from:{row:1,column:1},to:{row:1+sheet.rows.length,column:sheet.headers.length}};
  const head=ws.getRow(1);head.height=29;
  head.eachCell(cell=>{
   cell.font={name:'Calibri',bold:true,color:{argb:'FFFFFFFF'}};
   cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF19345D'}};
   cell.alignment={vertical:'middle',indent:1};
  });
  for(const cells of sheet.rows){
   const row=ws.addRow(cells);row.height=19;
   row.eachCell(cell=>{
    if(cell.value instanceof Date)cell.numFmt='dd/mm/yyyy';
    if(row.number%2===0)cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF0F5FD'}};
   });
  }
  if(sheet.total){
   const total=ws.addRow(sheet.total);total.height=23;
   total.eachCell(cell=>{
    cell.font={bold:true,color:{argb:'FF173861'}};
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFDCEBFF'}};
   });
  }
 }
 return new Uint8Array(await book.xlsx.writeBuffer());
}
