'use client';
import Link from 'next/link';
import {useEffect,useState} from 'react';
import {Bell} from 'lucide-react';
export function NotificationBell(){
 const [count,setCount]=useState(0);
 useEffect(()=>{
  let live=true,pending=false,again=false;
  const refresh=()=>{if(document.visibilityState==='hidden')return;if(pending){again=true;return;}pending=true;fetch('/api/partenaires/notifications').then(r=>r.json()).then(d=>{if(live)setCount(d.count??0);}).catch(()=>{}).finally(()=>{pending=false;if(live&&again){again=false;refresh();}});};
  refresh();const timer=setInterval(refresh,60000);window.addEventListener('focus',refresh);window.addEventListener('crm-notifications-changed',refresh);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',refresh);window.removeEventListener('crm-notifications-changed',refresh);};
 },[]);
 return <Link href="/notifications" prefetch={false} title="Notifications" className="relative inline-flex h-10 min-w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900" aria-label={count === 0 ? "Notifications" : `Notifications, ${count} non lue${count > 1 ? "s" : ""}`}><Bell size={18} aria-hidden />{count>0?<span className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white" aria-hidden>{count > 99 ? "99+" : count}</span>:null}</Link>;
}
