"use client";

import {useState} from "react";
import {useRouter} from "next/navigation";
import {Pencil} from "lucide-react";
import {Modal} from "./ui";
import {saveIdentity} from "@/lib/save-identity";

export type Identity = {
  kind:"prospect"|"affaire"; id:string; revision:string; company:string|null;
  first:string|null; last:string|null; email:string|null; phone:string|null;
  fixed?:string|null; address:string|null; city?:string|null; postcode?:string|null;
};

export function IdentityEditor({record:r}:{record:Identity}) {
  const [open,show]=useState(false),[busy,wait]=useState(false),[error,report]=useState("");
  const [saved,done]=useState(false);
  const router=useRouter();
  const prospect=r.kind==="prospect";
  const same=!!r.company && [[r.first,r.last],[r.last,r.first]].some(names=>
    names.filter(Boolean).join(" ").toLowerCase()===r.company?.trim().toLowerCase());
  const input="mt-1 block w-full min-w-0 rounded-lg border border-navy-300 bg-white px-3 py-2 text-base font-normal text-navy-900 focus:border-star-500";
  function close(){if(!busy)show(false)}
  return <>
    <div className="flex flex-wrap items-center gap-2">
      {saved&&<span role="status" className="text-sm text-emerald-700">Fiche enregistrée</span>}
      <button type="button" className="secondary" onClick={()=>{report("");done(false);show(true);}}>
        <Pencil size={15}/> Modifier la fiche
      </button>
    </div>
    {open&&<Modal title="Modifier la fiche" close={close}><div className="native">
      <form className="grid min-w-0 gap-4 text-sm font-medium sm:grid-cols-2" onSubmit={async e=>{
        e.preventDefault();
        if(busy)return;
        const data=new FormData(e.currentTarget);
        wait(true);report("");
        try{
          const issue=await saveIdentity(r.kind,r.id,r.revision,data);
          if(issue){report(issue);return;}
          show(false);done(true);router.refresh();
        }catch{report("Enregistrement interrompu. Vérifiez la connexion et réessayez.");}
        finally{wait(false)}
      }}>
        <input type="hidden" name="companyPresent" value={r.company?"1":"0"}/>
        <label className="col-span-full">Nom de l’entreprise · raison sociale
          <input className={input} name="raison_sociale" autoComplete="organization" maxLength={200} required={!prospect||!!r.company} defaultValue={r.company??""} placeholder="Ex. Les Ateliers du Parc"/>
          <span className="mt-1 block text-xs font-normal text-navy-600">{same?"Le nom actuel correspond à celui du contact. Vérifiez la raison sociale.":"Ce nom apparaît en titre de la fiche."}</span>
        </label>
        <label>Prénom du contact<input name="prenom" className={input} maxLength={120} defaultValue={r.first??""}/></label>
        <label>Nom du contact<input name="nom" className={input} maxLength={120} defaultValue={r.last??""}/></label>
        <label className="col-span-full">E-mail<input type="email" name="mail" className={input} maxLength={254} defaultValue={r.email??""}/></label>
        <label className={prospect?"":"col-span-full"}>{prospect?"Mobile":"Téléphone"}<input name="phone" type="tel" className={input} maxLength={50} defaultValue={r.phone??""}/></label>
        {prospect&&<label>Téléphone fixe<input name="fixed" type="tel" className={input} maxLength={50} defaultValue={r.fixed??""}/></label>}
        <label className="col-span-full">{prospect?"Adresse de l’entreprise":"Adresse de consommation"}<input name="address" className={input} maxLength={350} defaultValue={r.address??""}/></label>
        {prospect&&<>
          <label>Code postal<input name="code_postal" className={input} maxLength={15} defaultValue={r.postcode??""}/></label>
          <label>Ville<input name="ville" className={input} maxLength={120} defaultValue={r.city??""}/></label>
        </>}
        {error&&<p role="alert" className="col-span-full text-red-700">{error}</p>}
        <div className="col-span-full flex flex-wrap justify-end gap-3">
          <button type="button" disabled={busy} className="rounded-lg border border-navy-200 px-4 py-2" onClick={close}>Annuler</button>
          <button type="submit" className="rounded-lg bg-star-600 px-4 py-2 text-white disabled:opacity-50" disabled={busy}>{busy?"Enregistrement…":"Enregistrer la fiche"}</button>
        </div>
      </form>
    </div></Modal>}
  </>;
}
