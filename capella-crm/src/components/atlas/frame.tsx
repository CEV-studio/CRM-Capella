'use client';
import {useEffect,useState,useTransition,type ReactNode} from 'react';
import {switchProductionTab} from './production-navigation';
import {usePathname,useRouter,useSearchParams} from 'next/navigation';
import {Sun,PhoneCall,Kanban,Files,CalendarDays,AlarmClock,Clock3,Mail,ChartNoAxesCombined,Menu,ChevronRight,ChevronDown,ChevronsUpDown,Search,Bell,Plus,PanelsTopLeft,LayoutGrid,CircleHelp,Wallet,Database,ClipboardCheck,Headset,Users,MessageSquare,FileCheck2,ChartColumnBig,ReceiptText,RefreshCw,FileDown,FileUp,Building2,Layers3,SlidersHorizontal,BriefcaseBusiness,MapPin,FilePlus2,FileSignature,Inbox,History,Folders,LogOut,Settings,ArrowRight,House,FolderOpen,type LucideIcon} from 'lucide-react';
import {switchQuoteTab} from './quote-navigation';
import {quoteView} from '@/lib/domain/supplier-quote';
import {CRM_APPS,canSeeApp,appDestination,teamDossiers,partnerOverview} from '@/lib/apps';
import {canAccessPath,hasPermission,hasAnyPermission,permissionLabels} from '@/lib/permissions';
import type {Profile} from '@/lib/domain/database.types';
import {NotificationBell} from '@/components/notification-bell';
import {PersonalTasks} from './personal-tasks';
import {Art,Jump,Modal,initials,stamp} from './ui';
type Item=[string,string,LucideIcon];
type Group=[string,Item[]];
const sales:Group[]=[
 ['Vente',[['/journee','Ma journée',Sun],['/prospection','Prospection',PhoneCall],['/suivi-acd','Pipeline',Kanban],['/conversion?vue=comparatifs','Comparatifs',Files]]],
 ['Mon suivi',[['/agenda','Agenda',CalendarDays],['/echeances','Échéances',AlarmClock],['/email','Messagerie',Mail],['/conversion?vue=resultats','Mes résultats',ChartNoAxesCombined]]]
];
const admin:Group[]=[['Administration',[['/admin/commerciaux','Utilisateurs',Users],['/admin/equipes','Équipes',Building2],['/admin/centres','Centres et agents',Headset],['/admin/produits','Produits',Layers3],['/admin/emails','Modèles e-mail',Mail],['/admin/boites-email','Boîtes e-mail',Inbox],['/admin/corbeille','Corbeille',Folders],['/admin/reservoir','Réservoir',Database],['/admin/export','Exports CRM',FileDown],['/admin/supervision','Supervision',Database]]]];
const reservoir:Group[]=[['Réservoir',[['/admin/reservoir','Fiches disponibles',Database],['/admin/reservoir?vue=attribuees','Fiches attribuées',Users],['/admin/reservoir?vue=distribution','Distribuer un lot',BriefcaseBusiness],['/admin/reservoir?vue=import','Importer des fiches',FileUp],['/admin/reservoir?vue=sources','Sources et champs',SlidersHorizontal]]]];
const quality:Group[]=[['Qualité',[['/qualite','Ventes à contrôler',ClipboardCheck],['/qualite?vue=reviews','Évaluations',FileCheck2],['/qualite/agents','Suivi des agents',Users],['/qualite?vue=coaching','Accompagnement',MessageSquare]]]];
const finance:Group[]=[
 ['France',[['/commissions','Commissions France',Wallet],['/commissions?vue=reglements','Règlements',ReceiptText]]],
 ['Belgique',[['/comptabilite/belgique','Vue financière',ChartColumnBig],['/comptabilite/belgique?tab=ledger','Ventes et déductions',Files],['/comptabilite/belgique?tab=contracts','Montants par contrat',Files],['/comptabilite/belgique?tab=billing','Facturation',ReceiptText],['/comptabilite/belgique?tab=cycles','Reprises et bonus',RefreshCw],['/comptabilite/belgique?tab=imports','Imports MEGA',FileUp]]]
];
const adv:Group[]=[['Opérations',[['/adv','File de traitement',Inbox],['/admin/acd','Demandes ACD',FileSignature],['/adv?vue=cotations','Demandes de cotation',Files],['/adv?vue=attente-cotation','Attente de cotation',Clock3],['/adv?vue=contrats','Contrats',FileCheck2]]],['Suivi',[['/adv?vue=historique','Historique',History],['/adv?vue=commissions','Commissions',Wallet]]]];
const field='/prospection/terrain';
const terrain:Group[]=[['Terrain',[[field,'Mon suivi',Sun],[field+'?vue=visites','Mes visites',MapPin],[field+'?vue=suivi','Relances et échéances',AlarmClock],[field+'?vue=lot','Saisie en lot',FilePlus2],[field+'?vue=opportunites','Opportunités',BriefcaseBusiness],[field+'?vue=acd','Suivi ACD',FileSignature],[field+'?vue=cotations','Cotations',Files],[field+'?vue=contrats','Contrats',FileCheck2],[field+'?vue=portefeuille','Portefeuille',Folders],[field+'?vue=commissions','Commissions',Wallet],[field+'?vue=retours','Retours ADV',Inbox]]]];
const partner:Group[]=[['Apporteur',[['/partenaires','Mes affaires',Kanban],['/partenaires/opportunites','Opportunités',Folders],['/partenaires?etape=1','Suivi ACD',FileSignature],['/partenaires/cotations','Cotations',Files],['/partenaires?etape=3','Contrats',FileCheck2],['/partenaires?vue=portefeuille','Portefeuille',FolderOpen],['/partenaires?vue=commissions','Commissions',Wallet]]]];
const be:Group[]=[['Belgique',[['/belgique/encoder','Encoder une vente',FilePlus2],['/belgique','Production',ChartColumnBig],['/belgique?tab=encodages','Encodages',History],['/belgique?tab=rapprochements','Rapprochements',FileCheck2],['/belgique?tab=clients','Base clients',Users],['/belgique?tab=agents','Agents',Headset]]]];
const names:Record<string,string>={equipes:'Équipes',exports:'Exports CRM',corbeille:'Corbeille',ventes:'Vente',terrain:'Terrain',apporteurs:'Apporteur',adv:'ADV',belgique:'Belgique',qualite:'Qualité',comptabilite:'Comptabilité',admin:'Administration',reservoir:'Réservoir',pilotage:'Pilotage',messagerie:'Messagerie',home:'Applications'};
const menus:Record<string,Group[]>={pilotage:[['Pilotage',[['/pilotage','Tableau de bord',ChartColumnBig],[teamDossiers.href,teamDossiers.label,Folders],[partnerOverview.href,partnerOverview.label,Building2],['/equipe','Équipes',Users]]]],ventes:sales,terrain,apporteurs:partner,adv,belgique:be,qualite:quality,comptabilite:finance,admin,reservoir};

export function AtlasFrame({profile,children,today}:{profile:Profile;children:ReactNode;today:string}){
 const path=usePathname(),params=useSearchParams(),router=useRouter();
 const [popup,setPopup]=useState('');
 const [navigating,startNavigation]=useTransition();
 const apps=CRM_APPS.filter(app=>canSeeApp(profile,app));
 const current=apps.find(a=>a.routes.some(r=>path===r||path.startsWith(r+'/')));
 const zone=path==='/agenda'||path==='/pilotage'&&!current||path==='/email'&&(hasPermission(profile,'crm')||hasPermission(profile,'administration'))?'ventes':current?.id||'home';
 const showTasks=(zone==='ventes'||zone==='terrain'||path==='/email')&&canAccessPath(profile,'/api/taches');
 const isOps=['qualite','comptabilite','admin','reservoir'].includes(zone),isBe=zone==='belgique',isAdv=zone==='adv',isSales=zone==='ventes',isPartner=zone==='apporteurs'||zone==='terrain';
 const title=names[zone];
 const appHref=(id:string,href:string)=>appDestination(profile,id,href);
 const baseGroups:Group[]=path==='/admin/reservoir'?[...admin,...reservoir]:menus[zone]||[['Applications',apps.map(a=>[appHref(a.id,a.href),a.label,a.icon])]];
 const groups:Group[]=!isAdv&&canAccessPath(profile,'/email')&&!baseGroups.some(([,items])=>items.some(([href])=>href==='/email'))?[...baseGroups,['Mon suivi',[['/email','Messagerie',Mail]]]]:baseGroups;
 const navigation:Group[]=teamDossiers.needs(profile)&&['ventes','terrain','apporteurs','adv','admin'].includes(zone)
  ?[...groups,['Pilotage',[[teamDossiers.href,teamDossiers.label,Folders],[partnerOverview.href,partnerOverview.label,Building2]]]]:groups;
 const allowed=([href]:Item)=>(![teamDossiers.href,partnerOverview.href].includes(href)||teamDossiers.needs(profile))&&canAccessPath(profile,href.split('?')[0])&&!(href==='/belgique/encoder'&&!hasAnyPermission(profile,['belgique_encodage','belgique_centre']))&&!(href==='/belgique?tab=agents'&&!hasPermission(profile,'administration'));
 const nav=navigation.flatMap(([,items])=>items).filter(allowed);
 const matches=([href]:Item)=>{const [base,q]=href.split('?');return path===base&&(!q||[...new URLSearchParams(q)].every(([k,v])=>params.get(k)===v))};
 const terrainTab=zone==='terrain'?(params.get('retour')||({opportunite:'opportunites',fiche:'visites',affaire:'cotations',nouvelle:'visites'} as Record<string,string>)[params.get('vue')||'']):null;
 const quotePage=isAdv?quoteView(params.get('vue')):undefined;
 const active=nav.find(([href])=>quotePage?.step==='review'&&href==='/adv?vue=cotations'||quotePage?.step==='shared'&&href==='/adv?vue=attente-cotation')||nav.find(([href])=>terrainTab&&href===field+'?vue='+terrainTab)||[...nav].reverse().find(matches)||nav.find(([href])=>href==='/suivi-acd'&&['/conversion','/mes-clients'].includes(path))||nav.find(([href])=>path.startsWith(href+'/'));
 function navigate(href:string){
  setPopup('');
  if(quotePage&&switchQuoteTab(href))return;
  if(isBe&&switchProductionTab(href))return;
  startNavigation(()=>router.push(href));
 }
 const navButtons=(items:Item[])=><nav>{items.filter(allowed).map(item=>{const [href,label,Icon]=item;return <button key={href} aria-current={item===active?'page':undefined} className={item===active||href==='/admin/reservoir'&&path===href&&label==='Réservoir'?'active':''} onClick={()=>navigate(href)}><Icon size={18}/>{label}</button>})}</nav>;
 const menu=<>{navigation.map(([group,items])=>items.some(allowed)&&<div key={group} style={{display:'contents'}}><h6>{group}</h6>{navButtons(items)}</div>)}</>;
 const search=()=>{const el=document.querySelector<HTMLInputElement>('main input[type=search]');if(el){el.focus();el.select()}else setPopup('search')};
 useEffect(()=>{const handle=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();search()}};document.addEventListener('keydown',handle);return()=>document.removeEventListener('keydown',handle)},[]);
 const logo=<button className="menuLogo" aria-label="Applications Capella" onClick={()=>setPopup('apps')}><Art name="logo"/></button>;
 const extra=isOps||isBe?'beApp'+(isOps?' ops':''):isAdv?'advApp':isPartner?'partner':'';
 const newOpportunity=zone==='terrain'&&terrainTab==='opportunites'||zone==='terrain'&&params.get('vue')==='opportunites';
 const mainTarget=zone==='terrain'?field+(newOpportunity?'?vue=opportunite':'?vue=nouvelle'):zone==='apporteurs'?'/partenaires/opportunites/nouvelle':'/prospection/nouveau';
 const profileButton=<button className="profile" onClick={()=>setPopup('apps')}><span className="avatar">{initials(profile.full_name)}</span><span>{profile.full_name}<sub>{zone==='home'?(hasPermission(profile,'administration')?'Administration':apps.length>1?apps.length+' applications':permissionLabels(profile).split(' · ')[0]):title}</sub></span><ChevronsUpDown size={15}/></button>;
 return <div className={'atlas '+extra}>
  <link rel="stylesheet" href="/atlas/original.css?v=20261221adv" precedence="atlas"/><link rel="stylesheet" href="/atlas/adjust.css?v=20261228tasks" precedence="atlas"/>
  <aside>{logo}{menu}<div className="bottom"><nav><button onClick={()=>setPopup('apps')}><LayoutGrid size={18}/>Applications</button><button onClick={()=>setPopup('help')}><CircleHelp size={18}/>Guide Atlas</button></nav>{profileButton}</div></aside>
  <header className="row between"><button className="square mobile" aria-label="Navigation" onClick={()=>setPopup('menu')}><Menu size={18}/></button><span className="minibrand">{logo}</span>
   <div className="crumb row">{isBe?'🇧🇪':<PanelsTopLeft size={18}/>}{title}<ChevronRight size={15}/><b>{quotePage?.title||active?.[1]||'Capella Energy'}</b></div>
   <div className="row tools">{isSales||isPartner||isAdv?<><button className={isPartner?'square':'find'} aria-label="Rechercher" onClick={search}><Search size={18}/>{!isPartner&&<><span>Rechercher</span><kbd>Ctrl K</kbd></>}</button>
   {showTasks&&<PersonalTasks key={profile.id} owner={profile.id}/>}
   {hasAnyPermission(profile,['administration','adv','apporteur'])?<NotificationBell key={profile.id}/>:<Jump to="/notifications" css="square" label="Notifications"><Bell size={18}/></Jump>}
   {quotePage?<Jump to="/adv" css="primary"><Inbox size={16}/>File de traitement</Jump>:isAdv?<button className="primary" onClick={()=>{const next=document.querySelector<HTMLButtonElement>('button[data-adv-row][aria-pressed=true] + button[data-adv-row]')||document.querySelector<HTMLButtonElement>('button[data-adv-row]');if(next){next.click();if(innerWidth>=1000)next.scrollIntoView({block:'nearest'})}else router.push('/adv')}}><ArrowRight size={17}/>Demande suivante</button>:allowed([mainTarget,'',Plus])&&<Jump to={mainTarget} css="primary"><Plus size={18}/>{newOpportunity?'Nouvelle opportunité':zone==='terrain'?'Nouvelle visite':isPartner?'Nouveau dossier':'Nouveau prospect'}</Jump>}</>:<>{showTasks&&<PersonalTasks key={profile.id} owner={profile.id}/>}{hasAnyPermission(profile,['administration','adv','apporteur'])?<><div className="hidden lg:block"><span className="beDay row"><CalendarDays size={16}/> {stamp(today)}</span></div><NotificationBell key={profile.id}/></>:<span className="beDay row"><CalendarDays size={16}/> {stamp(today)}</span>}<button className="secondary" onClick={()=>setPopup('apps')}><LayoutGrid size={16}/>Espaces<ChevronDown size={14}/></button></>}</div>
  </header>
  {navigating&&<div role="status" className="pointer-events-none fixed inset-x-0 top-0 z-[160] h-1 bg-star-600 motion-safe:animate-pulse"><span className="sr-only">Chargement en cours</span></div>}
  <div className="mount" aria-busy={navigating}>{children}</div>
  {popup&&<Modal title={popup==='apps'?'Applications Capella':popup==='menu'?'Navigation':popup==='search'?'Rechercher':'Guide Atlas'} close={()=>setPopup('')}>
   {popup==='menu'?<div className="menuList">{menu}<button onClick={()=>setPopup('apps')}>Toutes mes applications</button></div>:popup==='help'?<div className="formStack"><p>Ouvrez une fiche pour consulter son historique et préparer la prochaine action. Le logo Capella permet de changer d’espace.</p>{navButtons(nav)}</div>:popup==='search'?<form className="formStack" onSubmit={e=>{e.preventDefault();const q=new FormData(e.currentTarget).get('q');router.push((isPartner?zone==='terrain'?field+'?vue='+(newOpportunity?'opportunites':'visites')+'&':'/partenaires/portefeuille?':isAdv?quotePage?'/adv?vue='+quotePage.view+'&':'/adv?':'/prospection?')+'q='+encodeURIComponent(String(q)));setPopup('')}}><input name="q" placeholder="Nom, entreprise…" required autoFocus/><button className="primary">Rechercher</button></form>:<div className="atlasDrop" onClick={()=>setPopup('')}>
   {apps.map(({id,href,icon:Icon,label})=><Jump key={id} to={appHref(id,href)}><Icon size={19}/>{label}</Jump>)}
   <Jump to="/"><House size={18}/>Accueil</Jump><Jump to="/parametres"><Settings size={18}/>Paramètres</Jump><Jump to="/deconnexion"><LogOut size={18}/>Déconnexion</Jump><small style={{padding:12}}>Atlas · version {process.env.NEXT_PUBLIC_ATLAS_VERSION}</small></div>}
  </Modal>}
 </div>
}
