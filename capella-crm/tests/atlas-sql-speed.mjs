import { PGlite } from '@electric-sql/pglite';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
process.on('uncaughtException',e=>{console.error('TEST FAILED:',e.message,e.where??'');process.exit(1);});
const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create schema storage;
create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',raw_app_meta_data jsonb default '{}');
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner_id text,metadata jsonb);
alter table storage.objects enable row level security;
grant usage on schema public,auth,storage to authenticated,anon,service_role;
grant execute on all functions in schema auth to authenticated;
alter default privileges in schema public grant all on tables to authenticated,service_role;`);
for (const file of fs.readdirSync(root + '/supabase/migrations').sort()) {
  await db.exec(fs.readFileSync(root + '/supabase/migrations/' + file, 'utf8').replace(/create extension if not exists "pgcrypto";/g, ''));
}
await db.exec('grant all on all sequences in schema public to authenticated,service_role;');
const admin='10000000-0000-4000-8000-000000000001', a='10000000-0000-4000-8000-000000000002', b='10000000-0000-4000-8000-000000000003', partner='10000000-0000-4000-8000-000000000004', disabled='10000000-0000-4000-8000-000000000005';
for (const [i,id] of [admin,a,b,partner,disabled].entries()) await db.query("insert into auth.users(id,email,raw_user_meta_data) values($1,$2,'{\"full_name\":\"Test\"}')",[id,`test${i}@example.org`]);
await db.query("update public.profiles set permissions=ARRAY['crm','email'], can_view_all=false,can_manage_team=false");
await db.query("update public.profiles set permissions=ARRAY['administration'] where id=$1",[admin]);
await db.query("update public.profiles set permissions=ARRAY['apporteur'] where id=$1",[partner]);
await db.query('update public.profiles set is_active=false where id=$1',[disabled]);

// Every special case has its own power label, so mismatched exclusions
// cannot compensate for one another when the totals are compared.
const role=async account=>db.exec("reset role;select set_config('request.jwt.claim.sub','"+account+"',false);set role authenticated;");
await db.query(`insert into public.prospects(raison_sociale,puissance,assigned_to,siren,pdl,pce,deleted_at,entered_conversion_at,became_client_at)
  values ('owner','owner',$1,'11111111111111','22222222222222','33333333333333',null,null,null),
         ('owner copy','by siren',null,'11111111111111',null,null,null,null,null),
         ('power copy','by pdl',null,null,'22222222222222',null,null,null,null),
         ('gas copy','by pce',null,null,null,'33333333333333',null,null,null),
         ('different column','cross',null,null,'11111111111111',null,null,null,null),
         ('open','open',null,null,null,null,null,null,null),
         ('deleted','deleted',$1,'99999999999999',null,null,now(),null,null),
         ('deleted copy','available',null,'99999999999999',null,null,null,null,null),
         ('converted','converted',null,null,'44444444444444',null,null,now(),null),
         ('converted copy','converted copy',null,null,'44444444444444',null,null,null,null),
         ('client','client',null,null,null,'55555555555555',null,null,now()),
         ('client copy','client copy',null,null,null,'55555555555555',null,null,null),
         ('short','short',$1,'123456789',null,null,null,null,null),
         ('short copy','short copy',null,'123456789',null,null,null,null,null),
         ('sold','signed',null,'66666666666666',null,null,null,null,null),
         ('sold copy','signed copy',null,'66666666666666',null,null,null,null,null),
         ('sale identifier','signed pdl',null,null,'77777777777777',null,null,null,null),
         ('archived sale','archived sale',null,null,'88888888888888',null,null,null,null),
         ('pending sale','pending sale',null,null,'77777777777778',null,null,null,null),
         ('blank',null,null,null,null,null,null,null,null)`,[a]);
await db.query(`insert into public.affaires(raison_sociale,commercial_id,created_by,stage,date_signature,pdl_elec,prospect_id,deleted_at)
  values ('Test main',$1,$1,'Signé',current_date,'77777777777777',(select id from prospects where raison_sociale='sold'),null),
         ('Test archive',$1,$1,'Signé',current_date,'88888888888888',null,now()),
         ('Test pending',$1,$1,'Demande de cotation',null,'77777777777778',null,null)`,[a]);
const powers="select atlas_reservoir_powers() as groups";
const reference=`select coalesce(jsonb_agg(g),'[]'::jsonb) as groups from
  (select puissance,count(*) as total from public.reservoir_disponible group by puissance) g`;
const sorted=rows=>rows.slice().sort((x,y)=>String(x.puissance).localeCompare(String(y.puissance)));
async function read(sql){return sorted((await db.query(sql)).rows[0].groups)}
await role(admin);
const actual=await read(powers);
assert.deepEqual(actual,await read(reference));
assert.ok(actual.some(x=>x.puissance==='open'));
assert.ok(!actual.some(x=>x.puissance==='signed pdl'));
for(const id of [a,partner,disabled]){
  await role(id);
  await assert.rejects(()=>db.query(powers),error=>error.code==='42501');
}
await db.exec('reset role;set role anon');
await assert.rejects(()=>db.query(powers),error=>error.code==='42501');
console.log('PASS reservoir counts match the allocation view, duplicates and role checks');

if(process.env.ATLAS_SQL_BENCH==='1'){
  await db.exec('reset role');
  await db.query(`insert into public.prospects(raison_sociale,assigned_to,stage,siren,pdl,puissance,next_action_date)
    select 'Boutique '||i,case when i<=1079 then $1::uuid when i<=1112 then $2::uuid end,
      'Rappels',lpad(i::text,14,'0'),lpad(i::text,14,'0'),(i%8*3)::text||' kVA',current_date
    from generate_series(1,9434) i`,[a,b]);
  await db.exec('analyze');
  await role(admin);
  const expected=await read(reference);
  for(const sql of [reference,powers]){
    await read(sql);
    const times=[];
    for(let i=0;i<5;i++){
      const t=performance.now(),rows=await read(sql);
      times.push(Math.round(performance.now()-t));
      assert.deepEqual(rows,expected);
    }
    console.log(sql===reference?'view':'aggregate',times,'median',times.slice().sort((a,b)=>a-b)[2]);
  }
}
await db.close();
