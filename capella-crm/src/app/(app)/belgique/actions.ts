'use server';
import { requireAccounting } from '@/lib/auth';
import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
export async function createInvoice(form:FormData){await requireAccounting();const db=await createClient();const period=String(form.get('period')??'')+'-01';const {error}=await db.rpc('be_create_invoice',{p_centre:String(form.get('centre')),p_period:period,p_reference:String(form.get('reference'))});if(error)return {error:error.message};revalidatePath('/belgique');revalidatePath('/comptabilite/belgique');return {success:'Appel à facturation établi. Les lignes et le montant sont figés.'};}
export async function updateInvoice(form:FormData){await requireAccounting();const db=await createClient();const state=String(form.get('state'));if(!['Établie','Émise','Payée'].includes(state))return {error:'État invalide'};const issued=String(form.get('issued_at')??'')||null,paid=String(form.get('paid_at')??'')||null;const today=new Date().toISOString().slice(0,10);if((state==='Établie'&&(issued||paid))||(state==='Émise'&&paid))return {error:'Retirer les dates incompatibles avec cet état.'};if((issued&&issued>today)||(paid&&paid>today)||(paid&&issued&&paid<issued))return {error:'Dates incohérentes'};const {data,error}=await db.from('be_invoices').update({state,issued_at:issued,paid_at:paid}).eq('id',String(form.get('id'))).select('id');if(error||!data?.length)return {error:error?.message??'Pièce introuvable'};revalidatePath('/belgique');revalidatePath('/comptabilite/belgique');return {success:'État mis à jour à partir de ta confirmation.'};}

export async function saveCycle(form:FormData){
 await requireAccounting();const db=await createClient();
 const {contractCycle}=await import('@/lib/belgium/finance');
 const key=String(form.get('contract_key')??'');
 const {data:contractRow,error:contractError}=await db.from('be_contracts').select('data').eq('key',key).maybeSingle();
 if(contractError)return {error:contractError.message};
 const contract=contractRow?.data as import('@/lib/belgium/domain').Contract|undefined;
 if(!contract)return {error:'Contrat introuvable'};
 const today=new Date().toISOString().slice(0,10);
 const date=(name:string)=>String(form.get(name)??'')||null;
 const amount=(name:string)=>{const value=Number(String(form.get(name)??'0').replace(',','.'));if(!Number.isFinite(value)||value<0)throw new Error('Montant invalide');return Math.round(value*100);};
 try{
 const row={contract_key:key,effect_date:date('effect_date'),termination_date:date('termination_date'),completed_at:date('completed_at'),bonus_invoiced_at:date('bonus_invoiced_at'),bonus_paid_at:date('bonus_paid_at'),centre_recovered_cents:amount('centre_recovered'),mega_recovered_cents:amount('mega_recovered'),notes:String(form.get('notes')??''),updated_at:new Date().toISOString()};
 for(const d of [row.effect_date,row.termination_date,row.completed_at,row.bonus_invoiced_at,row.bonus_paid_at])if(d&&(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d>today))return {error:'Dates confirmées invalides ou futures'};
 if(row.termination_date&&row.effect_date&&row.termination_date<row.effect_date)return {error:'La résiliation précède la prise d’effet'};
 const {data:firstStatement,error:statementError}=await db.from('be_statement_lines').select('data').eq('contract_key',key).gt('gross_cents',0).order('period').order('id').limit(1).maybeSingle();
 if(statementError)return {error:statementError.message};
 const statements=firstStatement?[firstStatement.data as import('@/lib/belgium/domain').Statement]:[];
 const cycle=contractCycle(contract,statements,row,today);
 const {data:deductions,error:deductionError}=await db.from('be_deductions').select('side,amount_cents').eq('contract_key',key);
 if(deductionError)return {error:deductionError.message};
 for(const side of ['centre','mega']){const recorded=(deductions||[]).filter(d=>d.side===side).reduce((n,d)=>n+d.amount_cents,0);if((side==='centre'?row.centre_recovered_cents:row.mega_recovered_cents)<recorded)return {error:'Le montant récupéré ne peut pas être inférieur aux déductions confirmées.'};}
 // Conserver la preuve d’acquisition lors de la facturation : une résiliation ultérieure ne doit pas effacer le bonus déjà acquis.
 if((row.bonus_invoiced_at||row.bonus_paid_at)&&!row.completed_at&&['due','invoiced','paid'].includes(cycle.bonusState))row.completed_at=cycle.end;
 if((row.bonus_invoiced_at||row.bonus_paid_at)&&cycle.bonusState==='none'||(row.bonus_invoiced_at||row.bonus_paid_at)&&cycle.bonusState==='potential')return {error:'Le cycle de trois mois doit être confirmé avant de facturer le bonus'};
 if(row.centre_recovered_cents>(cycle.centreDue??0)||row.mega_recovered_cents>(cycle.megaDue??0))return {error:'La récupération dépasse la reprise calculée ou les dates de reprise ne sont pas confirmées'};
 const {error}=await db.from('be_cycle_tracking').upsert(row);if(error)return {error:error.message};
 revalidatePath('/belgique');revalidatePath('/comptabilite/belgique');return {success:'Dates confirmées et suivi financier enregistrés.'};
 }catch(e){return {error:e instanceof Error?e.message:'Enregistrement impossible'};}
}
export async function saveSupplierBilling(form:FormData){
 await requireAccounting();const db=await createClient();
 const period=String(form.get('period')??'')+'-01',invoiced=form.get('invoiced')==='on';
 const received=Number(String(form.get('received')??'0').replace(',','.'));
 if(!/^\d{4}-\d{2}-01$/.test(period)||!Number.isFinite(received)||received<0)return {error:'Période ou montant invalide'};
 const lines:Array<{gross_cents:number}>=[];
 for(let offset=0;;offset+=1000){const result=await db.from('be_statement_lines').select('gross_cents').eq('supplier','MEGA').eq('period',period).order('id').range(offset,offset+999);if(result.error)return {error:result.error.message};lines.push(...result.data);if(result.data.length<1000)break;}
 const total=(lines??[]).reduce((sum,l)=>sum+l.gross_cents,0);
 if((invoiced||received>0)&&!lines?.length)return {error:'Importer l’appel officiel avant de confirmer une facture'};
 if(Math.round(received*100)>total)return {error:'Le montant reçu dépasse le montant de l’appel officiel. Traiter les régularisations séparément.'};
 const date=(name:string)=>String(form.get(name)??'')||null;
 const row={supplier:'MEGA',period,call_received_at:date('call_received_at'),invoiced,invoiced_at:date('invoiced_at'),invoice_reference:String(form.get('invoice_reference')??'')||null,received_cents:Math.round(received*100),received_at:date('received_at'),notes:String(form.get('notes')??''),updated_at:new Date().toISOString()};
 const today=new Date().toISOString().slice(0,10);
 if([row.call_received_at,row.invoiced_at,row.received_at].some(d=>d&&(!/^\d{4}-\d{2}-\d{2}$/.test(d)||d>today)))return {error:'Dates invalides ou futures'};
 if(!invoiced&&(row.invoiced_at||row.received_at||row.received_cents>0))return {error:'Confirmer la facturation avant de saisir un encaissement'};
 const {error}=await db.from('be_supplier_billing').upsert(row);if(error)return {error:error.message};
 revalidatePath('/belgique');revalidatePath('/comptabilite/belgique');return {success:'Suivi de la facture MEGA enregistré. Aucune facture n’a été envoyée.'};
}

export async function recordDeduction(form:FormData){
 await requireAccounting();const db=await createClient();
 const amount=Number(String(form.get('amount')||'').replace(',','.'));
 if(!Number.isFinite(amount)||amount<=0)return {error:'Montant positif requis'};
 const {error}=await db.rpc('be_record_deduction',{p_key:String(form.get('contract_key')),p_side:String(form.get('side')),p_reference:String(form.get('document_reference')||''),p_date:String(form.get('applied_at')||''),p_amount:Math.round(amount*100)});
 if(error)return {error:error.message};
 revalidatePath('/comptabilite/belgique');return {success:'Déduction confirmée et rapprochée.'};
}
