'use client';
import {useState} from 'react';
import {PERMISSIONS,type Permission} from '@/lib/permissions';

const GROUPS:{title:string;keys:readonly Permission[]}[]=[
 {title:'Applications',keys:['crm','terrain','apporteur','adv','qualite','comptabilite']},
 {title:'Production Belgique',keys:['belgique_lecture','belgique_centre','belgique_encodage']},
 {title:'Outils et périmètre',keys:['email','equipe','crm_gestion','crm_lecture_globale','export']},
 {title:'Administration',keys:['administration']},
];
const models:{title:string;keys:Permission[]}[]=[
 {title:'Vente + Terrain',keys:['crm','terrain']},
 {title:'Qualité + ADV',keys:['qualite','adv']},
 {title:'Commercial avec messagerie',keys:['crm','email']},
];
export function PermissionFields({selected=[],disabled=false}:{selected?:readonly string[];disabled?:boolean}){
 const [values,set]=useState(()=>new Set(selected));
 return <div className="space-y-4">
 <div className="rounded-xl bg-slate-50 p-4">
  <p className="font-semibold">Ajouter des accès groupés</p>
  <p className="my-2 text-sm text-slate-600">Chaque modèle ajoute les droits indiqués. Décochez un accès pour le retirer avant d’enregistrer.</p>
  <div className="flex flex-wrap gap-2">{models.map(m=><button type="button" className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm font-medium text-blue-700 disabled:opacity-50" key={m.title} disabled={disabled||m.keys.every(k=>values.has(k))} onClick={()=>set(new Set([...values,...m.keys]))}>+ {m.title}</button>)}</div>
 </div>
 {GROUPS.map(group=><fieldset key={group.title} disabled={disabled} className="grid gap-2 sm:grid-cols-2"><legend className="mb-2 text-sm font-semibold">{group.title}</legend>{group.keys.map(key=>{
  const permission=PERMISSIONS.find(p=>p.key===key)!;
  return <label key={key} className={'flex items-center gap-2 rounded-lg border p-3 text-sm '+(values.has(key)?'border-blue-300 bg-blue-50':'border-slate-200 bg-white')}>
    <input type="checkbox" name="permissions" value={key} checked={values.has(key)} onChange={e=>{const next=new Set(values);if(e.target.checked)next.add(key);else next.delete(key);set(next)}}/>{permission.label}
  </label>})}</fieldset>)}
 <p role="status" className="text-sm text-slate-600">{values.has('administration')?'Administration donne accès à toutes les applications et à la gestion des comptes.':values.size?values.size+' accès sélectionné'+(values.size>1?'s':''):'Aucun accès métier sélectionné.'}</p>
 </div>
}
