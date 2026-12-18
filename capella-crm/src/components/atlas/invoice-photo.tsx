'use client';
import {useRef,useState} from 'react';
import {Camera} from 'lucide-react';
import {invoiceHints} from '@/lib/invoice-hints';

async function photoPDF(photo:File){
 const {PDFDocument}=await import('pdf-lib');
 const pdf=await PDFDocument.create();
 const bytes=new Uint8Array(await photo.arrayBuffer());
 const image=photo.type==='image/png'?await pdf.embedPng(bytes):await pdf.embedJpg(bytes);
 const scale=Math.min(595/image.width,842/image.height);
 const page=pdf.addPage([image.width*scale,image.height*scale]);
 page.drawImage(image,{x:0,y:0,width:page.getWidth(),height:page.getHeight()});
 const output=await pdf.save();
 return new File([new Uint8Array(output)],'facture-photo.pdf',{type:'application/pdf'});
}

export function InvoicePhoto({field,apply}:{field:'factures'|'fichiers';apply?:(label:string,value:string)=>void}){
 const ref=useRef<HTMLInputElement>(null);
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [photo,setPhoto]=useState<File|null>(null);
 const [hints,setHints]=useState<ReturnType<typeof invoiceHints>>([]);
 async function add(file?:File){
  if(!file)return;
  setMessage('');setHints([]);setPhoto(null);
  if(!['image/jpeg','image/png'].includes(file.type)||file.size>10*1024*1024){setMessage('Choisissez une image JPG ou PNG de 10 Mo maximum.');return;}
  setBusy(true);
  try{
   const target=ref.current?.form?.elements.namedItem(field);
   if(!(target instanceof HTMLInputElement))throw Error();
   const files=new DataTransfer();
   for(const existing of Array.from(target.files||[]))files.items.add(existing);
   files.items.add(field==='fichiers'?await photoPDF(file):file);
   target.files=files.files;
   target.dispatchEvent(new Event('change',{bubbles:true}));
   setPhoto(file);setMessage('Photo ajoutée. Validez le formulaire pour la transmettre.');
  }catch{setMessage('Photo incompatible. Utilisez le sélecteur de fichiers.');}
  finally{setBusy(false);}
 }
 async function scan(){
  if(!photo||busy)return;
  setBusy(true);setHints([]);setMessage('Lecture sur cet appareil…');
  try{
   const {createWorker,OEM}=await import('tesseract.js');
   const root=location.origin+'/atlas/ocr';
   const worker=await createWorker('fra',OEM.LSTM_ONLY,{
    workerPath:root+'/worker.min.js',corePath:root+'/core.js',langPath:root,workerBlobURL:false,cacheMethod:'none'
   });
   try{
    const result=await worker.recognize(photo);
    const values=invoiceHints(result.data.text);
    setHints(values);setMessage(values.length?'Vérifiez chaque numéro sur la facture avant utilisation.':'Aucun identifiant certain. Vous pouvez le saisir manuellement.');
   }finally{await worker.terminate();}
  }catch{setMessage('Lecture indisponible. La photo reste sélectionnée.');}
  finally{setBusy(false);}
 }
 return <div className="flex w-full flex-wrap items-center gap-2 text-sm">
  <input hidden ref={ref} type="file" capture="environment" accept="image/jpeg,image/png" onChange={event=>{void add(event.target.files?.[0]);event.target.value='';}}/>
  <button type="button" disabled={busy} onClick={()=>ref.current?.click()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-navy-200 px-3 font-semibold"><Camera size={16}/>Photographier la facture</button>
  {photo&&<button type="button" disabled={busy} onClick={scan} className="min-h-11 text-star-700 underline">Lire les identifiants</button>}
  {message&&<p role="status" className="w-full text-xs">{message}</p>}
  {hints.map(({label,value})=><button type="button" key={label+value} className="min-h-11 rounded-lg bg-navy-50 px-3" onClick={async()=>{
   if(apply){apply(label,value);setMessage('Numéro reporté. Vérifiez le champ avant transmission.');}
   else try{await navigator.clipboard.writeText(value);setMessage('Numéro copié.');}catch{setMessage('Copiez le numéro affiché.');}
  }}>{label} {value} · {apply?'Utiliser':'Copier'}</button>)}
 </div>;
}
