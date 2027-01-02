// Only an active production screen can handle these tabs without a server read.
// Unmounted screens, other Belgium views and expired snapshots use Next normally.
export function switchProductionTab(href:string){
 if(window.location.pathname!=='/belgique')return false;
 const target=new URL(href,window.location.origin);
 if(target.origin!==window.location.origin||target.pathname!=='/belgique')return false;
 if(!['production','encodages','rapprochements'].includes(target.searchParams.get('tab')||'production'))return false;
 const event=new CustomEvent('atlas-production-tab',{detail:href,cancelable:true});
 return !window.dispatchEvent(event);
}
