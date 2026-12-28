import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import * as crypto from "node:crypto";
import * as timers from "node:timers/promises";

import * as filters from "../src/lib/harvey/filters.mjs";

// Même méthode que tests/adv-access.mjs. Aucune connexion HTTP ou Supabase.
function compile(file, imports = {}, adapt = code=>code) {
  const js = ts.transpileModule(adapt(readFileSync("src/" + file + ".ts", "utf8")), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  new Function("exports", "require", js)(exports, name => {
    assert.ok(Object.hasOwn(imports, name), "Import inattendu " + name);
    return imports[name];
  });
  return exports;
}
const types = compile("lib/harvey/types");
const search = compile("lib/harvey/search", { "./filters.mjs": filters });
const answers = compile("lib/harvey/answer", {
  "server-only": {}, "./search": search, "./filters.mjs": filters,
});
const grounded = compile("lib/harvey/grounded", {
  "server-only":{}, "node:crypto":crypto, "./search":search, "./filters.mjs":filters, "./answer":answers,
});

const source = { statut:"valide", type:"marche", perimetre:"fr-pro", titre:"Puissance", origin:"notion",
  date:"2025-01-02", source:"Notion · Test", body:"La puissance se mesure en kVA.", url:"https://example.test/secret" };
const mail = {...source,type:"playbook",titre:"Relance",body:"Objet : [Objet]\nBonjour,\nTexte du modèle pour la facture de gaz\nCordialement,\nNote : [Note]"};
const q = "C’est quoi des kVA ?";
const proof = { reponse:"Les kVA indiquent la puissance.",initiative:"",citations:[{id:1,citation:source.body}],lecture:[[1,1]] };
const at = Date.now();
assert.equal(grounded.canRemember("Mon client est chez Dupont"),false);
assert.equal(grounded.canRemember(q),true);
const prior = {role:"user",text:q,at};
const parsed = (question,history) => types.parseQuestion({question,history});
const follow = "Explique-moi plus simplement";
for (const turn of [{...prior,at:at-86_400_000},{...prior,at:at+86_400_000},{...prior,role:"assistant"},{...prior,at:undefined}])
  assert.deepEqual(parsed(follow,[turn]).history,[]);
const first = async (question,history=[prior],docs=[source]) => {
  let sent;
  await grounded.groundedAnswer(docs,parsed(question,history),async packet=>{ sent=packet;return null; });
  return sent;
};
assert.ok((await first(follow)).question.includes(q));
assert.ok((await first("Donne-moi un exemple avec un boulanger",[prior,{...prior,text:follow}])).question.includes(q));
assert.equal((await first("C’est quoi le TURPE ?")).question,"C’est quoi le TURPE ?");
for (const text of ["IBAN FR123456789123", "Le client est chez Dupont", "En Belgique", "https://example.org", "Commission de mon contrat"])
  assert.equal((await first(follow,[{...prior,text}])).question,follow);
const message = await first("Maintenant prépare-moi un mail pour ce client",[{...prior,text:"Il manque la facture de gaz"}],[mail]);
assert.match(message.question,/^Brouillon de mail .*facture de gaz/);
assert.equal(message.stamp,undefined);
assert.equal(message.passages.length,1);
assert.ok(grounded.encodeRequest(message));
const wide = Array.from({length:28},(_,i)=>({...mail,titre:"Relance "+i}));
const paged = await first("Brouillon de mail pour le gaz",[],wide);
assert.ok(paged.catalogue.length>0);
assert.equal(paged.passages.length,0);
assert.ok(grounded.encodeRequest(paged));
const study = grounded.studyCards([source,{...source,statut:"archive"},{...source,body:"Page sur la Belgique."}]);
assert.deepEqual(study.pages,[[source.titre,[source.body]]]);
assert.equal((await first(q,[])).stamp,study.stamp);
assert.notEqual(grounded.studyCards([{...source,body:source.body+" Test."}]).stamp,study.stamp);
const answer = async data=>grounded.groundedAnswer([source],parsed(q,[]),async ()=>JSON.stringify(data));
assert.equal((await answer(proof)).text,proof.reponse);
for (const lecture of [[],[[2,1]],[[1,2]],[[1,1],[1,1]]]) assert.equal((await answer({...proof,lecture})).sources.length,0);
assert.equal((await answer({...proof,citations:[{id:1,citation:"Réponse sans preuve"}]})).sources.length,0);

const engagement = {...source,titre:"Objections",body:"Avant de parler du prix ou du délai, il faut vérifier le contrat en cours."};
const objection = async reponse=>{
  let calls=0;
  const reply=await grounded.groundedAnswer([engagement],parsed("Que répondre à un client déjà engagé ?",[]),async packet=>{
    calls++;
    return JSON.stringify({reponse,initiative:"",citations:[{id:1,citation:engagement.body}],...(packet.stamp?{lecture:[[1,1]]}:{})});
  });
  return {calls,reply};
};
const caution="S’il est déjà engagé, ne lui promets ni prix ni délai sans vérification.";
const valid=await objection(caution);
assert.equal(valid.calls,1);
assert.equal(valid.reply.text,caution);
for(const message of ["Je vous promets un prix fixe.","Je te garantis le prix.","Promets un prix et un délai.",caution+" Je vous promets ce prix."]){
  const unsafe=await objection(message);
  assert.equal(unsafe.reply.sources.length,0);
  assert.notEqual(unsafe.reply.text,message);
}

const originals=[source];
let delivered=0;
for(let i=0;i<2;i++){
  const r=await grounded.groundedAnswer(originals,parsed(q,[]),async p=>{
    assert.equal(p.stamp,study.stamp);
    return JSON.stringify({...proof,instant:true});
  },"test",()=>{delivered++;});
  assert.equal(r.text,proof.reponse);
}
assert.equal(delivered,2);
assert.equal((await answer({...proof,instant:true,citations:[{id:1,citation:"Réponse sans preuve"}]})).sources.length,0);

const author=crypto.generateKeyPairSync("ed25519");
const target=crypto.generateKeyPairSync("rsa",{modulusLength:3072});
const der=key=>key.publicKey.export({format:"der",type:"spki"});
const pin=key=>crypto.createHash("sha256").update(der(key)).digest("hex");
const machine=compile("lib/harvey/study",{"server-only":{},"node:crypto":crypto},s=>s
  .replace(/const sign = "\w+"/,'const sign = "'+pin(author)+'"')
  .replace(/const receive = "\w+"/,'const receive = "'+pin(target)+'"'));
const relay=compile("lib/harvey/relay",{"server-only":{},"node:crypto":crypto,"node:timers/promises":timers,
  "@/lib/supabase/server":{},"./preview":{},"./grounded":grounded});
let production=true;
let reads=0;
const route=compile("app/api/harvey/veille/route",{
  "node:crypto":crypto,"@/lib/harvey/study":machine,"@/lib/harvey/grounded":grounded,
  "@/lib/harvey/preview":{harveyProduction:()=>production},"@/lib/harvey/relay":relay,
  "@/lib/harvey/index":{documents:async()=>{reads++;return [source];}},
});
const send=(patch={},age=0)=>{
  const t=String(Math.floor(Date.now()/1000)-age);
  return route.POST(new Request("https://example.test/api/harvey/veille",{method:"POST",headers:{
    "x-study-at":t, "x-study-sign":der(author).toString("base64"),"x-study-receive":der(target).toString("base64"),
    "x-study-proof":crypto.sign(null,Buffer.from("harvey:fr:study:v1:"+t),author.privateKey).toString("base64"),...patch}}));
};
for(const patch of [{"x-study-proof":"non"},{"x-study-receive":"non"},{"x-study-sign":""},{cookie:"test"},{"sec-fetch-site":"same-origin"}])
  assert.equal((await send(patch)).status,403);
assert.equal((await send({},90)).status,403);
production=false;
assert.equal((await send()).status,403);
assert.equal(reads,0);
production=true;
const result=await send();
assert.equal(result.status,200);
assert.equal(result.headers.get("Cache-Control"),"private, no-store");
const {id,payload}=await result.json();
const buf=Buffer.from(payload,"base64");
const key=crypto.privateDecrypt({key:target.privateKey,oaepHash:"sha256"},buf.subarray(0,384));
const aes=crypto.createDecipheriv("aes-256-gcm",key,buf.subarray(384,396));
aes.setAAD(Buffer.from("request:"+id));
aes.setAuthTag(buf.subarray(-16));
assert.deepEqual(JSON.parse(Buffer.concat([aes.update(buf.subarray(396,-16)),aes.final()]).toString()),study);
console.log("PASS Harvey · contexte 24 h, changements de sujet, preuves, veille réservée au relais et chiffrée");
