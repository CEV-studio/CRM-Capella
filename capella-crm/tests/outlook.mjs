// Tests hors ligne · aucun appel réseau ni compte Microsoft réel.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import crypto from "node:crypto";

let saved, delivered, savedRows = [], existing = null, issue, stale = false, tokenError = null, graphError = 0;
const client = {from(table){
  let change;
  const chain={
    select(){return chain},eq(){return chain},in(){return {data:savedRows}},
    maybeSingle(){return {data:change ? (stale?null:{id:"mb"}) : existing}},
    insert(row){saved=row;return {}},
    update(row){change=row;if("connection_error" in row)issue=row.connection_error;return chain},
    upsert(rows){assert.equal(table,"email_messages");savedRows=rows;return {select:()=>({data:rows})}},
    then(res){return res({data:[]})},
  };return chain;
}};
const mocks={
  "server-only":{}, "node:crypto":crypto, "@/lib/supabase/admin":{createAdminClient:()=>client},
};
const env={MICROSOFT_CLIENT_ID:"00000000-0000-0000-0000-000000000001",MICROSOFT_TENANT_ID:"organizations",MICROSOFT_CLIENT_SECRET:"test-secret",GMAIL_TOKEN_ENCRYPTION_KEY:"test",MICROSOFT_REDIRECT_URI:"https://crm.example/api/outlook/callback"};
function compile(file,fetcher){
  const code=ts.transpileModule(readFileSync("src/lib/"+file+".ts","utf8"),{compilerOptions:{esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const exports={};
  new Function("exports","require","process","fetch",code)(exports,k=>mocks[k],{env},fetcher);
  return exports;
}
const secrets=mocks["@/lib/mail-secrets"]=compile("mail-secrets");
mocks["@/lib/outlook-settings"]=compile("outlook-settings");
const recipient=address=>({emailAddress:{address}});
const mockFetch=async(url,init)=>{
  const u=new URL(url);
  assert.ok(init.signal);
  if(u.pathname.endsWith("/token")){
    assert.equal(u.host,"login.microsoftonline.com");
    if (tokenError) return Response.json({error:tokenError},{status:400});
    return Response.json({access_token:"access",refresh_token:"new"});
  }
  assert.equal(u.host,"graph.microsoft.com");
  if(graphError)return new Response(null,{status:graphError});
  assert.equal(init.headers.Authorization,"Bearer access");
  if(u.pathname.endsWith("/me"))return Response.json({id:"graph-id",mail:"Camille@capella.example"});
  if(u.pathname.endsWith("/sendMail")){delivered=Buffer.from(init.body,"base64").toString();return new Response(null,{status:202})}
  if(u.pathname.endsWith("/attachments"))return Response.json({value:[{id:"pdf",name:"offre.pdf",contentType:"application/pdf","@odata.type":"#microsoft.graph.fileAttachment"}]});
  if(u.pathname.endsWith("/$value"))return new Response("pdf");
  assert.ok(u.pathname.endsWith("/messages"));
  if(!u.searchParams.has("$search"))return Response.json({value:[]});
  assert.equal(u.searchParams.get("$search"),'"participants:contact@client.example"');
  return Response.json({"@odata.nextLink":"https://external.example/messages?",value:[
    {id:"1",from:recipient("contact@client.example"),hasAttachments:true},
    {id:"2",from:recipient(saved.email),toRecipients:[recipient("contact@client.example")]},
    {id:"3",from:recipient("autrecontact@client.example")},
    {id:"4",from:recipient(saved.email),toRecipients:[recipient("contact@client.example")],isDraft:true},
  ]});
};
const api=compile("outlook",mockFetch);
assert.equal(await api.startOutlook("u","https://other.example"),null);
const auth=await api.startOutlook("u","https://crm.example");
assert.equal(new URL(auth.url).searchParams.get("code_challenge_method"),"S256");
assert.ok(!auth.url.includes(env.MICROSOFT_CLIENT_SECRET));
await api.connectOutlook({id:"u",full_name:"Camille"},"code","verifier");
assert.notEqual(saved.refresh_token_enc,"new");
assert.equal(secrets.decryptRefreshToken(saved.refresh_token_enc),"new");
assert.equal(saved.provider,"outlook");
assert.equal(saved.email,"camille@capella.example");
existing={...saved,owner_profile_id:"other"};
await assert.rejects(api.connectOutlook({id:"u"},"code","verifier"));
const account={...saved,id:"mb"};
const result=await api.syncOutlook(account,"p","contact@client.example");
assert.equal(result.newCount,2);
assert.deepEqual(savedRows.map(r=>r.direction),["incoming","outgoing"]);
assert.ok(savedRows.every(r=>r.email_account_id==="mb"&&r.prospect_id==="p"));
assert.equal(savedRows[0].attachments[0].filename,"offre.pdf");
assert.equal((await api.downloadOutlook(account,"1",0)).data.toString(),"pdf");
assert.equal((await api.sendOutlook(account,"Subject: Test")).accepted,true);
assert.equal(delivered,"Subject: Test");
await assert.rejects(api.sendOutlook({...account,is_active:false},"inactive"));
await assert.rejects(api.sendOutlook({...account,provider:"gmail"},"wrong provider"));
assert.equal((await api.syncOutlook(account,"p","contact@client.example")).newCount,0);
existing={...saved,is_shared:true};
await assert.rejects(api.connectOutlook({id:"u"},"code","verifier"));
assert.equal(new URL(auth.url).searchParams.get("code_challenge"),
  crypto.createHash("sha256").update(auth.cookie.split("|")[2]).digest("base64url"));
assert.ok(!auth.url.includes(auth.cookie.split("|")[2]));
stale=true;
await assert.rejects(api.sendOutlook(account,"stale"));
assert.equal(delivered,"Subject: Test");
stale=false;
for(const [oauth,status,expected] of [["invalid_grant",0,"reauth"],["invalid_client",0,"configuration"],[null,429,"temporary"],[null,403,"reauth"]]){
  tokenError=oauth;graphError=status;
  await assert.rejects(api.checkOutlook(account));
  assert.equal(issue,expected);
}
graphError=0;
await api.checkOutlook(account);
assert.equal(issue,null);
env.MICROSOFT_TENANT_ID="wrong/../tenant";
assert.equal(await api.startOutlook("u","https://crm.example"),null);
console.log("PASS Outlook · PKCE, boîte personnelle, envoi MIME, pièces, synchronisation, isolation, renouvellement et suivi des erreurs");

const appId=env.MICROSOFT_CLIENT_ID;
assert.equal(await mocks["@/lib/outlook-settings"].saveMicrosoftApp(appId,"organizations","x"),false);
delete env.MICROSOFT_CLIENT_ID;
delete env.MICROSOFT_CLIENT_SECRET;
let config;
mocks["@/lib/supabase/admin"]={createAdminClient:()=>({from(table){
  assert.equal(table,"atlas_microsoft_settings");
  const chain={
    upsert(row){config=row;return {}},select(){return chain},eq(){return chain},maybeSingle(){return {data:config}},
  };return chain;
}})};
const adminConfig=compile("outlook-settings");
assert.equal(await adminConfig.outlookSettings(),null);
assert.equal(await adminConfig.saveMicrosoftApp(appId,"bad/tenant","fixture-secret"),false);
assert.equal(await adminConfig.saveMicrosoftApp(appId,"organizations","fixture-secret"),true);
assert.ok(!JSON.stringify(config).includes("fixture-secret"));
assert.equal((await adminConfig.outlookSettings()).secret,"fixture-secret");
env.GMAIL_TOKEN_ENCRYPTION_KEY="wrong-key";
assert.equal(await adminConfig.outlookSettings(),null);
env.VERCEL_ENV="preview";
assert.equal(compile("outlook-settings").canConfigure,false);
console.log("PASS Outlook · secret chiffré, réglages serveur prioritaires et configuration réservée à la production");

const owner={id:"agent",permissions:["email"],is_active:true};
let mailbox={id:"mb",owner_profile_id:"other",is_shared:false,is_active:true,provider:"outlook"};
let changes;
mocks["next/server"]={NextResponse:Response};
mocks["@/lib/permissions"]=compile("permissions");
mocks["@/lib/auth"]={requireProfile:async()=>owner};
mocks["@/lib/outlook"]={checkOutlook:async()=>{throw new Error("test")}};
mocks["@/lib/supabase/admin"]={createAdminClient:()=>({from(table){
  assert.equal(table,"email_accounts");
  const chain={
    update(row){changes=row;return chain},select(){return chain},eq(){return chain},
    maybeSingle(){return {data:mailbox}},single(){return {}},
  };return chain;
}})};
const manage=compile("manage-mailbox");
const disconnect=()=>manage.manageMailbox(new Request("https://crm.example/api/outlook/disconnect",{
  method:"POST",headers:{origin:"https://crm.example"},body:new URLSearchParams({account_id:"mb",return_to:"//external.example"}),
}),"disconnect");
assert.match((await disconnect()).headers.get("location"),/^https:\/\/crm\.example\/email\?outlook=erreur$/);
assert.equal(changes,undefined);
mailbox={...mailbox,owner_profile_id:owner.id,is_shared:true};
await disconnect();
assert.equal(changes,undefined);
mailbox.is_shared=false;
assert.match((await disconnect()).headers.get("location"),/outlook=deconnecte/);
assert.equal(changes.is_active,false);
assert.equal(changes.refresh_token_enc,"");
assert.ok(changes.connection_version&&changes.disconnected_at);
console.log("PASS Outlook · déconnexion limitée au titulaire, effacement du jeton et redirection interne");
