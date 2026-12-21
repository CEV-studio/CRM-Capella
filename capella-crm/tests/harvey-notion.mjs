import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { buildIndex } from "../scripts/index-harvey.mjs";
import { syncNotion } from "../scripts/sync-harvey-notion.mjs";
import { restricted } from "../src/lib/harvey/filters.mjs";

// Doubles de transport uniquement, aucun accès réseau ni index de travail.
const root = "4309137c-d101-81c7-9807-c8b49517d3c2";
const edited = "2026-12-15T00:00:00.000Z";
const token = randomUUID();
const txt = plain_text => ({ type: "text", plain_text });
function block(parent, type, value, nested = false) {
  return {
    object: "block", id: randomUUID(), parent: { type: "page_id", page_id: parent },
    last_edited_time: edited, has_children: nested, type, [type]: value,
  };
}
const page = (p, title) => block(p, "child_page", { title }, true);
const line = (p, text) => block(p, "paragraph", { rich_text: [txt(text)] });
const list = (results, next_cursor = null) => Response.json({
  object: "list", results, next_cursor, has_more: next_cursor !== null,
});
const sections = ["Prospection et playbook", "Templates de mails", "Référentiel",
  "Fiches pratiques Smart-Électricité", "Formation marché de gaz"].map(title => page(root, title));
sections[2].id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
sections[4].id = "aaaaaaaa-bbbb-4ccc-8ddd-000000000001";
const [play, mail, ref, guide, gas] = sections.map(section => section.id);
const child = page(mail, "Demande de facture");
const loop = block(ref, "column_list", {}, true);
const nested = line(loop.id, "Date d’effet métier : 01/08/2025");
nested.parent = {type:"block_id",block_id:loop.id};
const unsafe = ["Facture client", "Conditions des partenaires", "Commissions", "Identifiants"].map(t => page(guide, t));
const foreign = randomUUID();
const link = block(root, "link_to_page", {page_id:foreign}, true);
const copy = block(root, "synced_block", {synced_from:{block_id:foreign}}, true);
const image = block(ref, "image", {caption:[txt(foreign)]}, true);
const file = block(ref, "file", {name:foreign}, true);
const archived = { ...page(mail, "Templates de mails"), in_trash:true };
const cursor = "a&b=?/c";
const pages = new Map([
  [root, () => list([link, copy, ...sections.slice(0, 2)], cursor)],
  [root + cursor, () => list(sections.slice(2))],
  [play, () => list([line(play,"Situation : le client n’a envoyé que sa facture d’électricité, il me manque le gaz")])],
  [mail, () => list([child,archived])],
  [child.id, () => list([line(child.id, "Objet"),line(child.id, "Corps")])],
  [ref, () => list([file, image, loop, line(ref, "Source : BOFiP")])],
  [loop.id, () => list([nested], "suite")],
  [loop.id + "suite", () => list([line(loop.id, "TVA sur l’abonnement gaz en France")])],
  [guide, () => list(unsafe)],
  ...unsafe.map(p => [p.id, () => list([line(p.id, "Facture client")])]),
  [gas, () => list([line(gas, "Formation marché de gaz")])],
]);
const temp = await mkdtemp(join(tmpdir(), "harvey-notion-"));
const index = join(temp, "index.json");
const read = () => readFile(index, "utf8");
const calls = [];
const delays = [];
async function request(url, options) {
  assert.equal(options.method, "GET");
  assert.equal(options.redirect, "error");
  assert.equal(options.headers.Authorization, "Bearer " + token);
  assert.equal(url.origin, "https://api.notion.com");
  assert.equal(url.searchParams.get("page_size"), "100");
  const key = url.pathname.match(/^\/v1\/blocks\/([\da-f-]+)\/children$/)[1] + (url.searchParams.get("start_cursor") || "");
  calls.push(key);
  assert.ok(pages.has(key));
  return pages.get(key)();
}
const sync = () => syncNotion({ token, index, request, sleep: ms => delays.push(ms) });
try {
  const local = {file:"local",titre:"TURPE",type:"marche"};
  await writeFile(index, JSON.stringify([local]));
  const first = pages.get(root);
  pages.set(root, () => {
    pages.set(root,first);
    return new Response(null, {status:429,headers:{"retry-after":"2"}});
  });
  assert.deepEqual(await sync(), {indexed:4,excluded:4});
  assert.deepEqual(delays, [2000]);
  assert.ok([...pages.keys()].every(id => calls.includes(id)));
  const initial = await read();
  let active=0, peak=0;
  await syncNotion({token,index,request:async (...args)=>{
    peak=Math.max(peak,++active);
    try {
      await new Promise(resolve=>setTimeout(resolve,2));
      return await request(...args);
    } finally { active--; }
  }});
  assert.ok(peak>1 && peak<=4);
  assert.equal(await read(),initial);
  const audit = await syncNotion({token, index: join(temp, "audit.json"), request, audit:true});
  assert.equal(audit.excluded,4);
  assert.equal(audit.indexed,4);
  assert.equal(audit.reasons["Conditions internes ou partenaires"],2);
  assert.equal(Object.values(audit.reasons).reduce((a,b) => a+b,0),4);
  assert.deepEqual(await readdir(temp), ["index.json"]);
  assert.equal(await read(),initial);
  assert.ok(!initial.includes(token) && !initial.includes(foreign));
  const [retained, procedure, template, reference, formation] = JSON.parse(initial);
  assert.deepEqual(retained, local);
  assert.equal(procedure.type,"playbook");
  assert.equal(template.type,"playbook");
  assert.equal(template.situation, child.child_page.title);
  assert.equal(reference.type,"marche");
  assert.equal(reference.effet,"01/08/2025");
  assert.ok(reference.source.includes("BOFiP"));
  assert.equal(reference.url, "https://www.notion.so/" + ref.replaceAll("-", ""));
  assert.equal(formation.effet, undefined);
  assert.equal(formation.url, undefined);
  assert.equal(formation.version,"Notion 2026-12-15");
  assert.ok([procedure,template,reference,formation].every(d => !restricted(JSON.stringify(d))));
  await sync();
  assert.equal(await read(), initial);

  const last = pages.get(gas);
  for (const fail of [
    () => new Response(null, {status:403}),
    () => new Response(null, {status:404}),
    () => new Response(null, {status:503}),
    () => { throw Error("interruption"); },
    () => Response.json({object:"list",results:[],has_more:true,next_cursor:null}),
    () => list([line(foreign, "TURPE")]),
    () => list([page(root, "TURPE")]),
    () => list([{...line(gas, "TURPE"),id:root}]),
  ]) {
    pages.set(gas,fail);
    await assert.rejects(sync);
    assert.equal(await read(),initial);
  }
  pages.set(gas,last);
  const end = pages.get(root+cursor);
  for (const fail of [() => list([],cursor), () => list(sections.slice(2,4))]) {
    pages.set(root+cursor,fail);
    await assert.rejects(sync);
    assert.equal(await read(),initial);
  }
  pages.set(root+cursor,end);
  pages.set(mail, () => list([archived]));
  assert.deepEqual(await sync(), {indexed:3,excluded:4});
  assert.ok(!JSON.parse(await read()).some(d => d.titre === child.child_page.title));
  await buildIndex(join(temp, "absent"), index);
  assert.equal(JSON.parse(await read()).length, 3);
  assert.deepEqual(await readdir(temp), ["index.json"]);

  // Cinq titres au lieu de cinq pages. Les liens, mentions et pièces ne sont pas suivis.
  const headings = sections.map(p => block(root,"heading_1",{rich_text:[txt(p.child_page.title)]}));
  const mention = block(root,"paragraph",{rich_text:[
    { type:"mention", plain_text:foreign, mention:{type:"page",page:{id:foreign}} },
    { ...txt("Situation : Demande de facture"), href:"https://www.notion.so/"+foreign },
  ]});
  const user = block(root,"paragraph",{rich_text:[{type:"mention",plain_text:foreign,mention:{type:"user"}}]});
  pages.set(root,() => list([
    headings[0],mention,headings[1],line(root,"[ATTENTION]"),headings[2],
    line(root,"Source : CRE\nDate d’effet : inconnue"),headings[3],user,
    headings[4],line(root,"Conditions commerciales des partenaires"),
  ]));
  assert.deepEqual(await sync(), {indexed:2,excluded:3});
  const snapshot = await read();
  assert.ok(!snapshot.includes(foreign));
  assert.equal(JSON.parse(snapshot)[1].effet,undefined);
  pages.set(root,() => list([...headings, {...line(root,"TURPE"),paragraph:{}}]));
  await assert.rejects(sync);
  assert.equal(await read(),snapshot);
  await assert.rejects(() => syncNotion({ token:"", index, request }));
  assert.equal(await read(),snapshot);

  const env = {SystemRoot:process.env.SystemRoot, PATH:process.env.PATH};
  const cli = spawnSync(process.execPath, ["scripts/sync-harvey-notion.mjs"], { env, encoding:"utf8" });
  assert.equal(cli.status,1);
  assert.equal(cli.stdout,"");
  assert.equal(cli.stderr.trim(),"Synchronisation impossible. Index inchangé.");
} finally {
  await rm(temp,{recursive:true,force:true});
}
console.log("PASS Harvey Notion — lecture bornée, pagination, exclusions et conservation de l’index");
