import {PGlite} from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
process.on('unhandledRejection',e=>{console.error('TEST FAILED:',e.message,e.where??'');process.exit(1);});
const db=new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create schema storage;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner_id text,metadata jsonb);
alter table storage.objects enable row level security;
grant usage on schema public,auth,storage to authenticated,anon,service_role;grant execute on all functions in schema auth to authenticated;
alter default privileges in schema public grant all on tables to authenticated,service_role;
`);
const payload={siret:'12345678900011',raison_sociale:'Société test',company_address:'1 rue Test',company_postal_code:'75002',company_city:'Paris',signatory_first_name:'Test',signatory_last_name:'Client',signatory_email:'client@example.org',signatory_phone:'0612345678',signatory_role:'Gérant',signatory_capacity:'representant_legal',meters:[{energy_type:'electricite',identifier:'12345678901234',contract_expiry:'2027-12-31',address:'1 rue Test',postal_code:'75002',city:'Paris'},{energy_type:'gaz',identifier:'12345678901235',contract_expiry:'2027-12-31',address:'1 rue Test',postal_code:'75002',city:'Paris'}]};
async function verifyOldEntry(sql){
 const account='10000000-0000-4000-8000-000000000075',entry='20000000-0000-4000-8000-000000000075';
 await db.exec(`begin;
  grant all on all sequences in schema public to authenticated;
  grant all on storage.objects to authenticated;
  insert into auth.users(id,email) values('${account}','old@example.test');
  update profiles set permissions=array['apporteur'] where id='${account}';`);
 await asUser(account);await cmd('draft',entry,payload);
 const old=(await db.query('select * from partner_dossiers where id=$1',[entry])).rows[0];
 await db.exec('reset role');await db.exec(sql);
 const saved=(await db.query('select * from partner_dossiers where id=$1',[entry])).rows[0];
 assert.deepEqual(saved,{...old,acd_status:'archivee'});
 await db.exec('savepoint archive_guard');
 await assert.rejects(()=>db.query("update partner_dossiers set company_name='New' where id=$1",[entry]),/complète/);
 await db.exec('rollback to archive_guard');
 await asUser(account);
 await cmd('submit',entry,{...payload,invoices:[await uploadInvoice(saved.prospect_id,account)]});
 const ready=(await db.query('select * from partner_dossiers where id=$1',[entry])).rows[0];
 assert.equal(ready.acd_status,'en_preparation');
 assert.equal(ready.prospect_id,old.prospect_id);
 assert.ok(ready.acd_request_id);
 await db.exec('rollback');
 console.log('PASS old data preserved and locked, one final submission');
}
for(const file of fs.readdirSync(root+'/supabase/migrations').sort()){
 let sql=fs.readFileSync(root+'/supabase/migrations/'+file,'utf8').replace(/create extension if not exists "pgcrypto";/g,'');
 if(file.endsWith('_atlas_acd_without_drafts.sql'))await verifyOldEntry(sql);
 try{await db.exec(sql);console.log('OK',file);}catch(e){console.error('FAIL',file,e.message);process.exit(1);}
}
await db.exec('grant all on all sequences in schema public to authenticated,service_role;');

const admin='10000000-0000-4000-8000-000000000001',a='10000000-0000-4000-8000-000000000002',b='10000000-0000-4000-8000-000000000003',commercial='10000000-0000-4000-8000-000000000004';
await db.exec(`insert into auth.users(id,email,raw_user_meta_data) values
('${admin}','jeremy@capellaenergy.fr','{"full_name":"Admin"}'),('${a}','a@example.org','{"full_name":"Partner A"}'),('${b}','b@example.org','{"full_name":"Partner B"}'),('${commercial}','commercial@example.org','{"full_name":"Commercial"}');
update public.profiles set commission_rate=0.5;update public.profiles set permissions=ARRAY['crm','terrain','email'] where id='${commercial}';update public.profiles set permissions=ARRAY['administration'] where id='${admin}';update public.profiles set permissions=ARRAY['apporteur'] where id in ('${a}','${b}');`);
async function asUser(id){await db.exec(`reset role;select set_config('request.jwt.claim.sub','${id}',false);set role authenticated;`);}
async function cmd(action,id,data={}){const r=await db.query('select public.partner_command($1,$2,$3::jsonb) as id',[action,id,JSON.stringify(data)]);return r.rows[0].id;}
async function rejects(fn,text){await assert.rejects(fn);console.log('PASS deny:',text);}

// Deux fournisseurs pour une adresse, aucun secret exposé aux sessions CRM.
await db.exec(`insert into public.email_accounts(email,provider,owner_profile_id,scope,refresh_token_enc) values
  ('m@example.org','gmail','${commercial}','test','opaque'),
  ('m@example.org','outlook','${commercial}','test','opaque'),
  ('private@example.org','outlook','${admin}','test','opaque');
  update email_accounts set connection_error='reauth' where email='m@example.org' and provider='outlook';
  update email_accounts set connection_error=null where provider='outlook';
  update email_accounts set is_active=false where email='private@example.org';`);
await asUser(commercial);
assert.equal((await db.query('select id,email,provider,checked_at from email_accounts')).rows.length,2);
assert.equal((await db.query('select event from atlas_mail_events')).rows.length,0);
await rejects(()=>db.query('select refresh_token_enc from email_accounts'),'mail credentials');
await rejects(()=>db.query('update email_accounts set is_shared=true'),'mail owner cannot bypass sharing');
await asUser(admin);
assert.equal((await db.query('select event from atlas_mail_events')).rows.length,5);
await rejects(()=>db.query('select secret_enc from atlas_microsoft_settings'),'Microsoft app secret');
await rejects(()=>db.query('select refresh_token_enc from email_accounts'),'mail secrets even for admin browser');
await db.exec("reset role");
// L'accès OVH est personnel, même si le commercial n'a pas le droit Messagerie historique.
await db.exec(`begin;
  update profiles set permissions=array['crm'] where id='${commercial}';
  insert into public.email_accounts(email,provider,owner_profile_id,scope,refresh_token_enc) values
    ('mock@smart-electricite.fr','ovh','${commercial}','imap smtp','encrypted');
  insert into public.email_messages(email_account_id,prospect_id,gmail_message_id,direction,subject)
    select id,null,'ovh:1','incoming','Message privé' from email_accounts where provider='ovh';
  insert into public.prospects(raison_sociale,assigned_to,created_by,mail) values
    ('Unique','${commercial}','${commercial}',' One@Demo.Example '),
    ('Double A','${commercial}','${commercial}','both@demo.example'),
    ('Double B','${commercial}','${commercial}','both@demo.example'),
    ('Hors périmètre','${admin}','${admin}','external@demo.example');
  insert into public.affaires(raison_sociale,commercial_id,created_by,mail) values
    ('Client indépendant','${commercial}','${commercial}','client@demo.example');
  insert into public.affaires(raison_sociale,commercial_id,created_by,mail,prospect_id)
    select 'Contrat','${commercial}','${commercial}','one@demo.example',id from prospects where raison_sociale='Unique';`);
for(let i=0;i<6;i++)assert.equal((await db.query('select public.ovh_connection_allowed($1) as ok',[commercial])).rows[0].ok,i<5);
await asUser(commercial);
const matches=(await db.query("select * from public.ovh_mail_matches(array['one@demo.example','both@demo.example','client@demo.example','external@demo.example']) order by address")).rows;
assert.deepEqual(matches.map(m=>m.address),['client@demo.example','one@demo.example']);
assert.ok(matches[0].target.startsWith('affaire-'));
assert.ok(!matches[1].target.startsWith('affaire-'));
for(const perms of ['crm','terrain']){
  await db.exec(`reset role;select set_config('request.jwt.claim.sub','${admin}',false);update profiles set permissions=array['${perms}'] where id='${commercial}';`);
  await asUser(commercial);
  assert.equal((await db.query("select email from public.email_accounts where provider='ovh'")).rows.length,1);
  assert.equal((await db.query("select subject from public.email_messages where gmail_message_id='ovh:1'")).rows.length,1);
}
await asUser(admin);
assert.equal((await db.query("select email from email_accounts where provider='ovh'")).rows.length,1);
assert.equal((await db.query("select e.id from atlas_mail_events e join email_accounts a on a.id=e.account_id where a.provider='ovh' and e.event='connected'")).rows.length,1);
assert.equal((await db.query("select subject from email_messages where gmail_message_id='ovh:1'")).rows.length,0);
await db.exec(`reset role;update profiles set permissions=array['email'] where id='${a}';`);
await asUser(a);
assert.equal((await db.query("select subject from email_messages where gmail_message_id='ovh:1'")).rows.length,0);
await db.exec("rollback; reset role");
console.log('PASS OVH · droits Vente et Terrain, isolation admin, doublons, clients et contrats liés');

// Dossiers importés depuis Terrain, sans droit de gestion de la messagerie.
await db.exec(`begin; select set_config('request.jwt.claim.sub','${admin}',false);
 update profiles set permissions=array['terrain'] where id='${commercial}';`);
await asUser(commercial);
const list=Array.from({length:27},(_,n)=>({email:'lot'+n+'@demo.example',first:'Marie',last:'Test',company:'Atelier '+n,city:'Paris',phone:'0102030405'}));
const importRows=async rows=>(await db.query("select public.terrain_mail_import($1::jsonb,current_date,'','Envoyer le mail de suivi',current_date) as result",[JSON.stringify(rows)])).rows[0].result;
const lot=await importRows(list);
assert.ok(lot.batch);assert.equal(lot.count,27);
assert.deepEqual(await importRows([{...list[0],company:'Ne pas remplacer'},...list]),{count:0,batch:null});
assert.equal((await db.query("select id from email_templates where is_active and name in ('Après ma visite','Demande de facture','Proposition de rendez-vous')")).rows.length,3);
const imported=(await db.query(`select i.id,p.id as lead,p.updated_at::text as version,p.raison_sociale from terrain_mail_items i
 join prospects p on p.id=i.prospect_id join field_visits v on v.prospect_id=p.id
 where i.batch_id=$1 and p.prenom='Marie' and p.nom='Test' and p.ville='Paris' and p.tel_mobile='0102030405' order by i.recipient`,[lot.batch])).rows;
assert.equal(imported.length,27);assert.equal(imported[0].raison_sociale,'Atelier 0');
assert.equal((await db.query("select has_table_privilege('authenticated','public.terrain_mail_items','UPDATE') as can")).rows[0].can,false);
assert.equal((await db.query("select has_function_privilege('authenticated','public.terrain_mail_sent(uuid,uuid,timestamptz,date,text)','EXECUTE') as can")).rows[0].can,false);
await asUser(admin);
assert.equal((await db.query("select id from terrain_mail_items")).rows.length,0);
await db.exec("reset role;select set_config('request.jwt.claim.sub','',false)");
await db.exec('set role service_role');
await db.query(`insert into public.terrain_mail_dispatch(item_id,owner_id,batch_id,seq,payload)
 select id,owner_id,batch_id,row_number() over(order by id),'{}' from terrain_mail_items where batch_id=$1`,[lot.batch]);
for(let n=1;n<=27;n++){
 const row=(await db.query("select item_id,seq from atlas_next_dispatch()")).rows[0];
 assert.equal(row.seq,n);
 assert.equal((await db.query("select item_id from atlas_next_dispatch()")).rows.length,0);
 await db.query("delete from terrain_mail_dispatch where item_id=$1",[row.item_id]);
 if(n===8)await db.exec("reset role;set role service_role;");
}
assert.equal((await db.query("select * from atlas_next_dispatch()")).rows.length,0);
await db.exec("reset role");
console.log('PASS 27 réservations de lot persistantes, reprise après 8 et exclusion concurrente');
const claim=async id=>(await db.query("update terrain_mail_items set state='sending' where state in ('ready','failed') and id=$1 returning id",[id])).rows.length;
const deliver=async (row,version=row.version)=>(await db.query("select public.terrain_mail_sent($1,$2,$3,current_date+2,'Relancer · 09:10') as ok",[row.id,commercial,version])).rows[0].ok;
assert.equal(await claim(imported[0].id),1);
assert.equal(await claim(imported[0].id),0);
assert.equal(await deliver(imported[0]),true);
assert.equal(await claim(imported[0].id),0);
assert.equal(await claim(imported[1].id),1);
assert.equal(await deliver(imported[1],'2000-01-01'),false);
await asUser(commercial);
const sentRows=(await db.query("select public.atlas_visits_page(1,'Mail envoyé','',null,false) as list")).rows[0].list;
assert.equal(sentRows.matches,2);assert.equal(sentRows.items.find(r=>r.id===imported[0].lead).next_action,'Relancer · 09:10');
assert.equal(sentRows.items.find(r=>r.id===imported[1].lead).next_action,'Envoyer le mail de suivi');
assert.ok(sentRows.items.every(r=>r.visits===1));
await db.exec("rollback; reset role");
console.log('PASS Terrain · lot de 27, modèles, isolation, rappels concurrents et absence de doublons');

const did='20000000-0000-4000-8000-000000000001';
await db.exec('grant all on storage.objects to authenticated');
async function uploadInvoice(key,owner){
 const path='prospects/'+key+'/acd/'+crypto.randomUUID()+'.pdf';
 await db.query("insert into storage.objects(bucket_id,name,owner_id,metadata) values ('pieces-jointes',$1,$2,$3)",[path,owner,JSON.stringify({mimetype:'application/pdf',size:9000})]);
 return {name:'facture.pdf',path};
}
await asUser(a);
await rejects(()=>cmd('draft',did,payload),'direct draft disabled');
await rejects(()=>cmd('submit',did,payload),'submission without invoice');
await rejects(()=>cmd('submit',did,{...payload,signatory_role:''}),'incomplete request');
assert.equal((await db.query('select * from public.partner_dossiers')).rows.length,0);
const invoice=await uploadInvoice(did,a);
await asUser(b);
await rejects(()=>cmd('submit',did,{...payload,invoices:[invoice]}),'cannot claim another user’s upload');
await asUser(a);
await rejects(()=>cmd('submit',did,{...payload,invoices:[invoice,invoice]}),'rollback if second invoice invalid');
assert.equal((await db.query('select * from public.partner_dossiers')).rows.length,0);
assert.equal((await db.query('select * from public.pieces_jointes where bucket_path=$1',[invoice.path])).rows.length,0);
await db.exec('reset role');
assert.equal((await db.query('select * from public.prospects where id=$1',[did])).rows.length,0);
await asUser(a);
await cmd('submit',did,{...payload,invoices:[invoice]});
await cmd('submit',did,{...payload,invoices:[invoice]});
const dossiers=(await db.query('select * from public.partner_dossiers')).rows;
assert.equal(dossiers.length,1);const pid=dossiers[0].prospect_id;
assert.equal((await db.query('select * from public.pieces_jointes where prospect_id=$1',[pid])).rows.length,1);
await rejects(()=>cmd('draft',did,payload),'an old tab cannot overwrite a submitted ACD');
await rejects(()=>cmd('quote',did,{}),'quote before signed ACD');
assert.equal((await db.query('select count(*)::int n from public.acd_requests')).rows[0].n,1);
assert.equal((await db.query('select acd_status from public.partner_dossiers')).rows[0].acd_status,'en_preparation');
await rejects(()=>cmd('resend',did),'cannot resend before ADV sends the ACD');
await asUser(admin);await db.query("update public.acd_requests set status='envoyee' where prospect_id=$1",[pid]);
await asUser(a);assert.equal((await db.query('select acd_status from public.partner_dossiers')).rows[0].acd_status,'envoyee');
await cmd('resend',did);await rejects(()=>cmd('resend',did),'repeated resend is rate limited');
await rejects(()=>db.query(`update public.partner_dossiers set acd_status='signee' where id=$1`,[did]),'partner cannot sign ACD');
await rejects(()=>db.query(`select private.partner_notify($1,'Fake','Fake',true)`,[did]),'partner cannot generate arbitrary notifications');
await asUser(b);assert.equal((await db.query('select * from public.partner_dossiers')).rows.length,0);
assert.equal((await db.query('select * from public.prospects')).rows.length,0);
assert.equal((await db.query('select * from public.pieces_jointes')).rows.length,0);
await rejects(()=>cmd('submit',did,payload),'other partner cannot act on dossier');
await rejects(()=>cmd('draft',did,payload),'idempotency key cannot hijack another dossier');
await asUser(admin);assert.equal((await db.query('select * from public.partner_dossiers')).rows.length,1);
await db.query(`update public.acd_requests set status='terminee' where prospect_id=$1`,[pid]);
assert.equal((await db.query('select * from public.affaires')).rows.length,0,'ACD signature must not create an affaire');
await asUser(a);assert.equal((await db.query('select acd_status from public.partner_dossiers')).rows[0].acd_status,'signee');
assert.ok((await db.query("select * from public.crm_notifications where title='ACD signée'")).rows.length);
const quote={request_key:'30000000-0000-4000-8000-000000000001',start_date:'2028-01-01',end_date:'2028-12-31',quote_date:'2027-10-01',comment:'Demande test',meters:payload.meters,is_regie:true,offer_market:true,offer_other:false};
await rejects(()=>cmd('quote',did,{...quote,end_date:'2027-01-01'}),'inverted contract dates');
const qid=await cmd('quote',did,quote);assert.equal(await cmd('quote',did,quote),qid);
assert.equal((await db.query('select * from public.partner_quotes')).rows.length,1);
assert.equal((await db.query('select * from public.affaires')).rows.length,0,'global margins hidden from partner');
await rejects(()=>db.query(`insert into public.affaire_adv_checks(affaire_id,verification_calls) values((select affaire_id from public.partner_quotes limit 1),true)`),'ADV checkbox inaccessible');
await cmd('message',did,{kind:'contrat',quote_id:qid,body:'Merci d’envoyer ce contrat.'});
await rejects(()=>cmd('message',did,{kind:'contrat',body:'Pas de cotation'}),'contract requires quote');
await asUser(b);assert.equal((await db.query('select * from public.partner_quotes')).rows.length,0);assert.equal((await db.query('select * from public.partner_messages')).rows.length,0);assert.equal((await db.query('select * from public.crm_notifications')).rows.length,0);
await asUser(admin);const affair=(await db.query('select * from public.affaires')).rows[0];
await db.query(`insert into public.affaire_adv_checks(affaire_id,verification_calls,checked_by) values($1,true,$2)`,[affair.id,admin]);
await db.query('update public.affaires set commission=1000 where id=$1',[affair.id]);
await asUser(a);assert.equal((await db.query('select partner_commission from public.partner_quotes')).rows[0].partner_commission,null);
await asUser(admin);await db.query(`update public.affaires set stage='Signé',date_signature='2027-11-01' where id=$1`,[affair.id]);
await asUser(a);assert.equal(Number((await db.query('select partner_commission from public.partner_quotes')).rows[0].partner_commission),500);
assert.equal((await db.query('select * from public.affaire_adv_checks')).rows.length,0);
const notification=(await db.query('select * from public.crm_notifications limit 1')).rows[0];await cmd('read',notification.id);
assert.ok((await db.query('select read_at from public.crm_notifications where id=$1',[notification.id])).rows[0].read_at);
await asUser(admin);await db.query('update public.profiles set is_active=false where id=$1',[a]);await asUser(a);assert.equal((await db.query('select * from public.partner_dossiers')).rows.length,0);await rejects(()=>cmd('message',did,{body:'Test'}),'disabled user');
await asUser(commercial);
const prospect=(await db.query(`insert into public.prospects(raison_sociale,stage,assigned_to,created_by,pdl,pce) values('Commercial atomic test','RDV comparatif',$1,$1,'12345678901234','12345678901235') returning id`,[commercial])).rows[0];
await assert.rejects(()=>db.query('select public.transfer_prospect_to_quote($1)',[prospect.id]),/ACD signée/);
async function signed(p){
 await asUser(admin);await db.exec("reset role");
 await db.query(`insert into public.acd_requests(prospect_id,requested_by,raison_sociale,siren,siret,company_address,company_postal_code,company_city,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,signatory_capacity,signatory_role,status)
 values($1,$2,'Commercial atomic test','123456789','12345678900011','1 rue Test','75002','Paris','Test','Client','client@example.org','0612345678','representant_legal','Gérant','terminee')`,[p,commercial]);
 await asUser(commercial);
}
await signed(prospect.id);
const affaireId=(await db.query('select public.transfer_prospect_to_quote($1) as id',[prospect.id])).rows[0].id;
assert.equal((await db.query('select public.transfer_prospect_to_quote($1) as id',[prospect.id])).rows[0].id,affaireId,'retries reuse the same affaire');
assert.equal((await db.query('select count(*)::int n from public.affaires where prospect_id=$1',[prospect.id])).rows[0].n,1);
assert.equal((await db.query('select stage from public.prospects where id=$1',[prospect.id])).rows[0].stage,'Demande de cotation');
assert.ok((await db.query('select entered_conversion_at from public.prospects where id=$1',[prospect.id])).rows[0].entered_conversion_at);
await db.exec(`reset role;create function public.fail_quote_test() returns trigger language plpgsql as $$ begin if new.raison_sociale='Rollback test' then raise exception 'forced insert failure'; end if;return new;end $$;create trigger fail_quote_test before insert on public.affaires for each row execute function public.fail_quote_test();`);
await asUser(commercial);
const rollbackProspect=(await db.query(`insert into public.prospects(raison_sociale,stage,assigned_to,created_by) values('Rollback test','RDV comparatif',$1,$1) returning id`,[commercial])).rows[0];
await signed(rollbackProspect.id);
await rejects(()=>db.query('select public.transfer_prospect_to_quote($1)',[rollbackProspect.id]),'failed affair insert rolls back the prospect transition');
assert.equal((await db.query('select stage from public.prospects where id=$1',[rollbackProspect.id])).rows[0].stage,'RDV comparatif');
assert.equal((await db.query('select count(*)::int n from public.affaires where prospect_id=$1',[rollbackProspect.id])).rows[0].n,0);
// End of the signed-ACD fixture. The next scenario needs an unrelated prospect.
await db.exec("reset role");
await db.query("delete from public.acd_requests where prospect_id in ($1,$2)",[prospect.id,rollbackProspect.id]);
await asUser(commercial);
console.log('PASS: apporteur isolation and ACD → quote → ADV flow; commercial quote transfer is atomic and retry-safe');

// Dedicated ADV role: actual PostgreSQL RLS, Storage and transactional RPC tests.
const adv='10000000-0000-4000-8000-000000000005';
await db.exec(`reset role;select set_config('request.jwt.claim.sub','${admin}',false);insert into auth.users(id,email,raw_user_meta_data) values('${adv}','adv@example.org','{"full_name":"ADV"}');
 update public.profiles set permissions=ARRAY['adv'],commission_rate=0,must_change_password=false where id='${adv}';
 grant all on storage.objects to authenticated;`);
await asUser(adv);
assert.equal((await db.query('select public.is_admin() b')).rows[0].b,false);
assert.equal((await db.query('select public.can_manage() b')).rows[0].b,false);
assert.equal((await db.query('select public.can_view_all() b')).rows[0].b,false);
assert.ok((await db.query('select * from public.adv_directory()')).rows.some(p=>p.id===commercial));
assert.equal((await db.query('select * from public.profiles')).rows.length,1,'ADV has only its own full profile');
assert.ok((await db.query('select * from public.acd_requests')).rows.length);
assert.ok((await db.query('select * from public.acd_request_meters')).rows.length);
assert.ok((await db.query('select * from public.partner_dossiers')).rows.length);
assert.ok((await db.query('select * from public.partner_messages')).rows.length);
assert.equal((await db.query('select * from public.prospects where id=$1',[rollbackProspect.id])).rows.length,0,'unrelated prospect hidden');
await rejects(()=>db.query('select public.transfer_prospect_to_quote($1)',[rollbackProspect.id]),'ADV cannot use commercial transfer endpoint');
assert.equal((await db.query("update public.affaires set commercial_id=$1 where id=$2 returning id",[adv,affair.id])).rows.length,0,'no reassignment by REST');
assert.equal((await db.query("update public.affaires set commission=123 where id=$1 returning id",[affair.id])).rows.length,0,'no arbitrary REST update');
await rejects(()=>db.query("insert into public.affaires(commercial_id,raison_sociale) values($1,'Forbidden')",[adv]),'ADV cannot create arbitrary sale');
await rejects(()=>cmd('draft','20000000-0000-4000-8000-000000000099',payload),'ADV cannot create partner account dossiers');
await rejects(()=>cmd('submit',did,payload),'ADV cannot submit in place of partner');
await rejects(()=>cmd('resend',did),'ADV cannot use partner resend');
await rejects(()=>db.query("select public.adv_save($1,'KO',100,null,null,null)",[affair.id]),'ADV cannot decide KO');
await rejects(()=>db.query("select public.adv_save($1,'Signé',0,null,null,null)",[affair.id]),'signed dossier requires commission');
await rejects(()=>db.query("select public.adv_save($1,'Signé','NaN',null,null,null)",[affair.id]),'NaN commission rejected');
await db.query("select public.adv_save($1,'Signé',1500,'2026-11-20','2026-12-01',true)",[affair.id]);
assert.equal(Number((await db.query('select commission from public.affaires where id=$1',[affair.id])).rows[0].commission),1500);
assert.equal((await db.query('select verification_calls from public.affaire_adv_checks where affaire_id=$1',[affair.id])).rows[0].verification_calls,true);
await db.query('select public.adv_acd_download($1)',[pid]);
await cmd('documents',did);await cmd('message',did,{body:'Traitement ADV'});
await db.query("insert into storage.objects(bucket_id,name) values('pieces-jointes',$1)",[`prospects/${pid}/adv.pdf`]);
await db.query("insert into public.pieces_jointes(type,prospect_id,bucket_path,file_name) values('ACD',$1,$2,'adv.pdf')",[pid,`prospects/${pid}/adv.pdf`]);
assert.equal((await db.query('select * from storage.objects')).rows.length,2,'ADV reads invoice and own upload');
await rejects(()=>db.query("insert into storage.objects(bucket_id,name) values('pieces-jointes',$1)",[`prospects/${rollbackProspect.id}/forbidden.pdf`]),'unrelated storage path');
await rejects(()=>db.query("insert into storage.objects(bucket_id,name) values('other','forbidden')"),'unrelated bucket');
await rejects(()=>db.query("insert into public.pieces_jointes(type,prospect_id,bucket_path,file_name) values('ACD',$1,$2,'forbidden.pdf')",[pid,`prospects/${rollbackProspect.id}/forbidden.pdf`]),'forged document reference');
assert.equal((await db.query("update public.profiles set is_active=false where id=$1 returning id",[commercial])).rows.length,0);
await rejects(()=>db.query("update public.profiles set permissions=ARRAY['administration'] where id=$1",[adv]),'ADV cannot escalate its own role');
for(const table of ['email_accounts','be_contracts','partner_teams','sources','lead_assignments']) assert.equal((await db.query('select 1 from public.'+table)).rows.length,0,table+' hidden');
// Preserve partner notifications and commissions, include ADV as recipient.
await asUser(admin);await db.query('update public.profiles set is_active=true where id=$1',[a]);
await asUser(a);assert.equal(Number((await db.query('select partner_commission from public.partner_quotes where id=$1',[qid])).rows[0].partner_commission),750);
await cmd('quote',did,{...quote,request_key:'30000000-0000-4000-8000-000000000002'});
await asUser(adv);
await assert.rejects(()=>db.query('select public.atlas_team_overview()'),/Accès refusé/);
const received=(await db.query('select * from public.crm_notifications')).rows;
assert.ok(received.some(n=>n.title==='Nouvelle demande de cotation'&&n.recipient_id===adv));
await rejects(()=>db.query("update public.crm_notifications set email_to='attacker@example.org' where id=$1",[received[0].id]),'ADV cannot forge email recipients');
await db.query('update public.crm_notifications set read_at=now() where id=$1',[received[0].id]);
assert.equal((await db.query('select read_at from public.crm_notifications where id=$1',[received[0].id])).rows[0].read_at!==null,true);
// A partner quotation belongs in the same ADV queue. Its PDF is private to
// the correct deal even if two quotes share a prospect.
const latestQuote=(await db.query("select * from partner_quotes where dossier_id=$1 and id<>$2 limit 1",[did,qid])).rows[0];
async function publishTestOffer(deal,reader,scope){
 await asUser(adv);
 async function verifyRejection(operation,reason){
  await db.exec('savepoint followup_test');
  await assert.rejects(operation,reason);
  await db.exec('rollback to followup_test;release followup_test');
 }
 const follow=(state,version)=>db.query('select public.atlas_track_quote($1,$2,$3) rev',[deal,state,version]);
 const eventCount=async()=>Number((await db.query('select count(*) n from crm_notifications where quote_affaire_id=$1',[deal])).rows[0].n);
 const initial=await eventCount();
 assert.equal((await follow('waiting',0)).rows[0].rev,1);
 await verifyRejection(()=>follow('new',0),/suivi a changé/);
 await verifyRejection(()=>follow('review',1),/invalide/);
 assert.equal((await follow('new',1)).rows[0].rev,2);
 assert.equal((await follow('waiting',2)).rows[0].rev,3);
 assert.equal(await eventCount(),initial,'no new notification when marking sent');
 await asUser(admin);
 const lookup=async bucket=>(await db.query("select public.atlas_team_overview('',null,$1) info",[bucket])).rows[0].info.rows;
 assert.ok((await lookup('waiting')).some(r=>r.id===deal));
 assert.ok(!(await lookup('quote')).some(r=>r.id===deal));
 await asUser(adv);
 const doc=crypto.randomUUID(),path='affaires/'+deal+'/'+doc+'-comparatif.pdf';
 const packet=(await db.query("select atlas_pipeline('adv') p")).rows[0].p;
 assert.equal(packet.affaires.filter(a=>a.id===deal).length,1);
 await db.query("insert into storage.objects(bucket_id,name,owner_id) values ('pieces-jointes',$1,$2)",[path,adv]);
 await db.query("insert into public.pieces_jointes(id,type,affaire_id,bucket_path,file_name,mime,taille,uploaded_by) values ($1,'Offre',$2,$3,'prix.pdf','application/pdf',240,$4)",[doc,deal,path,adv]);
 await verifyRejection(()=>follow('new',3),/déjà transmis/);
 await asUser(admin);
 assert.ok((await lookup('shared')).some(r=>r.id===deal));
 assert.ok(!(await lookup('waiting')).some(r=>r.id===deal));
 const read=async()=> (await db.query("select id from pieces_jointes where id=$1 and affaire_id=$2",[doc,deal])).rows.length;
 await asUser(reader);
 await verifyRejection(()=>follow('new',3),/Accès refusé/);
 assert.equal((await db.query("select * from public.atlas_quote_followup where affaire_id=$1",[deal])).rows.length,0);
 await verifyRejection(()=>db.query("update public.atlas_quote_followup set state='new' where affaire_id=$1",[deal]));
 assert.equal(await read(),1);
 assert.equal((await db.query("select name from storage.objects where name=$1",[path])).rows.length,1);
 if(scope)assert.ok((await db.query("select atlas_pipeline($1) p",[scope])).rows[0].p.files.some(f=>f.id===doc));
 await asUser(b);
 assert.equal(await read(),0);
 assert.equal((await db.query("select name from storage.objects where name=$1",[path])).rows.length,0);
 console.log('PASS comparatif ADV, accès réservé au responsable',scope||'apporteur');
}
await db.exec('begin');
await publishTestOffer(latestQuote.affaire_id,a,null);
await publishTestOffer(affaireId,commercial,'crm');
await db.exec('rollback');
// An ordinary ACD creates one quotation; failed creation rolls the entire transition back.
await asUser(commercial);
const batch="select public.atlas_visit(array['a@example.org','A@example.org','b@example.org'],null,current_date,'À contacter','','Envoyer un mail',current_date) as n";
assert.equal((await db.query(batch)).rows[0].n,2);
assert.equal((await db.query(batch)).rows[0].n,0);
const visit=(await db.query("select * from public.field_visits limit 1")).rows[0];
await assert.rejects(()=>db.query("select public.atlas_visit('{}',$1,current_date,'KO','','',null)",[visit.prospect_id]),/Motif/);
await db.query("select public.atlas_visit('{}',$1,current_date,'Sans réponse','','Rappeler',current_date)",[visit.prospect_id]);
const rawAcd=await db.query(`insert into public.acd_requests(prospect_id,requested_by,raison_sociale,siren,siret,company_address,company_postal_code,company_city,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,signatory_capacity,signatory_role)
 values($1,$2,'Commercial atomic test','123456789','12345678900011','1 rue Test','75002','Paris','Test','Client','client@example.org','0612345678','representant_legal','Gérant') returning id`,[prospect.id,commercial]);
const rawId=rawAcd.rows[0].id;
const failingId=(await db.query(`insert into public.acd_requests(prospect_id,requested_by,raison_sociale,siren,siret,company_address,company_postal_code,company_city,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,signatory_capacity,signatory_role)
 values($1,$2,'Rollback test','123456789','12345678900011','1 rue Test','75002','Paris','Test','Client','client@example.org','0612345678','representant_legal','Gérant') returning id`,[rollbackProspect.id,commercial])).rows[0].id;
await asUser(adv);
await rejects(()=>db.query("select public.adv_acd_status($1,'invalid')",[rawId]),'invalid ACD status');
await db.query("select public.adv_acd_status($1,'en_cours')",[rawId]);
await db.query("select public.adv_acd_status($1,'terminee')",[rawId]);await db.query("select public.adv_acd_status($1,'terminee')",[rawId]);
assert.equal((await db.query('select count(*)::int n from public.affaires where prospect_id=$1',[prospect.id])).rows[0].n,1,'idempotent non-partner ACD');
assert.equal((await db.query('select processed_by from public.acd_requests where id=$1',[rawId])).rows[0].processed_by,adv);
await db.query("select public.adv_acd_status($1,'terminee')",[failingId]);
assert.equal((await db.query('select status from public.acd_requests where id=$1',[failingId])).rows[0].status,'terminee');
assert.equal((await db.query('select stage from public.prospects where id=$1',[rollbackProspect.id])).rows[0].stage,'RDV comparatif');
await asUser(admin);await db.query("update public.prospects set raison_sociale='Successful new ACD' where id=$1",[rollbackProspect.id]);
await asUser(adv);await db.query("select public.adv_acd_status($1,'terminee')",[failingId]);await db.query("select public.adv_acd_status($1,'terminee')",[failingId]);
await asUser(commercial);
assert.equal((await db.query('select count(*)::int n from public.affaires where prospect_id=$1',[rollbackProspect.id])).rows[0].n,0,'signature seule sans cotation');
await db.query("select public.transfer_prospect_to_quote($1)",[rollbackProspect.id]);
assert.equal((await db.query('select count(*)::int n from public.affaires where prospect_id=$1',[rollbackProspect.id])).rows[0].n,1,'cotation du commercial');
await asUser(adv);
// ACD signature on partner dossiers keeps the existing explicit quote workflow.
const partnerAcd=(await db.query('select acd_request_id from public.partner_dossiers where id=$1',[did])).rows[0].acd_request_id;
const before=(await db.query('select count(*)::int n from public.affaires')).rows[0].n;
await db.query("select public.adv_acd_status($1,'envoyee')",[partnerAcd]);await db.query("select public.adv_acd_status($1,'terminee')",[partnerAcd]);
assert.equal((await db.query('select count(*)::int n from public.affaires')).rows[0].n,before);
assert.equal((await db.query('select acd_status from public.partner_dossiers where id=$1',[did])).rows[0].acd_status,'signee');
// Commercial and disabled accounts cannot invoke any operational command.
await asUser(commercial);
await rejects(()=>db.query('select * from public.adv_directory()'),'directory forbidden to commercial');
await rejects(()=>db.query('update public.affaires set commission=999 where id=$1',[affaireId]),'commercial cannot change own commission through REST');
await rejects(()=>db.query("update public.affaires set stage='Signé' where id=$1",[affaireId]),'commercial cannot validate own signed dossier through REST');
await rejects(()=>db.query("insert into public.affaires(commercial_id,raison_sociale,commission) values($1,'Forged commission',100)",[commercial]),'commercial cannot insert privileged commission');
// Ordinary sales edits and KO handling still work.
await db.query("update public.affaires set notes='Commercial note',date_relance='2026-12-10' where id=$1",[affaireId]);
await db.query("update public.affaires set stage='KO',ko_reason='Test' where id=$1",[affaireId]);
await db.query("update public.affaires set stage='Demande de cotation' where id=$1",[affaireId]);

await rejects(()=>db.query("select public.adv_save($1,'Signé',1200,null,null,true)",[affair.id]),'commercial cannot perform ADV operation');
await rejects(()=>db.query("select public.adv_acd_status($1,'terminee')",[rawId]),'commercial cannot process ACD');
await rejects(()=>db.query('select public.adv_acd_download($1)',[pid]),'commercial cannot record download');
await asUser(admin);await db.query('update public.profiles set is_active=false where id=$1',[adv]);
await asUser(adv);
for(const table of ['affaires','prospects','acd_requests','acd_request_meters','partner_dossiers','pieces_jointes','crm_notifications']) assert.equal((await db.query('select * from public.'+table)).rows.length,0,'disabled '+table);
assert.equal((await db.query('select * from storage.objects')).rows.length,0,'disabled storage');
await rejects(()=>db.query('select * from public.adv_directory()'),'disabled directory');
await rejects(()=>db.query("select public.adv_save($1,'Signé',1000,null,null,true)",[affair.id]),'disabled ADV save');
await rejects(()=>db.query("select public.adv_acd_status($1,'terminee')",[rawId]),'disabled ACD status');
await rejects(()=>cmd('message',did,{body:'Disabled'}),'disabled partner command');
await asUser(admin);await db.query("select public.adv_save($1,'Signé',1500,'2026-11-20',null,true)",[affair.id]);
assert.ok((await db.query('select * from public.profiles')).rows.length>=5,'admin retains full account access');
console.log('PASS: ADV active/disabled, commercial/admin; direct RLS and Storage isolation; ACD atomicity, partner documents, quotations, notifications and commissions');

// Cumulative permissions: ADV + personal referrer activity, then live revocation.
await asUser(admin);await db.query('update public.profiles set is_active=true,commission_rate=0.4 where id=$1',[adv]);
await db.query("select public.set_profile_permissions($1,array['adv','apporteur'])",[adv]);
await asUser(adv);
const hybridId='20000000-0000-4000-8000-000000000088';
await cmd('submit',hybridId,{...payload,invoices:[await uploadInvoice(hybridId,adv)]});
const hybrid=(await db.query('select * from public.partner_dossiers where id=$1',[hybridId])).rows[0];
assert.equal(hybrid.owner_id,adv,'own referrer dossier while also ADV');

const hybridRequest=(await db.query('select acd_request_id from public.partner_dossiers where id=$1',[hybridId])).rows[0].acd_request_id;
await db.query("select public.adv_acd_status($1,'terminee')",[hybridRequest]);
const hybridQuote=await cmd('quote',hybridId,{...quote,request_key:'30000000-0000-4000-8000-000000000088'});
const hybridAffair=(await db.query('select affaire_id from public.partner_quotes where id=$1',[hybridQuote])).rows[0].affaire_id;
await db.query("select public.adv_save($1,'Signé',2000,'2026-11-21',null,true)",[hybridAffair]);
assert.equal(Number((await db.query('select partner_commission from public.partner_quotes where id=$1',[hybridQuote])).rows[0].partner_commission),800);
await rejects(()=>db.query("insert into public.prospects(raison_sociale,assigned_to) values('No CRM permission',$1)",[adv]),'ADV+apporteur does not imply CRM writes');
await rejects(()=>cmd('draft',did,payload),'combined access cannot claim another partner dossier');
await asUser(b);assert.equal((await db.query('select * from public.partner_dossiers where id=$1',[hybridId])).rows.length,0);
await asUser(admin);await db.query("select public.set_profile_permissions($1,array['apporteur'])",[adv]);
await asUser(adv);assert.equal((await db.query('select * from public.partner_dossiers where id=$1',[did])).rows.length,0,'ADV revocation removes global access without refreshing JWT');
assert.equal((await db.query('select * from public.partner_dossiers where id=$1',[hybridId])).rows.length,1,'own referrer activity preserved');
await rejects(()=>db.query("select public.adv_acd_status($1,'terminee')",[hybridRequest]),'revoked ADV cannot process own ACD');
await rejects(()=>db.query("select public.set_profile_permissions($1,array['administration'])",[adv]),'permission self-escalation forbidden');
await asUser(admin);
await rejects(()=>db.query("select public.set_profile_permissions($1,array['unknown_permission'])",[adv]),'unknown permission denied');
await rejects(()=>db.query("select public.set_profile_permissions($1,array[]::text[])",[admin]),'last active administration permission cannot be removed');
await rejects(()=>db.query("update public.profiles set is_active=false where id=$1",[admin]),'last active administrator cannot be deactivated');
await db.query("select public.set_profile_permissions($1,array['crm','apporteur','qualite'])",[adv]);
await asUser(adv);assert.equal((await db.query('select * from public.partner_dossiers where id=$1',[hybridId])).rows.length,1);
await db.query("insert into public.prospects(raison_sociale,assigned_to,created_by) values('CRM and quality',$1,$1)",[adv]);
assert.equal((await db.query('select * from public.be_contracts')).rows.length,0,'quality+CRM never exposes raw accounting data');
await asUser(admin);await db.query('update public.profiles set is_active=false where id=$1',[adv]);
await asUser(adv);assert.equal((await db.query('select * from public.partner_dossiers')).rows.length,0,'inactive cumulative account denied');
await rejects(()=>cmd('draft','20000000-0000-4000-8000-000000000089',payload),'inactive cumulative account cannot create');
console.log('PASS: ADV+apporteur own activity and commissions, quality+CRM, independent revocation, no escalations, last-administration protection');

// Les modules peuvent être combinés ou retirés sur le même compte.
const field='10000000-0000-4000-8000-000000000077';
await db.exec(`reset role;insert into auth.users(id,email) values('${field}','terrain@example.test');
 update public.profiles set permissions=array['terrain'] where id='${field}';
 insert into public.prospects(raison_sociale,assigned_to,created_by,stage) values('Exclusif Vente','${field}','${field}','Rappels');`);
const saleOnly=(await db.query("select id from prospects where raison_sociale='Exclusif Vente'")).rows[0].id;
await asUser(field);
assert.equal((await db.query("select * from prospects where raison_sociale='Exclusif Vente'")).rows.length,0);
assert.equal((await db.query(batch)).rows[0].n,2);
const own=(await db.query('select * from prospects order by mail limit 1')).rows[0];
assert.ok(own && own.assigned_to===field);
const uploadField=id=>db.query("insert into storage.objects(bucket_id,name) values('pieces-jointes',$1)",['prospects/'+id+'/piece.pdf']);
await uploadField(own.id);
await assert.rejects(()=>uploadField(saleOnly));
assert.equal((await db.query("select * from storage.objects where name like '%/piece.pdf'")).rows.length,1);
assert.equal((await db.query('select * from field_visits')).rows.length,2);
await assert.rejects(()=>db.query("select transfer_prospect_to_quote($1)",[own.id]));
const terrainAcd=await db.query(`insert into public.acd_requests(prospect_id,requested_by,raison_sociale,siren,siret,company_address,company_postal_code,company_city,signatory_first_name,signatory_last_name,signatory_email,signatory_phone,signatory_capacity,signatory_role)
 values($1,$2,'Commercial atomic test','123456789','12345678900011','1 rue Test','75002','Paris','Test','Client','client@example.org','0612345678','representant_legal','Gérant') returning id`,[own.id,field]);

await db.query("insert into public.acd_request_meters(request_id,position,energy_type,identifier,contract_expiry,address,postal_code,city) values($1,0,'electricite','12345678901234','2028-01-01','1 rue Test','75002','Paris')",[terrainAcd.rows[0].id]);
await db.query("update prospects set raison_sociale='Terrain',stage='Demande ACD' where id=$1",[own.id]);
await db.query("insert into public.prospect_compteurs(prospect_id,entreprise_id,type_energie,numero,siret,date_echeance,adresse,code_postal,ville) values($1,$2,'electricite','12345678901234','12345678900011','2028-01-01','1 rue Test','75002','Paris')",[own.id,own.entreprise_id??null]);
await asUser(admin);
await db.query("select public.adv_acd_status($1,'terminee')",[terrainAcd.rows[0].id]);
await asUser(field);
const terrainDeal=(await db.query("select transfer_prospect_to_quote($1) id",[own.id])).rows[0].id;
assert.ok(terrainDeal);
assert.equal((await db.query('select transfer_prospect_to_quote($1) id',[own.id])).rows[0].id,terrainDeal);
await assert.rejects(()=>db.query('select public.atlas_team_overview()'),/Accès refusé/);
await assert.rejects(()=>db.query('select private.atlas_notify_quote($1)',[terrainDeal]));
await asUser(admin);
const quoteAlerts=async id=>(await db.query('select * from crm_notifications where quote_affaire_id=$1 and recipient_id=$2',[id,admin])).rows;
for(const deal of [terrainDeal,affaireId,(await db.query('select affaire_id from partner_quotes where id=$1',[qid])).rows[0].affaire_id]){
 const notices=await quoteAlerts(deal);
 assert.equal(notices.length,1,'one quote notice per deal including retries');
 assert.equal(notices[0].href,'/adv/'+deal);
 assert.equal(notices[0].email_status,'pending');
 assert.equal(notices[0].email_to,'jeremy@capellaenergy.fr');
}
const overview=async(channel='',who=null,bucket='',search='',page=1)=>
 (await db.query('select public.atlas_team_overview($1,$2,$3,$4,$5) data',[channel,who,bucket,search,page])).rows[0].data;
const summary=await overview();
assert.equal(summary.totals.all,summary.totals.crm+summary.totals.terrain+summary.totals.apporteur);
assert.equal(summary.people.reduce((s,p)=>s+p.total,0),summary.count);
const fields=await overview('terrain',field,'quote');
assert.ok(fields.rows.some(r=>r.deal===terrainDeal&&r.channel==='terrain'));
assert.equal(fields.count,fields.people.find(p=>p.id===field).quotes);
const working=await overview('',null,'active');
assert.equal(working.count,summary.people.reduce((sum,p)=>sum+p.active,0));
assert.ok(working.rows.some(row=>row.deal===terrainDeal));
assert.ok(working.rows.every(row=>!['lead','signed','ko'].includes(row.bucket)));
for(const p of summary.people)assert.equal(p.active,p.acds+p.quotes+p.waiting+p.review+p.shared+p.contracts);
const focused=await overview('',field);
assert.equal(focused.count,focused.owner_totals.all);
for(const channel of ['terrain','crm','apporteur']){
 const own=await overview(channel,field);
 assert.equal(own.count,focused.owner_totals[channel]);
 assert.deepEqual(own.owner_totals,focused.owner_totals);
 assert.ok(own.people.some(p=>p.id===field),'The selected person must stay visible on empty channels');
 assert.equal(own.rows.every(row=>row.channel===channel),true);
 assert.equal((await overview(channel,field,'active')).count,own.people.find(p=>p.id===field).active);
}
assert.equal((await overview('terrain',field,'active',fields.rows[0].ref)).rows[0].deal,fields.rows[0].deal);
assert.equal((await overview('terrain',null,'',fields.rows[0].ref)).rows[0].deal,fields.rows[0].deal);
assert.ok((await overview('apporteur')).rows.some(r=>r.partner===did));
const network=await overview('network');
assert.ok(network.rows.some(r=>r.partner===did&&r.partner_owner===a));
assert.ok(network.rows.every(r=>r.partner&&r.channel==='apporteur'&&r.deal!==terrainDeal));
assert.equal(network.count,network.people.reduce((sum,p)=>sum+p.total,0));
assert.ok(network.people.some(p=>p.id===b&&p.access_state==='enabled'&&p.total===0));
assert.ok(!(await overview('network',commercial)).people.some(p=>p.id===commercial));
await db.exec('begin; reset role');
await db.query('update public.affaires set commercial_id=$1 where id=(select affaire_id from public.partner_quotes where id=$2)',[commercial,qid]);
await db.query('update public.profiles set archived_at=now(),is_active=false where id=$1',[a]);
await asUser(admin);
const historical=await overview('network',a);
assert.equal(historical.people.find(p=>p.id===a).access_state,'archived');
assert.ok(historical.rows.some(r=>r.partner===did&&r.partner_owner===a));
assert.equal((await overview('network',commercial)).count,0);
await db.exec('rollback');
await asUser(a);
await assert.rejects(()=>overview('network'),/Accès refusé/);
await asUser(admin);
assert.ok((await overview('crm')).rows.some(r=>r.deal===affaireId));
await asUser(field);
assert.equal((await db.query('select * from affaires where id=$1',[terrainDeal])).rows.length,1);
await assert.rejects(()=>db.query('select atlas_france_ledger()'));
await assert.rejects(()=>db.query('select * from adv_directory()'));
const addVisits=emails=>db.query("select public.atlas_visit($1,null,current_date,'À contacter','','Suivi',current_date) as n",[emails]).then(r=>r.rows[0].n);
assert.equal(await addVisits(['unique@example.org']),1);
assert.equal(await addVisits(['Unique@example.org']),0);
await asUser(admin);
await db.query("select set_profile_permissions($1,array['terrain','apporteur','qualite','belgique_lecture'])",[field]);
await asUser(field);
const emails27=Array.from({length:27},(_,i)=>'visite'+i+'@example.org');
await assert.rejects(()=>addVisits([...emails27,'erreur@']),/Adresse invalide/);
assert.equal(await addVisits([...emails27,emails27[0].toUpperCase()]),27);
assert.equal(await addVisits(emails27),0);
await asUser(admin);
const firstPage=await overview('terrain',field,'lead','visite');
const nextPage=await overview('terrain',field,'lead','visite',2);
assert.equal(firstPage.count,27);
assert.ok((await overview('terrain',field,'active','visite')).rows.length===0);
assert.ok((await overview('terrain',field,'active')).rows.some(row=>row.deal===terrainDeal));
assert.equal(firstPage.rows.length,25);
assert.equal(new Set([...firstPage.rows,...nextPage.rows].map(r=>r.id)).size,27);
await asUser(field);
const visits27=await db.query("select mail from public.prospects p join public.field_visits f on f.prospect_id=p.id where p.assigned_to=$1 and f.author_id=$1 and p.next_action='Suivi' and p.next_action_date=current_date and p.stage='Rappels' and p.mail=any($2)",[field,emails27]);
assert.deepEqual(visits27.rows.map(v=>v.mail).sort(),[...emails27].sort());
const mixedDossier='20000000-0000-4000-8000-000000000057';
await cmd('submit',mixedDossier,{...payload,invoices:[await uploadInvoice(mixedDossier,field)]});
const mixedLead=(await db.query("select prospect_id from partner_dossiers where id=$1",[mixedDossier])).rows[0].prospect_id;
assert.equal((await db.query('select acd_status from partner_dossiers where id=$1',[mixedDossier])).rows[0].acd_status,'en_preparation');
assert.equal((await db.query('select * from field_visits where prospect_id=$1',[mixedLead])).rows.length,0);
const getPage=async(page=1,query='')=>(await db.query("select atlas_visits_page($1,'',$2,null,false) page",[page,query])).rows[0].page;
const pipeline=async scope=>(await db.query("select atlas_pipeline($1) as pipe",[scope])).rows[0].pipe;
const first=await getPage(),secondPage=await getPage(2);
assert.equal(first.total,30);
assert.equal(first.items.length,25);
assert.equal(new Set([...first.items,...secondPage.items].map(x=>x.id)).size,30);
assert.equal((await getPage(1,'visite26@')).matches,1);
assert.equal((await getPage(999)).page,2);
assert.ok((await pipeline('terrain')).affaires.some(d=>d.id===terrainDeal));
assert.ok(!(await pipeline('terrain')).requests.some(d=>d.prospect_id===mixedLead));
await assert.rejects(()=>pipeline('adv'));
await assert.rejects(()=>pipeline('crm'));
await assert.rejects(()=>db.query("select * from atlas_devices"));
await assert.rejects(()=>db.query("select * from atlas_health"));

// Le changement de canal est explicite et ne crée ni visite, ni deuxième demande.
const beforeMove=(await db.query("select acd_request_id from partner_dossiers where id=$1",[mixedDossier])).rows[0].acd_request_id;
const move=()=>db.query("select private.move_pending_opportunity($1,$2,$3) id",[mixedDossier,field,beforeMove]);
await assert.rejects(move);
await db.exec("reset role");
assert.equal((await move()).rows[0].id,mixedLead);
await assert.rejects(move);
await asUser(field);
assert.equal((await getPage()).total,30);
assert.equal((await db.query("select * from partner_dossiers where id=$1",[mixedDossier])).rows.length,0);
assert.equal((await db.query("select * from pieces_jointes where prospect_id=$1",[mixedLead])).rows.length,1);
assert.deepEqual((await pipeline("terrain")).requests.filter(x=>x.prospect_id===mixedLead).map(x=>x.id),[beforeMove]);
await assert.rejects(()=>cmd("message",mixedDossier,{kind:"message",body:"indisponible"}));
await assert.rejects(()=>cmd("submit",mixedDossier,payload));
await assert.rejects(()=>db.query("update partner_dossiers set terrain_at=null where id=$1",[mixedDossier]));
await asUser(admin);
assert.equal((await pipeline('adv')).requests.filter(x=>x.id===beforeMove).length,1);
await db.query("select set_profile_permissions($1,array['terrain'])",[field]);
await asUser(field);
assert.equal((await db.query("select * from prospects where id=$1",[mixedLead])).rows.length,1);
assert.equal((await db.query("select * from prospect_compteurs where prospect_id=$1",[mixedLead])).rows.length,2);
assert.equal((await db.query("select * from terrain_origins where prospect_id=$1",[mixedLead])).rows.length,1);
await assert.rejects(()=>db.query("select transfer_prospect_to_quote($1)",[mixedLead]));
const directId=crypto.randomUUID();
const submitField=(id,data)=>db.query("select public.terrain_submit($1,$2) id",[id,JSON.stringify(data)]).then(v=>v.rows[0].id);
await assert.rejects(()=>submitField(directId,payload));
const directData={...payload,siret:'45678912300001',signatory_email:'direct@example.org',invoices:[await uploadInvoice(directId,field)]};
await assert.rejects(()=>submitField(directId,{...directData,meters:[]}));
assert.equal((await db.query("select * from prospects where id=$1",[directId])).rows.length,0);
assert.equal(await submitField(directId,directData),directId);
assert.equal(await submitField(directId,directData),directId);
assert.equal((await getPage()).total,30);
assert.equal((await pipeline('terrain')).requests.filter(x=>x.prospect_id===directId).length,1);
assert.equal((await db.query("select * from pieces_jointes where prospect_id=$1",[directId])).rows.length,1);
assert.equal((await db.query("select * from acd_request_meters where request_id in (select id from acd_requests where prospect_id=$1)",[directId])).rows.length,2);
await assert.rejects(()=>db.query("insert into terrain_opportunities(prospect_id,owner_id) values($1,$2)",[saleOnly,field]));
await asUser(a);await assert.rejects(()=>submitField(crypto.randomUUID(),directData));
assert.equal((await db.query('select * from terrain_origins')).rows.length,0);
await asUser(admin);
assert.equal((await db.query('select * from partner_dossiers where prospect_id in ($1,$2)',[mixedLead,directId])).rows.length,0);
await db.query("select public.adv_acd_status($1,'terminee')",[beforeMove]);
assert.equal((await db.query("select * from crm_notifications where dossier_id=$1 and href like '/partenaires/%'",[mixedDossier])).rows.length,0);
await asUser(field);
assert.equal((await pipeline('terrain')).requests.find(x=>x.id===beforeMove).status,'terminee');
const movedDeal=(await db.query("select transfer_prospect_to_quote($1) id",[mixedLead])).rows[0].id;
assert.ok((await pipeline('terrain')).affaires.some(d=>d.id===movedDeal));
await db.exec('begin');
await asUser(admin);
await db.query('update public.profiles set is_active=true where id=$1',[adv]);
await db.query("select set_profile_permissions($1,array['adv'])",[adv]);
await publishTestOffer(movedDeal,field,'terrain');
await db.exec('rollback');
await db.exec('reset role');
const requestMail=(await db.query("select * from crm_notifications where title='Nouvelle demande d’ACD' and email_to='jeremy@capellaenergy.fr' and email_status='pending'")).rows;
for(const prospect of [directId,mixedLead,pid]){
 const {id:requestId}=(await db.query('select id from acd_requests where prospect_id=$1',[prospect])).rows[0];
 const emails=requestMail.filter(n=>n.acd_request_id===requestId);
 assert.equal(emails.length,1,'une alerte même après deuxième soumission, transfert ou mise à jour');
 assert.equal(emails[0].actor_id,prospect===pid?a:field);
 assert.equal(emails[0].recipient_id,admin);
 assert.equal(emails[0].href,'/admin/acd?fiche='+requestId);
 assert.ok(emails[0].body.includes(payload.raison_sociale));
 assert.ok(!emails[0].body.includes(payload.signatory_email));
}
// Les appels du serveur d'envoi n'ont pas de session commerciale. Le test doit
// exécuter le vrai trigger sous service_role, même si ce rôle contourne la RLS.
await db.exec("reset role;select set_config('request.jwt.claim.sub','',false);set role service_role;");
const claimMail=async item=>db.query(`update public.crm_notifications
 set email_status='sending',email_attempt_at=now(),acd_attempts=acd_attempts+1
 where id=$1 and acd_request_id=$2 and recipient_id=$3 and email_to=$4
 and email_status='pending' and acd_attempts=0 returning id`,
 [item.id,item.acd_request_id,item.recipient_id,item.email_to]);
for(const mail of requestMail){
 assert.equal((await claimMail(mail)).rows.length,1);
 assert.equal((await claimMail(mail)).rows.length,0,'aucun doublon pendant un envoi');
 const ack=await db.query("update public.crm_notifications set email_status='sent',email_error=null where id=$1 and email_status='sending' returning acd_attempts",[mail.id]);
 assert.equal(ack.rows[0].acd_attempts,1);
 assert.equal((await claimMail(mail)).rows.length,0,'aucun renvoi après confirmation');
}
assert.ok(requestMail.length>=3);
console.log('PASS ACD · prise en charge et confirmation par service_role sans doublon');
await asUser(field);
assert.equal((await db.query('select * from crm_notifications where acd_request_id is not null')).rows.length,0);
console.log('PASS file des alertes ACD · destinataire, doubles soumissions et changements de statut');
console.log('PASS Opportunités Terrain · transfert exclusif, ADV, visite, identité, facture, compteurs, signature, cotation et création directe');
console.log('PASS paginated terrain, scoped commercial pipeline, private telemetry');
console.log('PASS Terrain - single, 27 contacts, reminders, mixed permissions and retries');
await asUser(admin);
await db.query("select set_profile_permissions($1,array['crm'])",[field]);
await asUser(field);
await assert.rejects(()=>db.query(batch));
await assert.rejects(()=>getPage());
await asUser(admin);
await db.query("select set_profile_permissions($1,array['crm','terrain','apporteur'])",[field]);
await asUser(field);
const personal=await pipeline('crm');
const roster=async(group,needle)=>(await db.query("select public.atlas_roster($1,1,$2) roster",[group,needle])).rows[0].roster;
const salesOnly=await roster(0,'Exclusif');
assert.equal(salesOnly.items.length,1);
assert.equal((await roster(0,'visite26@')).items.length,0);
assert.deepEqual((await roster(0,'Exclusif')).counts.slice(0,2),[1,1]);
assert.ok(!personal.affaires.some(d=>d.id===terrainDeal||d.id===movedDeal));
assert.ok(!personal.requests.some(d=>d.prospect_id===directId));
assert.ok(!personal.requests.some(d=>d.prospect_id===mixedLead));
await asUser(admin);
await db.query("select set_profile_permissions($1,array['crm'])",[field]);
await asUser(field);
assert.equal((await db.query('select * from field_visits')).rows.length,0);
await asUser(admin);
await db.query("select set_profile_permissions($1,array['qualite','adv'])",[field]);
await asUser(field);
await db.query("select * from adv_directory()");
await assert.rejects(()=>cmd('quote',did,quote));
await assert.rejects(()=>db.query("select set_profile_permissions($1,array['administration'])",[field]));
await assert.rejects(()=>db.query('select atlas_france_ledger()'));
await asUser(admin);
await db.query("select set_profile_permissions($1,array['qualite'])",[field]);
await asUser(field);
await assert.rejects(()=>db.query('select * from adv_directory()'));
await asUser(adv);
await asUser(admin);
assert.equal((await pipeline('adv')).appointments.length,0);
await db.exec('reset role');
assert.equal((await db.query("select count(*)::int as n from pg_proc where pronamespace='public'::regnamespace and prosecdef and has_function_privilege('anon',oid,'execute')")).rows[0].n,0);
console.log('PASS Terrain isolé, ACD obligatoire, transfert et révocation, Qualité + ADV sans privilèges de gestion.');
// Replay in an isolated transaction. Even the notification trigger must roll back.
await db.exec('begin');
await asUser(commercial);
assert.equal((await db.query("select public.harvey_pilot_crm('enabled')->>'enabled' as ok")).rows[0].ok,'false');
assert.equal((await db.query("select has_function_privilege('authenticated','public.harvey_pilot_agent(text,uuid,text)','execute') as ok")).rows[0].ok,false);
assert.equal((await db.query("select has_function_privilege('anon','public.harvey_pilot_crm(text,uuid,text)','execute') as ok")).rows[0].ok,false);
const newLead=(await db.query("insert into public.prospects(raison_sociale,assigned_to,created_by,stage) values ('Commande',$1,$1,'Rappels') returning id",[commercial])).rows[0].id;
const key=crypto.randomUUID();
const requestAcd=async (data=payload,token=key)=>(await db.query("select public.atlas_request_acd($1,$2,$3) as id",
 [newLead,token,JSON.stringify({...data,siren:'123456789'})])).rows[0].id;
const attemptFail=async (fn)=>{
 await db.exec('savepoint failure');
 await assert.rejects(fn);
 await db.exec('rollback to failure');
};
const follow=async(view,terrain=false)=>(await db.query("select public.atlas_follow_up($1,$2,1) as value",[terrain,view])).rows[0].value;
assert.ok((await follow('rappels')).items.some(x=>x.id===newLead));
assert.ok(!(await follow('rappels',true)).items.some(x=>x.id===newLead));
await asUser(a);await attemptFail(()=>follow('rappels'));
await asUser(commercial);
await asUser(a);await attemptFail(()=>requestAcd());
await asUser(commercial);
await attemptFail(()=>requestAcd({...payload,siret:'99999999900011'}));
await attemptFail(()=>requestAcd({...payload,meters:[payload.meters[0],payload.meters[0]]}));
await db.exec("reset role");
for(const table of ['acd_requests','crm_notifications','acd_request_meters','prospect_compteurs','prospects','entreprises']){
 const linked=(await db.query("select entreprise_id from public.prospects where id=$1",[newLead])).rows[0].entreprise_id;
 if(table==='entreprises'&&!linked)continue;
 await db.exec(`create or replace function public.fail_write() returns trigger language plpgsql as $test$begin raise exception 'test fault';end$test$;
 create trigger inject_fault before insert or update on public.${table} for each row execute function public.fail_write();`);
 await asUser(commercial);await attemptFail(()=>requestAcd());await db.exec("reset role");
 await db.exec(`drop trigger inject_fault on public.${table}`);
 for(const name of ['acd_requests','prospect_compteurs'])assert.equal((await db.query('select 1 from '+name+' where prospect_id=$1',[newLead])).rows.length,0);
 assert.equal((await db.query("select stage from prospects where id=$1",[newLead])).rows[0].stage,'Rappels');
}
await asUser(commercial);
const created=await requestAcd();
assert.equal(await requestAcd(),created);
await db.query("update prospect_compteurs set date_echeance=current_date+interval '7 months' where prospect_id=$1",[newLead]);
assert.equal((await follow('echeances')).items.find(x=>x.id===newLead).meters.length,2);
await db.query("update prospect_compteurs set date_echeance=current_date+interval '9 months' where prospect_id=$1 and type_energie='gaz'",[newLead]);
assert.equal((await follow('echeances')).items.find(x=>x.id===newLead).meters.length,1);
await db.query("update prospect_compteurs set date_echeance=current_date+interval '12 months' where prospect_id=$1",[newLead]);
assert.ok(!(await follow('echeances')).items.some(x=>x.id===newLead));
console.log('PASS relances, séparation Terrain et alerte à huit mois sur deux compteurs puis renouvellement');

await asUser(admin);
assert.equal((await db.query('select 1 from crm_notifications where acd_request_id=$1',[created])).rows.length,1);
assert.equal((await db.query('select 1 from prospect_compteurs where prospect_id=$1',[newLead])).rows.length,2);
await db.query("update acd_requests set status='envoyee' where id=$1",[created]);
await asUser(commercial);
await attemptFail(()=>requestAcd(payload,crypto.randomUUID()));
await db.exec('rollback;reset role;');
console.log('PASS installation Harvey, refus et annulation des écritures ACD, multisite, répétition et statut envoyé');
await db.exec("insert into private.atlas_wakeups(ticket,expires) values ('00000000-0000-4000-8000-000000000001',now()+interval '1 minute'),('00000000-0000-4000-8000-000000000002',now()-interval '1 second')");
await asUser(admin);
const consume=async i=>(await db.query("select public.atlas_claim_wakeup($1) as ok",['00000000-0000-4000-8000-00000000000'+i])).rows[0].ok;
await rejects(()=>consume(1),'wake reserved to service');
await rejects(()=>db.query("select * from public.terrain_mail_dispatch"),'mail queue hidden');
await db.exec('reset role;set role service_role');
assert.equal(await consume(1),true);
assert.equal(await consume(1),false);
assert.equal(await consume(2),false);
await db.exec('reset role');
console.log('PASS tickets à usage unique et file privée');
// Real scheduler predicate with a recording transport. No outgoing HTTP.
await db.exec(`begin;reset role;
 create schema net;
 create table net.calls(payload jsonb);
 create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)
 returns bigint language sql as $test$insert into net.calls values(body);select 1::bigint$test$;
 update crm_notifications set delivery_enabled=false;
 select private.atlas_tick();`);
assert.equal((await db.query('select * from net.calls')).rows.length,0);
const sampleRequest=requestMail[0];
await db.query("update crm_notifications set email_status='pending',created_at=now()-interval '1 hour' where id=$1",[sampleRequest.id]);
assert.equal((await db.query("update crm_notifications set email_status='sending' where id=$1 returning id",[sampleRequest.id])).rows.length,0);
await db.exec("select private.atlas_tick()");
assert.equal((await db.query('select * from net.calls')).rows.length,0);
// A new alert using a fresh row and default eligibility.
await db.query(`with original as (delete from crm_notifications where id=$1 returning *)
 insert into public.crm_notifications(recipient_id,actor_id,acd_request_id,title,body,href,email_to,email_status,created_at)
 select recipient_id,actor_id,acd_request_id,title,body,href,email_to,'pending',now()-interval '2 minutes' from original`,[sampleRequest.id]);
await db.exec("select private.atlas_tick()");
const calls=(await db.query('select payload from net.calls')).rows;
assert.equal(calls.length,1);assert.deepEqual(Object.keys(calls[0].payload),['ticket']);
await db.exec("rollback");
console.log('PASS réveil sans session pour les nouvelles ACD, historique bloqué même pour un ancien client');
await db.exec(`begin;reset role;
 create schema net;
 create table net.calls(payload jsonb);
 create function net.http_post(url text,headers jsonb,body jsonb,timeout_milliseconds integer)
 returns bigint language sql as $test$insert into net.calls values(body);select 1::bigint$test$;
 update crm_notifications set delivery_enabled=false;
 delete from crm_notifications where quote_affaire_id='${terrainDeal}' and recipient_id='${admin}';
 select private.atlas_notify_quote('${terrainDeal}','${admin}');
 select private.atlas_notify_quote('${terrainDeal}','${admin}');
 update crm_notifications set created_at=now()-interval '2 minutes' where delivery_enabled;
 select private.atlas_tick();`);
assert.equal((await db.query('select * from crm_notifications where delivery_enabled')).rows.length,1);
assert.equal((await db.query('select * from net.calls')).rows.length,1);
await db.exec('rollback');
console.log('PASS pilotage paginé, profils cumulés, alertes cotation et rattrapage unitaire');
await db.close();
