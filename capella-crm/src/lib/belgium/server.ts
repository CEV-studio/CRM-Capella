import { hasAnyPermission } from '@/lib/permissions';
import 'server-only';
import { requireAdmin, requireAccounting } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import type { Contract,Statement,Invoice,ImportRun,CycleTracking,SupplierBilling,Deduction } from './domain';
type AccountingView = 'dashboard' | 'ledger' | 'contracts' | 'imports' | 'cycles' | 'billing';
type BelgiumRead = AccountingView | 'import-preview' | 'export';
type BelgiumTable = 'be_contracts' | 'be_statement_lines' | 'be_invoices' | 'be_imports' | 'be_cycle_tracking' | 'be_supplier_billing' | 'be_deductions';

export async function loadBelgium(view:BelgiumRead, options:{contract?:string}={}){
 await requireAccounting();
 const db=await createClient();
 // Explicit paging avoids PostgREST's default 1,000-row truncation. Break ties
 // with the primary key so equal timestamps cannot move rows between pages.
 async function all<T>(enabled:boolean,table:BelgiumTable,columns:string,order:string,tie?:string,contract?:string){
  const out:T[]=[];
  if(!enabled)return out;
  for(let offset=0;;offset+=1000){
   let query=contract&&table==='be_cycle_tracking'
    ? db.from(table).select(columns).eq('contract_key',contract).order(order)
    : db.from(table).select(columns).order(order);
   if(tie)query=query.order(tie);
   const {data,error}=await query.range(offset,offset+999);
   if(error)throw new Error(`Belgique : ${error.message}`);
   const rows=data as unknown as T[];
   out.push(...rows);
   if(rows.length<1000)break;
  }
  return out;
 }
 const hasCycleOverview=view==='dashboard'||view==='ledger'||view==='cycles'||view==='billing';
 const contractKey=view==='contracts'&&typeof options.contract==='string'?options.contract:undefined;
 const [raw,lines,invoices,imports,tracking,billing,deductions]=await Promise.all([
  all<{data:Contract}>(view!=='imports','be_contracts','data','key'),
  all<{data:Statement}>(view!=='imports'&&view!=='import-preview','be_statement_lines','data','id'),
  all<Invoice>(view==='ledger'||view==='billing','be_invoices','*','created_at','id'),
  all<ImportRun>(view==='imports'||view==='import-preview','be_imports','*','created_at','id'),
  all<CycleTracking>(hasCycleOverview||!!contractKey,'be_cycle_tracking','*','contract_key',undefined,contractKey),
  all<SupplierBilling>(hasCycleOverview,'be_supplier_billing','*','period','supplier'),
  all<Deduction>(view==='ledger','be_deductions','*','created_at','id'),
 ]);
 return {contracts:raw.map(r=>r.data),statements:lines.map(r=>r.data),invoices,imports:imports.reverse(),tracking,billing,deductions};
}

/** Load only the MEGA energy rows needed by the cross-activity admin dashboard. */
export async function loadBelgiumDashboardMetrics() {
 await requireAdmin();
 const db=await createClient();
 async function all<T>(table:'be_contracts'|'be_statement_lines',columns:'data'|'supplier,period,contract_key,gross_cents,centre_cents',order:'key'|'id'){
  const out:T[]=[];
  for(let offset=0;;offset+=1000){
   const {data,error}=await db.from(table).select(columns).order(order).range(offset,offset+999);
   if(error)throw new Error(`Belgique : ${error.message}`);
   out.push(...data as T[]);
   if(data.length<1000)break;
  }
  return out;
 }
 type ContractRow={data:Contract};
 type StatementRow={supplier:string;period:string;contract_key:string;gross_cents:number;centre_cents:number};
 const [contractRows,statementRows]=await Promise.all([
  all<ContractRow>('be_contracts','data','key'),
  all<StatementRow>('be_statement_lines','supplier,period,contract_key,gross_cents,centre_cents','id'),
 ]);
 return {
  contracts:contractRows.map(row=>row.data),
  statements:statementRows.map(row=>({key:row.contract_key,supplier:row.supplier,period:row.period,gross_cents:row.gross_cents,centre_cents:row.centre_cents,status:''} satisfies Statement)),
 };
}

/** Whitelisted production RPC: never loads financial JSON, invoices or statements. */
export async function loadBelgiumProduction(options:{historyClient?:string}={}){
 const {requireProfile}=await import('@/lib/auth');
 const {redirect}=await import('next/navigation');
 const profile=await requireProfile();
 if(!hasAnyPermission(profile,['administration','qualite','belgique_lecture','belgique_centre','belgique_encodage']))redirect('/?motif=acces-refuse');
 const db=await createClient();const {data,error}=await db.rpc('be_production_read_scoped',{p_include_history:false,p_history_client:options.historyClient||null});
 if(error)throw new Error(error.message);
 const result=data as unknown as {contracts:(Contract&{period_confirmed:boolean;phone?:string;postal_code?:string;product?:string;agent_reference?:string;client_id?:string})[];tracking:CycleTracking[];last_report:string|null;encoding:{centre:string;agent_ref:string}|null;history:import('./clients').ProductionHistory[]};
 return {profile,...result,contracts:result.contracts.map(c=>({...c,...(c.status_class==='Signé'?{status:'Salle d’attente',status_class:'Salle d’attente'}:{}),gross_cents:0,centre_cents:0,payment:''}))};
}
