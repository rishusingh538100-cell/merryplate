// Record the actual browser session against a disposable localhost server.
// PLAYWRIGHT_MODULE=/path/to/node_modules/playwright DEMO_VIDEO_DIR=/tmp/demo node tests/record-demo.cjs
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const out=process.env.DEMO_VIDEO_DIR||path.join(process.cwd(),'qa-results','video');
const url='http://127.0.0.1:4173';
(async()=>{
  await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({headless:false,args:['--no-sandbox','--disable-dev-shm-usage']});
  const context=await browser.newContext({viewport:{width:1360,height:850},recordVideo:{dir:out,size:{width:1360,height:850}},acceptDownloads:true});
  const page=await context.newPage(),video=page.video(),errors=[],timeline=[];
  page.on('pageerror',e=>errors.push(e.message));
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  const start=Date.now();
  const at=async(s,fn)=>{await delay(Math.max(0,start+s*1000-Date.now()));timeline.push({target:s,actual:Math.round((Date.now()-start)/100)/10});await fn();};
  const caption=async(text)=>page.evaluate(text=>{
    let e=document.querySelector('#recording-caption');
    if(!e){e=document.createElement('div');e.id='recording-caption';Object.assign(e.style,{position:'fixed',bottom:'14px',left:'50%',transform:'translateX(-50%)',maxWidth:'calc(100% - 48px)',padding:'10px 17px',borderRadius:'9px',background:'#102f26ed',color:'#fff6e1',font:'600 16px/1.3 system-ui',boxShadow:'0 4px 20px #0005',textAlign:'center',border:'1px solid #d6b670',zIndex:'99999',pointerEvents:'none'});document.body.append(e);}
    e.textContent=text;
  },text);
  const nav=name=>page.locator('[data-page="'+name+'"]').click();
  const action=(name,more='')=>page.locator('[data-action="'+name+'"]'+more).first().click();
  const h1=async(text)=>page.locator('#content h1').filter({hasText:text}).waitFor({state:'visible'});
  const scroll=async(y)=>page.evaluate(y=>window.scrollTo({top:y,behavior:'smooth'}),y);
  try {
    await page.goto(url,{waitUntil:'networkidle'});
    await caption('MerryPlate | Turn stocked ingredients into profitable festive specials.');
    await at(3,async()=>{await page.locator('#demoOwner').click();await h1('Welcome');await caption('Open an isolated Owner demo — no account or setup required.');});
    await at(6,async()=>{await nav('data');await h1('Café data');await caption('1 · Read food costs, recipe quantities and historical sales. 30 fictional rows.');});
    await at(9,async()=>{await action('dataTab','[data-target="recipes"]');await caption('Existing recipes: selling prices and exact ingredient quantities.');});
    await at(12,async()=>{await action('dataTab','[data-target="sales"]');await caption('Two months of actual sample sales records for every existing item.');});
    await at(15,async()=>{await page.locator('#topGenerate').click();await page.locator('#festival').selectOption('Christmas');await caption('2 · Set the festival, duration and target gross margin.');});
    await at(18,async()=>{await action('run');await h1('Festive menu');await caption('Generated five stock-feasible festive recipes from the validated input.');});
    await at(22,async()=>{await nav('overview');await h1('Welcome');assert.equal(await page.locator('.foodcard').count(),5);await caption('Five suggested specials with unit cost, selling price and margin.');await page.locator('.foodgrid').scrollIntoViewIfNeeded();});
    await at(26,async()=>{await action('detail');await page.getByRole('heading',{name:'Recipe per serving'}).waitFor({state:'visible'});await caption('3 · Exact recipe cost and suggested price; inspect every stocked ingredient.');});
    await at(31,async()=>{await page.getByRole('button',{name:'Close dialog'}).click();await nav('menu');const price=page.locator('[data-price]').first();await price.scrollIntoViewIfNeeded();const before=Number(await price.inputValue());await price.fill(String(before+20));await price.press('Tab');await page.locator('#toast').filter({hasText:'Price updated'}).waitFor({state:'visible'});await caption('Adjust a price: margin, forecast demand and profit automatically recalculate.');});
    await at(37,async()=>{await nav('impact');await h1('Sales impact');await caption('4 · Predict existing orders that switch to festive specials, not just revenue.');});
    await at(41,async()=>{await page.getByRole('heading',{name:'Items most likely to lose orders'}).scrollIntoViewIfNeeded();await caption('Before vs. after sales, lost orders and likely substitutes are itemized.');});
    await at(45,async()=>{await nav('stock');await h1('Stock check');await caption('One shared inventory: zero new ingredients and five feasible specials.');});
    await at(49,async()=>{await nav('data');const fc=page.waitForEvent('filechooser');await action('importJson');await (await fc).setFiles(path.resolve('examples/second-cafe.json'));await page.locator('#toast').filter({hasText:'Imported into editor'}).waitFor({state:'visible'});await caption('Test completely different input: a second café with 29 combined data rows.');});
    await at(53,async()=>{await action('apply');await h1('Festive menu');assert.equal(await page.locator('.menu-detail').count(),5);await nav('overview');await h1('Welcome');assert.equal(await page.locator('.foodcard').count(),5);await caption('New input, new five-item menu. Every cost, margin and sales forecast recalculated.');});
    await at(57,async()=>{await scroll(0);await caption('MerryPlate | Owner-ready. No new stock. Decisions backed by data.');});
    await at(60,async()=>{});
    assert.deepEqual(errors,[]);
    await fs.writeFile(path.join(out,'recording-check.json'),JSON.stringify({realBrowser:true,datasets:[30,29],features:4,errors,timeline},null,2)+'\n');
  }finally{
    await context.close();
    const file=await video.path();await fs.copyFile(file,path.join(out,'live-run.webm'));
    await browser.close();
  }
  console.log('LIVE_DEMO_RECORDED '+path.join(out,'live-run.webm'));
})().catch(e=>{console.error(e);process.exitCode=1;});
