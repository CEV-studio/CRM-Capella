import assert from 'node:assert/strict';
import {agentKey,saleLines,scopedLines,productionTotals,splitLines} from '../src/lib/belgium/monitoring.ts';

const sample={supplier:'MEGA',energy:'Elec',client:'Fictif',centre:'Nord',agent:'Demo',status_class:'Effectif',
 registered_date:'2026-12-10',phone:'privé',email:'privé',gross_cents:9000};
const roster=[{centre:'Nord',agent_ref:'demo',display_name:'Test',is_active:true,archived_at:null},
 {centre:'Nord',agent_ref:'old',display_name:'Ancien',is_active:false,archived_at:'2026-12-01'}];
const lines=saleLines([
 {...sample,key:'A',entry_id:'x',client_id:'1',encoded_at:'2026-11-15T18:00:00Z'},
 {...sample,key:'B',energy:'Gaz',client_id:'1',agent:' DEMO '},
 {...sample,key:'SAISIE:2',entry_id:'2',encoded_at:'2026-11-30T23:10:00Z',centre:'Sud',reconciliation:'À vérifier',status_class:'Salle d’attente'},
 {...sample,key:'SAISIE:3',entry_id:'3',encoded_at:'2026-12-12T23:10:00Z',agent:'old',reconciliation:'En attente MEGA'},
 {...sample,key:'SAISIE:4',entry_id:'4',energy:'Telecom',encoded_at:'2026-12-19T13:00:00Z',reconciliation:'En attente MEGA'}
],roster);
assert.deepEqual(lines.map(s=>s.source),['matched','report','verify','pending','outside']);
assert.deepEqual(lines.map(s=>s.agentState),['active','active','absent','inactive','active']);
assert.equal(lines[2].encoded,'2026-12-01');
assert.equal(saleLines([{...sample,key:'x'}],null)[0].agentState,'hidden');
assert.ok(lines.every(row=>!('email' in row||'gross_cents' in row||'phone' in row)));
const totals=productionTotals(lines);
assert.equal(totals.total,5);assert.equal(totals.clients,4);assert.equal(totals.unknown,1);
assert.equal(totals.waiting,1);assert.equal(totals.encoded,4);
assert.equal(scopedLines(lines,'production','2026-12','','').length,5);
assert.equal(scopedLines(lines,'encodages','2026-11','','')[0].key,'A');
assert.equal(scopedLines(lines,'encodages','2026-12','','').length,3);
assert.equal(scopedLines(lines,'rapprochements','','','').length,4);
assert.equal(scopedLines(lines,'production','','Nord',agentKey('Nord','DEMO')).length,3);
assert.equal(scopedLines(lines,'production','','Sud',agentKey('Nord','DEMO')).length,0);
assert.deepEqual(splitLines(lines,true).map(g=>g.total),[3,1,1]);
assert.deepEqual(splitLines(lines,false).map(g=>g.total),[4,1]);
const bulk=Array.from({length:5000},(_,i)=>({...lines[i%5],key:String(i)}));
assert.equal(splitLines(scopedLines(bulk,'production','','',''),false)[0].total,4000);
console.log('PASS B2C: provenance, dates Bruxelles, statistiques, isolation des références et 5 000 produits.');
