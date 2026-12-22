"use client";

import {useRef,useState} from "react";
import {Pencil} from "lucide-react";
import {personalize,sampleFields,type MailContent,type Template} from "@/lib/mail-merge";
import {savePersonalTemplate} from "@/lib/template-actions";
import {MailEditor,mailButton} from "./mail-editor";

export function EditTemplate({template,initial,onSaved,disabled}:{
  template?:Template;initial?:MailContent;onSaved:(t:Template)=>void;disabled?:boolean
}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [value,edit]=useState<MailContent>({subject:"",body:""});
  const [busy,wait]=useState(false),[error,report]=useState(""),[status,notify]=useState("");
  if(!template)return null;
  const sample=personalize(value,sampleFields);
  async function save(raw:MailContent|null){
    if(busy||!template)return;
    wait(true);report("");
    try{
      const updated=await savePersonalTemplate(template.id,raw);
      if(!updated){report("Enregistrement impossible. Vérifiez le modèle et vos accès.");return;}
      onSaved(updated);
      notify(raw?"Ma version a été enregistrée.":"Modèle commun rétabli.");
      dialog.current?.close();
    }catch{report("Enregistrement interrompu. Réessayez.");}
    finally{wait(false)}
  }
  return <div className="flex flex-wrap items-center gap-3 text-sm">
    <button type="button" disabled={disabled} className="inline-flex items-center gap-2 rounded-lg border border-star-200 bg-white px-3 py-2 font-semibold text-star-700 disabled:opacity-50" onClick={()=>{
      const source=initial??template;
      edit({subject:source.subject,body:source.body});notify("");report("");dialog.current?.showModal();
    }}><Pencil size={15}/> Modifier le modèle</button>
    {status&&<span role="status" className="text-emerald-800">{status}</span>}
    <dialog aria-label="Modifier le modèle" ref={dialog} onCancel={e=>{if(busy)e.preventDefault()}}
      className="m-auto max-h-[90dvh] w-[min(48rem,94vw)] overflow-auto rounded-2xl bg-white p-5 text-navy-800 shadow-xl backdrop:bg-navy-900/50">
      <div className="grid min-w-0 gap-4">
        <h2 className="break-words text-lg font-bold">Modifier le modèle · {template.name}</h2>
        <p>Cette version sera disponible sur votre compte, depuis les fiches et les envois Terrain. Enregistrer remplacera le texte du message en cours.</p>
        <fieldset className="min-w-0" disabled={busy}><MailEditor value={value} onChange={edit}/></fieldset>
        {sample.invalid?<p role="alert" className="text-red-700">{sample.unknown.length?"Balises inconnues · "+sample.unknown.join(", "):"Vérifiez l’objet, le message et les balises."}</p>:
          <details className="rounded-lg bg-navy-50 p-3 [overflow-wrap:anywhere]">
            <summary className="cursor-pointer font-semibold">Aperçu sur une fiche fictive</summary>
            <p className="my-2 font-semibold">{sample.subject}</p><p className="whitespace-pre-wrap">{sample.body}</p>
          </details>}
        {error&&<p role="alert" className="text-red-700">{error}</p>}
        {template.personal&&<details><summary className="cursor-pointer text-star-700">Revenir au modèle commun</summary>
          <button type="button" className="mt-2 text-red-700 underline" disabled={busy} onClick={()=>void save(null)}>Supprimer ma version et rétablir le modèle commun</button>
        </details>}
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" disabled={busy} className="px-3 py-2" onClick={()=>dialog.current?.close()}>Annuler</button>
          <button type="button" disabled={busy||sample.invalid} className={mailButton} onClick={()=>void save(value)}>{busy?"Enregistrement…":"Enregistrer ma version"}</button>
        </div>
      </div>
    </dialog>
  </div>;
}
