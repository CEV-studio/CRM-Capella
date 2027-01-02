'use client';
import {useState,useRef,useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {Building2,Phone,Zap,Flame,Search,ArrowRight,Files} from 'lucide-react';
import {encoderVente} from '@/app/(app)/belgique/encoding-actions';
import type {SaleProduct} from '@/lib/belgium/products';
import {Art,Jump} from './ui';
import {Heading} from './ops';

type Props={user:string;uid:string;centre:string;products:SaleProduct[];agents:{agent_id:string;display_name:string;centre:string}[];recent:{name:string;stage:string;product:string;key:string;id:string}[]};
export function BelgianEntry({user,uid,centre,products,agents,recent}:Props){
 const router=useRouter();
 const [chosen,setChosen]=useState<string[]>([]),[agent,setAgent]=useState(''),[pending,setPending]=useState(false),[message,setMessage]=useState(''),[done,setDone]=useState(false);
 const form=useRef<HTMLFormElement>(null),ids=useRef(new Map<string,string>());
 const options=products.flatMap(p=>(p.kind==='energy'?['Elec','Gaz']:['']).map(e=>({id:p.id+e,p,e,label:e==='Elec'?'Électricité':e||p.label})));
 const [site,setSite]=useState('');
 const centres=[...new Set(agents.map(a=>a.centre).filter(Boolean))];
 const visible=centres.length?agents.filter(a=>a.centre===site):agents;
 const busy=useRef(false);
 useEffect(()=>{try{sessionStorage.removeItem('atlas-vente-'+uid)}catch{}},[uid]);
 async function submit(){
  if(busy.current||done)return;
  if(!chosen.length){setMessage('Choisissez au moins un produit.');return}
  const data=new FormData(form.current!);
  busy.current=true;setPending(true);setMessage('');
  try{
   const items=options.filter(o=>chosen.includes(o.id)).map(o=>{
    if(!ids.current.has(o.id))ids.current.set(o.id,crypto.randomUUID());
    return {submission_id:ids.current.get(o.id),product_id:o.p.id,energy:o.e};
   });
   data.set('items',JSON.stringify(items));
   const res=await encoderVente(null,data);
   if(!res.ok){setMessage(res.message);return}
   setDone(true);
   setMessage((items.length===1?'Vente enregistrée.':items.length+' produits enregistrés ensemble.')+' En attente de confirmation du fournisseur.');
   router.refresh();
  }catch{setMessage('Enregistrement non confirmé. Consultez les encodages avant de réessayer.')}
  finally{setPending(false);busy.current=false}
 }
 return <main className="wrap">
 <Heading title="Encoder une vente" sub="La vente reste en salle d’attente jusqu’au retour du fournisseur. Seul un contrat effectif dans le reporting MEGA est confirmé."><Jump css="secondary" to="/belgique?tab=encodages"><Files size={16}/>Historique des encodages</Jump></Heading>
 <form id="beForm" ref={form} onSubmit={e=>{e.preventDefault();void submit()}} className="beGrid">
 <fieldset className="beStack" style={{margin:0,padding:0,border:0,minWidth:0}} disabled={pending||done}>
 {!!agents.length&&<section className="panel bePanel"><div className="fields">
 {!!centres.length&&<label>Centre d’appels<select required name="centre" value={site} onChange={e=>{setSite(e.target.value);setAgent('')}}>
  <option value="">Choisir un centre</option>{centres.map(c=><option key={c}>{c}</option>)}
 </select></label>}
 <label>Agent de la vente<select name="agent_id" disabled={!visible.length} value={agent} onChange={e=>setAgent(e.target.value)} required><option value="">Choisir un agent</option>{visible.map(a=><option key={a.agent_id} value={a.agent_id}>{a.display_name}</option>)}</select></label></div></section>}
 <section className="panel bePanel"><div className="lineup"><h3><span>1</span> Client</h3><Jump css="textLink" to="/belgique?tab=clients"><Search size={15}/>Rechercher un client</Jump></div>
 <div className="fields"><label>Prénom<input name="first_name" required autoComplete="given-name" maxLength={100}/></label><label>Nom<input name="last_name" required autoComplete="family-name" maxLength={100}/></label><label>Téléphone<input type="tel" placeholder="+32" name="phone" required minLength={6} maxLength={40}/></label><label>E-mail<input type="email" placeholder="nom@exemple.be" name="email" required maxLength={254}/></label></div></section>
 <section className="panel bePanel"><h3><span>2</span> Produits souscrits</h3><p>Choisissez les produits souscrits. Chaque énergie sera suivie séparément.</p>
 <div className="beTiles">{options.map(o=>{const Icon=o.e==='Elec'?Zap:o.e?Flame:Phone;return <label key={o.id} className={o.e==='Elec'?'blue':o.e?'gold':'purple'}><input type="checkbox" disabled={pending||done} checked={chosen.includes(o.id)} onChange={e=>setChosen(e.target.checked?[...chosen,o.id]:chosen.filter(id=>id!==o.id))}/><i><Icon size={23}/></i><b>{o.label}</b><sub>{o.p.label}</sub></label>})}</div>
 <label>Commentaire client (facultatif)<textarea rows={2} name="comment" maxLength={5000} placeholder="Une précision à conserver dans le dossier…"/></label></section></fieldset>
 <div className="beStack beSide"><section className="panel beReceipt"><div className="beBadge"><Art name="wave"/><div><div className="eyebrow"><Building2 size={16}/> {site||centre||'Belgique'}</div><h2>{agents.find(a=>a.agent_id===agent)?.display_name||(agents.length?'Choisir un agent':user)}</h2><span>{agents.length?'Encodage pour un agent':'Agent'}</span></div></div>
 <div className="beRecBody"><div className="lineup"><h3>Récapitulatif</h3><span className="pill gold">Salle d’attente</span></div>
 <div id="beRec">{options.filter(o=>chosen.includes(o.id)).map(o=><p key={o.id}>{o.label} · {o.p.label}</p>)}{!chosen.length&&!done&&<p>Choisissez les produits</p>}</div>
 <div id="beAlert" role="status">{message}</div>
 {done?<a className="primary" href="/belgique/encoder">Encoder une autre vente</a>:<button className="primary" type="submit" disabled={pending}>{pending?'Enregistrement…':'Enregistrer la vente'}<ArrowRight size={16}/></button>}</div></section>
 <section className="panel bePanel beRecent"><div className="lineup"><h3>Derniers encodages</h3><Jump css="textLink" to="/belgique?tab=encodages">Tout voir</Jump></div>{!recent.length&&<p>Aucun encodage enregistré.</p>}{recent.map(r=><Jump key={r.key} css="lineup" to={'/belgique?tab=clients&client='+encodeURIComponent(r.id)}><span>{r.name}<sub>{r.product}</sub></span><span className="pill blue">{r.stage}</span></Jump>)}</section></div>
 </form></main>
}
