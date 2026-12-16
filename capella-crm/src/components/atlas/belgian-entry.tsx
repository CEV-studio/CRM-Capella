'use client';
import {useState,useRef} from 'react';
import {useRouter} from 'next/navigation';
import {Building2,Phone,Zap,Flame,Search,ArrowRight,Folders,Files} from 'lucide-react';
import {encoderVente} from '@/app/(app)/belgique/encoding-actions';
import type {SaleProduct} from '@/lib/belgium/products';
import {Art,Jump} from './ui';
import {Heading} from './ops';

type Props={user:string;uid:string;centre:string;products:SaleProduct[];agents:{agent_id:string;display_name:string}[];recent:{name:string;stage:string;product:string;key:string;id:string}[]};
export function BelgianEntry({user,uid,centre,products,agents,recent}:Props){
 const router=useRouter();
 const [chosen,setChosen]=useState<string[]>([]),[agent,setAgent]=useState(''),[pending,setPending]=useState(false),[message,setMessage]=useState(''),[done,setDone]=useState(false);
 const form=useRef<HTMLFormElement>(null),ids=useRef(new Map<string,string>());
 const options=products.flatMap(p=>(p.kind==='energy'?['Elec','Gaz']:['']).map(e=>({id:p.id+e,p,e,label:e==='Elec'?'Électricité':e||p.label})));
 const key='atlas-vente-'+uid;
 const save=()=>{
  const data=Object.fromEntries(new FormData(form.current!).entries());
  try{sessionStorage.setItem(key,JSON.stringify({data,chosen}));setMessage('Brouillon conservé dans cet onglet.')}catch{setMessage('Stockage local indisponible.')}
 };
 const restore=()=>{
  const raw=sessionStorage.getItem(key);if(!raw){setMessage('Aucun brouillon dans cet onglet.');return}
  const draft=JSON.parse(raw);
  for(const name of ['first_name','last_name','email','phone','comment']){
   const input=form.current!.elements.namedItem(name) as HTMLInputElement;
   input.value=draft.data[name]||'';
  }
  setChosen(options.filter(o=>draft.chosen.includes(o.id)).map(o=>o.id));setAgent(draft.data.agent_id||'');setMessage('Brouillon repris.');
 };
 async function submit(){
  if(!chosen.length){setMessage('Choisissez au moins un produit.');return}
  const data=new FormData(form.current!);setPending(true);setMessage('');
  let n=0;
  try{
   for(const o of options.filter(o=>chosen.includes(o.id))){
    if(!ids.current.has(o.id))ids.current.set(o.id,crypto.randomUUID());
    data.set('submission_id',ids.current.get(o.id)!);data.set('product_id',o.p.id);data.set('energy',o.e);
    const res=await encoderVente(null,data);
    if(!res.ok){setMessage((n?n+' produit(s) enregistré(s). ':'')+res.message);return}
    n++;setChosen(prev=>prev.filter(id=>id!==o.id));ids.current.delete(o.id);
   }
   setDone(true);setMessage(n+' vente(s) en salle d’attente.');sessionStorage.removeItem(key);router.refresh();
  }catch{setMessage(n+' produit(s) confirmé(s). Vérifiez vos ventes avant de réessayer.')}finally{setPending(false)}
 }
 return <main className="wrap">
 <Heading title="Encoder une vente" sub="Les ventes signées entrent en salle d’attente."><Jump css="secondary" to="/belgique?tab=clients"><Files size={16}/>Mes ventes</Jump></Heading>
 <form id="beForm" ref={form} onSubmit={e=>{e.preventDefault();void submit()}} className="beGrid">
 <div className="beStack">{!!agents.length&&<section className="panel bePanel"><label>Agent de la vente<select name="agent_id" value={agent} onChange={e=>setAgent(e.target.value)} required><option value="">Choisir un agent</option>{agents.map(a=><option key={a.agent_id} value={a.agent_id}>{a.display_name}</option>)}</select></label></section>}
 <section className="panel bePanel"><div className="lineup"><h3><span>1</span> Client</h3><Jump css="textLink" to="/belgique?tab=clients"><Search size={15}/>Client existant</Jump></div>
 <div className="fields"><label>Prénom<input name="first_name" required autoComplete="given-name" maxLength={100}/></label><label>Nom<input name="last_name" required autoComplete="family-name" maxLength={100}/></label><label>Téléphone<input type="tel" placeholder="+32" name="phone" required minLength={6} maxLength={40}/></label><label>E-mail<input type="email" placeholder="nom@exemple.be" name="email" required maxLength={254}/></label></div></section>
 <section className="panel bePanel"><h3><span>2</span> Produits souscrits</h3><p>Choisissez un ou plusieurs produits signés.</p>
 <div className="beTiles">{options.map(o=>{const Icon=o.e==='Elec'?Zap:o.e?Flame:Phone;return <label key={o.id} className={o.e==='Elec'?'blue':o.e?'gold':'purple'}><input type="checkbox" disabled={pending||done} checked={chosen.includes(o.id)} onChange={e=>setChosen(e.target.checked?[...chosen,o.id]:chosen.filter(id=>id!==o.id))}/><i><Icon size={23}/></i><b>{o.label}</b><sub>{o.p.label}</sub></label>})}</div>
 <label>Commentaire client (facultatif)<textarea rows={2} name="comment" maxLength={5000} placeholder="Une précision à conserver dans le dossier…"/></label></section></div>
 <div className="beStack beSide"><section className="panel beReceipt"><div className="beBadge"><Art name="wave"/><div><div className="eyebrow"><Building2 size={16}/> {centre||'Belgique'}</div><h2>{agents.find(a=>a.agent_id===agent)?.display_name||user}</h2><span>{agents.length?'Centre':'Agent'}</span></div></div>
 <div className="beRecBody"><div className="lineup"><h3>Récapitulatif</h3><span className="pill mint">Salle d’attente</span></div>
 <div id="beRec">{options.filter(o=>chosen.includes(o.id)).map(o=><p key={o.id}>{o.label} · {o.p.label}</p>)}{!chosen.length&&!done&&<p>Choisissez les produits</p>}</div>
 <div id="beAlert" role="status">{message}</div>
 {done?<a className="primary" href="/belgique/encoder">Encoder une autre vente</a>:<><button className="primary" type="submit" disabled={pending}>{pending?'Enregistrement…':'Enregistrer la vente'}<ArrowRight size={16}/></button>
 <button type="button" className="beSave" onClick={save} disabled={pending}><Folders size={16}/>Garder en brouillon</button>
 <button type="button" className="textLink" onClick={restore} disabled={pending}>Reprendre le brouillon de cet onglet</button></>}</div></section>
 <section className="panel bePanel beRecent"><div className="lineup"><h3>Dernières ventes</h3><Jump css="textLink" to="/belgique?tab=clients">Tout voir</Jump></div>{recent.map(r=><Jump key={r.key} css="lineup" to={'/belgique?tab=clients&client='+encodeURIComponent(r.id)}><span>{r.name}<sub>{r.product}</sub></span><span className="pill blue">{r.stage}</span></Jump>)}</section></div>
 </form></main>
}
