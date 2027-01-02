export const PERMISSIONS = [
 {key:'crm',label:'Vente · prospection et suivi'},
 {key:'terrain',label:'Terrain · visites et suivi'},
 {key:'comptabilite',label:'Comptabilité · France et Belgique'},
 {key:'apporteur',label:'Apporteur d’affaires'},
 {key:'adv',label:'Traitement ADV et ACD'},
 {key:'qualite',label:'Contrôle qualité'},
 {key:'equipe',label:'Suivi de mes équipes'},
 {key:'belgique_lecture',label:'Production Belgique — lecture globale'},
 {key:'belgique_centre',label:'Belgique — gestion de mon centre'},
 {key:'belgique_encodage',label:'Belgique — encodage de mes ventes'},
 {key:'email',label:'Messagerie'},
 {key:'harvey',label:'Harvey · assistant commercial'},
 {key:'crm_gestion',label:'Gestion et distribution des dossiers CRM'},
 {key:'crm_lecture_globale',label:'Lecture de tous les dossiers CRM'},
 {key:'export',label:'Export des données autorisées'},
 {key:'administration',label:'Administration complète du CRM'},
] as const;
export type Permission = typeof PERMISSIONS[number]['key'];
export type PermissionProfile = {permissions?:readonly string[];is_active?:boolean};
export function hasPermission(profile:PermissionProfile|null|undefined,permission:Permission):boolean{
 return !!profile && profile.is_active!==false && (profile.permissions??[]).includes(permission);
}
export function hasAnyPermission(profile:PermissionProfile|null|undefined,permissions:readonly Permission[]):boolean{
 return permissions.some(permission=>hasPermission(profile,permission));
}
export function permissionLabels(profile:PermissionProfile):string{
 return PERMISSIONS.filter(p=>hasPermission(profile,p.key)).map(p=>p.label).join(' · ')||'Aucun accès';
}
export function readPermissions(form:FormData):Permission[]{
 const raw=form.getAll('permissions').map(String);
 if(raw.some(value=>!PERMISSIONS.some(p=>p.key===value)))throw new Error('Permission inconnue.');
 return [...new Set(raw)] as Permission[];
}
export function homePath(profile:PermissionProfile):string{
 if(hasPermission(profile,'administration')||hasPermission(profile,'crm'))return '/';
 if(hasPermission(profile,'terrain'))return '/prospection/terrain';
 if(hasPermission(profile,'comptabilite'))return '/commissions';
 if(hasPermission(profile,'adv'))return '/adv';
 if(hasPermission(profile,'qualite'))return '/qualite';
 if(hasPermission(profile,'apporteur'))return '/partenaires';
 if(hasPermission(profile,'equipe'))return '/equipe';
 if(hasPermission(profile,'belgique_encodage'))return '/belgique/encoder';
 if(hasAnyPermission(profile,['belgique_lecture','belgique_centre']))return '/belgique';
 if(hasPermission(profile,'email'))return '/email';
 if(hasPermission(profile,'crm_gestion'))return '/admin/corbeille';
 if(hasPermission(profile,'export'))return '/admin/export';
 return '/notifications';
}
/** Route checks are additive. Row ownership and operation checks remain in SQL. */
export function canUseHarvey(profile: PermissionProfile & { must_change_password?: boolean }): boolean {
 return profile.is_active === true && !profile.must_change_password && hasPermission(profile, 'harvey');
}
export function canAccessPath(profile:PermissionProfile,path:string,method='GET'):boolean{
 if(profile.is_active===false)return false;
 path=path.split('?')[0].replace(/\/+$/,'')||'/';
 if(path==='/api/adv/cotations')return method==='GET'&&hasAnyPermission(profile,['adv','administration']);
 if(path==='/api/belgique/clients/export')return (method==='GET'||method==='POST')&&hasPermission(profile,'administration');
 if(path==='/api/taches')return (method==='GET'||method==='POST')&&hasAnyPermission(profile,['crm','terrain','administration']);
 if(path==='/api/prospects/note-rapide')return method==='POST'&&hasAnyPermission(profile,['crm','administration']);
 if(path==='/api/harvey')return method==='POST' && canUseHarvey(profile);
 if(path==='/api/harvey/veille'||path==='/api/atlas/delivery')return false; // Signature machine uniquement, y compris pour un administrateur.
 if(hasPermission(profile,'administration'))return true;
 // Décision Lead (cadrage Jeremy) : /parametres reste accessible à TOUT profil
 // actif, sans restriction par permission — équivalent exact de l'ancienne liste
 // blanche générique (le commercial y gère sa connexion agenda). Ne PAS réduire
 // à une liste de permissions : des profils crm_gestion/export existent et
 // doivent y accéder. Le compte inactif est déjà exclu en tête de fonction.
 if(path==='/parametres')return true;
 if(path==='/'||['/notifications','/api/notifications/lire','/api/notifications/health','/api/notifications/device','/api/partenaires/notifications','/changer-mot-de-passe','/deconnexion'].includes(path))return true;
 const match=(prefix:string)=>path===prefix||path.startsWith(prefix+'/');
 if(match('/admin/acd')||match('/adv')||/^\/api\/acd\/demandes\//.test(path))return hasPermission(profile,'adv');
 if(match('/admin/export'))return hasPermission(profile,'export');
 if(match('/admin/corbeille'))return hasPermission(profile,'crm_gestion');
 if(match('/admin'))return false;
 if(match('/comptabilite')||match('/commissions')||['/api/belgique/document','/api/belgique/import','/api/belgique/export'].includes(path))return hasPermission(profile,'comptabilite');
 if(match('/prospection/terrain')||match('/api/terrain/envoi')||match('/api/terrain/opportunites'))return hasPermission(profile,'terrain');
 if(match('/partenaires'))return hasPermission(profile,'apporteur');
 if(match('/api/partenaires/entreprise'))return hasPermission(profile,'apporteur');
 if(match('/api/partenaires'))return hasAnyPermission(profile,['apporteur','adv']);
 if(match('/pieces'))return hasAnyPermission(profile,['crm','terrain','apporteur','adv']);
 if(match('/api/acd'))return path.endsWith('/demander')?hasAnyPermission(profile,['crm','terrain']):hasPermission(profile,'adv');
 if(match('/qualite')||match('/api/qualite'))return hasPermission(profile,'qualite')||/^\/qualite\/[0-9a-f-]{36}$/i.test(path)||/^\/qualite\/signalements\/[0-9a-f-]{36}$/i.test(path)||/^\/api\/qualite\/(?:signalements\/)?[0-9a-f-]{36}\/commentaires$/i.test(path)&&method==='POST';
 if(match('/belgique')||match('/api/belgique'))return path.includes('/encoder')?hasAnyPermission(profile,['belgique_centre','belgique_encodage']):hasAnyPermission(profile,['belgique_lecture','belgique_centre','belgique_encodage']);
 if(match('/equipe'))return hasPermission(profile,'equipe');
 if(match('/email')||match('/api/ovh')||match('/popup/email'))return hasAnyPermission(profile,['email','crm','terrain']);
 if(match('/api/gmail')||match('/api/outlook'))return hasPermission(profile,'email');
 if(match('/pilotage'))return hasPermission(profile,'crm');
 if(match('/suivi-acd'))return hasPermission(profile,'crm');
 if(match('/api/calendar'))return hasPermission(profile,'crm');
 if(match('/api/prospects'))return hasAnyPermission(profile,['crm','terrain']);
 if(match('/outils')||match('/api/outils'))return hasPermission(profile,'crm');
 if(['/prospection','/clients','/mes-clients','/conversion','/journee','/echeances','/agenda','/api/prospects','/popup/prospect','/popup/comparatif','/popup/resiliation'].some(match)){
  return hasPermission(profile,'crm');
 }
 return false;
}
