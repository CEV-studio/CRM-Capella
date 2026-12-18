// Local-only fixtures. Production hosts, mailbox passwords and external delivery are never used.
import {testMailLots} from "./mail-lots.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { once } from "node:events";
import ts from "typescript";
const require=createRequire(import.meta.url);
const accountId="mailbox-test";
const login="camille@smart-electricite.fr";
let box=null,failVerify=false,imapFail=false,uidValidity=1n,failCopy=false;
const mail={INBOX:[],Sent:[]},rows=new Map(),smtpData=[],rcpt=[];
const server=createServer(socket=>{
  let pending="",data=false,parts=[];
  const ok=()=>socket.write("250 OK\r\n");
  socket.write("220 localhost SMTP\r\n");
  socket.on("data",chunk=>{
    pending+=chunk.toString();
    while(pending.includes("\r\n")){
      const end=pending.indexOf("\r\n");
      const line=pending.slice(0,end);pending=pending.slice(end+2);
      if(data){
        if(line!=="."){parts.push(line);continue;}
        smtpData.push(parts.join("\r\n"));parts=[];data=false;ok();continue;
      }
      if(/^EHLO/.test(line))socket.write("250-localhost\r\n250 AUTH PLAIN\r\n");
      else if(/^AUTH /.test(line))socket.write(failVerify?"535 refused\r\n":"235 ok\r\n");
      else if(line==="DATA"){data=true;socket.write("354 go\r\n");}
      else if(line==="QUIT"){socket.end("221 bye\r\n");}
      else {if(/^RCPT/.test(line))rcpt.push(line);ok();}
    }
  });
});
server.listen(0,"127.0.0.1");
await once(server,"listening");
const validate=(cfg,host,port)=>{
  assert.equal(cfg.secure,true);assert.equal(cfg.tls.rejectUnauthorized,true);
  assert.equal(cfg.host,host);assert.equal(cfg.port,port);assert.equal(cfg.auth.user,login);
};
class Imap {
  constructor(cfg){validate(cfg,"imap.mail.ovh.net",993);assert.equal(cfg.logger,false);}
  on(){}
  close(){}
  async connect(){if(imapFail)throw {authenticationFailed:true}}
  async list(){return [{path:"Sent",specialUse:"\\Sent"}]}
  async mailboxOpen(path,options){
    assert.equal(options.readOnly,true);this.path=path;
    return {uidValidity,exists:mail[path].length};
  }
  async append(path,raw){if(failCopy)throw Error();mail[path].push(raw);return {uid:mail[path].length,uidValidity}}
  async search(filter,options){assert.equal(options.uid,true);return mail[this.path].map((_,i)=>i+1);}
  async fetchAll(range,query){
    return range.split(",").map(n=>({uid:Number(n),size:mail[this.path][n-1].length,source:query.source?mail[this.path][n-1]:undefined}));
  }
  async fetchOne(uid){return {source:mail[this.path][Number(uid)-1]}}
}
const db={
  rpc(name,{p_addresses}){return {data:name==="ovh_connection_allowed"?true:
    p_addresses.filter(a=>a==="known@demo.example").map(address=>({address,target:"affaire-deal"}))}},
  from(table){
    let filter=()=>true,payload;
    function where(fn){const prior=filter;filter=row=>prior(row)&&fn(row);return chain;}
    const get=()=>table==="email_accounts"?(box?[box]:[]):table==="email_messages"?[...rows.values()]:[];
    const chain={
      select(){return chain},eq(k,v){return where(row=>row[k]===v)},is(k,v){return chain.eq(k,v)},
      in(k,v){return where(row=>v.includes(row[k]))},limit(){return chain},
      insert(row){box={...row,id:accountId};return chain},
      single(){return chain.maybeSingle()},maybeSingle(){return {data:get().filter(filter)[0]||null}},
      update(changes){for(const row of get())Object.assign(row,changes);return chain},
      upsert(all){payload=[];for(const row of [all].flat()){
        if(!rows.has(row.gmail_message_id)){rows.set(row.gmail_message_id,row);payload.push(row);}
      }return chain;},
      then(done){return done({data:payload||get().filter(filter)})},
    };return chain;
  }
};
const modules={
  "server-only":{},imapflow:{ImapFlow:Imap},
  nodemailer:{createTransport(cfg){
    validate(cfg,"smtp.mail.ovh.net",465);
    return require("nodemailer").createTransport({host:"127.0.0.1",port:server.address().port,auth:cfg.auth,secure:false,ignoreTLS:true});
  }},
  "@/lib/supabase/server":{createClient:()=>db},"@/lib/supabase/admin":{createAdminClient:()=>db},
  "@/lib/gmail-account":{getGmailAccountForProfile:()=>box,getGmailAccountById:()=>box},
  "@/lib/gmail":{},"@/lib/outlook":{},
};
const compile=name=>{
  const code=ts.transpileModule(readFileSync("src/lib/"+name+".ts","utf8"),{
    compilerOptions:{esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText;
  const exports={};
  new Function("exports","require","process",code)(exports,k=>modules[k]||require(k),{env:{GMAIL_TOKEN_ENCRYPTION_KEY:"local-only"}});
  modules["@/lib/"+name]=exports;
  return exports;
};
compile("mail-secrets");compile("mail-target");
const conn=compile("ovh-connection"),ovh=compile("ovh-mail"),tools=compile("gmail-message-tools");
const incoming=(id,address,refs="")=>Buffer.from([
  "Message-ID: <"+id+"@demo.example>","From: "+address,"To: "+login,"Subject: Re: devis",
  ...(refs?["In-Reply-To: "+refs]:[]),"","Bonjour "+id,
].join("\r\n"));
try {
  assert.throws(()=>conn.mailboxAddress("camille@smart-electricite.fr.invalid"));
  assert.throws(()=>conn.mailboxAddress("camille@external.example"));
  const me={id:"u",full_name:"Camille"};
  imapFail=true;
  await assert.rejects(conn.connectOvh(me,login,"fake-password"));assert.equal(box,null);
  imapFail=false;failVerify=true;
  await assert.rejects(conn.connectOvh(me,login,"fake-password"));assert.equal(box,null);
  failVerify=false;
  await conn.connectOvh(me,login.toUpperCase(),"fake-password");
  assert.equal(box.provider,"ovh");assert.equal(box.email,login);
  assert.ok(!JSON.stringify(box).includes("fake-password"));
  await assert.rejects(conn.connectOvh({...me,id:"other"},login,"fake-password"));
  assert.equal(smtpData.length,0);
  const input={profileId:"u",expectedAccountId:accountId,ovhOnly:true,to:"contact@demo.example",
    cc:["copy@demo.example"],bcc:["hidden@demo.example"],subject:"Un devis été",body:"Bonjour",
    attachments:[{fileName:"facture.pdf",mime:"application/pdf",data:Buffer.from("pdf")}],
    target:{prospect_id:"p",affaire_id:null,template:null}};
  await assert.rejects(tools.sendGmailMessageAdvanced({...input,expectedAccountId:"other"}));
  const sent=await tools.sendGmailMessageAdvanced(input);
  assert.equal(smtpData.length,1);assert.equal(mail.Sent.length,1);
  assert.ok(rcpt.some(s=>s.includes("hidden@demo.example")));
  assert.ok(!smtpData[0].includes("hidden@demo.example"));
  const original=rows.get(sent.id);
  assert.equal(original.prospect_id,"p");assert.equal(original.subject,input.subject);
  assert.ok(smtpData[0].includes(original.header_message_id));
  mail.INBOX.push(incoming("a","alias@demo.example",original.header_message_id),incoming("b","known@demo.example"),incoming("c","other@demo.example"));
  assert.equal((await ovh.syncOvh(box)).newCount,3);
  assert.equal(rows.size,4);assert.equal((await ovh.syncOvh(box)).newCount,0);
  const list=[...rows.values()];
  assert.equal(list[1].prospect_id,"p");assert.equal(list[1].gmail_thread_id,original.gmail_thread_id);
  assert.equal(list[2].affaire_id,"deal");
  assert.equal(list[3].prospect_id,null);assert.equal(list[3].affaire_id,null);
  assert.equal((await ovh.downloadOvh(box,sent.id,0)).data.toString(),"pdf");
  uidValidity=2n;
  await assert.rejects(ovh.downloadOvh(box,sent.id,0));
  failCopy=true;
  const accepted=await tools.sendGmailMessageAdvanced({...input,inReplyTo:list[1].header_message_id,threadId:original.gmail_thread_id});
  assert.equal(smtpData.length,2);assert.ok(accepted.warning);assert.ok(rows.has(accepted.id));
  assert.ok(smtpData[1].includes("In-Reply-To: "+list[1].header_message_id));
  await assert.rejects(ovh.syncOvh({...box,is_active:false}));
  console.log("PASS OVH · SMTP local, IMAP simulé, chiffrement, refus, copie, CCI, pièces, fils, alias, clients et doublons");
  failCopy=false;
  await testMailLots({compile,modules,box,me,rows,smtpData,rcpt,db});
}finally{server.close();}
