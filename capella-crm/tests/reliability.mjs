import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const req=createRequire(import.meta.url);
function load(file,mocks={}){
 const m={exports:{}};
 const {outputText}=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 new Function('module','exports','require',outputText)(m,m.exports,k=>k==='server-only'?{}:mocks[k]??req(k));
 return m.exports;
}
const {invoiceHints}=load('src/lib/invoice-hints.ts');
assert.deepEqual(invoiceHints('SIRET 123 456 789 01234, PDL: 11223344556677'),[
 {label:'SIRET',value:'12345678901234'},{label:'PDL',value:'11223344556677'}]);
assert.deepEqual(invoiceHints('Téléphone 11223344556677 · PRM 123 · PCE 1234567890123456'),[]);
const callbacks=[],outgoing=[],events=[];
let queued=true;
let operations=0;
const client={from(table){
 operations++;
 let patch,filter=[];
 return {
  select(){return this},contains(){return this},order(){return this},gte(){return this},limit(){return this},
  update(p){patch=p;return this},in(k,values){filter=values;return this},eq(){return this},
  async maybeSingle(){
   if(table==='profiles')return {data:{id:'sender'}};
   assert.equal(patch.email_status,'sending');
   assert.deepEqual(filter,['pending']);
   if(!queued)return {data:null};
   queued=false;
   return {data:{id:'notification'}};
  },
  then(resolve){
   if(patch){events.push(patch.email_status);resolve({});return;}
   resolve({data:[{id:'notification',email_to:'test@example.invalid',title:'Test',body:'Test'}]});
  }
 };
}};
const stubs={'@/lib/supabase/admin':{createAdminClient:()=>client},'@/lib/health':{sample:async()=>{}},
 '@/lib/permissions':load('src/lib/permissions.ts'),'@/lib/push':{notifyDevices:async()=>{}},
 '@/lib/gmail-account':{getGmailAccountForProfile:async()=>({})},
 '@/lib/gmail':{sendGmailMessage:async msg=>{outgoing.push(msg);}},'next/server':{after:task=>callbacks.push(task)}};
const {scheduleNotifications,deliverNotifications}=load('src/lib/partners/notifications.ts',stubs);
const actor={id:'a',permissions:['apporteur'],is_active:true};
delete process.env.VERCEL_ENV;
assert.deepEqual(scheduleNotifications(actor),{queued:true});
scheduleNotifications(actor);
assert.equal(operations,0,'no mail fetch in the request');
await Promise.all(callbacks.map(fn=>fn()));
assert.equal(outgoing.length,1,'concurrent invocations claim once');
assert.deepEqual(events,['sent']);
const before=operations;
await deliverNotifications({...actor,permissions:['administration']});
assert.equal(operations,before,'no global retry, even for admins');
await deliverNotifications({...actor,permissions:['terrain']});
await deliverNotifications({...actor,is_active:false});
assert.equal(operations,before);

// No network: simulate the content of the committed queue and an atomic claim.
const alert={id:'notification',recipient_id:'sender',acd_request_id:'request',acd_attempts:0,email_to:'jeremy@capellaenergy.fr',title:'Nouvelle demande d’ACD',body:'Entreprise · Démo'};
let ready=true,mailError=null,selected=alert;
const claims=[];
const acdDb={from(table){
 let patch;
 const query={
  select(){return this},contains(){return this},order(){return this},gte(){return this},lt(){return this},limit(){return this},
  not(){return this},or(){return this},eq(){return this},in(){return this},update(data){patch=data;return this},
  async maybeSingle(){
   if(table==='profiles')return {data:{id:'sender'}};
   if(!queued)return {data:null};
   queued=false;claims.push(patch);return {data:{id:'notification'}};
  },
  then(resolve){
   if(table==='acd_request_meters')return resolve({data:ready?[{request_id:'request'}]:[]});
   if(patch){events.push(patch.email_status);return resolve({});}
   resolve({data:[selected]});
  }
 };
 return query;
}};
const acdMailer=load('src/lib/partners/notifications.ts',{...stubs,
 '@/lib/supabase/admin':{createAdminClient:()=>acdDb},
 '@/lib/gmail':{sendGmailMessage:async msg=>{if(mailError)throw mailError;outgoing.push(msg);}}
});
const wake=(perm='terrain')=>acdMailer.deliverNotifications({...actor,permissions:[perm]},new Date().toISOString(),perm==='apporteur'?'standard':'acd');
for(const perm of ['terrain','crm','apporteur']){
 queued=true;
 const previous=outgoing.length;
 await Promise.all([wake(perm),wake(perm)]);
 assert.equal(outgoing.length,previous+1);
 assert.equal(claims.at(-1).acd_attempts,1);
 assert.equal(outgoing.at(-1).to,alert.email_to);
 assert.match(outgoing.at(-1).body,/https:\/\/crm\.capellaenergy\.fr\/admin\/acd\?fiche=request/);
}
queued=true;
selected={...alert,acd_request_id:null,quote_affaire_id:'deal'};
ready=false;
const quoteStart=outgoing.length;
const quoteWake=()=>acdMailer.deliverNotifications({...actor,permissions:['terrain']},new Date().toISOString(),'quote');
await Promise.all([quoteWake(),quoteWake()]);
assert.equal(outgoing.length,quoteStart+1);
assert.ok(outgoing.at(-1).body.includes('https://crm.capellaenergy.fr/adv/deal'));
assert.equal(claims.at(-1).acd_attempts,1);
queued=true;selected={...selected,recipient_id:'other'};
await quoteWake();assert.ok(queued);
selected=alert;
queued=true;ready=false;
await wake();assert.ok(queued,'no mail before meters are saved');
ready=true;selected={...alert,email_to:'other@example.invalid'};
await wake();assert.ok(queued,'no recipient supplied by the caller');
selected=alert;
await wake('qualite');assert.ok(queued);
process.env.VERCEL_ENV='preview';
await wake();assert.ok(queued);
delete process.env.VERCEL_ENV;
mailError=new Error('SMTP refused');
assert.equal((await wake()).failed,1);assert.equal(events.at(-1),'failed');
mailError=null;queued=true;
const recipient={...actor,id:'sender',email:alert.email_to,permissions:['administration']};
assert.equal((await acdMailer.deliverNotifications(recipient,undefined,'recovery')).sent,1);
queued=true;mailError=Object.assign(new Error('No response'),{name:'TimeoutError'});
assert.equal((await wake()).failed,1);assert.equal(events.at(-1),'sending');
console.log('PASS ACD mail · 3 parcours, lien, destinataire, doublons, refus et envoi incertain');

const {validDevice}=load('src/lib/push.ts',{...stubs,'./health':stubs['@/lib/health']});
const keys={p256dh:'A'.repeat(87),auth:'B'.repeat(22)};
assert.ok(validDevice({endpoint:'https://fcm.googleapis.com/fcm/send/example',keys}));
assert.ok(!validDevice({endpoint:'https://example.test/invalid',keys}));
assert.ok(!validDevice({endpoint:'https://fcm.googleapis.com/fcm/send/example',keys:{}}));
const Excel=req('exceljs');
const book=new Excel.Workbook();
const sheet=book.addWorksheet('Registre de facturation');
sheet.addRow(['ID','EAN','Date','Formule']);
sheet.addRow(['001','541234567890123456',new Date('2026-01-08'),{formula:'1+1',result:2}]);
const read=await new Excel.Workbook().xlsx.load(await book.xlsx.writeBuffer());
const row=read.worksheets[0].getRow(2).values;
assert.equal(row[2],'541234567890123456');assert.equal(row[3].toISOString().slice(0,10),'2026-01-08');assert.equal(row[4].result,2);
console.log('PASS photo hints, notification queue, permissions, push validation, Excel import');

{
 const token='00000000-0000-4000-8000-000000000001';
 const issued=new Set([token]);let sent=0,drained=0;
 const {POST}=load('src/app/api/atlas/delivery/route.ts',{
  '@/lib/supabase/admin':{createAdminClient:()=>({rpc:async(_,args)=>({data:issued.delete(args.p_ticket)})})},
  '@/lib/terrain-mail':{uuid:/^[a-f0-9-]{36}$/},
  '@/lib/partners/notifications':{recoverAcdNotifications:async()=>sent++},
  '@/lib/terrain-delivery':{drainTerrain:async()=>drained++}
 });
 const call=(ticket,extra={})=>POST(new Request('https://example.test/api/atlas/delivery',{method:'POST',
  headers:{'x-atlas-worker':'delivery',...extra},body:JSON.stringify({ticket})}));
 process.env.VERCEL_ENV='preview';
 assert.equal((await call(token)).status,403);
 process.env.VERCEL_ENV='production';
 assert.equal((await call(token,{cookie:'a=b'})).status,403);
 assert.equal((await call('invalid')).status,403);
 assert.equal((await call(token)).status,204);
 assert.equal((await call(token)).status,403);
 assert.equal(sent,1);assert.equal(drained,1);
 delete process.env.VERCEL_ENV;
 console.log('PASS traitement autonome sans session, refus des relectures et des environnements de test');
}
