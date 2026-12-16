'use client';
import {useActionState,useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {Database,FileUp,CalendarClock,Layers3,UserRoundCheck,Search} from 'lucide-react';
import {Heading,Stats,Grid,Panel} from './ops';
import {Jump,Modal,dateFR} from './ui';
import {attribuerSelection} from '@/app/(app)/admin/reservoir/actions';
import type {LeadReservoir} from '@/app/(app)/admin/reservoir/attribution';
const root='/admin/reservoir';
export function Reservoir({rows,reps,sources,powers,counts,total}:{rows:LeadReservoir[];reps:{label:string;value:string}[];sources:{id:string;name:string}[];powers:string[];counts:(number|null)[];total:number}){
 const params=useSearchParams();
 const [chosen,setChosen]=useState<string[]>([]),[dialog,setDialog]=useState(false);
 const [result,act,pending]=useActionState(attribuerSelection,null);
 return <>
 <Heading title="Réservoir de prospects" sub="Sélectionnez des fiches ou distribuez un lot selon les filtres."><Jump css="primary" to={root+'?vue=import'}><FileUp size={16}/>Importer un fichier</Jump></Heading>
 <Stats items={[[ 'Disponibles',counts[0]??'—',<Database size={20}/>,root],['Attribuées',counts[1]??'—',<UserRoundCheck size={20}/>,'/prospection?vue=detail'],['Sources',counts[2],<Layers3 size={20}/>,root+'?vue=sources'],['Échéance sous 8 mois',counts[3]??'—',<CalendarClock size={20}/>,root+'?echeance=8mois']]}/>
 <form className="beFilters" action={root}>
 <label className="psearch"><Search size={15}/><input type="search" defaultValue={params.get('q')||''} name="q" placeholder="Entreprise, SIREN, téléphone…"/></label>
 <select aria-label="Source" name="source" defaultValue={params.get('source')||''}><option value="">Toutes les sources</option>{sources.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select>
 <select aria-label="Puissance" name="kva" defaultValue={params.get('kva')||''}><option value="">Toutes les puissances</option>{powers.map(n=><option key={n} value={n}>{n} kVA</option>)}<option value="inconnue">Inconnue</option></select>
 <select aria-label="Échéance" name="echeance" defaultValue={params.get('echeance')||''}><option value="">Toutes les échéances</option><option value="connues">Connues</option><option value="depassees">Dépassées</option>{[6,8,12,18].map(n=><option key={n} value={n+'mois'}>Sous {n} mois</option>)}<option value="sans">Sans date</option></select>
 <button type="submit" className="secondary">Filtrer</button></form>
 {result&&<p role="status">{result.message}</p>}
 <Panel title={'Disponibles · '+total} action={chosen.length?<button className="primary" onClick={()=>setDialog(true)}>Attribuer la sélection · {chosen.length}</button>:<Jump to={root+'?vue=distribution'} css="primary">Distribuer un lot</Jump>}>
 <Grid heads={['','Entreprise','Contact','Source','Puissance','Échéance']}><tr><td><input aria-label="Sélectionner la page" type="checkbox" checked={!!rows.length&&chosen.length===rows.length} onChange={e=>setChosen(e.target.checked?rows.map(r=>r.id):[])}/></td><td colSpan={5}>Sélectionner la page · {rows.length} fiches</td></tr>
 {rows.map(r=><tr key={r.id}><td><input aria-label={'Sélectionner '+r.raison_sociale} type="checkbox" checked={chosen.includes(r.id)} onChange={e=>setChosen(e.target.checked?[...chosen,r.id]:chosen.filter(id=>id!==r.id))}/></td><td><b>{r.raison_sociale||r.nom}</b><sub>{r.siren||r.ref}</sub></td><td>{[r.prenom,r.nom].join(' ')}<sub>{r.tel_mobile}</sub></td><td>{r.source||'—'}</td><td>{r.puissance||'—'}</td><td>{dateFR(r.echeance_reservoir||'')}</td></tr>)}</Grid></Panel>
 {dialog&&<Modal close={()=>setDialog(false)} title={'Attribuer '+chosen.length+' fiches'}><form className="formStack" action={data=>{act(data);setDialog(false);setChosen([])}}>
 {chosen.map(id=><input type="hidden" name="ids" value={id} key={id}/>)}<select name="commercial" required defaultValue=""><option value="" disabled>Commercial destinataire</option>{reps.map(r=><option key={r.value} value={r.value}>{r.label}</option>)}</select>
 <button disabled={pending} className="primary" type="submit">Confirmer l’attribution</button></form></Modal>}
 </>
}
