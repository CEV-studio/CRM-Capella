'use client';
import {useId,useRef,useState} from 'react';
import {Download,FileSpreadsheet,FileText,X} from 'lucide-react';
import type {DownloadSpec} from '@/lib/belgium/workbook';
import style from './belgian-export.module.css';

type Props={account:string;view:DownloadSpec['view'];filters:Record<string,string|undefined>;count?:number};
const names={production:'Production',encodages:'Encodages',rapprochements:'Rapprochements MEGA',clients:'Base clients',agents:'KPI agents',dashboard:'Analyse de la production'};
export function BelgianExport({account,view,filters,count}:Props){
 const dialog=useRef<HTMLDialogElement>(null);
 const title=useId();
 const [format,setFormat]=useState<DownloadSpec['format']>('xlsx');
 const [table,setTable]=useState<DownloadSpec['table']>(view==='agents'?'agents':'sales');
 const [contacts,setContacts]=useState(true);
 const [pending,setPending]=useState(false);
 const [error,setError]=useState('');
 const details=format==='xlsx'||table==='sales';
 async function download(){
  if(pending)return;
  setPending(true);setError('');
  try{
   const response=await fetch('/api/belgique/clients/export',{
    method:'POST',credentials:'same-origin',cache:'no-store',redirect:'error',
    headers:{'content-type':'application/json','x-atlas-account':account},
    body:JSON.stringify({view,filters,format,table,contacts:details&&contacts})
   });
   if(!response.ok){
    setError(response.status===403?'Accès réservé à l’administration. Actualisez votre session.':
     response.status===422?'Aucune ligne à exporter avec ces filtres.':'Le fichier est indisponible. Réessayez.');
    return;
   }
   const filename=response.headers.get('content-disposition')?.match(/filename="([a-z0-9-]+\.(?:xlsx|csv))"/)?.[1];
   if(!filename||!filename.endsWith('.'+format))throw Error();
   const url=URL.createObjectURL(await response.blob());
   const link=document.createElement('a');
   link.href=url;link.download=filename;
   document.body.append(link);link.click();link.remove();
   window.setTimeout(()=>URL.revokeObjectURL(url),30000);
   dialog.current?.close();
  }catch{setError('Téléchargement interrompu. Vérifiez votre connexion et votre session.')}
  finally{setPending(false)}
 }
 return <>
  <button type="button" className={style.trigger} disabled={count===0} onClick={()=>{setError('');dialog.current?.showModal()}}>
   <Download size={16}/>Exporter
  </button>
  <dialog ref={dialog} className={style.panel} aria-labelledby={title} onCancel={e=>{if(pending)e.preventDefault()}}>
   <div className={style.top}>
    <div><span>Belgique · {names[view]}</span><h2 id={title}>Exporter les données</h2></div>
    <button type="button" aria-label="Fermer" disabled={pending} onClick={()=>dialog.current?.close()}><X size={20}/></button>
   </div>
   <p>{count===undefined?'Toute la sélection':count.toLocaleString('fr-FR')+' ligne'+(count===1?'':'s')} · Filtres conservés, toutes pages incluses.</p>
   <div className={style.options}>
    <button type="button" disabled={pending} aria-pressed={format==='xlsx'} onClick={()=>setFormat('xlsx')}>
     <FileSpreadsheet size={22}/>Excel <span>.xlsx</span>
    </button>
    <button type="button" disabled={pending} aria-pressed={format==='csv'} onClick={()=>setFormat('csv')}>
     <FileText size={22}/>CSV <span>.csv</span>
    </button>
   </div>
   {format==='xlsx'?<p>Le classeur contient trois onglets pour les ventes, les centres et les agents.</p>:
    <label className={style.table}>Tableau à télécharger
     <select disabled={pending} value={table} onChange={e=>setTable(e.target.value as DownloadSpec['table'])}>
      <option value="sales">Détail des ventes</option><option value="centres">KPI par centre</option><option value="agents">KPI par agent</option>
     </select>
    </label>}
   {details&&<label className={style.check}><input type="checkbox" checked={contacts} disabled={pending} onChange={e=>setContacts(e.target.checked)}/>Inclure les téléphones et les e-mails disponibles</label>}
   {error&&<p className={style.error} role="alert">{error}</p>}
   <div className={style.actions}>
    <button type="button" disabled={pending} onClick={()=>dialog.current?.close()}>Annuler</button>
    <button type="button" disabled={pending} onClick={download}><Download size={16}/>{pending?'Préparation…':format==='xlsx'?'Télécharger Excel':'Télécharger CSV'}</button>
   </div>
  </dialog>
 </>
}
