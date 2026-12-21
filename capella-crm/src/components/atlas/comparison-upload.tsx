'use client';
import {useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import {FileUp,Download} from 'lucide-react';
import {createClient} from '@/lib/supabase/client';
import {BUCKET_PIECES,TAILLE_MAX} from '@/lib/supabase/storage';
import {publishComparison} from '@/app/(app)/adv/publish-comparison';

export function ComparisonUpload({deal,company,owner,pdf,onShared}:{
 deal:string;company:string;owner:string;pdf?:{id:string;file_name:string}|null;onShared?:(name:string)=>void
}){
 const ref=useRef<HTMLInputElement>(null),router=useRouter();
 const [chosen,setChosen]=useState<File|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const pending=useRef<string|null>(null);
 const [completed,setCompleted]=useState(false);
 async function send(){
  if(!chosen||busy)return;
  setBusy(true);setError('');
  try{
   if(!pending.current){
    const token=crypto.randomUUID();
    const {error:failure}=await createClient().storage.from(BUCKET_PIECES)
      .upload('affaires/'+deal+'/'+token+'-comparatif.pdf',chosen,{contentType:'application/pdf',upsert:false});
    if(failure)throw new Error('Dépôt impossible. Vérifiez la connexion et réessayez.');
    pending.current=token;
   }
   const result=await publishComparison(deal,pending.current,chosen.name);
   if(result.error){setError(result.error);return;}
   pending.current=null;setChosen(null);setCompleted(true);onShared?.(company);router.refresh();
  }catch{setError(pending.current?'Transmission non confirmée. Vérifiez les documents avant de réessayer.':'Dépôt impossible. Réessayez.')}
  finally{setBusy(false)}
 }
 return <div className="comparisonUpload flex flex-wrap items-center gap-2">
  {pdf&&<a href={'/pieces/'+pdf.id} className="textLink inline-flex gap-1 text-sm underline" target="_blank" rel="noopener"><Download size={15}/>Ouvrir le PDF</a>}
  <input hidden ref={ref} type="file" accept=".pdf,application/pdf" aria-label={'Comparatif de '+company} onChange={async e=>{
   const file=e.target.files?.[0];e.target.value='';if(!file)return;
   setError('');setChosen(null);setCompleted(false);pending.current=null;
   if(!file.name.toLowerCase().endsWith('.pdf')||file.size>TAILLE_MAX||!file.size||
    await file.slice(0,5).text()!=='%PDF-'||!(await file.slice(-1024).text()).includes('%%EOF')){
    setError('Choisissez un PDF complet de 10 Mo maximum.');return;
   }
   setChosen(file);
  }}/>
  {!chosen?<button type="button" className={(pdf?'secondary':'primary')+' inline-flex items-center gap-2 rounded-xl bg-navy-800 px-3 py-2 text-sm font-semibold text-white'} onClick={()=>ref.current?.click()}><FileUp size={16}/>{pdf?'Nouvelle version':'Déposer le comparatif PDF'}</button>:
   <><span className="w-full break-all text-sm font-semibold">{chosen.name}</span>
   <button type="button" className="primary rounded-xl bg-navy-800 px-3 py-2 text-sm text-white" disabled={busy} onClick={send}>{busy?'Transmission…':'Transmettre le PDF'}</button>
   <button type="button" className="textLink text-sm underline" disabled={busy} onClick={()=>{pending.current=null;setChosen(null);setError('')}}>Annuler</button></>}
  <span className="w-full text-xs text-navy-600">Visible par {owner&&owner!=='—'?owner:'le responsable du dossier'} dans le CRM. Aucun envoi automatique au client.</span>
  {completed&&!onShared&&<span role="status" className="text-green-700">Comparatif transmis dans le CRM.</span>}
  {error&&<span role="alert" className="w-full text-sm text-red-700">{error}</span>}
 </div>
}
