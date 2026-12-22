'use client';
import {useRef,useState} from 'react';
import {mailFields,personalize,sampleFields,type MailContent} from '@/lib/mail-merge';
import type {EmailTemplate} from '@/lib/domain/database.types';

export const mailInput="mt-1 block w-full min-w-0 rounded-lg border border-navy-200 bg-white px-3 py-2 text-sm font-normal";
export const mailButton="rounded-lg bg-star-600 px-4 py-2 font-semibold text-white disabled:opacity-50";

export function MailEditor({value,onChange}:{value:MailContent;onChange:(c:MailContent)=>void}){
 const subject=useRef<HTMLInputElement>(null),body=useRef<HTMLTextAreaElement>(null);
 const active=useRef<"subject"|"body">("body");
 function insert(token:string){
  const key=active.current;
  const node=key==="body"?body.current:subject.current;
  if(!node)return;
  const pos=node.selectionStart??value[key].length;
  onChange({...value,[key]:value[key].slice(0,pos)+token+value[key].slice(node.selectionEnd??pos)});
  requestAnimationFrame(()=>{node.focus();node.setSelectionRange(pos+token.length,pos+token.length);});
 }
 return <div className="grid min-w-0 gap-3 text-sm">
  <label className="font-semibold">Objet<input name="subject" required maxLength={500} ref={subject} onFocus={()=>active.current="subject"} value={value.subject}
   onChange={e=>onChange({...value,subject:e.target.value})} className={mailInput} placeholder="Votre étude énergétique"/></label>
  <label className="font-semibold">Message<textarea name="body" required maxLength={20000} rows={7} ref={body} onFocus={()=>active.current="body"} value={value.body}
   onChange={e=>onChange({...value,body:e.target.value})} className={mailInput} placeholder="Bonjour {{contact|}},"/></label>
  <details className="rounded-lg bg-navy-50 p-3">
   <summary className="cursor-pointer font-semibold text-star-700">Insérer une balise</summary>
   <p className="my-2 text-xs">Placez le curseur dans l’objet ou le message, puis choisissez un champ. Pour une valeur facultative, ajoutez un texte de secours après la barre verticale.</p>
   <div className="flex flex-wrap gap-1">
    {Object.entries(mailFields).map(([k,label])=><button type="button" className="rounded-md border bg-white px-2 py-1 text-xs hover:border-star-600" key={k} title={label} onClick={()=>insert('{{'+k+'}}')}>{'{{'+k+'}}'}</button>)}
   </div>
   <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold text-star-700">
    {['{{contact|}}','{{entreprise|votre entreprise}}'].map(token=><button key={token} type="button" onClick={()=>insert(token)}>{token}</button>)}
   </div>
  </details>
 </div>;
}

export function TemplateEditor({template,action}:{template?:EmailTemplate;action:(data:FormData)=>Promise<void>}){
 const [value,setValue]=useState<MailContent>({subject:template?.subject||'',body:template?.body||''});
 const sample=personalize(value,sampleFields);
 return <form action={action} className="mt-4 grid min-w-0 gap-4 text-sm">
  {template&&<input type="hidden" name="id" value={template.id}/>}
  <div className="grid gap-3 sm:grid-cols-[1fr_110px_auto]">
   <label>Nom du modèle<input className={mailInput} name="name" required maxLength={120} defaultValue={template?.name} placeholder="Ex. Suivi après visite"/></label>
   <label>Ordre<input className={mailInput} type="number" name="sort_order" defaultValue={template?.sort_order??0}/></label>
   <label className="flex items-center gap-2"><input type="checkbox" name="is_active" defaultChecked={template?.is_active??true}/>Actif</label>
  </div>
  <div className="grid gap-4 md:grid-cols-2">
   <MailEditor value={value} onChange={setValue}/>
   <div className="min-w-0 rounded-xl bg-star-50/30 p-4 [overflow-wrap:anywhere]">
    <strong>Aperçu sur une fiche fictive</strong>
    <p className="mt-4 border-b pb-2 font-semibold">{sample.subject}</p>
    <p className="mt-3 whitespace-pre-wrap">{sample.body}</p>
    {sample.invalid&&(value.subject||value.body)&&<p role="alert" className="mt-3 text-red-700">{sample.unknown.length?'Balises inconnues · '+sample.unknown.join(', '):'Vérifiez l’objet, le message et les accolades des balises.'}</p>}
   </div>
  </div>
  <button className={mailButton+' justify-self-start'} disabled={sample.invalid}>{template?'Enregistrer pour toute l’équipe':'Créer le modèle'}</button>
 </form>;
}
