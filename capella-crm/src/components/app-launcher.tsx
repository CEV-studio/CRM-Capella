import {Art,Jump} from './atlas/ui';
import { ArrowUpRight, Folders, Building2 } from "lucide-react";
import { CRM_APPS, canSeeApp, appDestination, teamDossiers, partnerOverview } from "@/lib/apps";
import type { Profile } from "@/lib/domain/database.types";

const operationIds = new Set(["terrain","ventes", "apporteurs", "adv", "belgique", "qualite"]);

export function AppLauncher({ profile }: { profile: Profile }) {
  const apps = CRM_APPS.filter((app) => canSeeApp(profile, app));
  const prenom = (profile.full_name||'').trim().split(/\s+/)[0];
  const groups = [
    { id: "operations", label: "Opérations", apps: apps.filter((app) => operationIds.has(app.id)) },
    { id: "gestion", label: "Gestion et outils", apps: apps.filter((app) => !operationIds.has(app.id)) },
  ];

  return <main className="wrap" data-crm-main>
    <section className="vista"><Art name="landscape"/><div><div className="eyebrow row">Capella Energy</div>
      <h1 data-page-title tabIndex={-1}>{prenom?'Bonjour, '+prenom:'Bienvenue'}</h1>
      <p>{apps.length?'Choisissez votre espace de travail.':'Contactez un administrateur pour obtenir vos accès.'}</p>
      {teamDossiers.needs(profile)&&<div className="mt-4 flex flex-wrap gap-2">
        <Jump to={teamDossiers.href} css="primary"><Folders size={17}/>{teamDossiers.label}<ArrowUpRight size={16}/></Jump>
        <Jump to={partnerOverview.href} css="secondary"><Building2 size={17}/>{partnerOverview.label}<ArrowUpRight size={16}/></Jump>
      </div>}
    </div></section>
    {groups.filter(g=>g.apps.length).map(g=><section key={g.id} aria-labelledby={g.id} className="atlasLaunch">
      <h2 id={g.id}>{g.label}</h2>
      <div>{g.apps.map(({icon:Icon,id,label,description,href})=>
        <Jump key={id} css="panel" to={appDestination(profile,id,href)}>
          <span className="metricIcon blue"><Icon size={21}/></span><span>{label}<sub>{description}</sub></span><ArrowUpRight size={17}/>
        </Jump>)}</div>
    </section>)}
  </main>;
}
