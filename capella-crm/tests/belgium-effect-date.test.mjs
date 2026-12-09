import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const source = readFileSync(new URL('../src/lib/belgium/domain.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { parseRows } = await import('data:text/javascript;base64,' + Buffer.from(outputText).toString('base64'));

const headers = ['id','EAN','contract_type','Agent','DateInscription','Statut','Start Date','Date de contrat effectif'];
function parse(status, explicit = null) {
  return parseRows([headers, ['1234567','541234567890123456','Elec','agent','2026-11-20',status,'2026-12-21',explicit]],'report','2026-11-30','')[0];
}

test('MEGA effectif in November belongs to November despite a December supply start', () => {
  const row = parse('Contrat effectif');
  assert.equal(row.effect_date,'2026-11-30');
  assert.equal(row.period,'2026-11-01');
});
test('a scheduled supply start does not make a pending contract effective', () => {
  const row = parse('Inscription en cours d’analyse');
  assert.equal(row.effect_date,null);
  assert.equal(row.period,null);
});
test('an explicit effective date takes precedence over first observation', () => {
  assert.equal(parse('Contrat effectif','2026-11-24').effect_date,'2026-11-24');
});
test('clawback retains its original source precedence', () => {
  const base = ['1234567','541234567890123456','Elec','agent','2026-11-20','Contrat effectif'];
  const h = [...headers, 'Effet observé (provisoire)', 'Fin clawback estimée'];
  const run = (cells) => parseRows([h, [...base,...cells]],'report','2026-11-30','')[0];
  assert.equal(run(['2026-12-21',null,'2026-11-24',null]).clawback_end,'2027-02-24');
  assert.equal(run(['N/A',null,'2026-11-24','2027-02-25']).clawback_end,'2027-02-25');
  assert.equal(run(['2026-12-21',null,null,null]).clawback_end,'2027-03-21');
});

function parseProfessional(status, kind = 'report') {
  const h = [...headers, 'individual', 'Type de paiement', 'Total Commission'];
  return parseRows([h, ['1234567','541234567890123456','Elec','agent','2026-11-20',status,null,null,'Professionnel','Domiciliation complète',65]],kind,'2026-12-08','2026-11-01')[0];
}

test('a cancelled professional can be synchronized without generating commission', () => {
  const row = parseProfessional('Annulée : Caution demandée');
  assert.equal(row.status_class,'Annulé');
  assert.equal(row.gross_cents,0);
  assert.equal(row.centre_cents,0);
});
test('professional effective reports and statements still require a configured rate', () => {
  assert.throws(() => parseProfessional('Contrat effectif'), /Barème non configuré/);
  assert.throws(() => parseProfessional('Annulée : Caution demandée','statement'), /Barème non configuré/);
});
