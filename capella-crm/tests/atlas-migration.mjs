import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db=new PGlite();
await db.exec(`
 create role authenticated;
 create schema private;
 grant usage on schema private to authenticated;
 create function private.has_permission(text) returns boolean language sql as $$select $1='qualite' and current_setting('app.quality',true)='yes'$$;
 create role anon;
 create function public.is_admin() returns boolean language sql as $$select current_setting('app.admin',true)='yes'$$;
 create table public.be_products (id uuid primary key default gen_random_uuid(),label text not null,kind text,supplier text);
 insert into public.be_products(label) values ('Existant');
 grant select,insert on public.be_products to authenticated;
`);
await db.exec(readFileSync('supabase/migrations/20261216170805_atlas_product_commissions.sql','utf8'));
await db.exec("set role authenticated; set app.admin='yes'");
const create="select public.atlas_create_product('Test','energy','MEGA',6500,3000)";
await db.query(create);
await assert.rejects(db.query(create.replace('3000','6501')));
assert.equal((await db.query('select count(*)::int as n from be_products')).rows[0].n,2);
assert.deepEqual((await db.query('select capella_cents from be_product_commissions')).rows,[{capella_cents:3500}]);
await db.exec("set app.admin='no'");
assert.equal((await db.query('select * from be_product_commissions')).rows.length,0);
await assert.rejects(db.query(create));
await db.exec('reset role; set role anon');
await assert.rejects(db.query('select * from be_product_commissions'));
await assert.rejects(db.query(create));
await db.exec('reset role');
const scope=readFileSync('supabase/migrations/20261216171122_atlas_accounting_scope.sql','utf8');
const tables=[...scope.matchAll(/on public\.(be_\w+)/g)].map(match=>match[1]);
assert.equal(tables.length,8);
for(const table of tables){
 await db.exec(`create table public.${table}(id integer);
 insert into public.${table} values (1);
 alter table public.${table} enable row level security;
 grant select on public.${table} to authenticated;
 create policy permissions_read on public.${table} for select to authenticated using(true);`);
}
await db.exec(scope);
await db.exec("set role authenticated");
for(const table of tables){
 await db.exec("set app.admin='no';set app.quality='no'");
 assert.equal((await db.query('select * from public.'+table)).rows.length,1);
 await db.exec("set app.quality='yes'");
 assert.equal((await db.query('select * from public.'+table)).rows.length,0);
 await db.exec("set app.admin='yes'");
 assert.equal((await db.query('select * from public.'+table)).rows.length,1);
}
await db.close();
console.log('Atlas • catalogue conservé, calcul, transaction et isolation des commissions OK');
