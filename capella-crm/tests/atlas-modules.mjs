import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const require=createRequire(import.meta.url);
const {NextRequest,NextResponse}=require('next/server');
function compile(file,mocks={}){
 const {outputText}=ts.transpileModule(fs.readFileSync(file,'utf8'),{fileName:file,compilerOptions:{esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}});
 const m={exports:{}};
 new Function('module','exports','require',outputText)(m,m.exports,k=>mocks[k]??require(k));
 return m.exports;
}
const permissions=compile('src/lib/permissions.ts');
const {canAccessPath,homePath}=permissions;
const apps=compile('src/lib/apps.ts',{'./permissions':permissions});
let pathname='/',params=new URLSearchParams(),profile;
const nav={useRouter:()=>({}),usePathname:()=>pathname,useSearchParams:()=>params};
const components=compile('src/components/atlas/ui.tsx',{'next/navigation':nav,'./illustrations.json':require('../src/components/atlas/illustrations.json')});
const mocks={'next/navigation':nav,'@/lib/permissions':permissions,'@/lib/apps':apps,'./ui':components,'./atlas/ui':components};
const {AtlasFrame}=compile('src/components/atlas/frame.tsx',mocks);
const {AppLauncher}=compile('src/components/app-launcher.tsx',mocks);
const {PermissionFields}=compile('src/components/permission-fields.tsx',mocks);
const render=(path,keys)=>{
 const current=new URL(path,'https://example.test');
 pathname=current.pathname;params=current.searchParams;
 profile={permissions:keys,is_active:true,full_name:'Compte test'};
 return renderToStaticMarkup(React.createElement(AtlasFrame,{profile,today:'2026-12-16'},path==='/'?React.createElement(AppLauncher,{profile}):null));
};
const profileOf=(...permissions)=>({permissions,is_active:true});
const allowedApps=keys=>apps.CRM_APPS.filter(a=>apps.canSeeApp(profileOf(...keys),a)).map(a=>a.id).sort();
const solo={crm:'ventes',terrain:'terrain',adv:'adv',apporteur:'apporteurs',qualite:'qualite',comptabilite:'comptabilite'};
for(const [key,app] of Object.entries(solo)){
 assert.deepEqual(allowedApps([key]),[app],key);
 assert.ok(canAccessPath(profileOf(key),homePath(profileOf(key))));
}
assert.deepEqual(allowedApps(['qualite','adv']),['adv','qualite']);
assert.deepEqual(allowedApps(['terrain','crm']),['terrain','ventes']);
assert.deepEqual(allowedApps(['apporteur','adv']),['adv','apporteurs']);
const admin=['administration'];
for(const keys of [['adv'],['adv','qualite'],['adv','apporteur'],admin]){
 const menu=render('/adv',keys);
 assert.match(menu,/Cotations apporteurs/);assert.match(menu,/Commissions/);
 assert.doesNotMatch(menu,/Accès utilisateurs|Utilisateurs|Réservoir|Ventes à contrôler|Mes affaires/);
}
for(const keys of [['terrain'],['crm','terrain'],['terrain','apporteur'],admin]){
 const menu=render('/prospection/terrain?vue=acd',keys);
 assert.match(menu,/Mes visites/);assert.match(menu,/Opportunités/);assert.match(menu,/Suivi ACD/);
 assert.doesNotMatch(menu,/Prospection|Ma journée|Pipeline commercial/);
}
for(const keys of [['qualite'],['qualite','adv'],admin]){
 const menu=render('/qualite',keys);
 assert.match(menu,/Suivi des agents/);assert.doesNotMatch(menu,/Réservoir|Utilisateurs|Vue financière|File de traitement/);
}
for(const keys of [['comptabilite'],admin]){
 const menu=render('/commissions',keys);
 assert.match(menu,/France/);assert.match(menu,/Belgique/);
 assert.doesNotMatch(menu,/Réservoir|Utilisateurs|Ventes à contrôler/);
}
assert.doesNotMatch(render('/',admin),/>Réservoir</);
assert.match(render('/admin/commerciaux',admin),/>Réservoir</);
assert.match(render('/admin/reservoir',admin),/Utilisateurs/);
assert.doesNotMatch(render('/admin/reservoir',admin),/Contrats et montants|Ventes à contrôler/);
const fields=renderToStaticMarkup(React.createElement(PermissionFields,{selected:['adv','qualite']}));
for(const {key} of permissions.PERMISSIONS)assert.ok(fields.includes('value="'+key+'"'),key);
assert.equal((fields.match(/checked=""/g)||[]).length,2);
const id='20000000-0000-4000-8000-000000000001';
const client={auth:{getClaims:async()=>({data:{claims:{sub:id}}}),signOut:async()=>{}},from(){return {select(){return this},eq(){return this},maybeSingle:async()=>({data:profile})}}};
const {default:proxy}=compile('src/proxy.ts',{'@/lib/permissions':permissions,'@supabase/ssr':{createServerClient:()=>client},'next/server':{NextResponse}});
process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.test';process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='test';
{
 const getClaims=client.auth.getClaims;
 client.auth.getClaims=async()=>({data:null});
 const expired=await proxy(new NextRequest("https://example.test/api/outlook/callback?code=example&state=state"));
 const destination=new URL(expired.headers.get("location"));
 assert.equal(destination.pathname,"/connexion");
 assert.deepEqual([...destination.searchParams],[["suite","/email"]]);
 assert.equal(expired.headers.get("referrer-policy"),"no-referrer");
 client.auth.getClaims=getClaims;
}
const routes=[];
for(const file of fs.readdirSync('src/app',{recursive:true}).map(s=>s.replaceAll('\\','/')).filter(s=>/(^|\/)(page\.tsx|route\.ts)$/.test(s))){
 const path='/'+file.split('/').slice(0,-1).filter(p=>p!=='(app)').join('/').replace(/\[index\]/g,'1').replace(/\[.*?\]/g,id);
 const methods=file.endsWith('page.tsx')?['GET']:[...new Set([...fs.readFileSync('src/app/'+file,'utf8').matchAll(/export\s+(?:async\s+)?(?:function|const)\s+(GET|PATCH|PUT|POST|DELETE)/g)].map(m=>m[1]))];
 assert.ok(methods.length,file);
 for(const method of methods)routes.push([path,method]);
}
const common=['/','/parametres','/notifications','/api/notifications/lire','/api/notifications/health','/api/notifications/device','/api/partenaires/notifications','/changer-mot-de-passe','/deconnexion','/qualite/'+id,'/api/qualite/'+id+'/commentaires'];
const expected={
 crm:['/email','/api/ovh','/popup/email','/agenda','/conversion','/journee','/mes-clients','/prospection','/echeances','/suivi-acd','/pilotage','/outils','/api/outils','/api/prospects','/api/calendar','/popup/prospect','/popup/comparatif','/popup/resiliation','/pieces','/api/acd/'+id+'/demander'],
 terrain:['/api/terrain/opportunites','/api/terrain/envoi','/email','/api/ovh','/popup/email','/prospection/terrain','/api/prospects','/pieces','/api/acd/'+id+'/demander'],
 apporteur:['/partenaires','/api/partenaires','/pieces'],
 adv:['/adv','/admin/acd','/api/acd/demandes','/api/acd/'+id,'/pieces','/api/partenaires/commandes'],
 comptabilite:['/commissions','/comptabilite','/api/belgique/document','/api/belgique/import','/api/belgique/export'],
 qualite:['/qualite','/api/qualite'],
 equipe:['/equipe'],email:['/email','/api/ovh','/api/gmail','/api/outlook','/popup/email'],
 belgique_lecture:['/belgique','/api/belgique/clients'],
 belgique_centre:['/belgique','/api/belgique/clients'],
 belgique_encodage:['/belgique','/api/belgique/clients'],
 export:['/admin/export'],crm_gestion:['/admin/corbeille'],crm_lecture_globale:[]
};
function permits(key,path){
 if(common.includes(path))return true;
 if(key==='belgique_lecture'&&path==='/belgique/encoder')return false;
 if(key==='crm'&&path.startsWith('/prospection/terrain'))return false;
 if(key==='adv'&&path.endsWith('/demander'))return false;
 return expected[key].some(base=>path===base||path.startsWith(base+'/'));
}
const samples=[...Object.keys(expected).map(k=>[k]),['terrain','crm'],['terrain','apporteur'],['qualite','adv'],['adv','apporteur'],['comptabilite','qualite'],[],admin];
let checked=0;
for(const keys of samples){
 profile=profileOf(...keys);
 for(const [path,method] of routes){
  if(path==='/connexion')continue;
  const authorized=keys===admin||common.includes(path)||keys.some(k=>permits(k,path));
  const label=keys.join('+')+' '+method+' '+path;
  assert.equal(canAccessPath(profile,path,method),authorized,label);
  const response=await proxy(new NextRequest('https://example.test'+path,{method}));
  if(authorized)assert.equal(response.headers.get('x-middleware-next'),'1',label);
  else if(path.startsWith('/api/')||method!=='GET')assert.equal(response.status,403,label);
  else assert.equal(new URL(response.headers.get('location')).pathname,homePath(profile),label);
  assert.equal(canAccessPath({...profile,is_active:false},path,method),false,'inactive '+label);
  checked++;
 }
}
assert.deepEqual(allowedApps(['equipe']),['equipes']);
assert.deepEqual(allowedApps(['export']),['exports']);
assert.deepEqual(allowedApps(['crm_gestion']),['corbeille']);
assert.doesNotMatch(render('/belgique',admin),/Encoder une vente/);
assert.match(render('/belgique',['belgique_centre']),/Encoder une vente/);
assert.match(render('/admin/reservoir',admin),/Fiches attribuées/);
const keys=permissions.PERMISSIONS.map(p=>p.key);
const matrix=routes.filter(([path])=>path!=='/connexion').map(([path,method])=>({
 path,method,bits:keys.reduce((bits,k,i)=>bits|((k==='administration'||permits(k,path))?1<<i:0),0)
}));
for(let mask=0;mask<2**keys.length;mask++){
 const account=profileOf(...keys.filter((k,i)=>mask&(1<<i)));
 assert.ok(canAccessPath(account,homePath(account)));
 for(const {path,method,bits} of matrix){
   const expectedAccess=common.includes(path)||Boolean(mask&bits);
   if(canAccessPath(account,path,method)!==expectedAccess)throw Error(method+' '+path+' '+account.permissions.join(','));
 }
}
console.log('PASS combinaisons de permissions',2**keys.length,'x',matrix.length);
assert.equal(canAccessPath(profileOf('adv','crm_gestion'),'/admin/commerciaux'),false);
assert.equal(canAccessPath(profileOf('qualite'),'/api/belgique/export'),false);
console.log('PASS Atlas modules · '+checked+' contrôles de routage, '+samples.length+' profils · menus et modèles');

const {parseContacts}=compile('src/app/(app)/prospection/terrain/contacts.ts');
const addresses=Array.from({length:27},(_,i)=>'contact'+i+'@example.fr');
const pasted=addresses.map((email,i)=>'"Test, '+i+'" <'+email+'>').join(';\n');
assert.deepEqual(parseContacts(pasted+';\tCONTACT0@example.fr'),{emails:addresses,duplicates:1,error:''});
assert.deepEqual(parseContacts('a@example.fr, b@example.fr\tc@example.fr\r\nd@example.fr').emails,['a@example.fr','b@example.fr','c@example.fr','d@example.fr']);
assert.match(parseContacts('erreur, Nom <valide@example.fr>').error,/erreur/);
assert.match(parseContacts('test@@example.fr').error,/test@@/);
assert.match(parseContacts(Array.from({length:101},(_,i)=>i+'@example.fr').join(';')).error,/100/);
const mixedProfile=profileOf('terrain','apporteur','qualite','belgique_lecture');
assert.equal(homePath(mixedProfile),'/prospection/terrain');
const {OpportunityForm}=compile('src/components/partner-forms.tsx',{...mocks,'./atlas/invoice-photo':{InvoicePhoto:()=>null},'@/lib/supabase/client':{},'@/lib/supabase/storage':{}});
const draft=renderToStaticMarkup(React.createElement(OpportunityForm,{dossier:{id:'draft',details:{
 nom:'Exemple',prenom:'Jean',mail:'ancien@example.fr',tel_mobile:'0600000000',meters:[{identifier:'01234567890123',energy_type:'electricite'}]
}}}));
for(const key of ['company_address','company_postal_code','company_city','signatory_role','signatory_first_name','signatory_last_name','signatory_email','signatory_phone','factures'])
 assert.ok(draft.includes('name="'+key+'"'),key);
for(const value of ['Exemple','Jean','ancien@example.fr','0600000000','01234567890123'])
 assert.ok(draft.includes('value="'+value+'"'),value);
assert.doesNotMatch(draft,/Retirer|name="(naf|segment|tel_fixe)"/);
assert.doesNotMatch(draft,/brouillon/i);assert.equal(draft.match(/type="submit"/g)?.length,1);assert.match(draft,/Demander l’envoi de l’ACD/);
console.log('PASS Terrain - contacts and legacy partner draft, signatory and invoices');
