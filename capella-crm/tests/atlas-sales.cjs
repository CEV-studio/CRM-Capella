// Sales journeys on the isolated Next build used by atlas-render. All records are fictitious.
const assert=require('node:assert/strict');
const median=values=>values.slice().sort((a,b)=>a-b)[Math.floor(values.length/2)];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const id=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');

module.exports=function salesFixture({profile,lead,tables,rpcs}){
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris'}).format(new Date());
  profile.permissions=['crm'];
  profile.role='commercial';
  const people=Array.from({length:1079},(_,i)=>({...lead,id:id(i),raison_sociale:'Atelier '+i,
    ref:'VENTE'+i,ville:'Lille',entered_conversion_at:null,stage:i<47?'Rappels':'NRP',
    next_action_date:i<47?'2020-01-01':'2099-01-01',notes:''}));
  tables.prospects=people;
  tables.calendar_events=[];
  const deals=people.slice(0,58).map((p,i)=>({...p,id:id(3000+i),prospect_id:p.id,
    commercial_id:profile.id,type_energie:i%2?'Gaz':'Électricité',notes:'note-interne-test',
    telephone:'0600000000',stage:i<42?'Demande de cotation':i<50?'RIB':'Signé',
    date_signature:i<50?null:today,date_relance:today,date_entree:today,car_mwh:10}));
  rpcs.atlas_pipeline={requests:[],affaires:deals,leads:people.slice(0,58),
    files:deals.slice(0,32).map((d,i)=>({id:id(4000+i),affaire_id:d.id,file_name:'Offre '+i+'.pdf',created_at:today})),
    appointments:[],sleeping:[]};
  let writes=0,stale=false,filteredDeadlines=false;
  const updates=[];
  async function handle(key,v,req,data){
    if(key==='atlas_roster'||key==='crm_deadlines_page'||(key==='prospects'&&req.method==='PATCH')){
      const body=[];
      for await(const part of req)body.push(part);
      const fields=JSON.parse(Buffer.concat(body));
      if(key==='crm_deadlines_page'){
        const scope=filteredDeadlines?fields.p_period:undefined;
        const matching=people.slice(0,115).map((prospect,i)=>({key:prospect.id,prospect,
          date:i<20?'2020-01-01':'2099-12-31',kind:'Contrat'}))
          .filter(row=>scope!=='avenir'||row.date>today);
        const totalPages=Math.ceil(matching.length/50),page=Math.min(fields.p_page,totalPages);
        return {...data,scope,page,totalPages,total:matching.length,today,rows:matching.slice((page-1)*50,page*50)};
      }
      if(key==='atlas_roster'){
        const filtered=people.filter(p=>!p.deleted_at&&!p.entered_conversion_at&&p.assigned_to===profile.id
          &&p.raison_sociale.toLowerCase().includes(fields.p_search.toLowerCase()))
          .sort((a,b)=>a.next_action_date.localeCompare(b.next_action_date)||a.id.localeCompare(b.id));
        const groups=[filtered.filter(p=>p.stage!=='KO'),[],filtered.filter(p=>p.stage==='Rappels'),
          filtered.filter(p=>p.stage==='NRP'),[],[],filtered.filter(p=>p.stage==='KO')];
        const rows=groups[fields.p_group],page=Math.max(1,Math.min(fields.p_page,Math.ceil(rows.length/100)));
        return {items:rows.slice((page-1)*100,page*100).map(row=>({...row,notes:row.notes.split('\n')[0]})),
          counts:groups.map(g=>g.length),page,due:groups[2].length};
      }
      const person=people.find(p=>'eq.'+p.id===v.get('id'));
      updates.push(Object.fromEntries(v));
      if(stale||!person||v.get('updated_at')!=='eq.'+person.updated_at)return [];
      Object.assign(person,fields,{updated_at:new Date().toISOString()});
      writes++;
      return [{id:person.id,updated_at:person.updated_at}];
    }
    if(key==='prospects'){
      let rows=people;
      for(const field of ['assigned_to','id','stage','entered_conversion_at','deleted_at','next_action_date','updated_at']){
        const filter=v.get(field);
        if(!filter)continue;
        if(filter.startsWith('eq.'))rows=rows.filter(p=>p[field]===filter.slice(3));
        if(filter.startsWith('in.'))rows=rows.filter(p=>filter.slice(4,-1).split(',').includes(p[field]));
        if(filter==='is.null')rows=rows.filter(p=>p[field]==null);
        if(filter.startsWith('lte.'))rows=rows.filter(p=>p[field]&&p[field]<=filter.slice(4));
      }
      const columns=v.get('select')?.split(',')??['*'];
      return columns.includes('*')?rows:rows.map(p=>Object.fromEntries(columns.map(k=>[k,p[k]])));
    }
    if(key==='calendar_events')return data.filter(e=>v.get('kind')==='eq.'+e.kind);
    return data;
  }
  async function run({base,cookie,test,calls}){
    const routes=['/journee','/suivi-acd','/conversion?vue=comparatifs','/prospection'];
    if(process.env.ATLAS_SALES_LOAD==='1'){
      const mix=[...routes,'/prospection?groupe=2&lot=1','/prospection?q=Atelier+927'];
      for(const path of mix)await test(path);
      for(const concurrency of [13,50]){
        // HTTP response status and duration are per request. The API-call
        // log is shared, so it is only used in the serial test below.
        const results=await Promise.all(Array.from({length:concurrency},(_,i)=>test(mix[i%mix.length])));
        for(const row of results)assert.ok(row.status===200&&!row.fail,JSON.stringify(row));
        const values=results.map(row=>row.t).sort((a,b)=>a-b);
        console.log('Concurrent sales pages',JSON.stringify({concurrency,median:median(values),
          p95:values[Math.ceil(.95*concurrency)-1],max:values.at(-1)}));
      }
      return;
    }
    for(const route of routes){
      await test(route);
      const samples=[];
      for(let i=0;i<5;i++){
        const result=await test(route);
        assert.ok(result.status===200&&!result.fail,JSON.stringify(result));
        samples.push(result.t);
        if(i===4){
          if(route==='/journee'&&process.env.ATLAS_TIMINGS!=='1'){
            assert.equal(calls().filter(([key])=>key==='prospects').length,1);
          }
          console.log(JSON.stringify({route,ms:median(samples),chars:result.size,
          reads:calls().filter(([key])=>key==='prospects').length,
          prospectChars:calls().filter(([key])=>key==='prospects').reduce((n,[,size])=>n+size,0)}));
        }
      }
    }
    if(process.env.ATLAS_BROWSER!=='1')return;
    const browser=await require('playwright-core').chromium.launch({channel:process.env.ATLAS_CHANNEL||'chrome',headless:true});
    try{
      const ctx=await browser.newContext({viewport:{width:1440,height:940},serviceWorkers:'block'});
      await ctx.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
      await ctx.addCookies([{...cookie,url:base}]);
      const page=await ctx.newPage(),errors=[];
      page.setDefaultTimeout(9000);
      page.on('pageerror',e=>errors.push(e.message));
      const button=name=>page.getByRole('button',{name,exact:true});
      const selected=i=>page.locator('#working h2').filter({hasText:new RegExp('^Atelier '+i+'$')}).waitFor();
      const count=key=>calls().filter(([k])=>k===key).length;
      await page.goto(base+'/prospection');
      await page.locator('#working').waitFor();
      await pause(450);
      const list=page.locator('.scrollQueue button');
      const input=page.locator('.pfilters input');
      if(process.env.ATLAS_TIMINGS==='1'){
        // Measure the five searches and note saves on a clean page before mutation tests.
        const initialWrites=writes;
        await selected(0);
        await pause(500);
        const times={search:[],reset:[],note:[]};
        for(let i=0;i<5;i++){
          for(const [key,term,target] of [['search','Atelier '+(957+i),957+i],['reset','',0]]){
            const start=await page.evaluate(()=>performance.now());
            await input.fill(term);
            await page.waitForFunction(target=>document.querySelector('#working h2')?.textContent==='Atelier '+target&&
              document.querySelector('.desk')?.getAttribute('aria-busy')==='false',target);
            times[key].push(await page.evaluate(t=>Math.round(performance.now()-t),start));
          }
          await button('Note').click();
          const note='Note numéro '+i;
          await page.locator('dialog textarea').fill(note);
          const start=await page.evaluate(()=>{const t=performance.now();document.querySelector('dialog form button.primary').click();return t});
          await page.waitForFunction(note=>document.querySelector('#working .memo')?.textContent===note&&
            !document.querySelector('dialog[open]'),note);
          times.note.push(await page.evaluate(t=>Math.round(performance.now()-t),start));
          // Let any background refresh finish before starting the next cycle.
          await pause(950);
        }
        assert.equal(people[0].notes.split('\n').length,5);
        console.log('Chrome timings',JSON.stringify(times));
        assert.equal(writes-initialWrites,5);
        assert.deepEqual(errors,[]);
        return;
      }
      await list.nth(5).click();
      await button('Note').click();
      await page.locator('dialog textarea').fill('Appel de démonstration');
      const start=count('atlas_roster');
      await button('Enregistrer').click();
      await page.locator('#working .memo').getByText('Appel de démonstration').waitFor();
      await pause(1200);
      console.log('Reads after saving',count('atlas_roster')-start);
      assert.equal(writes,1);
      assert.equal(count('atlas_roster')-start,1,'a single roster refresh after saving');
      await selected(5);
      stale=true;
      await button('Note').click();
      await page.locator('dialog textarea').fill('Ne pas écraser une note concurrente');
      await button('Enregistrer').click();
      await page.locator('dialog [role="alert"]').filter({hasText:'changé'}).waitFor();
      assert.equal(await page.locator('dialog textarea').inputValue(),'Ne pas écraser une note concurrente');
      assert.equal(people[5].notes,'Appel de démonstration');
      assert.equal(writes,1);
      await page.keyboard.press('Escape');
      await page.locator('dialog').waitFor({state:'detached'});
      stale=false;
      await input.fill('Atelier 931');
      await selected(931);

      const lookup=count('atlas_roster');
      await input.fill('Atelier 9');
      await input.fill('Atelier 92');
      await input.fill('Atelier 921');
      await input.press('Enter');
      await selected(921);
      await pause(350);
      assert.equal(count('atlas_roster')-lookup,1,'Enter flushes one search');
      await input.fill('');
      await selected(0);
      await list.nth(65).click();
      await button('Rappel').click();
      await button('Demain').click();
      const tomorrow=new Date(Date.parse(today+'T12:00Z')+86400000).toISOString().slice(0,10);
      assert.equal(await page.locator('dialog input[type="date"]').inputValue(),tomorrow);
      const beforeReminder=count('prospects');
      await button('Enregistrer et suivant').click();
      await selected(66);
      await page.locator('dialog').waitFor({state:'detached'});
      assert.equal(people[65].next_action_date,tomorrow);
      assert.equal(people[65].stage,'Rappels');
      assert.equal(count('prospects')-beforeReminder,1,'one conditional write without a pre-read');
      assert.ok(await page.locator('.scrollQueue').evaluate(el=>el.scrollTop>0),'preserve scroll');
      stale=true;
      await button('Sans réponse').click();
      await button('Enregistrer et suivant').click();
      await page.locator('dialog [role="alert"]').filter({hasText:'changé'}).waitFor();
      assert.equal(writes,2);
      await selected(66);
      await page.keyboard.press('Escape');
      await page.locator('dialog').waitFor({state:'detached'});
      stale=false;
      await page.locator('.prospectTabs button').filter({hasText:'Rappels'}).click();
      await selected(0);
      await list.nth(5).click();
      await button('Sans réponse').click();
      await button('Dans 7 jours').click();
      await button('Enregistrer et suivant').click();
      await selected(6);
      await page.locator('dialog').waitFor({state:'detached'});
      assert.equal(people[5].stage,'NRP');
      assert.equal(people[5].notes,'Appel de démonstration');
      assert.equal(writes,3);
      for(const patch of updates){
        assert.equal(patch.deleted_at,'is.null');
        assert.equal(patch.entered_conversion_at,'is.null');
        assert.ok(patch.updated_at.startsWith('eq.'));
      }
      console.log('OK search, notes, reminder, stale update, scroll, filtered queue');
      await page.goto(base+'/prospection');
      await list.nth(99).waitFor({state:'attached'});
      await list.last().click();
      const lastName=await page.locator('#working h2').textContent();
      await page.locator('#working button[aria-label="Suivant"]').click();
      await page.waitForURL(/lot=2/);
      await page.locator('.desk[aria-busy=false]').waitFor();
      assert.notEqual(await page.locator('#working h2').textContent(),lastName);
      await page.locator('#working button[aria-label="Précédent"]').click();
      await page.waitForURL(/lot=1/);
      await page.waitForFunction(name=>document.querySelector('#working h2')?.textContent===name,lastName);
      console.log('OK next and previous across pages of 100 contacts');
      // 46 due, one of them also has a calendar reminder. One additional
      // converted customer has a meeting. Ignore other owners and deleted rows.
      people[90].entered_conversion_at=today;
      people[91].assigned_to=id(9999);
      people[92].deleted_at=today;
      people[93].entered_conversion_at=today;
      tables.calendar_events=[90,91,92,93,3].map(i=>({prospect_id:id(i),kind:i===3||i===93?'rappel':'rdv',
        title:'Événement '+i,start_at:today+'T10:00:00Z',end_at:today+'T11:00:00Z'}));
      const beforeDay=count('prospects');
      await page.goto(base+'/journee');
      await page.locator('.gauge small').filter({hasText:'47 actions'}).waitFor();
      assert.equal(count('prospects')-beforeDay,2,'only one batch to complete calendar contacts');
      assert.equal(await page.locator('.queue .lead').count(),20);
      await page.locator('.queue button').filter({hasText:'Afficher la suite'}).click();
      assert.equal(await page.locator('.queue .lead').count(),40);
      await page.locator('.queue input').fill('Atelier 0');
      assert.equal(await page.locator('.queue .lead').count(),1);
      await page.locator('.queue input').fill('');
      await page.locator('.queue .tabs button').filter({hasText:'RDV'}).click();
      assert.equal(await page.locator('.queue .lead').count(),1);
      assert.match(await page.locator('.queue .lead').innerText(),/Atelier 90/);
      const meters=count('prospect_compteurs');
      await page.goto(base+'/journee?vue=detail');
      await page.getByText('Atelier 90',{exact:true}).first().waitFor();
      await page.getByRole('link',{name:/Afficher la suite/}).click();
      await page.waitForURL(/lot=2/);
      assert.equal(await page.locator('main article').count(),47);
      assert.equal(count('prospect_compteurs'),meters);
      console.log('OK calendar completion, deduplication, ownership, queue search and detail');

      const pipeline=await page.goto(base+'/suivi-acd');
      assert.ok(!(await pipeline.text()).includes('note-interne-test'));
      await page.locator('.board .deal').first().waitFor();
      const cards=page.locator('.board .deal');
      assert.equal(await cards.count(),20);
      assert.match(await page.locator('.totals').innerText(),/50\s+opportunités/);
      const pipelineReads=count('atlas_pipeline');
      await page.locator('.board button').filter({hasText:'Afficher la suite'}).click();
      assert.equal(await cards.count(),32);
      const query=page.locator('.flowTabs input');
      await query.fill('Atelier 41');
      assert.equal(await cards.count(),1);
      await query.fill('');
      await button('Liste').click();
      assert.equal(await page.locator('.wrow:not(.labels)').count(),20);
      await button('Portefeuille').click();
      assert.equal(await page.locator('.wrow:not(.labels)').count(),8);
      assert.equal(count('atlas_pipeline'),pipelineReads);
      await page.goto(base+'/conversion?vue=comparatifs');
      const docs=page.locator('.docRow:not(.labels)');
      assert.equal(await docs.count(),20);
      await page.locator('.docTools input').fill('Offre 31');
      assert.equal(await docs.count(),1);
      assert.equal(await docs.locator('.pdfLink').getAttribute('href'),'/pieces/'+id(4031));
      console.log('OK pipeline totals, list, portfolio, search beyond first batch and PDFs');
      await page.setViewportSize({width:390,height:844});
      for(const route of ['/journee','/suivi-acd','/conversion?vue=comparatifs','/prospection']){
        await page.goto(base+route);
        await page.locator('main.wrap').first().waitFor();
        await page.evaluate(()=>document.fonts.ready);
        const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
        assert.ok(overflow<=1,route+' mobile overflow '+overflow+'px');
      }
      await button('Rappel').click();
      const dialog=page.locator('dialog');
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'mobile form overflow');
      console.log('OK mobile 390px, four sales views and reminder form');
      await page.setViewportSize({width:1440,height:940});
      profile.permissions=['administration'];
      await page.goto(base+'/prospection?vue=detail');
      const field=page.locator('.crm-prospect-table input[name=next_action]').first();
      await field.waitFor();
      await pause(450);
      const totalWrites=updates.length;
      await field.focus();
      await field.blur();
      const check=page.locator('.crm-prospect-table tbody input[type=checkbox]').first();
      await check.check();
      await page.getByText('1 sélectionné',{exact:false}).first().waitFor();
      await check.uncheck();
      await pause(650);
      assert.equal(updates.length,totalWrites,'unchanged fields must not trigger writes');
      const advanced=page.getByRole('searchbox',{name:'Rechercher des prospects'});
      const beforeFilter=count('prospects');
      await advanced.fill('Atelier 52');
      await advanced.press('Enter');
      await page.waitForURL(/vue=detail.*q=Atelier\+52/);
      await page.locator('.crm-prospect-filters[aria-busy=false]').waitFor();
      await pause(450);
      assert.equal(count('prospects')-beforeFilter,1);
      console.log('OK advanced filters, checkbox selection and no empty write on blur');
      tables.reservoir_echeances=people.slice(0,100).map(row=>({...row,assigned_to:null,puissance:'12 kVA'}));
      await page.goto(base+'/admin/reservoir');
      const advancedList=page.locator('details.atlasNative').filter({hasText:'Attribution avancée'});
      assert.equal(await advancedList.locator('tbody tr').count(),0);
      await page.getByLabel('Sélectionner la page',{exact:true}).check();
      await button('Attribuer la sélection · 100').waitFor();
      await page.getByLabel('Sélectionner Atelier 11',{exact:true}).uncheck();
      await button('Attribuer la sélection · 99').waitFor();
      await advancedList.locator('summary').click();
      await advancedList.locator('tbody tr').nth(99).waitFor({state:'attached'});
      assert.equal(updates.length,totalWrites);
      console.log('OK reservoir, 100 selections, lazy allocation table');

      profile.permissions=['terrain'];
      const terrain=await page.goto(base+'/prospection/terrain?vue=cotations');
      assert.ok(!(await terrain.text()).includes('note-interne-test'));
      assert.equal(await page.locator('main .table .event').count(),20);
      await page.locator('main .table button').filter({hasText:'Afficher la suite'}).click();
      assert.equal(await page.locator('main .table .event').count(),40);
      await page.locator('main input[type=search]').fill('Atelier 41');
      assert.equal(await page.locator('main .table .event').count(),1);
      await page.goto(base+'/prospection/terrain?vue=opportunites');
      await page.locator('main input[type=search]').fill('Atelier 57');
      await page.locator('.oppRow').filter({hasText:'Atelier 57'}).waitFor();
      console.log('OK Terrain totals, search and presentation');

      profile.permissions=['adv'];
      rpcs.atlas_pipeline.files=[];
      await page.goto(base+'/adv');
      const queue=page.locator('.queueScroll [data-adv-row]');
      await queue.first().waitFor();
      assert.equal(await queue.count(),30);
      await page.locator('.queueScroll button').filter({hasText:'Afficher la suite'}).click();
      assert.equal(await queue.count(),50);
      await queue.nth(44).click();
      await page.locator('#detail h2').filter({hasText:'Atelier 44'}).waitFor();
      await page.locator('.queueFilters input').fill('Atelier 45');
      assert.equal(await queue.count(),1);
      assert.match(await page.locator('#detail h2').innerText(),/Atelier 45/);
      console.log('OK ADV, selection after 30 rows, filtered details');
      profile.permissions=['crm'];
      for(const optimized of [false,true]){
        filteredDeadlines=optimized;
        const before=count('crm_deadlines_page');
        await page.goto(base+'/echeances?vue=avenir&page=2');
        await page.getByText('95 résultats',{exact:true}).waitFor();
        const entries=page.locator('main .table .event');
        assert.equal(await entries.count(),45);
        assert.match(await entries.first().innerText(),/Atelier 70/);
        assert.match(await entries.last().innerText(),/Atelier 114/);
        assert.equal(count('crm_deadlines_page')-before,optimized?1:3);
      }
      console.log('OK identical deadline results with one read and legacy fallback');
      assert.deepEqual(errors,[]);
    }finally{await browser.close()}
  }
  return {handle,run};
};
