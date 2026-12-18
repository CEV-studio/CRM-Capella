"use client";

import {useEffect,useRef,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {LockKeyhole,RefreshCw} from "lucide-react";

export function OvhConnect({initial=""}:{initial?:string}){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const router=useRouter();
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget;
    const data=new FormData(form);
    setError("");setBusy(true);
    try {
      const result=await fetch("/api/ovh/connect",{method:"POST",body:data,redirect:"error",cache:"no-store"});
      const status=await result.json();
      if(!result.ok||!status.ok){setError(status.error||"Connexion impossible.");return;}
      form.reset();
      router.replace("/email?ovh=connecte");
      router.refresh();
    } catch {setError("Connexion interrompue. Vérifiez votre session Atlas avant de réessayer.");}
    finally{setBusy(false);}
  }
  return <section id="ovh" className="mt-5 rounded-xl border border-navy-100 bg-white p-5">
    <h2 className="font-semibold text-navy-800">Connecter ma boîte OVH</h2>
    <p className="mt-1 text-sm text-grey-brand">Utilisez vos identifiants de messagerie Smart Électricité. Les serveurs sont déjà configurés.</p>
    <form method="post" action="/api/ovh/connect" onSubmit={submit} className="mt-4 grid gap-4">
      <label className="grid gap-1 text-sm font-medium">Adresse professionnelle
        <input type="email" name="address" required autoComplete="username" defaultValue={initial} placeholder="prenom@smart-electricite.fr" className="h-11 w-full rounded-lg border border-navy-200 px-3 font-normal"/>
      </label>
      <label className="grid gap-1 text-sm font-medium">Mot de passe de la boîte OVH
        <input type="password" autoComplete="current-password" name="password" required maxLength={512} className="h-11 w-full rounded-lg border border-navy-200 px-3"/>
      </label>
      {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy} className="rounded-lg bg-navy-800 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy?"Vérification de la réception et de l’envoi…":"Vérifier et connecter ma boîte"}</button>
        <span className="flex items-center gap-1 text-xs text-grey-brand"><LockKeyhole size={14}/> IMAP et SMTP sécurisés · Mot de passe chiffré</span>
      </div>
    </form>
  </section>;
}

export function OvhRefresh({id}:{id:string}){
  const router=useRouter();
  const running=useRef(false);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [failed,setFailed]=useState(false);
  async function sync(older=false){
    if(running.current)return;
    running.current=true;setBusy(true);
    try {
      const data=new FormData();
      data.set("account_id",id);data.set("action","sync");
      if(older)data.set("older","1");
      const response=await fetch("/api/ovh/sync",{method:"POST",body:data,redirect:"error"});
      const result=await response.json();
      setFailed(!response.ok);
      if(!response.ok){router.refresh();setMessage(result.error||"Synchronisation impossible.");return;}
      setMessage(older&&!result.total?"Aucun message plus ancien.":result.more&&!older?"Nouveaux messages en cours de chargement…":"À jour à "+new Date().toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"}));
      if(result.newCount)router.refresh();
    } catch {setFailed(true);setMessage("Session ou connexion interrompue. Actualisez la page.");}
    finally{setBusy(false);running.current=false;}
  }
  useEffect(()=>{
    const refresh=()=>{if(document.visibilityState==="visible")void sync();};
    const timer=setTimeout(refresh,100);
    const interval=setInterval(refresh,90000);
    return()=>{clearTimeout(timer);clearInterval(interval);};
    // Un changement de boîte démarre une nouvelle synchronisation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[id]);
  return <div className="my-3 flex flex-wrap items-center gap-3 text-sm">
    <button className="secondary" disabled={busy} onClick={()=>void sync()}><RefreshCw size={15} className={busy?"animate-spin":""}/>{busy?"Synchronisation…":"Actualiser"}</button>
    <button className="text-sm underline" disabled={busy} onClick={()=>void sync(true)}>Charger les anciens messages</button>
    <span role="status" className={failed?"text-red-700":"text-grey-brand"}>{message}</span>
  </div>;
}
