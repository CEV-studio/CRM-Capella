const assert=require('node:assert/strict');
const ExcelJS=require('exceljs');

module.exports=async function testExports({base,cookie,profile,tables,rpcs,id,second}){
 const previous={...profile},original=rpcs.be_production_read_scoped,agents=tables.be_sales_agents,centres=tables.be_centres;
 const url=base+'/api/belgique/clients/export';
 const request=(data,account=id,origin=base)=>fetch(url,{
  method:data?'POST':'GET',redirect:'manual',headers:{cookie:cookie.name+'='+cookie.value,origin,
    'content-type':'application/json','x-atlas-account':account},body:data?JSON.stringify(data):undefined});
 const spec={view:'production',format:'xlsx',table:'sales',contacts:true,filters:{}};
 const sample={supplier:'MEGA',energy:'Elec',product_family:'Offre test',client:'Robert Exemple',agent:'alpha',centre:'Nord',status_class:'Effectif',
  status:'Contrat effectif',email:'exemple@example.test',phone:'+32470000000',ean:'541449020000073142',reference:'0123',
  registered_date:'2026-12-03',report_date:'2026-12-20',gross_cents:8300000,centre_cents:910000};
 const contracts=[
  {...sample,key:'A',mega_id:'0001',entry_id:'1',encoded_at:'2026-11-11T12:00Z'},
  {...sample,key:'B',mega_id:'0002',client:'=2+2',entry_id:'2',encoded_at:'2026-12-11T12:00Z',status_class:'Annulé',status:'Annulé'},
  {...sample,key:'SAISIE:3',client_id:'CRM:3',client:'À rappeler',energy:'Gaz',entry_id:'3',encoded_at:'2026-12-01T10:00Z',status_class:'Signé',reconciliation:'À vérifier'},
  {...sample,key:'D',mega_id:'0004',agent:'autre',centre:'Sud',client:'Entreprise Sud',status_class:'Incomplet'},
  ...Array.from({length:31},(_,i)=>({...sample,key:'extra'+i,mega_id:String(i+5),client:'Test '+i}))];
 const excel=async(options={})=>{
  const response=await request({...spec,...options});
  assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);
  assert.match(response.headers.get('content-disposition'),/\.xlsx/);
  const book=new ExcelJS.Workbook();await book.xlsx.load(Buffer.from(await response.arrayBuffer()));
  assert.deepEqual(book.worksheets.map(s=>s.name),['Ventes','Centres','Agents']);
  return book;
 };
 const csv=async(options={})=>{
  const response=await request({...spec,format:'csv',...options});
  assert.equal(response.status,200);
  assert.match(response.headers.get('content-type'),/text\/csv/);
  const bytes=Buffer.from(await response.arrayBuffer());
  assert.equal(bytes.subarray(0,3).toString('hex'),'efbbbf');return bytes.toString('utf8');
 };
 const cell=(ws,n,title)=>ws.getRow(n).getCell(ws.getRow(1).values.indexOf(title));
 try{
  for(const permissions of [['belgique_centre'],['belgique_encodage'],['belgique_lecture'],['qualite'],['comptabilite'],['export'],['belgique_centre','comptabilite','export']]){
   profile.role='commercial';profile.permissions=permissions;
   assert.equal((await request()).status,403);
   assert.equal((await request(spec)).status,403);
  }
  profile.role='admin';profile.permissions=['belgique_encodage','administration'];
  rpcs.be_production_read_scoped={contracts,history:[],tracking:[],last_report:'2026-12-20',encoding:null};
  tables.be_sales_agents=[{id,centre:'Nord',display_name:'Éloïse',agent_ref:'alpha',archived_at:null,is_active:true}];
  tables.be_centres=[{name:'Nord',archived_at:null},{name:'Sud',archived_at:null}];
  assert.equal((await request(spec,second)).status,403);
  assert.equal((await request(spec,id,'https://different.example')).status,403);
  assert.equal((await request({...spec,view:'facturation'})).status,400);
  assert.equal((await request({...spec,filters:{query:'introuvable'}})).status,422);
  const wb=await excel(),detail=wb.getWorksheet('Ventes');
  assert.equal(detail.rowCount,36);
  assert.equal(cell(detail,2,'Énergie').value,'Électricité');assert.equal(cell(detail,2,'Produit').value,'Offre test');
  assert.equal(cell(detail,2,'EAN').value,sample.ean);
  assert.equal(cell(detail,2,'ID MEGA').value,'0001');
  assert.equal(cell(detail,2,'Téléphone').value,sample.phone);
  assert.equal(cell(detail,2,'E-mail').value,sample.email);
  assert.equal(cell(detail,2,'Agent').value,'Éloïse');
  assert.equal(cell(detail,3,'Client').value,'=2+2');
  assert.equal(cell(detail,3,'Client').type,ExcelJS.ValueType.String);
  assert.equal(cell(detail,2,'Inscription').value.toISOString().slice(0,10),'2026-12-03');
  assert.ok(!JSON.stringify(detail.getSheetValues()).includes('8300000'));
  assert.equal(cell(wb.getWorksheet('Centres'),4,'Lignes').value,35);
  const north=(await excel({view:'encodages',filters:{site:'Nord',period:'2026-12'}}));
  assert.equal(north.getWorksheet('Ventes').rowCount,3);
  assert.equal(cell(north.getWorksheet('Centres'),2,'Annulées').value,1);
  assert.equal(cell(north.getWorksheet('Agents'),2,'En attente').value,1);
  assert.equal(cell(north.getWorksheet('Agents'),2,'Part confirmée MEGA').value,0);
  const contactsOff=(await excel({view:'rapprochements',filters:{bucket:'verify'},contacts:false})).getWorksheet('Ventes');
  assert.equal(contactsOff.rowCount,2);assert.equal(cell(contactsOff,2,'Dernier reporting').value,null);
  assert.doesNotMatch(JSON.stringify(contactsOff.getSheetValues()),/exemple@example|3247000|E-mail|Téléphone/);
  const match=await csv({filters:{period:'2026-12',query:'eloise',status:'Annulé',agent:JSON.stringify(['Nord','alpha'])}});
  assert.equal(match.trim().split('\r\n').length,2);
  assert.ok(match.includes("'=2+2")&&match.includes("'+32470"));assert.doesNotMatch(match,/Entreprise Sud/);
  const centresCsv=await csv({table:'centres',filters:{site:'Sud'}});
  assert.equal(centresCsv.trim().split('\r\n').length,2);assert.doesNotMatch(centresCsv,/Nord|example|Téléphone/);
  const agentCsv=await csv({view:'agents',table:'agents',filters:{site:'Nord'}});
  assert.match(agentCsv,/Score qualité/);assert.match(agentCsv,/Éloïse/);assert.doesNotMatch(agentCsv,/Entreprise Sud|Téléphone|example/);
  const clients=await csv({view:'clients',filters:{centre:'Sud'}});
  assert.ok(clients.includes('Entreprise Sud')&&!clients.includes('Robert Exemple'));
  profile.role='commercial';profile.permissions=['administration'];
  const legacy=await request();assert.equal(legacy.status,200);
  assert.match(legacy.headers.get('content-disposition'),/base-clients-belgique\.csv/);
  assert.match(await legacy.text(),/"Client";"Téléphone";"Email";"ID MEGA";"Centre";"Agent"/);
  const dashboard=await csv({view:'dashboard',filters:{site:'Nord',period:'2026'}});
  assert.equal(dashboard.trim().split('\r\n').length,35);
  assert.doesNotMatch(dashboard,/Entreprise Sud/);
  const batch=Array.from({length:1200},(_,i)=>({...sample,key:'MEGA:'+i,mega_id:String(i),client:'Exemple '+i}));
  rpcs.be_production_read_scoped={...rpcs.be_production_read_scoped,contracts:batch};
  assert.equal((await csv()).trim().split('\r\n').length,1201);
  const large=await excel();
  assert.equal(large.getWorksheet('Ventes').rowCount,1201);
  assert.equal(cell(large.getWorksheet('Agents'),2,'Lignes').value,1200);
  assert.equal(cell(large.getWorksheet('Centres'),2,'Confirmées').value,1200);
  console.log('PASS B2C exports · relecture Excel et CSV, 1 200 lignes, dates, identifiants, formules, contacts, filtres et droits.');
 }finally{
  Object.assign(profile,previous);rpcs.be_production_read_scoped=original;tables.be_sales_agents=agents;tables.be_centres=centres;
 }
};
