import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';

const require=createRequire(import.meta.url);
const {NextRequest,NextResponse}=require('next/server');
function compile(file,env={}){
 const code=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{
  module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022
 }}).outputText;
 const mod={exports:{}};
 new Function('module','exports','require',code)(mod,mod.exports,k=>env[k]??require(k));
 return mod.exports;
}
const key='x-atlas-profile-hint';
const user='11111111-2222-4333-8444-555555555555';
const other='21111111-2222-4333-8444-555555555555';
const profile=id=>({id,is_active:true,permissions:id===user?['crm']:['administration']});
const permissions=compile('src/lib/permissions.ts');
let hint=user,sub=user,inactive=false,wrong=false,reads=[],finishAuth,refresh;
const client={
 auth:{
  getClaims:async()=>{
   if(refresh)refresh([{name:'sb-127-auth-token',value:'renewed',options:{path:'/',httpOnly:true}}]);
   if(finishAuth)await finishAuth;
   return {data:sub?{claims:{sub}}:null};
  },
  signOut:async()=>{}
 },
 from(table){
  assert.equal(table,'profiles');
  return {select:()=>({eq:(_,id)=>{
   reads.push(id);
   const get=async()=>({data:{...profile(wrong?other:id),is_active:!inactive}});
   return {single:get,maybeSingle:get};
  }})};
 }
};
const {requireProfile}=compile('src/lib/auth.ts',{
 'server-only':{},react:{cache:f=>f},'@/lib/permissions':permissions,
 'next/headers':{headers:async()=>new Headers(hint?{[key]:hint}:{})},
 'next/navigation':{redirect:path=>{throw Error('redirect '+path)}},
 '@/lib/supabase/server':{createClient:async()=>client}
});
let release;
finishAuth=new Promise(resolve=>{release=resolve});
const loading=requireProfile();
await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(reads,[user],'profile read overlaps verification');
release();
assert.equal((await loading).id,user);
for(hint of [null,'bad',other]){
 reads=[];
 assert.deepEqual((await requireProfile()).permissions,['crm']);
 assert.equal(reads.at(-1),user);
}
hint=other;
sub=null;
await assert.rejects(requireProfile(),/redirect \/connexion/);
sub=hint=user;
inactive=true;
await assert.rejects(requireProfile(),/compte-desactive/);
inactive=false;
wrong=true;
await assert.rejects(requireProfile(),/compte-desactive/);
wrong=false;
process.env.NEXT_PUBLIC_SUPABASE_URL='https://example.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY='test';
const proxy=compile('src/proxy.ts',{
 '@supabase/ssr':{createServerClient:(_url,_key,options)=>{refresh=options.cookies.setAll;return client;}},
 'next/server':{NextRequest,NextResponse},'@/lib/permissions':permissions
}).default;
const request=new NextRequest('https://example.test/prospection',{headers:{[key]:other}});
const response=await proxy(request);
assert.equal(response.headers.get(key),null);
assert.equal(response.headers.get('x-middleware-request-'+key),user);
assert.equal(response.cookies.get('sb-127-auth-token').value,'renewed');
assert.ok(response.cookies.get('sb-127-auth-token').httpOnly);
assert.match(response.headers.get('x-middleware-request-cookie'),/renewed/);
console.log('PASS profile scheduling, verified identity, inactive profile, cookie refresh');

// The note pre-read can overlap session verification. The conditional write
// must wait for it, including when a user has to reset their password.
const input={id:user,mode:'Note',updated:'2027-01-02T10:00:00Z',reason:' Nouvelle note '};
const previous='Note plus ancienne';
const writes=[];
let readCount=0,approve,readError=false,conflict=false;
const db={from(table){
 assert.equal(table,'prospects');
 const fields={};
 let patch;
 return {
  eq(k,v){fields[k]=v;return this},
  is(k,v){fields[k]=v;return this},
  select(){return this},
  update(value){patch=value;return this},
  async maybeSingle(){
   assert.deepEqual(fields,{id:user,updated_at:input.updated,deleted_at:null,entered_conversion_at:null});
   if(patch){
    writes.push(patch);
    return {data:conflict?null:{id:user,updated_at:'revision-2'}};
   }
   readCount++;
   return {data:{notes:previous},error:readError};
  }
 };
}};
const {qualify}=compile('src/components/atlas/qualify.ts',{
 '@/lib/permissions':permissions,'@/lib/supabase/server':{createClient:async()=>db},
 '@/lib/auth':{requireProfile:()=>new Promise(resolve=>{approve=resolve})},
 'next/cache':{revalidatePath:()=>assert.fail('unexpected revalidation')}
});
async function save(actor){
 const initialReads=readCount,initialWrites=writes.length;
 const pending=qualify(input);
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(readCount,initialReads+1);
 assert.equal(writes.length,initialWrites);
 approve(actor);
 return pending;
}
for(const actor of [{...profile(user),is_active:false},{...profile(user),permissions:['adv']},
 {...profile(user),must_change_password:true}]){
 assert.equal(await save(actor),'Accès refusé.');
}
readError=true;
assert.match(await save(profile(user)),/Lecture des notes impossible/);
assert.equal(writes.length,0);
readError=false;
assert.deepEqual(await save(profile(user)),{preview:'Nouvelle note',updated:'revision-2'});
assert.deepEqual(writes,[{notes:'Nouvelle note\n'+previous}]);
conflict=true;
assert.match(await save(profile(user)),/fiche a changé/);
console.log('PASS pending approval, denied roles, password reset, failed read, note history and stale revision');

const notes=[];
const {POST}=compile('src/app/api/prospects/note-rapide/route.ts',{
 '@/lib/ovh-origin':compile('src/lib/ovh-origin.ts'),
 '@/components/atlas/qualify':{qualify:async fields=>{
  notes.push(fields);
  return {updated:'revision-2',preview:'Nouvelle note'};
 }}
});
const send=(data,origin='https://example.test',type='application/json')=>POST(new Request('https://example.test/api/prospects/note-rapide',{
 method:'POST',headers:{host:'example.test',origin,'content-type':type},body:JSON.stringify(data)
}));
assert.equal((await send(input,'https://other.test')).status,403);
assert.equal((await send(input,undefined,'text/plain')).status,415);
assert.equal((await send({id:user})).status,400);
assert.equal(notes.length,0);
const receipt=await send({...input,mode:'KO',stage:'KO'});
assert.deepEqual(notes,[input]);
assert.equal(receipt.headers.get('cache-control'),'no-store');
assert.equal((await receipt.json()).updated,'revision-2');
console.log('PASS same-origin quick notes, content type, mode and revision');
