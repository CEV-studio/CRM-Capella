import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const load=file=>{
 const result={};
 const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('exports',js)(result);
 return result;
};
const {qualityIndex,qualityStage,isQualityEligibleSale,aggregateQualityScores}=load('src/lib/quality.ts');
const sale={entry_id:'a',mega_id:'1',key:'MEGA:1:123:GAZ',energy:'Gaz',supplier:'MEGA'};
const gas=qualityIndex([sale]);
assert.equal(qualityStage('Signé'),'Salle d’attente');
assert.equal(isQualityEligibleSale('En attente'),false);
assert.equal(isQualityEligibleSale('Effectif'),true);
for(const key of ['SAISIE:a','MEGA:1:PENDING:GAZ',sale.key]){
 assert.equal(gas.resolve({sale_reference:key}),sale);
 assert.ok(gas.keys(sale.key).includes(key));
}
assert.equal(gas.resolve({sale_reference:'MEGA:1:PENDING:ELEC'}),undefined);
const ambiguous=qualityIndex([sale,{...sale,key:'MEGA:1:124:GAZ',entry_id:'b'}]);
assert.equal(ambiguous.resolve({sale_reference:'MEGA:1:PENDING:GAZ'}),undefined);
const score=(sale_reference,agent_centre,score_percent)=>({activity_name:'MEGA',agent_name:'Agent',sale_reference,agent_centre,score_percent});
const global=aggregateQualityScores([score('1','A',80),score('1','A',100),score('2','B',70),score('3','A',80)]);
assert.equal(global.saleCount,3);
assert.equal(global.averageSaleScore,80);
assert.equal(global.agentSummaries.find(a=>a.centre==='A').score,85);
const {splitCommission,megaForecast}=load('src/lib/belgium/product-rates.ts');
assert.deepEqual(splitCommission('65,00','30.25'),{gross:6500,centre:3025,capella:3475});
for(const pair of [['',1],[10,11],[10,-1],['0.009',0]])assert.equal(splitCommission(...pair),null);
const rate={gross_cents:7000,centre_cents:3500};
const active={...rate,status_class:'Effectif',payment:'Domiciliation complète'};
assert.deepEqual(megaForecast(active,undefined,rate),{gross_cents:8000,centre_cents:4000});
assert.deepEqual(megaForecast(active,{...active,gross_cents:7500},rate),{gross_cents:7500,centre_cents:3500});
const {productionPeriod}=load('src/lib/belgium/domain.ts');
assert.equal(productionPeriod('2026-11-30','2026-12-14'),'2026-11-01');
assert.equal(productionPeriod('2026-11-01','2026-12-15'),'2026-12-01');
console.log('PASS Atlas • rapprochement des contrôles, scores, barèmes, production MEGA');
