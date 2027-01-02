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
const mocks={'@/lib/domain/supplier-quote':compile('src/lib/domain/supplier-quote.ts'),'./quotation-board.module.css':{},'next/navigation':nav,'@/lib/permissions':permissions,'@/lib/apps':apps,'./ui':components,'./atlas/ui':components};
mocks['./quote-navigation']=compile('src/components/atlas/quote-navigation.ts',mocks);
mocks['./sales-list']=compile('src/components/atlas/sales-list.tsx',mocks);
mocks['./production-navigation']=compile('src/components/atlas/production-navigation.ts',mocks);
mocks['./personal-tasks']=compile('src/components/atlas/personal-tasks.tsx');
mocks['@/components/notification-bell']=compile('src/components/notification-bell.tsx');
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
for(const path of ['/','/journee','/prospection/terrain','/partenaires','/adv','/pilotage','/admin/commerciaux']){
 assert.match(render(path,admin),/Dossiers de l’équipe/,'Admin shortcut '+path);
 assert.match(render(path,admin),/Suivi des apporteurs/,'Partner overview '+path);
 for(const role of [['crm'],['terrain'],['apporteur'],['adv'],['crm','equipe'],['adv','terrain','qualite']]){
  assert.doesNotMatch(render(path,role),/Dossiers de l’équipe|Suivi des apporteurs/,'Private shortcut '+path);
 }
}
for(const keys of [['crm'],['terrain'],['crm','terrain'],admin]){
  const path=keys.includes('terrain')?'/prospection/terrain':'/journee';
  assert.equal((render(path,keys).match(/aria-label="Mes tâches"/g)||[]).length,1);
}
for(const path of ['/adv','/commissions','/qualite','/partenaires','/admin/commerciaux']){
  assert.doesNotMatch(render(path,admin),/Mes tâches/);
}
assert.equal(canAccessPath(profileOf('terrain'),'/api/taches','DELETE'),false);
for(const keys of [['adv'],['adv','qualite'],['adv','apporteur'],admin]){
 const menu=render('/adv',keys);
 assert.match(menu,/Demandes de cotation/);assert.match(menu,/Attente de cotation/);assert.doesNotMatch(menu,/Cotations apporteurs|Portefeuille|Messagerie/);assert.match(menu,/Commissions/);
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
 harvey:['/api/harvey'],
 crm:['/api/taches','/email','/api/ovh','/popup/email','/agenda','/conversion','/journee','/mes-clients','/prospection','/echeances','/suivi-acd','/pilotage','/outils','/api/outils','/api/prospects','/api/calendar','/popup/prospect','/popup/comparatif','/popup/resiliation','/pieces','/api/acd/'+id+'/demander'],
 terrain:['/api/taches','/api/terrain/opportunites','/api/terrain/envoi','/email','/api/ovh','/popup/email','/prospection/terrain','/api/prospects','/pieces','/api/acd/'+id+'/demander'],
 apporteur:['/partenaires','/api/partenaires','/pieces'],
 adv:['/adv','/api/adv/cotations','/admin/acd','/api/acd/demandes','/api/acd/'+id,'/pieces','/api/partenaires/commandes'],
 comptabilite:['/commissions','/comptabilite','/api/belgique/document','/api/belgique/import','/api/belgique/export'],
 qualite:['/qualite','/api/qualite'],
 equipe:['/equipe'],email:['/email','/api/ovh','/api/gmail','/api/outlook','/popup/email'],
 belgique_lecture:['/belgique','/api/belgique/clients'],
 belgique_centre:['/belgique','/api/belgique/clients'],
 belgique_encodage:['/belgique','/api/belgique/clients'],
 export:['/admin/export'],crm_gestion:['/admin/corbeille'],crm_lecture_globale:[]
};
function permits(key,path){
 if(key==='administration')return path!=='/api/harvey';
 if(path==='/api/belgique/clients/export')return false;
 if(path==='/api/prospects/note-rapide')return key==='crm';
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
  const authorized=!['/api/harvey/veille','/api/atlas/delivery'].includes(path) && (common.includes(path)||keys.some(k=>permits(k,path)));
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
 path,method,bits:['/api/harvey/veille','/api/atlas/delivery'].includes(path)?0:keys.reduce((bits,k,i)=>bits|(permits(k,path)?1<<i:0),0)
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

{
 const {qualityCoverage}=compile('src/lib/quality-coverage.ts');
 const {qualityPopulation,qualityIndex}=compile('src/lib/quality.ts');
 assert.equal(qualityCoverage(0,0).percent,null);
 assert.equal(qualityCoverage(5,1).label,'20 % atteints');
 assert.equal(qualityCoverage(32,3).missing,4);
 assert.equal(qualityCoverage(32,3).formatted,'9,38 %');
 assert.equal(qualityCoverage(127,45).label,'Au-dessus de 20 %');
 assert.equal(qualityCoverage(100001,20000).missing,1);
 const sale={key:'A',supplier:'MEGA',energy:'Elec',mega_id:'42',entry_id:'one',status_class:'Signé'};
 const contracts=[sale,{...sale,status_class:'Effectif'},{...sale,key:'B',entry_id:'two',energy:'Gaz'},{...sale,key:'C',entry_id:'three',mega_id:'43',status_class:'Annulé'}];
 const index=qualityIndex(contracts);
 const done=new Set(['SAISIE:one','MEGA:42:PENDING:ELEC','A','C'].map(sale_reference=>index.resolve({sale_reference})?.key));
 const eligible=qualityPopulation(contracts);
 assert.equal(eligible.length,2);
 assert.equal(eligible.filter(s=>done.has(s.key)).length,1);
 console.log('PASS Qualité · seuil de 20 %, éligibilité et dédoublonnage des ventes');
}
{
 const {AcdRequestForm}=compile('src/components/acd-request-form.tsx');
 const form=renderToStaticMarkup(React.createElement(AcdRequestForm,{openImmediately:true,prospect:{meters:[],siret:'012 345 678 90123'}}));
 for(const html of [draft,form]){
  const field=html.match(/<input[^>]*name="siret"[^>]*>/)?.[0]||'';
  assert.match(field,/required/);assert.match(field,/pattern="\[0-9\]\{14\}"/);
 }
 assert.match(form,/value="012345678"/);
 const acd={id:'req',status:'a_traiter',siret:'01234567890123',siren:'012345678',raison_sociale:'Test',signatory_last_name:'Test',signatory_first_name:'Lou',signatory_email:'test@example.test',signatory_phone:'0102030405'};
 const tables={prospects:{id:'person',assigned_to:'owner',siren:'123456789'},acd_requests:acd,acd_request_meters:[{identifier:'01234567891234',energy_type:'electricite'}]};
 const db={from(name){const filters={};return {
  select(){return this},eq(k,v){filters[k]=v;return this},is(){return this},order(){return name==='acd_request_meters'?{data:tables[name]}:this},limit(){return this},
  maybeSingle(){
   if(name==='acd_requests'){assert.equal(filters.prospect_id,'person');if(filters.id!==acd.id)return {data:null}}
   return {data:tables[name]};
  }
 }}};
 const deps={'@/lib/partners/notifications':{scheduleNotifications:()=>assert.fail('Pas d’alerte pour une demande refusée')},'@/lib/acd-identity':compile('src/lib/acd-identity.ts'),'@/lib/permissions':permissions,'@/lib/auth':{requireProfile:async()=>({id:'owner',permissions:['adv'],is_active:true})},'@/lib/supabase/server':{createClient:async()=>db}};
 const {POST}=compile('src/app/api/acd/[id]/demander/route.ts',deps);
 const ctx={params:Promise.resolve({id:'person'})};
 for(const siret of [undefined,'','012345678','123456789012345','0123456789A123','99999999901234']){
  const result=await POST({json:async()=>({siret})},ctx);
  assert.equal(result.status,400);assert.match((await result.json()).error,/SIRET/);
 }
 const {GET}=compile('src/app/api/acd/[id]/route.ts',deps);
 const pdf=()=>GET(new Request('https://example.test/api/acd/person?demande=req'),ctx);
 const file=await pdf();
 assert.equal(file.status,200);
 assert.match(Buffer.from(await file.arrayBuffer()).toString('latin1'),/SIRET 01234567890123/);
 acd.status='annulee';assert.equal((await pdf()).status,400);
 acd.status='a_traiter';acd.siret=acd.siren;assert.equal((await pdf()).status,400);
 console.log('PASS ACD · SIRET obligatoire, demande précise et PDF');
}
{
 const {AdvDesk}=compile('src/components/atlas/adv-desk.tsx',{...mocks, '@/lib/domain/supplier-quote':compile('src/lib/domain/supplier-quote.ts'),'./supplier-tracking':{SupplierTracking:()=>null},'./comparison-upload':{ComparisonUpload:()=>React.createElement('button',null,'Déposer le comparatif PDF')},'@/components/acd-request-status':{AcdRequestStatus:()=>null}});
 const rows=[{id:'ac1',lead:'prospect',name:'Entreprise test',stage:'ACD demandée',step:1,request:'a_traiter',identifier:'12345678901234',owner:'Lou',url:'/admin/acd?fiche=ac1'}];
 const html=renderToStaticMarkup(React.createElement(AdvDesk,{rows,meters:[],vue:'acd',query:'',today:'2026-12-01'}));
 assert.match(html,/<button[^>]*data-adv-row[^>]*aria-pressed="true"/);
 assert.match(html,/12345678901234/);
 assert.doesNotMatch(html,/\bad(Item|Desk|Top|Info|Scroll)\b/);
 const quotes=['NewCo','SentCo','LegacyCo','DoneCo'].map(name=>({id:name,name,step:2,stage:'Demande de cotation',request:'',url:'/adv/'+name,owner:'Lou',pdf:name==='DoneCo'?{id:'doc'}:null}));
 const facts={SentCo:{tracking:{state:'waiting'}},LegacyCo:{tracking:{state:'review'}},DoneCo:{tracking:{state:'waiting'}}};
 for(const vue of ['cotations','']){
  const output=renderToStaticMarkup(React.createElement(AdvDesk,{rows:quotes,meters:[],facts,vue,query:'',today:'2026-12-01'}));
  assert.match(output,/NewCo/);
  assert.doesNotMatch(output,/SentCo|LegacyCo|DoneCo/);
  assert.doesNotMatch(output,/Déposer le comparatif PDF/);
  if(vue==='cotations')for(const title of ['Demandes de cotation','Attente de cotation','À vérifier','PDF transmis'])assert.ok(output.includes(title+' <small>1</small>'),title);
 }
 for(const [vue,expected] of [['attente-cotation','SentCo'],['cotations-verifier','LegacyCo'],['cotations-transmises','DoneCo']]){
  const output=renderToStaticMarkup(React.createElement(AdvDesk,{rows:quotes,meters:[],facts,vue,query:'',today:'2026-12-01'}));
  for(const record of quotes)assert.equal(output.includes(record.name),expected===record.name,vue);
  assert.equal(output.includes('Déposer le comparatif PDF'),expected!=='LegacyCo');
 }
 console.log('PASS ADV · demandes nouvelles, en attente, à vérifier et déjà transmises isolées');
}

{
 const deal=crypto.randomUUID(),upload=crypto.randomUUID();
 let stage='Demande de cotation',role='qualite',saved=null,raw='pas un PDF',tracking=null;
 const fake={from(table){return {select(){return this},eq(){return this},is(){return this},limit(){return this},
   maybeSingle(){return {data:table==='affaires'?{id:deal,stage}:table==='atlas_quote_followup'?tracking:saved}},
   insert(piece){if(saved)return {error:{code:'23505'}};saved=piece;return {}}
 }},storage:{from(){return {download:async path=>{
   assert.equal(path,'affaires/'+deal+'/'+upload+'-comparatif.pdf');
   return {data:new Blob([raw],{type:'application/pdf'})};
 }}}}};
 const {publishComparison}=compile('src/app/(app)/adv/publish-comparison.ts',{
  '@/lib/auth':{requireProfile:async()=>({id:'worker',permissions:[role],is_active:true})},
  '@/lib/permissions':permissions,'@/lib/supabase/server':{createClient:async()=>fake},
  '@/lib/supabase/storage':compile('src/lib/supabase/storage.ts'),'next/cache':{revalidatePath:()=>{}}
 });
 const share=()=>publishComparison(deal,upload,'Tarifs.pdf');
 assert.match((await share()).error,/réservé/);
 role='adv';
 for(const item of [null,{state:'new'},{state:'review'}]){
  tracking=item;
  assert.match((await share()).error,/Attente de cotation/);
  assert.equal(saved,null);
 }
 tracking={state:'waiting'};
 assert.match((await share()).error,/PDF complet/);
 raw='%PDF-1.6\n%%EOF';stage='Signé';assert.match((await share()).error,/ouverte/);
 assert.equal(saved,null);
 stage='RDV';assert.equal((await share()).id,upload);
 assert.equal(saved.type,'Offre');assert.equal(saved.affaire_id,deal);assert.equal(saved.prospect_id,null);
 tracking=null; // An existing PDF may predate the workflow.
 assert.equal((await share()).id,upload);
 console.log('PASS comparatif ADV · droits, PDF, affaire ouverte et reprise');
}
