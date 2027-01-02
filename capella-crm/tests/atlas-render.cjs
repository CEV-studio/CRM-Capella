const {createServer}=require('node:http'),{spawn}=require('node:child_process'),fs=require('node:fs');
const assert=require('node:assert/strict');
// Use a local Next production build and an ephemeral HTTP fixture. Never point
// this test at a deployed app. No user login data or service keys are needed.
if (!fs.existsSync('.next/BUILD_ID')) throw new Error('Run npm run build first.');
if (process.env.NEXT_PUBLIC_SUPABASE_URL || fs.readdirSync('.').some(f=>/^\.env(?:\.local|\.production(?:\.local)?)?$/.test(f))) {
  throw new Error('Use an isolated checkout built without a Supabase environment.');
}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const id='11111111-2222-4333-8444-555555555555',second='21111111-2222-4333-8444-555555555555',now='2026-12-16T08:30:00Z';
const profile={id,is_active:true,must_change_password:false,full_name:'Compte Démo',email:'atlas@example.test',permissions:['administration'],commission_rate:0.3,role:'admin',created_at:now,labels:[]};
const lead={id,raison_sociale:'Alpha démo',ref:'CE1',assigned_to:id,created_by:id,nom:'Dupont',prenom:'Jean',stage:'Rappels',mail:'contact@example.test',tel_mobile:'0622345678',created_at:now,updated_at:now,next_action:'Rappeler',next_action_date:'2026-12-16',date_fin_contrat:'2027-01-02',custom_fields:{},legacy_sheet:''};
const deal={...lead,commission:1000,commercial_id:id,apporteur_id:second,prospect_id:id,stage:'Signé',date_signature:'2026-03-03',date_entree:'2026-02-02'};
const ledger={affaires:[deal,{...deal,id:second,raison_sociale:'Beta démo',ref:'CE2',commission:300,prospect_id:null,apporteur_id:null,stage:'Demande de cotation',date_signature:null}],profils:[profile],apporteurs:[{id:second,name:'Régie exemple',payment_status:'En attente',commission_rate:0.2}]};
const emptyCounts={toutes:0,retard:0,zeroDouze:0,douzeDixHuit:0,plusTard:0};
const owner={id,owner_id:id,company_name:'Partenaire démo',siret:'12345678901234',acd_status:'archivee',prospect_id:second,created_at:now,updated_at:now,details:{},meters:[],documents:[]};
const tables={profiles:[profile],terrain_origins:[{prospect_id:id,author_id:id}],affaires:ledger.affaires,prospects:[lead],partner_dossiers:[owner],field_visits:[{id,prospect_id:id,author_id:id,outcome:'Contacté',visited_on:'2026-12-15',created_at:now,note:''}],quality_reviews:[{id,activity_name:'Test',agent_name:'Agent test',reviewed_at:now,reviewer_id:id,created_at:now,agent_centre:'Centre',score_percent:85,answers:Object.fromEntries(Array.from({length:18},(_,i)=>[String(i+8),{kind:'score',score:4}])),sale_reference:'Référence',sale_key:'test',identification:{},controller_name:'Demo',condition_context:{},grave_faults:[],max_score:50,score_sum:44,applicable_count:25,status:'Fait'}],reservoir_echeances:[lead],apporteurs:ledger.apporteurs,acd_requests:[{id,prospect_id:id,requested_by:id,status:'terminee',raison_sociale:'Client test',submitted_at:now,signatory_email:'contact@example.test',signatory_phone:'0102030405'}]};
const rpcs={atlas_france_ledger:ledger,atlas_terrain_total:20,adv_directory:[profile],be_production_read_scoped:{contracts:[],tracking:[],history:[],encoding:{agent_ref:'TEST',centre:'TILIRA'}},crm_deadlines_page:{counts:emptyCounts,rows:[],totalPages:1,total:0,today:'2026-12-16'},crm_prospect_summary:{stages:[],owners:[],upcoming:0},atlas_reservoir_powers:[{puissance:'12 kVA',total:8322}]};
const previous='31111111-2222-4333-8444-555555555555';
function partnerNetwork({p_owner:owner,p_bucket:step,p_search:search,p_page:page}){
 const names={[id]:'Régie Démo',[second]:'Camille Test',[previous]:'Alex Exemple'};
 const files=[
  {id:second,partner:id,deal:second,partner_owner:previous,company:'Centrale Démo',ref:'CE4',stage:'Demande de cotation',bucket:'review'},
  {id:'partnerA',partner:id,partner_owner:id,company:'Delta Énergies',ref:'CE1',stage:'ACD',bucket:'ready'},
  {id:'partnerB',partner:id,partner_owner:previous,company:'Atelier historique',ref:'CE3',bucket:'archive'},
 ].map(r=>({...r,person:names[r.partner_owner],changed:now,channel:'apporteur'}));
 const people=Object.entries(names).map(([user,full_name])=>{
  const own=files.filter(r=>r.partner_owner===user);
  const number=step=>own.filter(r=>r.bucket===step).length;
  return {id:user,full_name,access_state:user===previous?'archived':'enabled',total:own.length,active:own.length-number('archive'),
   archives:number('archive'),leads:0,acds:number('ready'),quotes:0,waiting:0,review:number('review'),shared:0,contracts:0,signed:0,lost:0};
 });
 const found=files.filter(r=>(!owner||owner===r.partner_owner)&&(!step||step===r.bucket||step==='active'&&r.bucket!=='archive'||step==='acds'&&r.bucket==='ready')&&(!search||(r.company+' '+r.ref+' '+r.person).includes(search)));
 return {totals:{all:3,apporteur:3,crm:0,terrain:0},people,count:found.length,rows:found.slice((page-1)*25,page*25)};
}
function teamFixture(query){
 const {p_channel:channel,p_owner:owner,p_bucket:step,p_search:search,p_page:page}=query;
 if(channel==='network')return partnerNetwork(query);
 const names={[id]:profile.full_name,[second]:'Camille Test'};
 const files=[
  {id:second,deal:second,owner:id,company:'Beta démo',ref:'CE2',stage:'Demande de cotation',channel:'terrain',bucket:'quote'},
  {id,partner:id,owner:second,company:'Delta Énergies',ref:'CE1',stage:'ACD',channel:'apporteur',bucket:'acd'},
  ...Array.from({length:27},(_,i)=>({id:'lead'+i,lead:id,owner:second,company:'Société test '+i,ref:'P'+i,stage:'Rappel',channel:'crm',bucket:'lead'}))
 ].map(r=>({...r,person:names[r.owner],changed:now}));
 const count=rows=>Object.fromEntries(['all','crm','terrain','apporteur'].map(c=>[c,rows.filter(r=>c==='all'||r.channel===c).length]));
 const team=files.filter(r=>!channel||r.channel===channel);
 const people=Object.entries(names).map(([user,full_name])=>{
  const own=team.filter(r=>r.owner===user);
  const number=step=>own.filter(r=>r.bucket===step).length;
  return {id:user,full_name,total:own.length,active:own.length-number('lead'),leads:number('lead'),acds:number('acd'),quotes:number('quote'),waiting:0,review:0,shared:0,contracts:0,signed:0,lost:0};
 });
 const found=team.filter(r=>(!owner||owner===r.owner)&&(!step||step===r.bucket||step==='active'&&r.bucket!=='lead'||step==='acds'&&r.bucket==='acd')&&(!search||(r.company+' '+r.ref).includes(search)));
 return {totals:count(files),owner_totals:count(files.filter(r=>r.owner===owner)),people,count:found.length,rows:found.slice((page-1)*25,page*25)};
}
rpcs.atlas_pipeline={requests:tables.acd_requests,affaires:ledger.affaires,leads:[lead],files:[],appointments:[],sleeping:[]};
rpcs.atlas_follow_up={planning:1,reminders:1,renewals:1,total:1,page:1,items:[{...lead,name:'Atelier test',owner:'Camille',meters:[{number:'12345678901234',energy:'gaz',end:'2027-01-31'}]}]};
rpcs.atlas_roster={items:[lead],counts:[1,0,1,0,0,0,0],page:1,due:1};
rpcs.atlas_visits_page={items:[{...lead,open:true,outcome:'Contacté',visits:1}],statuses:['Contacté'],page:1,pages:1,total:1,active:1,fresh:0,due:1,late:1,matches:1};
let calls=[];
const sales=process.env.ATLAS_SALES==='1'?require('./atlas-sales.cjs')({profile,lead,tables,rpcs}):null;
const submitted=[];
const api=createServer(async (req,res)=>{
 let u=new URL(req.url,'http://127.0.0.1'),p=u.pathname,k=p.split('/').pop(),v=u.searchParams;
 if(process.env.ATLAS_BENCH==='1'){
  await sleep(k==='prospects'&&v.has('or')?450:60);
 }
 let data=p==='/auth/v1/user'?{id}:p.includes('/rpc/')?(k in rpcs?rpcs[k]:[]):tables[k]??[];
 if(sales){
  await sleep(60);
  data=await sales.handle(k,v,req,data);
 }
 if(k==='prospects'&&v.get('select')==='id'&&v.has('or')){
  const forward=v.get('order')==='created_at.asc,id.asc';
  const op=forward?'gt':'lt';
  data=v.get('deleted_at')==='is.null'&&v.get('created_at')===op+'e.'+now&&
   v.get('or')==='(created_at.'+op+'.'+now+',and(created_at.eq.'+now+',id.'+op+'.'+id+'))'
   ?[{id:forward?previous:second}]:[];
 }
 if(k==='atlas_quote_followup'&&v.has('affaire_id')&&v.get('affaire_id').startsWith('eq.'))data=data.filter(t=>'eq.'+t.affaire_id===v.get('affaire_id'));
 if(k==='atlas_be_submit'){
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  submitted.push(JSON.parse(Buffer.concat(chunks).toString()));
 }
 if(k==='atlas_team_overview'){
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  data=teamFixture(JSON.parse(Buffer.concat(chunks).toString()));
 }
 if(k==='atlas_track_quote'){
  const chunks=[];for await(const chunk of req)chunks.push(chunk);
  const fields=JSON.parse(Buffer.concat(chunks).toString());
  data=fields.p_revision+1;
  tables.atlas_quote_followup=[...tables.atlas_quote_followup.filter(t=>t.affaire_id!==fields.p_deal),
    {affaire_id:fields.p_deal,state:fields.p_state,revision:data,changed_at:now}];
 }
 if(k==='atlas_personal_tasks'){
   const rows=tables.atlas_personal_tasks??=[];
   const body=[];
   for await(const part of req)body.push(part);
   const fields=body.length?JSON.parse(Buffer.concat(body)):null;
   const hit=rows.filter(row=>['id','owner_id','revision','done'].every(field=>!v.has(field)||v.get(field)==='eq.'+row[field]));
   if(req.method==='POST'){
     const item={...fields,revision:1,done:false};
     if(rows.some(row=>row.id===item.id)){
       res.writeHead(409,{'content-type':'application/json'});res.end('{"code":"23505"}');return;
     }
     rows.push(item);data=[item];
   }else{
     data=hit;
     if(req.method==='PATCH')for(const row of hit)Object.assign(row,fields,{revision:row.revision+1});
     if(req.method==='DELETE')tables.atlas_personal_tasks=rows.filter(row=>!hit.includes(row));
   }
 }
 if(k==='affaires'&&v.get('id')==='eq.'+id)data=[deal];
 if(k==='affaires'&&v.get('id')==='eq.'+second)data=[ledger.affaires[1]];
 if(k==='prospects'&&v.get('stage')==='eq.DDF trop éloignée')data=[];
 if(['field_visits','terrain_origins','terrain_opportunities'].includes(k)&&!['administration','terrain'].some(v=>profile.permissions.includes(v)))data=[];
 if(Array.isArray(data)){
  const start=+v.get('offset')||0,limit=+(v.get('limit')||1000);
  res.setHeader('content-range','0-'+(data.length-1)+'/'+data.length);
  data=data.slice(start,start+limit);
  if(req.headers.accept?.includes('object'))data=data[0]??null;
 }
 const body=JSON.stringify(data);calls.push([k,body.length]);
 res.setHeader('content-type','application/json'); res.end(body);
});
const listen=server=>new Promise(r=>server.listen(0,'127.0.0.1',()=>r(server.address().port)));
const b64=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
const exp=Math.floor(Date.now()/1000)+3600;
const session={access_token:[b64({alg:'HS256',typ:'JWT'}),b64({sub:id,exp,role:'authenticated'}),b64('test')].join('.'),refresh_token:'test',expires_at:exp,user:{id}};
const cookie={name:'sb-127-auth-token',value:'base64-'+b64(session)};
(async()=>{
 const mock=await listen(api);const portServer=createServer();const port=await listen(portServer);await new Promise(r=>portServer.close(r));
 const base='http://127.0.0.1:'+port;
 const app=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'start','-H','127.0.0.1','-p',String(port)],{windowsHide:true,env:{...process.env,GMAIL_TOKEN_ENCRYPTION_KEY:'test-key',MICROSOFT_CLIENT_ID:'00000000-0000-0000-0000-000000000001',MICROSOFT_CLIENT_SECRET:'fixture-secret',MICROSOFT_TENANT_ID:'organizations',MICROSOFT_REDIRECT_URI:'http://localhost:'+port+'/api/outlook/callback',NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:'+mock,NEXT_PUBLIC_SUPABASE_ANON_KEY:'test',SUPABASE_SERVICE_ROLE_KEY:'test',NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','pipe','pipe']});
 let errors=''; app.stderr.on('data',d=>errors+=d); app.stdout.on('data',()=>{});
 const test=async route=>{
 const before=performance.now();calls=[];errors='';
 const r=await fetch(base+route.replaceAll('[id]',id),{redirect:'manual',headers:{cookie:cookie.name+'='+cookie.value}});
 const first=Math.round(performance.now()-before);
 const html=await r.text();
 const fail=r.status>=400||!html.includes('NEXT_REDIRECT')&&(html.includes('digest\\":\\"')||html.includes('NEXT_HTTP_ERROR_FALLBACK'));
 return {route,status:r.status,redirect:r.headers.get('location'),h:html.match(/<h1.*?>(.*?)<\/h1>/)?.[1]?.slice(0,45),size:html.length,first,t:Math.round(performance.now()-before),requests:calls.length,bytes:calls.reduce((n,x)=>n+x[1],0),fail,error:errors.slice(0,170)};
 };
 try{
 for(let i=0;i<80;i++){try{await fetch(base+'/atlas/original.css');break}catch{await sleep(150)}}
 for(const name of ['original','adjust']){
   const style=await fetch(base+'/atlas/'+name+'.css?v=fixture');
   assert.equal(style.status,200);
   assert.match(style.headers.get('cache-control')||'',/max-age=86400/);
   await style.arrayBuffer();
 }
 const sw=await fetch(base+'/atlas-sw.js');
 assert.match(sw.headers.get('cache-control')||'',/no-store/);
 await sw.arrayBuffer();
 if(sales){
  await sales.run({base,cookie,test,calls:()=>calls});
  return;
 }
 if(process.env.ATLAS_BENCH==='1'){
  await require('./atlas-bench.cjs')({base,cookie,profile,lead,tables,rpcs,test,calls:()=>calls});
  return;
 }
 await require('./belgium-exports.cjs')({base,cookie,profile,tables,rpcs,id,second});
 if(process.env.ATLAS_EXPORTS_ONLY==='1')return;
 if(process.env.ATLAS_B2C==='1'){
  await require('./belgium-atlas.cjs')({base,cookie,profile,tables,rpcs,id,second,submitted});return;
 }
 // OAuth stops at the Microsoft redirect. Never send test credentials to Microsoft.
 {
   const route=(path,method="GET")=>fetch(base+path,{method,redirect:"manual",headers:{cookie:cookie.name+"="+cookie.value}});
   const permissions=profile.permissions;
   const quoteData=actor=>fetch(base+'/api/adv/cotations',{redirect:'manual',headers:{cookie:cookie.name+'='+cookie.value,'x-atlas-account':actor}});
   const tasks=(payload,actor=id,origin=base)=>fetch(base+'/api/taches',{
     method:payload?'POST':'GET',headers:{cookie:cookie.name+'='+cookie.value,origin,
       'x-atlas-account':actor,'content-type':'application/json'},
     body:payload?JSON.stringify(payload):undefined,redirect:'manual'
   });
   const task={id:second,title:'Relance',action:'add',due_on:null};
   profile.permissions=['crm'];
   const neighbours=account=>fetch(base+'/api/prospects/'+id+'/voisins',{redirect:'manual',
     headers:{cookie:cookie.name+'='+cookie.value,'x-atlas-account':account}});
   assert.equal((await neighbours(second)).status,403);
   const nav=await neighbours(id);
   assert.equal(nav.status,200);
   assert.match(nav.headers.get('cache-control'),/private, no-store/);
   assert.deepEqual(await nav.json(),{previousId:previous,nextId:second});
   assert.equal((await quoteData(id)).status,403);
   assert.equal((await tasks(null,second)).status,403);
   assert.equal((await tasks(task,id,'https://example.test')).status,403);
   assert.equal((await tasks({...task,due_on:'2026-02-31'})).status,400);
   assert.equal((await tasks({...task,title:'    '})).status,400);
   assert.equal((await tasks({...task,owner_id:second})).status,201);
   assert.equal(tables.atlas_personal_tasks[0].owner_id,id);
   assert.equal((await tasks(task)).status,200,'network retry');
   profile.permissions=['terrain'];
   assert.equal((await neighbours(id)).status,403);
   const all=await tasks();
   assert.match(all.headers.get('cache-control'),/no-store/);
   assert.equal((await all.json()).count,1);
   const toggle={id:second,action:'check',done:true,revision:1};
   assert.equal((await tasks(toggle)).status,200);
   assert.equal((await tasks(toggle)).status,409,'stale tab');
   assert.equal((await tasks({id:second,action:'remove',revision:2})).status,200);
   profile.permissions=['adv'];
   assert.equal((await quoteData(second)).status,403);
   const snapshot=await quoteData(id);
   assert.equal(snapshot.status,200);
   assert.match(snapshot.headers.get('cache-control'),/private, no-store/);
   const quotes=(await snapshot.json()).rows;
   assert.ok(quotes.length&&quotes.every(row=>row.step===2));
   console.log('PASS ADV · actualisation privée limitée aux cotations du profil habilité');
   assert.equal((await tasks()).status,403);
   assert.equal((await tasks(task)).status,403);
   console.log('PASS Mes tâches · session, origine, date, création unique, changement de module et conflits');

   profile.permissions=["email","terrain"];
   for(const role of ["crm","terrain"]){
     profile.permissions=[role];
     const result=await fetch(base+"/api/ovh/connect",{method:"POST",headers:{cookie:cookie.name+"="+cookie.value,origin:base},body:new URLSearchParams({address:"invalid@example.test",password:"fixture"})});
     assert.equal(result.status,400);
     assert.match((await result.json()).error,/smart-electricite/);
     assert.equal((await route("/api/ovh/connect","POST")).status,403);
   }
   profile.permissions=["email","terrain"];
   const start=await route("/api/outlook/connect");
   const authorize=new URL(start.headers.get("location"));
   assert.equal(authorize.host,"login.microsoftonline.com");
   assert.equal(authorize.searchParams.get("code_challenge_method"),"S256");
   assert.ok(!authorize.href.includes("fixture-secret"));
   assert.match(start.headers.get("set-cookie"),/outlook_oauth=.*HttpOnly/i);
   assert.equal((await route("/api/outlook/connect?mode=shared")).status,403);
   assert.equal((await route("/api/outlook/disconnect","POST")).status,403);
   const rejected=await route("/api/outlook/callback?state=wrong&code=example");
   assert.ok(rejected.headers.get("location").includes("outlook=refuse"));
   profile.permissions=["adv"];
   assert.equal((await route("/api/outlook/connect")).status,403);
   profile.permissions=permissions;
   console.log("PASS Outlook redirect, cookie, ownership and permission checks");
 }
 // Exercise the HTTP server, including Server Component serialization. A
 // successful static build or a route guard alone cannot catch these failures.
 const routes=[
  "/admin/supervision",
  "/admin/acd",
  "/admin/boites-email",
  "/admin/centres",
  "/admin/commerciaux",
  "/admin/corbeille",
  "/admin/emails",
  "/admin/equipes",
  "/admin/export",
  "/admin",
  "/admin/produits",
  "/admin/profils-supprimes",
  "/admin/reservoir",
  "/adv/[id]",
  "/adv/apporteurs/cotations",
  "/adv/apporteurs/dossiers/[id]",
  "/adv/apporteurs/portefeuille",
  "/adv",
  "/agenda",
  "/belgique/encoder",
  "/belgique",
  "/commissions",
  "/comptabilite/belgique",
  "/conversion/[id]",
  "/conversion/nouvelle",
  "/conversion",
  "/echeances",
  "/email",
  "/equipe",
  "/journee",
  "/mes-clients",
  "/notifications",
  "/outils/comparatif?prospect=[id]",
  "/outils/resiliation?prospect=[id]",
  "/",
  "/parametres",
  "/partenaires/cotations",
  "/partenaires/dossiers/[id]",
  "/partenaires/opportunites/nouvelle",
  "/partenaires/opportunites",
  "/partenaires",
  "/partenaires/portefeuille",
  "/partenaires/suivi-acd",
  "/pilotage",
  "/pilotage?vue=dossiers",
  "/pilotage?vue=dossiers&canal=terrain",
  "/pilotage?vue=apporteurs",
  "/pilotage?vue=apporteurs&personne="+previous+"&etape=active",
  "/prospection/[id]/modifier",
  "/prospection/[id]",
  "/prospection/nouveau",
  "/prospection",
  "/prospection?vue=suivi&status=rappels",
  "/prospection/terrain?vue=suivi&status=echeances",
  "/prospection/terrain",
  "/qualite/[id]",
  "/qualite/agents",
  "/qualite/agents/ventes",
  "/qualite/nouveau",
  "/qualite",
  "/qualite/ventes",
  "/suivi-acd",
  "/changer-mot-de-passe",
  "/connexion",
  "/popup/comparatif/[id]",
  "/popup/email/[id]",
  "/popup/prospect/[id]",
  "/popup/resiliation/[id]",
  "/conversion?vue=comparatifs",
  "/conversion?vue=resultats",
  "/admin/reservoir?vue=distribution",
  "/admin/reservoir?vue=import",
  "/admin/reservoir?vue=attribuees",
  "/admin/reservoir?echeance=8mois",
  "/journee?vue=detail",
  "/adv/[id]?vue=contact",
  "/commissions?annee=2026&mois=3",
  "/qualite/agents?centre=Centre",
  "/prospection/terrain?vue=visites&status=NRP",
  "/admin/reservoir?vue=sources",
  "/qualite?vue=reviews",
  "/qualite?vue=coaching",
  "/commissions?vue=reglements",
  "/comptabilite/belgique?tab=ledger",
  "/comptabilite/belgique?tab=contracts",
  "/comptabilite/belgique?tab=billing",
  "/comptabilite/belgique?tab=cycles",
  "/comptabilite/belgique?tab=imports",
  "/adv?vue=cotations",
  "/adv?vue=attente-cotation",
  "/adv?vue=cotations-verifier",
  "/adv?vue=cotations-transmises",
  "/adv?vue=contrats",
  "/adv?vue=historique",
  "/adv?vue=commissions",
  "/partenaires?etape=1",
  "/partenaires?etape=3",
  "/partenaires?vue=portefeuille",
  "/partenaires?vue=commissions",
  "/belgique?tab=clients",
  "/belgique?tab=agents",
  "/prospection/terrain?vue=visites",
  "/prospection/terrain?vue=lot",
  "/prospection/terrain?vue=opportunites",
  "/prospection/terrain?vue=opportunite",
  "/prospection/terrain?vue=affaire&retour=opportunites&id=[id]",
  "/prospection/terrain?vue=acd",
  "/prospection/terrain?vue=cotations",
  "/prospection/terrain?vue=contrats",
  "/prospection/terrain?vue=portefeuille",
  "/prospection/terrain?vue=commissions",
  "/prospection/terrain?vue=nouvelle",
  "/prospection/terrain?vue=fiche&id=[id]",
  "/prospection/terrain?vue=affaire&id=[id]",
  "/prospection/terrain?vue=retours",
  "/prospection?groupe=2&lot=2",
  "/prospection?vue=detail",
  "/prospection?vue=kanban",
  "/prospection?q=Demo",
  "/conversion?vue=detail",
  "/echeances?vue=avenir",
  "/echeances?vue=veille",
  "/echeances?vue=detail",
  "/belgique?tab=contracts",
  "/belgique?view=month",
  "/partenaires?vue=detail",
  "/comptabilite/belgique?view=month",
  "/comptabilite/belgique?view=global",
  "/qualite/agents/ventes?vue=toutes",
  "/qualite/agents/ventes?vue=controles",
  "/adv?vue=detail"
];
 const redirects=new Set(['/admin','/belgique/encoder','/partenaires/suivi-acd','/qualite/agents/ventes','/qualite/ventes','/changer-mot-de-passe','/connexion','/belgique?tab=contracts','/qualite/agents/ventes?vue=toutes','/qualite/agents/ventes?vue=controles']);
 const expectedTitles={'/commissions':'Commissions France','/comptabilite/belgique':'Comptabilité Belgique','/qualite/agents':'Suivi des agents','/commissions?vue=reglements':'Règlements des apporteurs'};
 for(const route of routes) {
   const result=await test(route);
   if(route==='/prospection/[id]'){
     assert.equal(calls.filter(([k])=>k==='prospects').length,1,'no hidden navigation queries');
     assert.ok(!calls.some(([k])=>['calendar_accounts','email_messages','contact_entreprises','affaires'].includes(k)));
     const expanded=await test('/prospection/[id]?fiche=1');
     assert.ok(expanded.status===200&&!expanded.fail);
     assert.ok(calls.some(([k])=>k==='email_messages'),'full history on demand');
   }
   if(route==='/prospection/terrain?vue=affaire&id=[id]'){
     assert.equal(calls.filter(([k])=>k==='affaires').length,1);
     assert.equal(calls.filter(([k])=>k==='terrain_origins').length,1);
   }
   assert.ok(!result.fail,JSON.stringify(result));
   if(route==='/adv/apporteurs/cotations'||route==='/adv/apporteurs/portefeuille'){
     assert.equal(result.status,307,route);
     assert.equal(new URL(result.redirect,base).href,base+'/adv?vue='+(route.endsWith('cotations')?'cotations':'historique'));
   }else if(!redirects.has(route))assert.equal(result.status,200,route);
   if(expectedTitles[route])assert.equal(result.h,expectedTitles[route],route);
   if(route.startsWith('/admin/reservoir?vue=import')||route.startsWith('/admin/reservoir?vue=sources'))assert.ok(!calls.some(([k])=>k==='atlas_reservoir_powers'||k==='reservoir_disponible'),route);
 }
 const restricted=[
   [['comptabilite'],'/commissions'],[['comptabilite'],'/comptabilite/belgique'],
   [['adv'],'/adv'],[['adv'],'/adv?vue=cotations'],[['adv'],'/adv?vue=attente-cotation'],[['qualite'],'/qualite/agents'],[['apporteur'],'/partenaires'],
   [['crm','equipe'],'/pilotage'],[['terrain'],'/prospection/terrain?vue=acd'],
   [['terrain'],'/prospection/terrain?vue=opportunites'],[['terrain'],'/prospection/terrain?vue=opportunite'],
   [['terrain','apporteur'],'/prospection/terrain?vue=opportunites'],
   [['belgique_encodage'],'/belgique/encoder']
 ];
 for(const [keys,route] of restricted){
   profile.permissions=keys;
   profile.role='commercial';
   const result=await test(route);
   assert.ok(result.status===200&&!result.fail,JSON.stringify(result));
   assert.equal((await test('/admin/commerciaux')).status,307,route);
   assert.equal((await test('/admin/supervision')).status,307,route);
   const partners=await test('/pilotage?vue=apporteurs&personne='+previous);
   assert.notEqual(partners.h,'Suivi des apporteurs',route);
   assert.ok(!calls.some(([k])=>k==='atlas_team_overview'),route);
   const privateView=await test('/pilotage?vue=dossiers');
   assert.notEqual(privateView.h,'Dossiers de l’équipe',route);
   assert.ok(!calls.some(([k])=>k==='atlas_team_overview'),route);
 }
profile.permissions=['comptabilite'];profile.role='commercial';
const header=['id','EAN','Agent','Statut','nom','prenom','DateInscription','Type de paiement','contract_type'];
const report=[header,['12','541449020000073142','houssamterazi','Contrat effectif','Test','Client','10/17/26 11:35','Domiciliation complète','Elec'],['12','541449020000073159','houssamterazi','En salle d’attente','Test','Client','10/17/26 11:35','Domiciliation partielle','Gaz']];
const ExcelJS=require('exceljs');const wb=new ExcelJS.Workbook();wb.addWorksheet('Registre de facturation').addRows(report);
const ff=new FormData();ff.append('file',new Blob([await wb.xlsx.writeBuffer()]),'report.xlsx');ff.append('kind','report');ff.append('date','2026-10-20');
const rr=await fetch(base+'/api/belgique/import',{method:'POST',headers:{cookie:cookie.name+'='+cookie.value},body:ff});
let preview=await rr.text();
console.log('PASS Excel preview',rr.status);
assert.equal(rr.status,200);assert.equal(JSON.parse(preview).count,2);
 // Regression budget for the rendered contact list, independent of total history size.
 profile.permissions=['terrain'];profile.role='commercial';
 const items=Array.from({length:25},(_,i)=>({id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),
  raison_sociale:'Client test '+i,mail:'test'+i+'@example.org',next_action:'Rappeler',next_action_date:'2026-12-16',
  visits:5,open:true,outcome:'Contacté'}));
 rpcs.atlas_visits_page={...rpcs.atlas_visits_page,items,total:250,active:250,pages:10,matches:250};
 const visits='/prospection/terrain?vue=visites';
 await test(visits);
 const timings=[];
 for(let i=0;i<3;i++){
  const result=await test(visits);
  assert.ok(result.status===200&&!result.fail&&result.size<180000&&result.bytes<18000,JSON.stringify(result));
  assert.equal(calls.filter(([name])=>name==='atlas_visits_page').length,1);
  assert.ok(!calls.some(([name])=>name==='field_visits'||name==='prospects'));
  timings.push(result.t);
  if(i===2)console.log('PASS Terrain budget',JSON.stringify({...result,t:timings.sort((a,b)=>a-b)[1]}));
 }
 if(process.env.ATLAS_LOAD_TEST==='1'){
  const rounds=process.env.ATLAS_REPEAT_LOAD==='1'?3:1;
  for(let n=0;n<rounds;n++){
   if(n)await sleep(1000);
   const results=await Promise.all(Array.from({length:50},()=>test(visits)));
   assert.ok(results.every(r=>r.status===200&&!r.fail));
   console.log('PASS 50 concurrent pages (local fixture), p95 ms',results.map(r=>r.t).sort((a,b)=>a-b)[47]);
  }
 }
 if(process.env.ATLAS_BROWSER==='1'){
  const {chromium}=require('playwright-core');
  const channel=process.env.ATLAS_CHANNEL||'chrome';
  const browser=await chromium.launch({channel,headless:true});
  console.log(channel,browser.version());
  try{
   for(const role of ['terrain','crm','adv','administration']){
    profile.permissions=[role];profile.role=role==='administration'?'admin':'commercial';
    const ctx=await browser.newContext({viewport:role==='terrain'?{width:390,height:840}:{width:1400,height:910},serviceWorkers:'block'});
    await ctx.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
    await ctx.addCookies([{...cookie,url:base}]);
    const page=await ctx.newPage();page.setDefaultTimeout(7500);
    const crashes=[];page.on('pageerror',err=>crashes.push(err.message.slice(0,200)));
    if(role==='terrain'||role==='crm'){
     const url=role==='terrain'?'/prospection/terrain':'/prospection';
     await page.goto(base+url);
     const button=(name)=>page.getByRole('button',{name,exact:true});
     const openTasks=async()=>{
       await button('Mes tâches').click();
       await page.getByRole('dialog',{name:'Mes tâches'}).waitFor();
     };
     const label='Préparer le comparatif';
     const item=page.getByRole('checkbox',{name:label});
     await openTasks();
     await page.getByRole('textbox',{name:'Nouvelle tâche'}).fill(label);
     await page.getByLabel('Échéance facultative').fill('2025-03-01');
     await button('Ajouter').click();
     await item.waitFor();
     await page.getByText('En retard',{exact:false}).first().waitFor();
     assert.equal(await page.locator('dialog.personalSheet').evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
     await button('Fermer les tâches').click();
     assert.equal(page.url(),base+url);
     await page.reload();await openTasks();
     await item.waitFor();
     await button('Modifier '+label).click();
     await page.getByRole('textbox',{name:'Modifier la tâche'}).fill('Vérifier le comparatif');
     await button('Enlever la date').click();
     await button('Enregistrer').click();
     const edited=page.getByRole('checkbox',{name:'Vérifier le comparatif'});
     await edited.click();
     await page.getByText('Tâche terminée.').waitFor();
     await page.getByRole('button',{name:/^Terminées/}).click();
     assert.equal(await edited.isChecked(),true);
     await edited.click();
     await page.getByText('Tâche rouverte.').waitFor();
     await page.getByRole('button',{name:/^À faire/}).click();
     await button('Supprimer Vérifier le comparatif').click();
     await button('Annuler').click();
     await button('Supprimer Vérifier le comparatif').click();
     await button('Supprimer').click();
     await page.getByText('Vous êtes à jour').waitFor();
     await page.keyboard.press('Escape');
     assert.equal(page.url(),base+url);
     console.log('PASS Mes tâches · parcours complet',role);

     await page.getByRole('link',{name:/Échéances à 8 mois/}).first().click();
     await page.getByRole('heading',{name:'Relances et échéances'}).waitFor();
     assert.equal(new URL(page.url()).pathname,url);
     await page.getByRole('link',{name:/Rappels sans action/}).first().click();
     await page.waitForURL(/status=rappels/);
     const target=page.getByRole('link',{name:/Ouvrir la fiche/}).first();
     const path=await target.getAttribute('href');
     assert.ok(path.startsWith(role==='terrain'?url+'?vue=fiche&retour=suivi':url+'/'+id));
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false,'Mobile overflow '+role);
    }else if(role==='adv'){
     // All four views share one authorized snapshot, even with multiple legacy rows.
     {
      const items=Array.from({length:9},(_,i)=>({...ledger.affaires[1],id:'a1111111-2222-4333-8444-55555555555'+i,ref:'TEST'+i,raison_sociale:'Dossier démo '+i,prospect_id:i===3||i===6?null:id}));
      tables.atlas_quote_followup=items.slice(0,8).map((a,i)=>({affaire_id:a.id,revision:1,state:i===0?'new':i===1?'waiting':'review',changed_at:now}));
      tables.partner_quotes=[{affaire_id:items[4].id,dossier_id:second,meters:[{identifier:'01234567890123',energy_type:'electricite'}],quote_date:'2026-12-30'}];
      rpcs.atlas_pipeline.affaires=items;
      rpcs.atlas_pipeline.files=[{id,affaire_id:items[8].id,file_name:'test.pdf',created_at:now}];
      const start=calls.length;
      await page.goto(base+'/adv?vue=cotations-verifier');
      const nav=page.getByRole('navigation',{name:'Suivi des cotations'});
      const rows=page.locator('article.pricingLine');
      const views=['cotations','attente-cotation','cotations-verifier','cotations-transmises'];
      async function expectTab(index,n=index===2?6:1){
       const href='/adv?vue='+views[index];
       await nav.locator('a[aria-current="page"][href="'+href+'"]').waitFor();
       assert.equal(page.url(),base+href);
       assert.equal(await rows.count(),n);
      }
      await expectTab(2);
      assert.ok(!calls.slice(start).some(([k])=>k==='pieces_jointes'));
      let requests=0;
      const count=req=>{if(new URL(req.url()).pathname==='/adv')requests++};
      page.on('request',count);
      for(const index of [1,2,0,3,2,1,0]){
       await nav.getByRole('link').nth(index).click();
       await expectTab(index);
      }
      await page.goBack();
      await expectTab(1);
      await page.goForward();
      await expectTab(0);
      await page.getByRole('button',{name:'Attente de cotation',exact:true}).click();
      await expectTab(1);
      await page.setViewportSize({width:390,height:840});
      await nav.getByRole('link').nth(2).click();
      await expectTab(2);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false,'Mobile overflow review');
      assert.equal(requests,0,'Changing quotation tabs must not reload /adv');
      assert.equal(calls.slice(start).filter(([k])=>k==='atlas_pipeline').length,1);
      await page.setViewportSize({width:1400,height:910});
      // Hold the response: the user must still be able to navigate, even offline.
      let release;
      const gate=new Promise(resolve=>{release=resolve});
      const api='**/api/adv/cotations';
      let reads=0;
      await page.route(api,async route=>{reads++;await gate;await route.continue()},{times:1});
      tables.atlas_quote_followup[2].state='new';
      const refresh=page.getByRole('button',{name:'Actualiser',exact:true});
      await refresh.click();
      try{
       await page.getByRole('button',{name:'Actualisation…',exact:true}).waitFor();
       await nav.getByRole('link').nth(0).click();
       await expectTab(0);
      }finally{release()}
      await nav.getByRole('link',{name:/À vérifier 5/}).waitFor();
      await expectTab(0,2);
      assert.equal(reads,1);
      assert.equal(requests,0);
      page.off('request',count);
      await page.route(api,route=>route.fulfill({status:503,body:''}),{times:1});
      await refresh.click();
      await page.getByText(/Actualisation impossible/).waitFor();
      await nav.getByRole('link').nth(2).click();
      await expectTab(2,5);
      await refresh.click();
      await page.getByText(/Actualisation impossible/).waitFor({state:'hidden'});
      await refresh.waitFor();
      await expectTab(2,5);
      const review=rows.filter({hasText:'TEST3'});
      await review.getByRole('button',{name:'Déjà envoyée'}).click();
      await review.getByRole('button',{name:'Confirmer'}).click();
      await page.waitForURL(base+'/adv?vue=attente-cotation&dossier='+items[3].id);
      await page.locator('article[data-focused="true"]').filter({hasText:'TEST3'}).waitFor();
      await nav.getByRole('link',{name:/À vérifier 4/}).waitFor();
      rpcs.atlas_pipeline.files=[];
      rpcs.atlas_pipeline.affaires=ledger.affaires;
      tables.atlas_quote_followup=[];
      delete tables.partner_quotes;
     }
     const old='31111111-2222-4333-8444-555555555555';
     tables.atlas_quote_followup=[{affaire_id:old,revision:1,state:'review',changed_at:now}];
     rpcs.atlas_pipeline.affaires=[...ledger.affaires,{...ledger.affaires[1],id:old,raison_sociale:'Dossier à vérifier'}];
     await page.goto(base+'/adv');
     await page.getByRole('button',{name:/Demandes de cotation · 1 à envoyer/}).click();
     await page.getByRole('heading',{name:'Demandes de cotation'}).waitFor();
     assert.equal(await page.getByText('Dossier à vérifier',{exact:true}).count(),0);
     const tabs=page.getByRole('navigation',{name:'Suivi des cotations'});
     const upload=page.getByRole('button',{name:'Déposer le comparatif PDF'});
     assert.equal(await upload.count(),0);
     await tabs.getByRole('link',{name:/À vérifier 1/}).click();
     await page.getByText('Dossier à vérifier',{exact:true}).waitFor();
     assert.equal(await upload.count(),0);
     await tabs.getByRole('link',{name:/Demandes de cotation 1/}).click();
     await page.getByRole('button',{name:'Traiter la demande',exact:true}).click();
     await page.getByRole('heading',{name:'Demande de cotation',exact:true}).waitFor();
     assert.equal(await upload.count(),0);
     await page.getByRole('button',{name:'Copier le récapitulatif'}).waitFor();
     const done=page.getByRole('button',{name:'Demande effectuée'});
     await done.click();
     await page.getByText(/Aucun mail ne sera envoyé/).waitFor();
     await page.getByRole('button',{name:'Annuler',exact:true}).first().click();
     assert.equal(tables.atlas_quote_followup.length,1);
     await done.click();
     await page.getByRole('button',{name:'Confirmer',exact:true}).click();
     await page.waitForURL(/vue=attente-cotation&dossier=/);
     await page.getByRole('heading',{name:'Attente de cotation',exact:true}).waitFor();
     await upload.waitFor();
     await page.reload();
     await upload.waitFor();
     await tabs.getByRole('link',{name:/Demandes de cotation 0/}).click();
     await page.getByText('Aucune demande à effectuer.').waitFor();
     assert.equal(await upload.count(),0);
     await page.getByRole('button',{name:'Attente de cotation',exact:true}).click();
     await upload.waitFor();
     await page.setViewportSize({width:390,height:840});
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false,'Mobile overflow attente');
     await page.locator('input[aria-label="Comparatif de Beta démo"]').setInputFiles({name:'comparatif.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.6\\n%%EOF')});
     await page.getByRole('button',{name:'Transmettre le PDF'}).waitFor();
     await page.getByRole('button',{name:'Annuler',exact:true}).click();
     await page.setViewportSize({width:1400,height:910});
     // The upload action is tested with isolated storage in atlas-modules.
     // Verify that its persisted PDF takes precedence when we read the queue again.
     const samplePdf={id:old,affaire_id:second,file_name:'comparatif.pdf',created_at:now};
     rpcs.atlas_pipeline.files=[samplePdf];
     await page.reload();
     await page.getByText('Aucun comparatif en attente.').waitFor();
     await tabs.getByRole('link',{name:/PDF transmis 1/}).click();
     await page.getByText('Ouvrir le PDF',{exact:true}).waitFor();
     assert.equal(await upload.count(),0);
     rpcs.atlas_pipeline.files=[];
     tables.atlas_quote_followup=[];
     rpcs.atlas_pipeline.affaires=ledger.affaires;
     await page.goto(base+'/admin/acd?vue=detail');
     await page.getByText(/L’envoi au client et la signature/).first().waitFor();
     assert.equal(await page.locator('a[href="/admin/commerciaux"]').count(),0);
    }else{
     await page.goto(base+'/');
     await page.getByRole('button',{name:'Suivi des apporteurs',exact:true}).click();
     const partnerList=page.getByRole('region',{name:'Liste des dossiers'});
     const partners=page.getByRole('navigation',{name:'Dossiers par apporteur'});
     await partnerList.getByText('3 dossiers',{exact:true}).waitFor();
     assert.equal(await partnerList.locator('article').count(),3);
     await page.getByText('1 sans dossier',{exact:true}).waitFor();
     await partners.getByRole('link',{name:/Camille Test/}).click();
     await partnerList.getByText('Aucun dossier dans cette sélection.').waitFor();
     await partners.getByRole('link',{name:/Régie Démo/}).click();
     await partnerList.getByText('ACD signée',{exact:true}).waitFor();
     assert.equal(await partnerList.locator('article').count(),1);
     await page.getByRole('navigation',{name:'Synthèse de Régie Démo'}).waitFor();
     await partnerList.getByRole('link',{name:'Vue globale'}).click();
     await page.getByRole('link',{name:/Alex Exemple · Compte archivé · 1 en cours/}).click();
     await page.getByRole('navigation',{name:'Synthèse de Alex Exemple'}).waitFor();
     await partnerList.getByText('1 dossier',{exact:true}).waitFor();
     await partnerList.getByRole('article').getByText('Envoi à vérifier',{exact:true}).waitFor();
     assert.equal(await partnerList.locator('article').count(),1);
     assert.equal(await partnerList.getByRole('link',{name:'Vérifier en ADV'}).getAttribute('href'),'/adv/'+second);
     await partnerList.getByRole('link',{name:/Archives 1/}).click();
     await partnerList.getByText('Archive · ACD non demandée').waitFor();
     await partnerList.getByRole('link',{name:/Atelier historique/}).click();
     await page.waitForURL(base+'/adv/apporteurs/dossiers/'+id);
     await page.goBack();
     await partnerList.getByText('Archive · ACD non demandée').waitFor();
     await page.setViewportSize({width:390,height:840});
     await page.locator('#dossiers summary').click();
     await partners.getByRole('link',{name:/Tous les apporteurs/}).click();
     await page.waitForURL(u=>!u.searchParams.get('personne')&&u.searchParams.get('vue')==='apporteurs');
     await partnerList.getByRole('link',{name:'Vue globale'}).click();
     await partnerList.getByText('3 dossiers',{exact:true}).waitFor();
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false,'Mobile partner overview');
     await page.setViewportSize({width:1400,height:910});
     await page.goto(base+'/');
     await page.getByRole('button',{name:'Dossiers de l’équipe',exact:true}).click();
     const listing=page.getByRole('region',{name:'Liste des dossiers'});
     const roster=page.getByRole('navigation',{name:'Dossiers par responsable'});
     await listing.getByText('29 dossiers',{exact:true}).waitFor();
     assert.equal(await listing.locator('article').count(),25);
     await roster.getByRole('link',{name:/Camille Test/}).click();
     await listing.getByText('28 dossiers',{exact:true}).waitFor();
     await listing.getByRole('link',{name:/Suivant/}).click();
     await listing.getByText('Page 2 sur 2').waitFor();
     assert.equal(await listing.locator('article').count(),3);
     await listing.getByRole('link',{name:/En cours 1/}).click();
     await listing.getByText('1 dossier',{exact:true}).waitFor();
     assert.equal(await listing.locator('article').count(),1);
     await listing.getByRole('link',{name:/Delta Énergies/}).waitFor();
     await page.getByRole('link',{name:/Terrain 0 · Camille/}).click();
     await listing.getByText('Aucun dossier dans cette sélection.').waitFor();
     await page.getByRole('link',{name:/Apporteurs 1 · Camille/}).click();
     await listing.getByRole('link',{name:/Delta Énergies/}).waitFor();
     await listing.getByRole('link',{name:'Vue globale'}).click();
     await listing.getByText('29 dossiers',{exact:true}).waitFor();
     await listing.getByRole('searchbox').fill('P26');
     await listing.getByRole('button',{name:'Filtrer'}).click();
     await listing.getByText('1 dossier',{exact:true}).waitFor();
     await listing.getByRole('link',{name:/Société test 26/}).waitFor();
     await page.goto(base+'/adv');
     await page.getByRole('button',{name:'Dossiers de l’équipe',exact:true}).click();
     await listing.getByText('29 dossiers',{exact:true}).waitFor();
     await page.setViewportSize({width:390,height:840});
     await page.locator('#dossiers summary').click();
     await roster.getByRole('link',{name:/Camille Test/}).click();
     await listing.getByText('28 dossiers',{exact:true}).waitFor();
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false,'Mobile overflow for one owner');
     await page.setViewportSize({width:1400,height:910});
     await page.goto(base+'/pilotage');
     await page.getByRole('link',{name:/Statistiques et dossiers des équipes/}).click();
     await page.getByRole('heading',{name:'Dossiers de l’équipe'}).waitFor();
     await page.getByRole('link',{name:'Terrain 1'}).click();
     await page.getByRole('link',{name:/Statistiques par personne/}).click();
     await page.getByRole('link',{name:/Compte Démo · À envoyer/}).click();
     await page.waitForURL(/canal=terrain.*etape=quote/);
     await page.setViewportSize({width:390,height:840});
     assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+3),false,'Mobile overflow pilotage');
     assert.ok(await page.locator('#dossiers').count());
     assert.ok(await page.locator('tbody th[scope="row"]').first().evaluate(el=>el.clientWidth>=220),'Readable names on mobile');
     await page.getByRole('link',{name:'Traiter en ADV'}).click();
     await page.getByRole('heading',{name:'Demande de cotation',exact:true}).waitFor();
     await page.setViewportSize({width:1400,height:910});
     await page.goto(base+'/admin/supervision');
     await page.getByRole('heading',{name:'Suivi des notifications'}).waitFor();
     await page.goto(base+'/notifications');
     assert.equal(await page.getByText(/Relancer les mails en échec/).count(),0);
    }
    assert.deepEqual(crashes,[]);
    await ctx.close();
    console.log('PASS',channel,role);
   }
  }finally{await browser.close();}
 }
 console.log('PASS Atlas Next production:',routes.length,'routes et variantes,',restricted.length,'parcours avec droits restreints.');
 }finally{app.kill();api.close()}
})().catch(err=>{console.error(err.stack?.slice(0,420));process.exitCode=1});
