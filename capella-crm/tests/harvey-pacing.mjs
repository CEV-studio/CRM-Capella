import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";

const db=new PGlite();
const migration=name=>db.exec(readFileSync(new URL("../supabase/migrations/"+name,import.meta.url),"utf8"));
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    create table public.profiles(id uuid primary key,is_active boolean default true,
      archived_at timestamptz, must_change_password boolean default false,permissions text[] default '{harvey}',
      constraint profiles_permissions_known check(permissions is not null));`);
  await migration("20261222085912_atlas_harvey_access.sql");
  await migration("20261228112639_atlas_harvey_per_account_pacing.sql");
  await db.exec(`grant usage on schema harvey_pilot,auth to authenticated,anon;
    insert into harvey_pilot.relay(public_key,worker_digest,mode,last_seen) values('test','test','continuous',now());`);
  const [a,b,c,d,blocked]=Array.from({length:5},()=>randomUUID());
  for(const id of [a,b,c,d,blocked])await db.query("insert into profiles(id) values($1)",[id]);
  await db.query("update profiles set is_active=false where id=$1",[blocked]);
  const asUser=async(user,action="ask",ticket=randomUUID(),data="z".repeat(540))=>{
    await db.query("select set_config('request.jwt.claim.sub',$1,false)",[user]);
    await db.exec("set role authenticated");
    try {
      const row=(await db.query("select harvey_pilot.crm_exchange($1,$2,$3) as x",[action,ticket,data])).rows[0];
      return row.x;
    }finally{await db.exec("reset role");}
  };
  await assert.rejects(asUser(blocked),e=>e.code==="42501");
  assert.equal(await asUser(a,"ask",randomUUID(),"invalid"),null);
  const ticket=randomUUID();
  assert.equal((await asUser(a,"ask",ticket)).accepted,true);
  assert.equal(await asUser(a),null);
  for(const user of [b,c])assert.equal((await asUser(user)).accepted,true);
  assert.equal(await asUser(d),null);
  await db.query("update harvey_pilot.jobs set reply='done' where id=$1",[ticket]);
  assert.equal((await asUser(b,"result",ticket)).reply,null);
  assert.equal((await asUser(a,"result",ticket)).reply,"done");
  assert.equal((await asUser(a,"result",ticket)).reply,null);
  for(let i=0;i<5;i++){
    assert.equal((await asUser(a)).accepted,true);
    await db.query("delete from harvey_pilot.jobs where owner_id=$1",[a]);
  }
  const paced=await asUser(a);
  assert.ok(paced.accepted===false && paced.retry_ms>0 && paced.retry_ms<=3000);
  assert.equal((await asUser(d)).accepted,true);
  await db.query("update profiles set permissions='{}' where id=$1",[d]);
  assert.equal((await db.query("select count(*)::int as n from harvey_pilot.jobs where owner_id=$1",[d])).rows[0].n,0);
  await assert.rejects(asUser(d),e=>e.code==="42501");
  await db.query("update harvey_pilot.pacing set next_slot=now() where owner_id=$1",[a]);
  assert.equal((await asUser(a)).accepted,true);
  for(const role of ["authenticated","anon"]){
    await db.exec("set role "+role);
    await assert.rejects(db.query("select * from harvey_pilot.pacing"),e=>e.code==="42501");
    await db.exec("reset role");
  }
  console.log("PASS Harvey · comptes indépendants, quotas, révocation, résultat privé à usage unique");
}finally{
  await db.close();
}
