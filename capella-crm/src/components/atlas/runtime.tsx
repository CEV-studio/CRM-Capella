'use client';
import {useEffect,useState} from 'react';
import {useReportWebVitals} from 'next/web-vitals';
function report(metric:string,ms=0){
 if(!navigator.onLine)return;
 const path=location.pathname.startsWith('/prospection/terrain')?'/prospection/terrain':'/'+location.pathname.split('/')[1];
 void fetch('/api/notifications/health',{method:'POST',keepalive:true,redirect:'error',
  headers:{'content-type':'application/json'},body:JSON.stringify({metric,ms,path})}).catch(()=>{});
}
function vital(metric:{name:string;value:number}){
 if((metric.name==='LCP'||metric.name==='INP')&&Math.random()<0.1)report(metric.name,metric.value);
}
export function AtlasRuntime(){
 const [offline,setOffline]=useState(false);
 useReportWebVitals(vital);
 useEffect(()=>{
  const update=()=>setOffline(!navigator.onLine);
  update();
  const events:Record<string,()=>void>={
   online:update,offline:update,error:()=>report('navigateur'),unhandledrejection:()=>report('promesse'),
   'atlas-failure':()=>report('interface')
  };
  Object.entries(events).forEach(([name,fn])=>window.addEventListener(name,fn));
  if('serviceWorker' in navigator&&window.isSecureContext){
   void navigator.serviceWorker.register('/atlas-sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{});
  }
  return ()=>Object.entries(events).forEach(([name,fn])=>window.removeEventListener(name,fn));
 },[]);
 return offline?<div role="status" className="fixed inset-x-0 bottom-0 z-[160] bg-navy-900 p-3 text-center text-sm text-white">Connexion interrompue. Gardez cette page ouverte.</div>:null;
}
