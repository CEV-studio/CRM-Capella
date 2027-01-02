const assert=require('node:assert/strict');

module.exports=async function testBelgium({base,cookie,profile,tables,rpcs,id,second,submitted}){
 const {chromium}=require('playwright-core');
 const browser=await chromium.launch({channel:process.env.ATLAS_CHANNEL||'chrome',headless:true});
 console.log('B2C Chrome',browser.version());
 const a='11111111-2222-4333-8444-666666666666';
 const agent={id:second,centre:'Nord',agent_ref:'agent1',display_name:'Camille Test',is_active:true,archived_at:null};
 const contract={key:'MEGA:42',supplier:'MEGA',mega_id:'42',ean:'',reference:'',client:'Robert Exemple',agent:'agent1',centre:'Nord',energy:'Elec',status:'Effectif',status_class:'Effectif',registered_date:'2026-12-01',report_date:'2026-12-20'};
 const contracts=[contract,
  {...contract,key:'MEGA:43',mega_id:'43',agent:'inconnu',centre:'Sud',client:'Test Inconnu',status_class:'Incomplet'},
  {...contract,key:'SAISIE:1',client_id:'CRM:1',client:'Cas incertain',energy:'Gaz',entry_id:'1',encoded_at:'2026-12-02T18:00:00Z',status_class:'Signé',reconciliation:'À vérifier'},
  {...contract,key:'MEGA:44',mega_id:'44',client:'Cas lié',entry_id:'2',encoded_at:'2026-11-18T18:00:00Z'},
  {...contract,key:'MEGA:45',mega_id:'45',client:'Cas annulé',entry_id:'3',status_class:'Annulé',encoded_at:'2026-12-05T18:00:00Z'},
  {...contract,key:'MEGA:46',mega_id:'46',client:'Cas résilié',entry_id:'4',status_class:'Résilié',encoded_at:'2026-12-06T18:00:00Z'},
  {...contract,key:'MEGA:47',mega_id:'47',client:'Cas en cours',entry_id:'5',status_class:'En cours',encoded_at:'2026-12-06T18:00:00Z'},
  ...Array.from({length:21},(_,i)=>({...contract,key:'MEGA:'+i,mega_id:String(i),client:'Client '+i,status_class:'En attente'}))];
 tables.be_products=[{id,kind:'energy',label:'MEGA Test',supplier:'MEGA',is_active:true,sort_order:1}];
 tables.be_centres=[{name:'Nord',archived_at:null},{name:'Sud',archived_at:null}];
 tables.be_sales_agents=[agent,{...agent,id:a,centre:'Sud',agent_ref:'agent2',display_name:'Lou Test'}];
 tables.be_access=[{user_id:id,centre:'Nord',agent_ref:null,is_active:true}];
 rpcs.be_centre_agents=[{agent_id:second,display_name:'Camille Test'}];
 rpcs.atlas_be_submit=[id,second];
 try{
  for(const role of ['administration','belgique_centre','belgique_encodage']){
   const centre=role==='belgique_centre',admin=role==='administration';
   profile.role=admin?'admin':'commercial';
   profile.permissions=admin?['administration','belgique_centre','belgique_encodage']:[role];
   rpcs.be_production_read_scoped={contracts:admin?contracts:contracts.filter(c=>c.centre==='Nord'),tracking:[],history:[],last_report:'2026-12-20',encoding:admin||centre?null:{agent_ref:'agent1',centre:'Nord'}};
   submitted.length=0;
   const ctx=await browser.newContext({locale:'fr-FR',serviceWorkers:'block',viewport:{width:1440,height:940}});
   await ctx.addCookies([{...cookie,url:base}]);
   await ctx.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
   const page=await ctx.newPage();page.setDefaultTimeout(7500);
   const failures=[];page.on('pageerror',e=>failures.push(e.message));
   const shot=async label=>{if(process.env.ATLAS_B2C_SHOTS)await page.screenshot({path:process.env.ATLAS_B2C_SHOTS+'/'+label+'.png'})};
   const opener=page.getByRole('button',{name:'Exporter',exact:true});
   const dlg=page.getByRole('dialog',{name:'Exporter les données'});
   const download=async name=>{
    const [file]=await Promise.all([page.waitForEvent('download',{timeout:14000}),dlg.getByRole('button',{name:'Télécharger '+name}).click()]);
    assert.equal(await file.failure(),null);await dlg.waitFor({state:'hidden'});
    assert.ok(file.suggestedFilename().endsWith(name==='Excel'?'.xlsx':'.csv'));
    return require('node:fs').readFileSync(await file.path());
   };
   try{
    await page.goto(base+'/belgique/encoder');
    await page.locator('input[name=first_name]').waitFor();await page.waitForTimeout(300);
    assert.equal(await page.locator('select[name=agent_id]').count(),centre||admin?1:0);
    assert.equal(await page.getByText(/brouillon/i).count(),0);
    if(admin){
     await page.selectOption('select[name=centre]','Sud');await page.selectOption('select[name=agent_id]',a);
     await page.selectOption('select[name=centre]','Nord');assert.equal(await page.inputValue('select[name=agent_id]'),'');
    }
    if(centre||admin)await page.selectOption('select[name=agent_id]',second);
    for(const [k,v] of Object.entries({first_name:'Camille',last_name:'Exemple',phone:'+32470000000',email:'exemple@example.test'}))await page.fill('input[name='+k+']',v);
    for(const label of await page.locator('.beTiles label').all())await label.click();
    if(admin)await shot('encoder');
    await page.locator('button[type=submit].primary').last().click();
    await page.locator('#beAlert').filter({hasText:'2 produits enregistrés'}).waitFor();
    assert.equal(submitted.length,1);const call=submitted[0];
    assert.equal(call.p_agent_id,centre||admin?second:null);
    assert.deepEqual(call.p_items.map(x=>x.energy),['Elec','Gaz']);assert.notEqual(call.p_items[0].submission_id,call.p_items[1].submission_id);
    await page.goto(base+'/belgique');
    const list=page.locator('#b2c-list');await list.waitFor();await page.waitForTimeout(300);
    assert.equal(await opener.count(),admin?1:0);
    if(admin){
     await shot('production');
     assert.match(await page.locator('main').last().innerText(),/Sans accès de saisie actif · Sud/);
     await list.getByRole('button',{name:'Page suivante'}).click();await list.getByText('Page 2 sur 2').waitFor();
     await opener.click();await dlg.waitFor();await shot('export');
     const book=new (require('exceljs').Workbook)();await book.xlsx.load(await download('Excel'));
     assert.equal(book.getWorksheet('Ventes').rowCount,contracts.length+1);
     await page.getByRole('button',{name:/^Nord/}).first().click();
     await page.getByRole('button',{name:/Camille Test/}).first().click();
     assert.equal(await page.getByLabel('Centre',{exact:true}).inputValue(),'Nord');
     await page.getByRole('button',{name:'Réinitialiser'}).click();
     await page.getByRole('button',{name:/référence agent inconnue/}).click();
     await list.getByText('Test Inconnu',{exact:false}).first().waitFor();
     assert.equal(await list.locator('tbody tr').count(),1);
    }else{
     assert.equal(await page.locator('a[href="/admin/centres"]').count(),0);
     assert.doesNotMatch(await list.innerText(),/Test Inconnu/);
    }
    await page.goto(base+'/belgique?tab=encodages');
    const confirmed=page.getByRole('button',{name:/^Confirmées 1/});
    await confirmed.waitFor();await page.waitForTimeout(280);
    assert.equal(await page.locator('a[href="/comptabilite/belgique?tab=imports"]').count(),admin?1:0);
    assert.equal(await opener.count(),admin?1:0);
    if(admin){
     await shot('encodages');
     await page.setViewportSize({width:390,height:844});await shot('encodages-mobile');
     await opener.click();await dlg.getByRole('button',{name:/^CSV/}).click();await shot('export-mobile');
     assert.ok(await dlg.evaluate(node=>node.scrollWidth<=node.clientWidth+1));
     assert.ok((await dlg.getByRole('combobox').boundingBox()).height<=48);
     await dlg.getByRole('button',{name:'Annuler'}).click();
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
     await page.setViewportSize({width:1440,height:940});
    }
    const groups=page.getByTestId('b2c-groups');
    if(centre||admin){
     const rollup=await groups.locator('tfoot td').allTextContents();
     assert.deepEqual(rollup.slice(1,7),['5','2','1','1','0','1']);
     if(admin)assert.equal(await groups.locator('tbody tr').filter({hasText:'Sud'}).locator('td').nth(1).textContent(),'0');
     await groups.getByRole('button',{name:/^Nord/}).click();
     await groups.getByText('Total du centre').waitFor();
     await groups.getByRole('button',{name:admin?/Camille Test/:/agent1/}).click();
     await groups.waitFor({state:'detached'});
    }else assert.equal(await groups.count(),0);
    await confirmed.click();await list.getByRole('heading',{name:/Confirmées/}).waitFor();
    await list.getByText('Cas lié',{exact:false}).waitFor();assert.equal(await list.locator('tbody tr').count(),1);
    await page.getByRole('button',{name:/^En attente 2/}).click();
    await list.getByText('Cas en cours',{exact:false}).waitFor();assert.equal(await list.locator('tbody tr').count(),2);
    await page.getByRole('button',{name:/^Annulées 1/}).click();
    await list.getByText('Cas annulé',{exact:false}).waitFor();assert.equal(await list.locator('tbody tr').count(),1);
    if(admin){
     await opener.click();await dlg.getByRole('button',{name:/^CSV/}).click();
     await dlg.getByRole('checkbox').uncheck();
     const csv=(await download('CSV')).toString('utf8');
     assert.equal(csv.trim().split('\r\n').length,2);
     assert.match(csv,/Cas annulé/);assert.doesNotMatch(csv,/E-mail|Téléphone|Cas lié/);
    }
    await page.getByRole('button',{name:/^Résiliées 1/}).click();
    await list.getByText('Cas résilié',{exact:false}).waitFor();assert.equal(await list.locator('tbody tr').count(),1);
    await page.getByRole('button',{name:'Réinitialiser'}).click();
    await page.getByLabel('Période',{exact:true}).selectOption('2026-11');await page.getByRole('button',{name:/^Lignes encodées 1/}).waitFor();
    await list.getByText('Cas lié',{exact:false}).waitFor();assert.equal(await list.locator('tbody tr').count(),1);
    await page.goto(base+'/belgique?tab=rapprochements');
    const verify=page.getByRole('button',{name:/À vérifier.*Correspondance/});
    await verify.waitFor();await page.waitForTimeout(300);
    for(let i=0;i<4;i++){await verify.click();await page.getByRole('button',{name:/En attente MEGA.*Saisies/}).click()}
    await verify.click();await list.getByText('Cas incertain',{exact:false}).waitFor();
    if(admin){
     await page.setViewportSize({width:390,height:844});await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(100);await shot('mobile');
     assert.ok(await page.evaluate(()=>document.querySelector('[data-heading=b2c]').getBoundingClientRect().bottom<=document.querySelector('nav[aria-label="Suivi B2C"]').getBoundingClientRect().top));
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
     await page.setViewportSize({width:1440,height:940});
     await list.getByText('Cas incertain',{exact:false}).click();await page.waitForURL(/client=CRM%3A1/i);
     await page.getByText('Cas incertain',{exact:false}).first().waitFor();
    }
    if(admin){
     await page.goto(base+'/belgique?tab=agents');
     await page.getByText('Références à attribuer').first().waitFor();
     await opener.click();await dlg.getByRole('button',{name:/^CSV/}).click();
     assert.equal(await dlg.getByRole('combobox').inputValue(),'agents');
     assert.equal(await dlg.getByRole('checkbox').count(),0);
     assert.match((await download('CSV')).toString('utf8'),/Score qualité/);
     await page.locator('a[href*="personne="]').filter({hasText:'Camille Test'}).first().click();
     await list.waitFor();assert.doesNotMatch(await list.innerText(),/Test Inconnu/);
    }
    await page.goto(base+'/belgique?tab=clients&centre='+(admin?'Sud':'Nord'));
    await page.locator('input[name=q]').waitFor();await page.waitForTimeout(300);
    assert.equal(await opener.count(),admin?1:0);
    if(admin){
     await opener.click();await dlg.getByRole('button',{name:/^CSV/}).click();
     const clients=(await download('CSV')).toString('utf8');
     assert.match(clients,/Test Inconnu/);assert.doesNotMatch(clients,/Robert Exemple/);
    }
    assert.deepEqual(failures,[]);console.log('PASS B2C Chrome',role);
   }catch(e){console.error(role,page.url(),(await page.locator('body').innerText()).slice(0,480),failures);throw e}
   finally{await ctx.close()}
  }
 }finally{await browser.close()}
};
