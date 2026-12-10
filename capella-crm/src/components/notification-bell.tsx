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
 return <Link href="/notifications" className="crm-top-control inline-flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-2.5 text-sm" aria-label={count === 0 ? "Notifications" : `Notifications, ${count} non lue${count > 1 ? "s" : ""}`}><Bell size={17} aria-hidden />{count>0?<span className="rounded-full bg-star-100 px-1.5 text-xs font-semibold text-star-800" aria-hidden>{count > 99 ? "99+" : count}</span>:null}</Link>;
}
