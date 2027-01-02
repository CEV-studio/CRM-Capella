'use client';
import {useState,type ReactNode} from 'react';
import {Users,UserRoundCheck,UserRoundPlus,ShieldCheck,LockKeyhole} from 'lucide-react';
import {PERMISSIONS} from '@/lib/permissions';
import {Heading,Choice,Grid,Reset,Panel,Stats} from './ops';
import {Modal,SearchBox,norm,initials} from './ui';
type User={id:string;name:string;email:string;active:boolean;setup:boolean;labels:string[];permissions:string[]};
export function AccountList({profiles,editors,create}:{profiles:User[];editors:ReactNode[];create:ReactNode}){
 const [q,setQ]=useState(''),[permission,setPermission]=useState(''),[status,setStatus]=useState(''),[edit,setEdit]=useState<number|null>(null);
 const active=(u:User)=>u.active&&!u.setup;
 const admin=(u:User)=>active(u)&&u.permissions.includes('administration');
 const state=(u:User)=>active(u)?'Actif':u.active?'À activer':'Suspendu';
 const reset=()=>{setQ('');setPermission('');setStatus('')};
 const users=profiles.filter(u=>norm([u.name,u.email,...(u.labels||[])].join(' ')).includes(norm(q))&&(!status||status===state(u))&&(!permission||PERMISSIONS.some(p=>p.label===permission&&u.permissions.includes(p.key))));
 return <main className="wrap">
 <Heading title="Comptes et accès" sub="Les étiquettes décrivent les profils. Les permissions ouvrent les espaces."><button className="primary" onClick={()=>setEdit(-1)}><UserRoundPlus size={16}/>Créer un accès</button></Heading>
 <Stats items={[[ 'Comptes',profiles.length,<Users key="Users" size={20}/>,reset],['Accès actifs',profiles.filter(active).length,<UserRoundCheck key="UserRoundCheck" size={20}/>,()=>{reset();setStatus('Actif')}],['Administrateurs actifs',profiles.filter(admin).length,<ShieldCheck key="ShieldCheck" size={20}/>,()=>{reset();setPermission(PERMISSIONS.find(p=>p.key==='administration')!.label);setStatus('Actif')}],['Suspendus',profiles.filter(u=>!u.active).length,<LockKeyhole key="LockKeyhole" size={20}/>,()=>{reset();setStatus('Suspendu')}]]}/>
 <div className="beFilters"><SearchBox value={q} set={setQ} hint="Nom, e-mail, équipe…"/><Choice title="Toutes les permissions" current={permission} set={setPermission} values={PERMISSIONS.map(p=>p.label)}/><Choice current={status} set={setStatus} values={['Actif','À activer','Suspendu']} title="Tous les états"/><Reset reset={reset}/></div>
 <Panel title={'Utilisateurs · '+users.length}><Grid heads={['Compte','Étiquettes','Accès','État','']}>{users.map(u=><tr key={u.id}><td><div className="row"><i className="oAvatar">{initials(u.name)}</i><span>{u.name}<sub>{u.email}</sub></span></div></td><td>{u.labels?.join(' · ')||'—'}</td>
 <td title={PERMISSIONS.filter(p=>u.permissions.includes(p.key)).map(p=>p.label).join(', ')}>{u.permissions.length} permissions {u.permissions.includes('harvey')&&<span className="pill blue">Harvey</span>}</td>
 <td><span className={'pill '+(active(u)?'mint':u.active?'gold':'red')}>{state(u)}</span></td><td><button className="textLink" onClick={()=>setEdit(profiles.indexOf(u))}>Gérer</button></td></tr>)}</Grid></Panel>
 {edit!==null&&<Modal wide close={()=>setEdit(null)} title={edit===-1?'Créer un accès':'Gérer le compte'}><div className="native">{edit===-1?<><p>Le mot de passe provisoire s’affichera ici après création.</p>{create}</>:<ul>{editors[edit]}</ul>}</div></Modal>}
 </main>
}
