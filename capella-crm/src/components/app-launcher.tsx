import {Art,Jump} from './atlas/ui';
import {canAccessPath} from '@/lib/permissions';
import { ArrowUpRight, Database } from "lucide-react";
import { CRM_APPS, canSeeApp } from "@/lib/apps";
import type { Profile } from "@/lib/domain/database.types";

const operationIds = new Set(["terrain","ventes", "apporteurs", "adv", "belgique", "qualite"]);

export function AppLauncher({ profile }: { profile: Profile }) {
  const apps = CRM_APPS.filter((app) => canSeeApp(profile, app));
  if(canAccessPath(profile,'/admin/reservoir'))apps.push({...apps[0],id:'reservoir',label:'Réservoir',href:'/admin/reservoir',icon:Database,description:'Importer, filtrer et distribuer les fiches.'});
  const prenom = (profile.full_name||'').trim().split(/\s+/)[0];
  const groups = [
    { id: "operations", label: "Opérations", apps: apps.filter((app) => operationIds.has(app.id)) },
    { id: "gestion", label: "Gestion et outils", apps: apps.filter((app) => !operationIds.has(app.id)) },
  ];

  return <main className="wrap" data-crm-main>
    <section className="vista"><Art name="landscape"/><div><div className="eyebrow row">Capella Energy</div>
      <h1 data-page-title tabIndex={-1}>{prenom?'Bonjour, '+prenom:'Bienvenue'}</h1>
      <p>{apps.length?'Choisissez votre espace de travail.':'Contactez un administrateur pour obtenir vos accès.'}</p>
    </div></section>
    {groups.filter(g=>g.apps.length).map(g=><section key={g.id} aria-labelledby={g.id} className="atlasLaunch">
      <h2 id={g.id}>{g.label}</h2>
      <div>{g.apps.map(({icon:Icon,id,label,description,href})=>
        <Jump key={id} css="panel" to={id==='ventes'?'/suivi-acd':id==='comptabilite'&&canAccessPath(profile,'/comptabilite/belgique')?'/comptabilite/belgique':id==='belgique'&&profile.permissions.includes('belgique_encodage')&&!profile.permissions.includes('administration')?'/belgique/encoder':href}>
          <span className="metricIcon blue"><Icon size={21}/></span><span>{label}<sub>{description}</sub></span><ArrowUpRight size={17}/>
        </Jump>)}</div>
    </section>)}
  </main>;
}
