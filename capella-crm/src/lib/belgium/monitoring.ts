import type {ProductionContract} from './clients';

export type Mode='production'|'encodages'|'rapprochements';
export type RosterEntry={centre:string;agent_ref:string;display_name:string;is_active:boolean;archived_at:string|null};
export type Person={centre:string;agent:string;label:string};
export type SalesLine={
 id:string;client:string;key:string;centre:string;agent:string;ref:string;label:string;
 day:string;encoded:string;status:string;product:string;source:Source;agentState:'active'|'absent'|'inactive'|'hidden';
};
export type Branch={name:string;agents:number;logins:number;archived:boolean};
export const sources={
 matched:'Rapprochée',report:'MEGA sans saisie',pending:'En attente MEGA',
 verify:'À vérifier',outside:'Hors MEGA'
};
export type Source=keyof typeof sources;
export const statuses=['Effectif','Salle d’attente','En attente','En cours','Incomplet','Résilié','Annulé','Rejeté'];
export const statusLabel=(s:string)=>s==='En attente'?'À signer':s;
export const reference=(s:string)=>s.trim().toLowerCase();
export const agentKey=(centre:string,ref:string)=>JSON.stringify([centre,reference(ref)]);
const brussels=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit'});

export function saleLines(contracts:ProductionContract[],roster:RosterEntry[]|null):SalesLine[]{
 const agents=new Map(roster?.map(a=>[agentKey(a.centre,a.agent_ref),a] as const));
 return contracts.map(c=>{
  const agent=c.agent||'';
  const person=agents.get(agentKey(c.centre,agent));
  const energy=c.supplier==='MEGA'&&['Elec','Gaz'].includes(c.energy);
  const local=c.key.startsWith('SAISIE:');
  const source:Source=!energy?'outside':local?c.reconciliation==='À vérifier'?'verify':'pending':c.entry_id?'matched':'report';
  return {key:c.key,id:c.client_id||c.mega_id||c.key,client:c.client||'Client sans nom',centre:c.centre,
   agent,ref:c.agent_reference||agent,label:person?.display_name||agent||'Sans référence',
   agentState:!roster?'hidden':!person?'absent':person.archived_at||!person.is_active?'inactive':'active',
   day:c.registered_date?.slice(0,10)||'',encoded:c.encoded_at?brussels.format(new Date(c.encoded_at)):'',
   status:local?'Salle d’attente':c.status_class,product:c.energy==='Elec'?'Électricité':c.energy==='Gaz'?'Gaz':c.product_family||c.product||c.energy,source};
 });
}

// A matching supplier row only proves receipt. Only its current status
// decides whether the sale is effective, cancelled, rejected or terminated.
export const decisions={
 open:'En attente',confirmed:'Confirmées',cancelled:'Annulées',rejected:'Rejetées',terminated:'Résiliées',outside:'Hors MEGA'
};
export type Decision=keyof typeof decisions;
export function decision(r:SalesLine):Decision{
 if(r.source==='outside')return 'outside';
 if(r.source==='pending'||r.source==='verify')return 'open';
 switch(r.status){
  case 'Effectif':return 'confirmed';
  case 'Annulé':return 'cancelled';
  case 'Rejeté':return 'rejected';
  case 'Résilié':return 'terminated';
  default:return 'open';
 }
}

export function productionTotals(lines:SalesLine[]){
 const counts=new Map<string,number>();
 const clients=new Set<string>();
 const outcomes:Record<Decision,number>={open:0,confirmed:0,cancelled:0,rejected:0,terminated:0,outside:0};
 let encoded=0,unknown=0;
 for(const r of lines){
  clients.add(r.id);outcomes[decision(r)]++;
  if(r.encoded)encoded++;
  if(r.agentState==='absent')unknown++;
  for(const key of [r.status,r.source])counts.set(key,(counts.get(key)||0)+1);
 }
 const n=(s:string)=>counts.get(s)||0;
 return {n,outcomes,mega:lines.length-outcomes.outside,total:lines.length,clients:clients.size,encoded,unknown,active:n('Effectif'),toSign:n('En attente'),incomplete:n('Incomplet'),waiting:n('Salle d’attente')};
}

export function scopedLines(lines:SalesLine[],mode:Mode,period:string,centre:string,agent:string){
 const key=mode==='encodages'?'encoded':'day';
 return lines.filter(r=>(mode!=='encodages'||r.encoded)&&(mode!=='rapprochements'||r.source!=='outside')&&
  (!period||r[key].startsWith(period))&&(!centre||r.centre===centre)&&(!agent||agentKey(r.centre,r.agent)===agent))
  .sort((a,b)=>b[key].localeCompare(a[key])||a.key.localeCompare(b.key));
}
export type GroupMember=Person & {agentState:SalesLine['agentState']};
export function splitLines(lines:SalesLine[],byAgent:boolean,members:GroupMember[]=[]){
 const groups=new Map<string,{first:GroupMember;rows:SalesLine[]}>();
 const keyOf=(r:Person)=>byAgent?agentKey(r.centre,r.agent):r.centre;
 for(const r of lines){
  const k=keyOf(r);
  const group=groups.get(k);
  if(group)group.rows.push(r);else groups.set(k,{first:r,rows:[r]});
 }
 // Include active accounts with no activity in the requested period.
 for(const m of members){
  const k=keyOf(m);
  if(!groups.has(k))groups.set(k,{first:m,rows:[]});
 }
 return [...groups].map(([key,{first,rows}])=>({key,first,...productionTotals(rows)}))
  .sort((a,b)=>b.total-a.total||a.key.localeCompare(b.key,'fr'));
}

export type ListFilter={bucket:string;status:string;query:string};
const normalizeSearch=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();

// Use the same predicates for a page on screen and the entire export.
export function filterSales(scope:SalesLine[],mode:Mode,{bucket,status,query}:ListFilter){
 const words=normalizeSearch(query).split(/\s+/).filter(Boolean);
 return scope.filter(r=>{
  if(status&&status!==r.status)return false;
  const accepted=!bucket||bucket===r.status||bucket===r.source||
   mode==='encodages'&&(bucket===decision(r)||bucket==='processing'&&r.source==='matched'&&decision(r)==='open')||
   bucket==='local'&&(r.source==='pending'||r.source==='verify')||
   bucket==='absent'&&r.agentState==='absent'||bucket==='inactive'&&r.agentState==='inactive';
  if(!accepted||!words.length)return accepted;
  const text=normalizeSearch([r.client,r.ref,r.agent,r.label,r.centre,r.product,r.id].join(' '));
  return words.every(w=>text.includes(w));
 });
}
