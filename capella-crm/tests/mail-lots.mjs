import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

// Invoked from ovh.mjs with the loopback SMTP transport and a disposable IMAP mailbox.
export async function testMailLots({compile,modules,box,me,rows,smtpData,rcpt,db}){
 const {parseVisitRows}=compile("../app/(app)/prospection/terrain/contacts");
 const {personalize,mailVariables,slots,dayAfterVisit}=compile("mail-merge");
 const examples=Array.from({length:27},(_,i)=>["Société "+i,"Zoé","Martin "+i,"test"+i+"@demo.example","0102030405","Rouen"]);
 const table=[["Entreprise","Prénom","Nom","E-mail","Téléphone","Ville"],...examples,examples[0]].map(r=>r.join("\t")).join("\r\n");
 const parsed=parseVisitRows(table);
 assert.equal(parsed.error,"");assert.equal(parsed.duplicates,1);assert.equal(parsed.rows.length,27);
 const named=parseVisitRows("Nom de l’entreprise;Nom;Prénom;Email\nLes Lilas;Martin;Lou;atelier@example.test").rows[0];
 assert.equal(named.company,"Les Lilas");assert.equal(named.last,"Martin");
 assert.equal(parseVisitRows("Contact;Email\nJean Dupont;a@example.test").rows[0].last,"Dupont");
 assert.equal(parseVisitRows("a@example.test, b@example.test").rows.length,2);
 assert.ok(parseVisitRows("Entreprise;E-mail\nA;invalide").error);
 assert.equal(dayAfterVisit("2026-12-17"),"2026-12-21");
 assert.deepEqual(slots("2026-12-18","17:50",10,2)[1],{day:"2026-12-21",hour:"09:00"});
 assert.equal(slots("2026-12-21","09:00",10,27)[26].hour,"13:20");
 assert.equal(slots("2026-12-32","09:00",10,27).length,0);
 const m={subject:"{entreprise} · {{ville}}",body:"Bonjour {{prenom}} {{nom}}, {{email}} · {{telephone}} · {{commercial}}"};
 const none=mailVariables({company:"a@example.test",mail:"a@example.test"},"Alex");
 assert.equal(personalize({subject:"{{entreprise|Étude}}",body:"Bonjour {{contact|}},"},none).body,"Bonjour,");
 assert.ok(personalize(m,none).invalid);
 assert.ok(personalize({...m,subject:"{{inconnu|non}}"},none).unknown.length);
 assert.ok(personalize({subject:"{{prenom}}",body:"ok"},{prenom:"texte\nBcc: extra"}).invalid);
 assert.ok(personalize({subject:"{{prenom}}",body:"ok"},{prenom:"{{nom}}"}).invalid);
 const owner=me.id,tpl=randomUUID(),batch=randomUUID(),version="2026-12-18T12:00:00Z";
 const prospects=parsed.rows.map(r=>({id:randomUUID(),assigned_to:owner,created_by:owner,deleted_at:null,stage:"Rappels",updated_at:version,
  mail:r.email,prenom:r.first,nom:r.last,raison_sociale:r.company,tel_mobile:r.phone,ville:r.city,"field_visits.author_id":owner}));
 const entries=prospects.map(p=>({id:randomUUID(),prospect_id:p.id,owner_id:owner,batch_id:batch,recipient:p.mail,state:"ready"}));
 const client={id:randomUUID(),deleted_at:null,prenom:"Maëlle",nom:"Dupré",mail:"other@example.test",raison_sociale:"Cliente",date_echeance:"2027-05-06",telephone:"0203"};
 const linked={...client,id:randomUUID(),prospect_id:prospects[0].id,nom:null,telephone:null};
 const fixtures={prospects,affaires:[client,linked],terrain_mail_items:entries,email_templates:[{id:tpl,is_active:true}]};
 const schedules=[];
 const fake={
  from(name){
   if(!fixtures[name])return db.from(name);
   const filters=[];let patch;
   const apply=()=>fixtures[name].filter(r=>filters.every(f=>f(r))).map(r=>({...Object.assign(r,patch)}));
   return {
    select(){return this},order(){return this},limit(){return this},update(data){patch=data;return this},
    eq(k,v){filters.push(r=>r[k]===v);return this},in(k,v){filters.push(r=>v.includes(r[k]));return this},
    lt(k,v){filters.push(r=>r[k]<v);return this},is(k,v){return this.eq(k,v)},
    maybeSingle(){return {data:apply()[0]}},then(next){return next({data:apply()})}
   };
  },
  rpc(name,data){
   assert.equal(name,"terrain_mail_sent");
   const row=entries.find(r=>r.id===data.p_item);
   assert.equal(row.state,"sending");row.state="sent";schedules.push(data);
   return {data:true};
  }
 };
 modules["@/lib/supabase/server"].createClient=()=>fake;
 modules["@/lib/supabase/admin"].createAdminClient=()=>fake;
 modules["@/lib/auth"]={requireProfile:()=>me};me.permissions=["terrain"];
 modules["@/lib/permissions"]={hasAnyPermission:p=>p.permissions.includes("terrain")};
 const {resolveMailTarget}=modules["@/lib/mail-target"];
 const vars=mailVariables(await resolveMailTarget("affaire-"+client.id),me.full_name);
 assert.equal(vars.contact,"Maëlle Dupré");assert.equal(vars.telephone,"0203");assert.equal(vars.date_echeance,"06/05/2027");
 const merged=mailVariables(await resolveMailTarget("affaire-"+linked.id),me.full_name);
 assert.equal(merged.contact,"Maëlle Martin 0");assert.equal(merged.ville,"Rouen");assert.equal(merged.telephone,"0102030405");
 box.id=randomUUID();
 compile("ovh-origin");
 const {terrainRecipients}=compile("terrain-mail");
 compile("terrain-delivery");
 const {POST}=compile("../app/api/terrain/envoi/route");
 const targets=await terrainRecipients(me,"batch_id",batch);
 assert.equal(targets.length,27);
 const inputs=targets.map((r,i)=>({...m,id:r.id,version,previous:false,accountId:box.id,templateId:tpl,preview:personalize(m,r.fields),
  day:"2099-01-05",hour:"09:"+String(i).padStart(2,"0"),action:"Rappeler",to:"forged@example.test"}));
 const send=async(input,origin="http://localhost")=>POST(new Request("http://localhost/api/terrain/envoi",{
  method:"POST",headers:{host:"localhost",origin,"content-type":"application/json"},body:JSON.stringify(input)}));
 const first=inputs[0];
 const before=smtpData.length,addresses=rcpt.length;
 assert.equal((await send(first,"https://external.example")).status,403);
 me.permissions=[];assert.equal((await send(first)).status,403);me.permissions=["terrain"];
 for(const change of [{version:"changed"},{subject:"{{unknown}}"},{body:"{{pce}}"},{preview:inputs[1].preview},{templateId:randomUUID()},{day:"invalid"}])
  assert.ok(!(await send({...first,...change})).ok);
 prospects[0].stage="KO";assert.equal((await send(first)).status,409);prospects[0].stage="Rappels";
 const actual=modules["@/lib/gmail-message-tools"].sendGmailMessageAdvanced;
 const refuse=()=>{throw new modules["@/lib/ovh-connection"].MailError("Refus SMTP");};
 modules["@/lib/gmail-message-tools"].sendGmailMessageAdvanced=refuse;
 assert.equal((await (await send(first)).json()).state,"failed");
 modules["@/lib/gmail-message-tools"].sendGmailMessageAdvanced=actual;
 assert.equal(smtpData.length,before);
 const results=await Promise.all([send(first),send(first)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 for(const input of inputs.slice(1))assert.equal((await send(input)).status,200);
 assert.equal((await send(first)).status,409);
 assert.equal(smtpData.length-before,27);assert.equal(rcpt.length-addresses,27);assert.equal(schedules.length,27);
 for(let i=0;i<27;i++){
  const p=prospects[i],copy=[...rows.values()].find(x=>x.prospect_id===p.id);
  assert.deepEqual(copy.to_emails,[p.mail]);assert.equal(copy.template_id,tpl);
  assert.equal(copy.subject,"Société "+i+" · Rouen");
  assert.ok(copy.body_text.includes("Bonjour Zoé Martin "+i+", "+p.mail));
  assert.equal(schedules[i].p_action,"Rappeler · "+inputs[i].hour);
  assert.ok(!smtpData[before+i].includes("forged@example.test"));
 }
 const extra={...entries[0],id:randomUUID(),state:"ready"};
 entries.push(extra);
 modules["@/lib/gmail-message-tools"].sendGmailMessageAdvanced=()=>{throw Object.assign(new Error(),{name:"TimeoutError"})};
 const again={...first,id:extra.id,previous:true};
 assert.equal((await (await send(again)).json()).state,"uncertain");
 assert.equal((await send(again)).status,409);
 // Explicitly confirmed second batch. The browser disappears after 8.
 modules["@/lib/gmail-message-tools"].sendGmailMessageAdvanced=actual;
 me.is_active=true;
 const queue=[];
 fixtures.profiles=[me];
 let allowance=8;
 const oldFrom=fake.from,oldRpc=fake.rpc;
 fake.from=name=>{
  if(name!=="terrain_mail_dispatch")return oldFrom(name);
  const filters=[];
  return {
   insert(jobs){
    if(jobs.some(j=>queue.some(q=>q.item_id===j.item_id)))return {error:{code:'23505'}};
    queue.push(...structuredClone(jobs));return {};
   },
   delete(){return this},eq(k,v){filters.push(r=>r[k]===v);return this},
   then(resolve){for(let i=queue.length-1;i>=0;i--)if(filters.every(f=>f(queue[i])))queue.splice(i,1);resolve({});}
  };
 };
 fake.rpc=(name,data)=>name!=='atlas_next_dispatch'?oldRpc(name,data):
   {data:allowance-->0&&queue.length?[queue[0]]:[]};
 const fresh=randomUUID();
 const second=inputs.map((input,i)=>{
  const p={...prospects[i],id:randomUUID(),mail:"lot"+i+"@demo.example"};
  prospects.push(p);
  const item={...entries[i],id:randomUUID(),batch_id:fresh,prospect_id:p.id,recipient:p.mail,state:"ready"};
  entries.push(item);
  return {...input,id:item.id,preview:{...input.preview,body:input.preview.body.replace(entries[i].recipient,p.mail)}};
 });
 const {confirmBatch,drainTerrain}=modules['@/lib/terrain-delivery'];
 assert.equal((await confirmBatch(me,fresh,[second[0],second[0]])).status,400);
 assert.equal((await confirmBatch(me,fresh,second)).status,202);
 assert.equal((await confirmBatch(me,fresh,second)).status,409);
 assert.equal(queue.length,27);
 const mark=smtpData.length;
 assert.equal(await drainTerrain(Date.now()+30000),8);
 assert.equal(queue.length,19);
 allowance=30;
 const resumed=compile('terrain-delivery');
 assert.equal(await resumed.drainTerrain(Date.now()+30000),19);
 assert.equal(await resumed.drainTerrain(Date.now()+30000),0);
 assert.equal(smtpData.length-mark,27);
 assert.equal(new Set(rcpt.slice(-27)).size,27);
 assert.equal(schedules.length,54);
 assert.equal(queue.length,0);
 assert.equal((await confirmBatch(me,fresh,second)).status,409);
 const restricted={...entries.at(-1),state:'ready',id:randomUUID()};
 entries.push(restricted);
 assert.equal((await confirmBatch(me,fresh,[{...second.at(-1),id:restricted.id,previous:true}])).status,202);
 me.permissions=[];
 await resumed.drainTerrain(Date.now()+30000);
 assert.equal(smtpData.length-mark,27);
 assert.equal(queue.length,0);
 console.log('PASS lot confirmé de 27, interruption à 8, reprise des 19 autres, révocation, aucun doublon');
 console.log("PASS Terrain · Excel, fiches, balises, 27 mails SMTP individuels, historique, relances et anti-doublon");
}
