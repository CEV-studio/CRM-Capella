'use client';
import {useActionState} from 'react';
import {Download} from 'lucide-react';
import {setPayment} from '@/app/(app)/commissions/actions';

export function PaymentEditor({id,previous}:{id:string;previous:string}){
 const [msg,action,pending]=useActionState(setPayment,'');
 return <form className="row" action={action}>
  <input type="hidden" name="id" value={id}/><input type="hidden" name="previous" value={previous}/>
  <select name="status" defaultValue={previous} aria-label="Statut du paiement">{['En attente','À payer','Payé'].map(s=><option key={s}>{s}</option>)}</select>
  <button className="secondary" disabled={pending}>Enregistrer</button><span role="status">{msg}</span>
 </form>
}

export function LedgerExport({rows}:{rows:string[][]}){
 function download(){
  const cell=(s:string)=>'"'+s.replace(/^[\s]*[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const lines=[['Référence','Entreprise','Étape','Date signature','Commercial','Commission brute (€)','Apporteur'],...rows];
  const content='\uFEFF'+lines.map(line=>line.map(cell).join(';')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));a.download='commissions-france.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
 }
 return <button className="secondary" onClick={download} disabled={!rows.length}><Download size={16}/>Exporter la sélection</button>
}
