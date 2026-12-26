// Optional real-browser integration test. Run only against a disposable localhost DB.
// Set PLAYWRIGHT_MODULE to the installed Playwright package path.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const Merry=require('../dist/engine.js');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base='http://127.0.0.1:4173';
const dir=process.env.QA_RESULTS||path.join(process.cwd(),'qa-results');
const errors=[];
const results=[];
const status=(message)=>{results.push(message);console.log('PASS BROWSER: '+message);};
const suffix=Date.now().toString(36);
const accounts={
 owner:{email:'qa-owner-'+suffix+'@example.test',password:'QA-owner-only-password!',name:'QA Owner'},
 manager:{email:'qa-manager-'+suffix+'@example.test',password:'QA-manager-only-password!',name:'QA Manager'},
 viewer:{email:'qa-viewer-'+suffix+'@example.test',password:'QA-viewer-only-password!',name:'QA Viewer'}
};
const expect=async(condition,msg)=>assert.ok(await condition,msg);
async function bodyText(page,selector,value){await page.locator(selector).filter({hasText:value}).first().waitFor({state:'visible'});}
async function nav(page,name){await page.locator('[data-page="'+name+'"]').click();await page.waitForTimeout(90);}
async function signIn(page,account,password=account.password){await page.locator('#email').fill(account.email);await page.locator('#password').fill(password);await page.locator('#authSubmit').click();}
async function waitWorkspace(page){await page.locator('#workspaceShell').waitFor({state:'visible'});await page.locator('#content').locator('h1').first().waitFor({state:'visible'});}
async function apiSession(page){const r=await page.request.get(base+'/api/session');assert.equal(r.status(),200);return r.json();}
async function saveAction(page,action){const response=page.waitForResponse(r=>r.url()===base+'/api/workspace'&&r.request().method()==='PUT');await action();const r=await response;assert.equal(r.status(),200,await r.text());return r.json();}
async function openImport(page,action,file){const chooserPromise=page.waitForEvent('filechooser');await page.locator('[data-action="'+action+'"]').click();const chooser=await chooserPromise;await chooser.setFiles(path.resolve(file));await bodyText(page,'#toast','Imported into editor');await page.waitForTimeout(120);}
async function screenshot(page,name){await page.screenshot({path:path.join(dir,name+'.png'),fullPage:true});}
async function makePage(browser,opts={}){
 const context=await browser.newContext({viewport:{width:1280,height:800},acceptDownloads:true,...opts});const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base,{waitUntil:'networkidle'});return {context,page};
}
async function teamAdd(page,account,role){
 await page.locator('[data-action="teamAdd"]').click();
 await page.locator('#teamName').fill(account.name);
 await page.locator('#teamEmail').fill(account.email);
 await page.locator('#teamPassword').fill(account.password);
 await page.locator('#teamRole').selectOption(role);
 const rp=page.waitForResponse(r=>r.url()===base+'/api/team'&&r.request().method()==='POST');
 await page.locator('#teamCreateButton').click();const r=await rp;assert.equal(r.status(),201,await r.text());
 await bodyText(page,'#content',account.email);return (await r.json()).member;
}
(async()=>{
 await fs.mkdir(dir,{recursive:true});
 const browser=await chromium.launch({headless:process.env.HEADED!=='1',args:['--no-sandbox']});
 try{
  const {context:ownerCtx,page}=await makePage(browser);
  await expect(page.locator('#authScreen').isVisible(),'sign-in screen visible');
  await screenshot(page,'01-sign-in');
  await page.locator('#authToggle').click();
  await expect(page.locator('#signupFields').isVisible(),'signup fields visible');
  await page.locator('#fullName').fill(accounts.owner.name);await page.locator('#cafeName').fill('QA Café');await page.locator('#email').fill(accounts.owner.email);await page.locator('#password').fill(accounts.owner.password);
  await page.locator('#authSubmit').click();await waitWorkspace(page);
  await bodyText(page,'#workspaceName','QA Café');await bodyText(page,'#accountRole','Owner');
  await expect(page.locator('#topGenerate').isVisible(),'owner can generate');
  const desktopOverflow=await page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1);
  assert.equal(desktopOverflow,false,'desktop dashboard overflows viewport');
  await screenshot(page,'02-dashboard');
  status('signup, real session cookie, desktop dashboard, sample five-item preview');
  // Verify all three real file inputs, then a different complete JSON café.
  await nav(page,'data');
  for(const kind of ['inventory','recipes','sales']){
    await page.locator('[data-action="dataTab"][data-target="'+kind+'"]').click();
    await openImport(page,'importCsv','examples/hearth-'+kind+'.csv');
  }
  let persisted=await saveAction(page,()=>page.locator('[data-action="apply"]').click());
  await bodyText(page,'#content','Festive menu');
  assert.equal(persisted.workspace.plan.selected.length,5);
  await nav(page,'data');await openImport(page,'importJson','examples/second-cafe.json');
  persisted=await saveAction(page,()=>page.locator('[data-action="apply"]').click());
  assert.equal(persisted.workspace.plan.selected.length,5);
  const sample2=JSON.parse(await fs.readFile('examples/second-cafe.json','utf8'));
  assert.equal(persisted.workspace.plan.data.inventory.length,sample2.inventory.length);
  await bodyText(page,'#content','Festive menu');
  status('CSV file import (inventory, recipes, sales), JSON import, recipe costing and five generated specials');
  // Use the real form and verify the server accepted scenario settings and calculation.
  await page.locator('[data-action="settings"]').first().click();
  await page.locator('#festival').selectOption('Diwali');await page.locator('#days').fill('10');
  await page.locator('#margin').fill('65');await page.locator('#intensity').fill('42');await page.locator('#switchRate').fill('48');
  persisted=await saveAction(page,()=>page.locator('[data-action="run"]').click());
  await page.locator('#dialog').waitFor({state:'hidden'});await bodyText(page,'#content','Diwali specials');
  assert.equal(persisted.workspace.plan.settings.festival,'Diwali');assert.equal(persisted.workspace.plan.settings.days,10);
  assert.equal(persisted.workspace.plan.selected.length,5);
  let result=Merry.plan(persisted.workspace.plan.data,persisted.workspace.plan.settings,persisted.workspace.plan.selected);
  assert.equal(result.items.length,5);assert.ok(result.stock.every(x=>x.remaining>=0));
  assert.equal(Merry.round(result.gross-result.lostProfit),result.net);
  await screenshot(page,'03-festive-menu');
  status('real settings form, five-item optimizer, margin math and total incremental profit');
  // Reprice via number input and blur. Persistence must include new price.
  const input=page.locator('[data-price]').first();
  const itemName=await input.getAttribute('data-price'),oldPrice=Number(await input.inputValue());
  persisted=await saveAction(page,async()=>{await input.fill(String(oldPrice+15));await input.press('Tab');});
  assert.equal(persisted.workspace.plan.selected.find(x=>x.name===itemName).price,oldPrice+15);
  await page.locator('[data-action="detail"]').first().click();await bodyText(page,'#dialog','Recipe per serving');
  await page.locator('#dialog [data-action="close"]').first().click();
  await page.locator('[data-action="swap"]').first().click();await bodyText(page,'#dialog','Pick an alternative');
  const oldName=(await page.locator('#dialog [data-action="swapApply"]').first().getAttribute('data-old'));
  const state=persisted.workspace.plan;result=Merry.plan(state.data,state.settings,state.selected);
  let choose=null;
  for(const button of await page.locator('#dialog [data-action="swapApply"]').all()){
    const nm=await button.getAttribute('data-name'),candidate=result.alternatives.find(c=>c.name===nm);
    if(!candidate)continue;
    const swap=Merry.plan(state.data,state.settings,state.selected.map(c=>c.name===oldName?candidate:c));
    if(swap.items.length===5&&swap.items.every(i=>i.units>0)){choose={button,nm};break;}
  }
  assert.ok(choose,'feasible alternative exists');
  persisted=await saveAction(page,()=>choose.button.click());
  await page.locator('#dialog').waitFor({state:'hidden'});
  assert.ok(persisted.workspace.plan.selected.some(c=>c.name===choose.nm));
  assert.ok(!persisted.workspace.plan.selected.some(c=>c.name===oldName));
  status('editable selling price, exact ingredient breakdown, recipe swap and durable storage');
  // Verify analytics pages and actual browser downloads.
  await nav(page,'impact');await bodyText(page,'#content','Before vs. after the festive menu');await screenshot(page,'04-sales-impact');
  const downloadPromise=page.waitForEvent('download');await page.locator('[data-action="exportImpact"]').click();
  const impactDownload=await downloadPromise;assert.equal(impactDownload.suggestedFilename(),'merryplate-sales-impact.csv');await impactDownload.saveAs(path.join(dir,'sales-impact.csv'));
  const impactCSV=await fs.readFile(path.join(dir,'sales-impact.csv'),'utf8');assert.match(impactCSV,/baseline,after,lost/);
  await nav(page,'stock');await bodyText(page,'#content','Ingredient consumption');await screenshot(page,'05-stock-check');
  const menuPromise=page.waitForEvent('download');await page.locator('#export').click();const menuDownload=await menuPromise;assert.equal(menuDownload.suggestedFilename(),'merryplate-festive-plan.csv');await menuDownload.saveAs(path.join(dir,'menu-plan.csv'));
  assert.equal((await fs.readFile(path.join(dir,'menu-plan.csv'),'utf8')).split(/\r?\n/).length,6);
  await nav(page,'menu');await page.locator('[data-action="print"]').click();
  assert.match(await page.locator('.print-menu').textContent(),/QA Café/);
  await page.pdf({path:path.join(dir,'customer-menu.pdf'),format:'A4',printBackground:true});
  assert.ok((await fs.stat(path.join(dir,'customer-menu.pdf'))).size>1000);
  status('sales impact, stock checks, downloaded CSV files and printable customer menu');
  // Test optional Claude path without real credentials: no provider spend and deterministic fallback.
  await nav(page,'overview');await page.locator('#topGenerate').click();await page.locator('#useClaude').check();
  const aiResp=page.waitForResponse(r=>r.url()===base+'/api/claude'&&r.request().method()==='POST');
  const regen=saveAction(page,()=>page.locator('[data-action="run"]').click());
  assert.equal((await aiResp).status(),401);
  persisted=await regen;await page.locator('#dialog').waitFor({state:'hidden'});assert.equal(persisted.workspace.plan.selected.length,5);
  await bodyText(page,'#toast','Claude unavailable');
  status('optional Claude missing-key error handled with five-special local fallback (no paid provider call)');
  // Team membership and separate real browser contexts.
  await nav(page,'team');await bodyText(page,'#content','Workspace members');
  const manager=await teamAdd(page,accounts.manager,'manager');
  const viewer=await teamAdd(page,accounts.viewer,'viewer');
  await screenshot(page,'06-team-access');
  const managerBrowser=await makePage(browser);await signIn(managerBrowser.page,accounts.manager);await waitWorkspace(managerBrowser.page);
  assert.equal(await managerBrowser.page.locator('#teamNav').isVisible(),false);
  assert.equal(await managerBrowser.page.locator('#topGenerate').isVisible(),true);
  assert.equal((await apiSession(managerBrowser.page)).workspace.id,persisted.workspace.id);
  const viewerBrowser=await makePage(browser);
  await signIn(viewerBrowser.page,accounts.viewer,'wrong-password');await bodyText(viewerBrowser.page,'#authError','incorrect');
  await signIn(viewerBrowser.page,accounts.viewer);await waitWorkspace(viewerBrowser.page);
  assert.equal(await viewerBrowser.page.locator('#teamNav').isVisible(),false);
  assert.equal(await viewerBrowser.page.locator('#topGenerate').isVisible(),false);
  await nav(viewerBrowser.page,'menu');assert.equal(await viewerBrowser.page.locator('[data-action="swap"]').count(),0);assert.ok(await viewerBrowser.page.locator('[data-price]').first().evaluate(e=>e.readOnly));
  const viewerState=await apiSession(viewerBrowser.page);
  assert.equal(viewerState.workspace.id,persisted.workspace.id);
  const denied=await viewerBrowser.page.request.put(base+'/api/workspace',{headers:{origin:base},data:{revision:viewerState.workspace.revision,plan:viewerState.workspace.plan}});
  assert.equal(denied.status(),403);
  assert.equal((await viewerBrowser.page.request.get(base+'/api/team')).status(),403);
  status('owner creates teammates; manager can edit; viewer is read-only in both UI and actual HTTP API');
  // Password change, downgrade, and member removal.
  await managerBrowser.page.locator('#accountSettings').click();
  await managerBrowser.page.locator('#currentPassword').fill(accounts.manager.password);await managerBrowser.page.locator('#newPassword').fill('QA-changed-manager-password!');
  const passResp=managerBrowser.page.waitForResponse(r=>r.url()===base+'/api/auth/password');await managerBrowser.page.locator('#passwordButton').click();
  assert.equal((await passResp).status(),200);await managerBrowser.page.locator('#dialog').waitFor({state:'hidden'});
  await managerBrowser.page.locator('#logout').click();await managerBrowser.page.locator('#authScreen').waitFor({state:'visible'});
  await signIn(managerBrowser.page,accounts.manager,'QA-changed-manager-password!');await waitWorkspace(managerBrowser.page);
  const roleResp=page.waitForResponse(r=>r.url()===base+'/api/team/'+manager.id&&r.request().method()==='PATCH');
  await page.locator('[data-team-role="'+manager.id+'"]').selectOption('viewer');assert.equal((await roleResp).status(),200);
  await managerBrowser.page.reload({waitUntil:'networkidle'});await waitWorkspace(managerBrowser.page);
  assert.equal(await managerBrowser.page.locator('#topGenerate').isVisible(),false);
  const revoked=page.waitForResponse(r=>r.url()===base+'/api/team/'+viewer.id&&r.request().method()==='DELETE');
  await page.locator('[data-action="teamRemove"][data-id="'+viewer.id+'"]').click();
  await page.locator('[data-action="teamDelete"]').click();assert.equal((await revoked).status(),200);
  await viewerBrowser.page.reload({waitUntil:'networkidle'});await viewerBrowser.page.locator('#authScreen').waitFor({state:'visible'});
  assert.equal((await viewerBrowser.page.request.get(base+'/api/session')).status(),401);
  await page.locator('#logout').click();await page.locator('#authScreen').waitFor({state:'visible'});
  assert.equal((await page.request.get(base+'/api/session')).status(),401);
  await signIn(page,accounts.owner);await waitWorkspace(page);
  assert.equal((await apiSession(page)).workspace.id,persisted.workspace.id);
  status('password change, role downgrade, immediate session revocation, logout and reload persistence');
  // Verify demo access isolation and mobile navigation.
  const mobile=await makePage(browser,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await mobile.page.locator('#demoViewer').click();await waitWorkspace(mobile.page);
  const demoState=await apiSession(mobile.page);
  assert.equal(demoState.user.demo,true);assert.notEqual(demoState.workspace.id,persisted.workspace.id);
  assert.equal(await mobile.page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth+1),false);
  await screenshot(mobile.page,'07-mobile-dashboard');
  await mobile.page.locator('#mobileNav').click();await nav(mobile.page,'stock');await bodyText(mobile.page,'#content','Ingredient consumption');
  await mobile.page.locator('#mobileNav').click();await mobile.page.locator('#logout').click();await mobile.page.locator('#authScreen').waitFor({state:'visible'});
  await mobile.page.locator('#demoOwner').click();await waitWorkspace(mobile.page);
  assert.equal((await apiSession(mobile.page)).user.role,'owner');
  assert.equal(await mobile.page.locator('#topGenerate').isVisible(),true);
  assert.equal(await mobile.page.locator('#accountSettings').isVisible(),false);
  status('mobile sign-in/navigation, viewer and owner demos, demo workspace isolation and no horizontal overflow');
  assert.deepEqual(errors,[],'browser JavaScript errors');
  await fs.writeFile(path.join(dir,'browser-results.json'),JSON.stringify({status:'pass',checks:results,pageErrors:errors},null,2));
  console.log('BROWSER QA PASSED: '+results.length+' groups, zero uncaught browser JS errors.');
 }catch(e){
  await fs.writeFile(path.join(dir,'browser-results.json'),JSON.stringify({status:'fail',checks:results,error:e.stack,pageErrors:errors},null,2));
  for(const c of browser.contexts())for(const p of c.pages())try{await p.screenshot({path:path.join(dir,'failure-'+Date.now()+'.png'),fullPage:true});}catch{}
  throw e;
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
