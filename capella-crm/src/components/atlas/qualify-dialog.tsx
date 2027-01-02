import {useState,type FormEvent} from 'react';
import {ArrowRight} from 'lucide-react';
import {Modal} from './ui';
import {qualify} from './qualify';

export type Qualification={
 id:string; updated:string; company:string; mode:string; nextId?:string; index:number;
};
export type SavedNote={updated:string; preview:string};

async function saveNote(fields:Record<string,FormDataEntryValue>):Promise<SavedNote|string>{
 const response=await fetch('/api/prospects/note-rapide',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields),redirect:'error'
 });
 const result=await response.json();
 if(!response.ok||!result?.updated||typeof result.preview!=='string'){
  return result?.error||'Enregistrement impossible. Vérifiez la fiche.';
 }
 return result;
}

function after(today:string,days:number){
 const date=new Date(today+'T12:00:00Z');
 date.setUTCDate(date.getUTCDate()+days);
 return date.toISOString().slice(0,10);
}

export function QualifyDialog({action,today,close,saved}:{
 action:Qualification; today:string; close:()=>void; saved:(advance:boolean,note?:SavedNote)=>void
}){
 const {mode,id,updated,company,nextId}=action;
 const [date,setDate]=useState(today);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState('');
 const submit=async(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  if(pending)return;
  const advance=(e.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='advance';
  const form=new FormData(e.currentTarget);
  setError('');
  setPending(true);
  try{
   const fields=Object.fromEntries(form);
   const result=await (mode==='Note'?saveNote(fields):qualify(fields));
   if(typeof result==='object')saved(advance,result);
   else if(result)setError(result);
   else saved(advance);
  }catch{setError('Enregistrement impossible. Réessayez.')}
  finally{setPending(false)}
 };
 return <Modal title={mode} close={()=>{if(!pending)close()}}>
  <form className="formStack" onSubmit={submit} aria-busy={pending}>
   <strong style={{overflowWrap:'anywhere'}}>{company}</strong>
   <input type="hidden" name="id" value={id}/>
   <input type="hidden" name="updated" value={updated}/>
   <input type="hidden" name="mode" value={mode}/>
   {mode==='KO'||mode==='Note'
    ?<label>{mode==='KO'?'Motif obligatoire':'Ajouter une note'}<textarea name="reason" readOnly={pending} required/></label>
    :<>
     <label>Prochaine action<input name="next" defaultValue={mode==='Demande de facture'?'Relancer pour la facture':'Rappeler le contact'} readOnly={pending} required/></label>
     <label>Le<input name="date" type="date" value={date} onChange={e=>setDate(e.target.value)} readOnly={pending} required/></label>
     <div className="flowTabs">
      {([['Aujourd’hui',0],['Demain',1],['Dans 7 jours',7]] as const).map(([label,days])=>{
       const value=after(today,days);
       return <button key={days} type="button" disabled={pending} className={date===value?'selected':''}
        aria-pressed={date===value} onClick={()=>setDate(value)}>{label}</button>;
      })}
     </div>
    </>}
   {error&&<p role="alert">{error}</p>}
   <div className="ctas row">
    <button className="primary" type="submit" disabled={pending}>{pending?'Enregistrement…':'Enregistrer'}</button>
    {nextId&&<button className="secondary" type="submit" value="advance" disabled={pending}>
     Enregistrer et suivant <ArrowRight size={15}/>
    </button>}
   </div>
  </form>
 </Modal>;
}
