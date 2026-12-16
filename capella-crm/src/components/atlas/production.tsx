'use client';
import {Files,CircleCheck,FileClock,CircleX,ArrowUpRight} from 'lucide-react';
import {Jump} from './ui';
import {Heading,Stats} from './ops';
const base='/belgique?tab=clients';
export function Production({rows}:{rows:{centre:string;stage:string;month:string}[]}){
 const stages=[...new Set(rows.map(r=>r.stage))];
 const n=(t:string)=>rows.filter(r=>r.stage===t).length;
 return <main className="wrap"><Heading title="Production Belgique" sub="Toutes les inscriptions · Tous les centres"><Jump to="/belgique?tab=dashboard" css="secondary">Analyse détaillée <ArrowUpRight size={16}/></Jump></Heading>
 <Stats items={[[ 'Inscriptions',rows.length,<Files size={20}/>,base],['Effectifs',n('Effectif'),<CircleCheck size={20}/>,base+'&status=Effectif'],['Salle d’attente',n('Salle d’attente'),<FileClock size={20}/>,base+'&status=Salle%20d%E2%80%99attente'],['Résiliés',n('Résilié'),<CircleX size={20}/>,base+'&status=Résilié']]}/>
 <div className="beGrid"><div className="beStack"><section className="panel bePanel"><h3>Production par centre</h3>
 {[...new Set(rows.map(r=>r.centre))].map(site=>{const ds=rows.filter(r=>r.centre===site);return <Jump key={site} css="beMonth" to={base+'&centre='+encodeURIComponent(site)}><b>{site||'Sans centre'}</b><span>{ds.length} ventes · {ds.filter(r=>r.stage==='Effectif').length} effectives</span></Jump>})}</section>
 <section className="panel bePanel"><h3>Inscriptions par mois</h3>{[...new Set(rows.map(r=>r.month))].filter(Boolean).sort().reverse().map(m=><Jump key={m} css="beMonth" to={'/belgique?tab=dashboard&view=month&year='+m.slice(0,4)+'&month='+m.slice(5)}><b>{new Date(m+'-01T12:00Z').toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}</b><span>{rows.filter(r=>r.month===m).length}</span></Jump>)}</section></div>
 <div className="panel bePanel"><h3>Statuts MEGA</h3>{stages.map(s=><Jump key={s} css="beMonth" to={base+'&status='+encodeURIComponent(s)}><span className="pill blue">{s}</span><b>{n(s)}</b></Jump>)}</div></div></main>
}
