// Opt-in benchmark using the isolated server and local-only cookies in atlas-render.
const assert = require('node:assert/strict');
const median = values => values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
module.exports = async function benchmark({base,cookie,profile,lead,tables,rpcs,test,calls}) {
  const leads = Array.from({length:100},(_,i)=>({...lead,
    id:'00000000-0000-4000-8000-'+String(i).padStart(12,'0'),
    raison_sociale:'Entreprise '+i,ref:'CE'+i,ville:'Lille',puissance:'12 kVA'}));
  tables.reservoir_echeances = leads;
  rpcs.atlas_roster = {...rpcs.atlas_roster, items:leads,counts:[100,0,100,0,0,0,0]};
  rpcs.be_production_read_scoped.contracts = Array.from({length:714},(_,i)=>({
    key:'MEGA:'+i,supplier:'MEGA',mega_id:String(i),ean:'',reference:'',client:'Test '+i,
    agent:'agent1',centre:'Nord',energy:'Elec',status:'Effectif',status_class:'Effectif',
    registered_date:'2026-12-01',report_date:'2026-12-20'
  }));
  if(process.env.ATLAS_PAINT!=='1')for (const route of ['/prospection','/prospection/[id]','/prospection/terrain',
    '/prospection/terrain?vue=visites','/admin/reservoir','/belgique','/journee','/adv',
    '/qualite','/qualite/agents','/adv?vue=detail']) {
    await test(route);
    const runs=[];
    for (let n=0;n<5;n++) {
      const row = await test(route);
      assert.ok(row.status===200&&!row.fail,JSON.stringify(row));
      runs.push(row);
    }
    console.log(JSON.stringify({route,headers:median(runs.map(r=>r.first)),ms:median(runs.map(r=>r.t)),
      chars:runs[0].size,api:calls().map(([name])=>name)}));
  }
  if(process.env.ATLAS_BROWSER!=='1')return;
  const browser=await require('playwright-core').chromium.launch({channel:process.env.ATLAS_CHANNEL||'chrome',headless:true});
  try {
    console.log('Chrome',browser.version());
    const ctx=await browser.newContext({viewport:{width:1440,height:960},serviceWorkers:'block'});
    await ctx.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
    await ctx.addCookies([{...cookie,url:base}]);
    const page=await ctx.newPage();
    page.setDefaultTimeout(10000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    profile.permissions=['crm'];
    await page.goto(base+'/prospection');
    await page.locator('#working').waitFor();
    await page.waitForTimeout(500);
    assert.equal(await page.locator('.scrollQueue button').count(),100);
    // Compare the same 20 clicks under a 4x CPU slowdown. Time through the
    // next painted frame, excluding Playwright's own round trip.
    const cdp=await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    if(process.env.ATLAS_PAINT==='1'){
      const run=async(style,reverse)=>{
        const values=await page.evaluate(async({style,reverse})=>{
          const sheet=document.createElement('style');sheet.textContent=style;document.head.append(sheet);
          const btn=document.querySelector('#working button[aria-label="'+(reverse?'Précédent':'Suivant')+'"]');
          await new Promise(resolve=>setTimeout(resolve,200));
          const times=[];
          for(let n=0;n<20;n++){
            const start=performance.now();
            btn.click();
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
            times.push(Math.round(performance.now()-start));
            const index=reverse?19-n:n+1;
            if(document.querySelector('#working h2').textContent!=='Entreprise '+index)throw Error('Incorrect selection '+index);
          }
          sheet.remove();
          return times;
        },{style,reverse});
        return values;
      };
      const noContain='.scrollQueue,.work{contain:none!important}';
      const animation='.prow{transition:background .16s,color .16s,border-color .16s,box-shadow .16s,transform .16s!important}';
      const styles=['',noContain+animation+' .prow{content-visibility:visible!important}',noContain+animation,animation];
      const results=styles.map(()=>[]);
      for(const [i,index] of [0,1,2,3,3,2,1,0].entries())results[index].push(...await run(styles[index],i%2===1));
      console.log('40 clicks per variant',JSON.stringify(results.map((values,i)=>({
        style:styles[i],median:median(values),p95:values.sort((a,b)=>a-b)[37]
      }))));
      assert.deepEqual(errors,[]);
      return;
    }
    const timings=await page.evaluate(async()=>{
      const next=document.querySelector('#working button[aria-label=Suivant]');
      const times=[];
      for(let i=1;i<=20;i++){
        const start=performance.now();
        next.click();
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        if(document.querySelector('#working h2').textContent!=='Entreprise '+i)throw Error('Fiche inattendue '+i);
        times.push(Math.round(performance.now()-start));
      }
      return times;
    });
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:1});
    console.log('20 selections ms',JSON.stringify({median:median(timings),p95:timings.sort((a,b)=>a-b)[18]}));
    const input=page.locator('.pfilters input');
    const before=calls().filter(([k])=>k==='atlas_roster').length;
    await input.pressSequentially('Entreprise 1',{delay:15});
    await page.waitForURL(/q=Entreprise\+1/);
    await page.locator('section.desk[aria-busy=false]').waitFor();
    assert.equal(calls().filter(([k])=>k==='atlas_roster').length-before,1,'une seule recherche par saisie rapide');
    profile.permissions=['administration'];
    await page.goto(base+'/belgique');
    await page.locator('#b2c-list').waitFor();
    await page.waitForTimeout(350);
    const reads=()=>calls().filter(([k])=>k==='be_production_read_scoped').length;
    const initial=reads(),tabs=[];
    for(const [label,title] of [['Encodages','Historique des encodages'],['Rapprochements','Rapprochements MEGA'],['Production','Production Belgique']]){
      const link=page.getByRole('navigation',{name:'Suivi B2C'}).getByRole('link',{name:label,exact:true});
      const start=performance.now();
      await link.click();
      await page.getByRole('heading',{name:title,exact:true}).waitFor();
      tabs.push(Math.round(performance.now()-start));
    }
    console.log('3 tabs ms',JSON.stringify({tabs,median:median(tabs),reads:reads()-initial}));
    assert.equal(reads(),initial,'no reloading the same scoped data on tab switches');
    await page.goBack();
    await page.getByRole('heading',{name:'Rapprochements MEGA'}).waitFor();
    await page.getByRole('button',{name:'Encodages',exact:true}).click();
    await page.getByRole('heading',{name:'Historique des encodages'}).waitFor();
    assert.equal(reads(),initial);
    await page.clock.setFixedTime(new Date(Date.now()+60000));
    await page.getByRole('navigation',{name:'Suivi B2C'}).getByRole('link',{name:'Production',exact:true}).click();
    await page.getByRole('heading',{name:'Production Belgique'}).waitFor();
    assert.ok(reads()>initial,'refresh expired data');
    await page.goto(base+'/qualite');
    await page.locator('.oTask').first().waitFor();
    assert.equal(await page.locator('.oTask').count(),40);
    await page.getByRole('button',{name:/Afficher la suite/}).click();
    assert.equal(await page.locator('.oTask').count(),80);
    await page.getByRole('searchbox').first().fill('Test 713');
    await page.locator('.oTask').filter({hasText:'Test 713'}).waitFor();
    assert.equal(await page.locator('.oTask').count(),1);
    await page.getByRole('searchbox').first().fill('');
    await page.locator('.oTask').nth(39).waitFor();
    assert.equal(await page.locator('.oTask').count(),40);
    await page.goto(base+'/prospection/'+lead.id);
    const arrows=page.getByRole('navigation',{name:'Navigation entre les prospects'});
    const historyReads=()=>calls().filter(([key])=>key==='email_messages').length;
    const initialHistory=historyReads();
    await page.locator('details.atlasNative > summary').first().click();
    await arrows.getByRole('link',{name:'Prospect suivant'}).waitFor();
    assert.ok(await arrows.getByRole('link',{name:'Prospect précédent'}).count());
    assert.equal(historyReads()-initialHistory,1,'history loaded once on expansion');
    await page.locator('details.atlasNative > summary').first().click();
    await page.locator('details.atlasNative > summary').first().click();
    await arrows.getByRole('link',{name:'Prospect suivant'}).waitFor();
    assert.equal(historyReads()-initialHistory,1,'opening again preserves mounted content');
    await page.goto(base+'/conversion/'+lead.id);
    await page.locator('.record .next button.primary').click();
    await page.locator('details.atlasNative[open] main form').first().waitFor();
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
};
