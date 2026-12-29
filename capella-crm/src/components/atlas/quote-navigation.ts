import {quoteHref,quoteTabs,quoteView} from '@/lib/domain/supplier-quote';

// All four tabs use the same authorized snapshot. Other ADV pages and
// changes made by server actions still need a full App Router navigation.
export function switchQuoteTab(href:string){
 const {pathname,search}=window.location;
 if(pathname!=='/adv'||!quoteTabs.some(tab=>href===quoteHref(tab.step)))return false;
 const params=new URLSearchParams(search);
 if(!quoteView(params.get('vue'))||['statut','commercial','relances'].some(key=>params.has(key)))return false;
 if(pathname+search!==href)window.history.pushState(null,'',href);
 return true;
}
