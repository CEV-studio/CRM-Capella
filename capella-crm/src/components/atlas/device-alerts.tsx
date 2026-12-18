'use client';
import {useEffect,useState} from 'react';
const api='/api/notifications/device';
export function DeviceAlerts({user}:{user:string}){
 const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 useEffect(()=>{
  if(!('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window))return;
  void navigator.serviceWorker.getRegistration().then(r=>r?.pushManager.getSubscription())
   .then(s=>setEnabled(!!s&&localStorage.getItem('atlas-push-owner')===user)).catch(()=>{});
 },[user]);
 async function switchDevice(){
  setBusy(true);setMessage('');
  try{
   if(!('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window)){
    setMessage('Installez Atlas sur votre écran d’accueil ou utilisez un navigateur compatible.');return;
   }
   if(!enabled&&await Notification.requestPermission()!=='granted'){
    setMessage('Notifications non autorisées. Vérifiez les réglages du navigateur.');return;
   }
   const reg=await navigator.serviceWorker.ready;
   let subscription=await reg.pushManager.getSubscription();
   if(!enabled&&!subscription){
    const res=await fetch(api);if(!res.ok)throw Error();
    const {publicKey}=await res.json();
    subscription=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:publicKey});
   }
   if(subscription){
    const saved=await fetch(api,{method:enabled?'DELETE':'POST',headers:{'content-type':'application/json'},body:JSON.stringify(subscription)});
    if(!saved.ok)throw Error();
    if(enabled)await subscription.unsubscribe();
   }
   if(enabled)localStorage.removeItem('atlas-push-owner');else localStorage.setItem('atlas-push-owner',user);
   setEnabled(!enabled);setMessage(enabled?'Alertes désactivées.':'Alertes activées sur cet appareil.');
  }catch{setMessage('Modification impossible. Vérifiez votre connexion et les autorisations du navigateur.');}
  finally{setBusy(false);}
 }
 return <div className="rounded-2xl border border-navy-100 bg-white p-4">
  <h2 className="font-semibold">Alertes sur cet appareil</h2>
  <p className="my-2 text-sm text-navy-600">Les alertes de suivi ADV s’affichent sans nom de client. Activez-les sur votre appareil personnel uniquement.</p>
  <button type="button" className="rounded-lg bg-navy-800 px-4 py-3 text-sm font-semibold text-white" disabled={busy} onClick={switchDevice}>
   {busy?'En cours…':enabled?'Désactiver les alertes':'Activer les alertes'}
  </button>
  {message&&<p className="mt-2 text-sm" role="status">{message}</p>}
 </div>;
}
