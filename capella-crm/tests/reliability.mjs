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
await deliverNotifications({...actor,permissions:['terrain']});
await deliverNotifications({...actor,is_active:false});
assert.equal(operations,before);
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
