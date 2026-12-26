import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createRequire} from 'node:module';
import {fileStore,createApi} from '../server/auth.mjs';
import {createHttpHandler} from '../server/http.mjs';
const Merry=createRequire(import.meta.url)('../dist/engine.js');
const dir=await mkdtemp(join(tmpdir(),'merryplate-workflow-'));
const origin='http://127.0.0.1:4173';
const api=createApi({transact:fileStore(join(dir,'workspaces.json'))});
const handler=createHttpHandler({api,root:resolve('dist'),publicOrigin:origin});
// A real Node Readable supplies every request to the exact HTTP adapter used by npm start.
async function request(path,method='GET',body,cookie,extra={}){
 const raw=body===undefined?undefined:Buffer.from(JSON.stringify(body));
 const req=Readable.from(raw?[raw]:[]);
 Object.assign(req,{url:path,method,headers:{host:'127.0.0.1:4173',origin,...(raw?{'content-type':'application/json','content-length':String(raw.length)}:{}),...(cookie?{cookie}:{}),...extra},socket:{remoteAddress:'127.0.0.1'}});
 let status,headers,bytes,ended=false;
 const res={headersSent:false,writeHead(s,h={}){status=s;headers=h;this.headersSent=true;return this;},end(b){ended=true;bytes=b===undefined?Buffer.alloc(0):Buffer.from(b);return this;}};
 await handler(req,res);assert.ok(ended,'Response never ended: '+path);
 const json=headers['content-type']?.startsWith('application/json')?JSON.parse(bytes.toString()):null;
 return {status,headers,bytes,json,cookie:headers['set-cookie']?.split(';')[0]};
}
const check=(message)=>console.log('PASS: '+message);
const selection=r=>r.selected.map(({name,price})=>({name,price}));
const planState=(data,settings,result,dataset)=>({data,settings,dataset,selected:selection(result)});
try{
 const home=await request('/');
 assert.equal(home.status,200);assert.match(home.bytes.toString(),/id="authScreen"/);
 assert.equal((await request('/healthz')).bytes.toString(),'ok');
 assert.match(home.headers['Content-Security-Policy'],/frame-ancestors 'none'/);
 for(const filepath of ['/auth.js','/app.js','/engine.js','/style.css','/assets/winter-cafe.jpg',...Array.from({length:9},(_,i)=>'/assets/food-'+i+'.jpg')]){
  const response=await request(filepath);assert.equal(response.status,200,filepath);assert.ok(response.bytes.length>0);
 }
 assert.equal((await request('/style.css','HEAD')).bytes.length,0);
 for(const forbidden of ['/.env','/.local/workspaces.json','/server/auth.mjs','/assets/missing.jpg','/dist/server/index.js','/../server/auth.mjs'])assert.equal((await request(forbidden)).status,404,forbidden);
 assert.equal((await request('https://evil.test/')).status,400);
 assert.equal((await request('/','POST',{})).status,405);
 check('all UI, script and image routes work; sensitive files and invalid routes are blocked');
 assert.equal((await request('/api/session')).status,401);
 const owner=await request('/api/auth/demo','POST',{role:'owner'});
 assert.equal(owner.status,201);assert.equal(owner.json.user.role,'owner');assert.match(owner.headers['set-cookie'],/HttpOnly; SameSite=Strict/);
 assert.ok(!owner.headers['set-cookie'].includes('; Secure'),'HTTP localhost cookie must be usable');
 const cookie=owner.cookie;
 const login=await request('/api/session','GET',undefined,cookie);
 assert.equal(login.status,200);
 const state=login.json.workspace.plan, result=Merry.plan(state.data,state.settings);
 assert.equal(result.items.length,5);
 assert.ok(result.items.every(x=>x.units>0&&x.price>=x.cost));
 check('owner demo sign-in, browser-style cookie, session and five-item planning');
 // Import real provided fictional CSVs and reconcile against JSON.
 const imported={};
 for(const kind of ['inventory','recipes','sales'])imported[kind]=Merry.importCsv(kind,await readFile('examples/hearth-'+kind+'.csv','utf8'));
 const jsonFixture=JSON.parse(await readFile('examples/hearth-cafe.json','utf8'));
 assert.deepEqual(Merry.validate(imported),Merry.validate(jsonFixture));
 const stockBefore=Merry.plan(imported,state.settings);
 assert.deepEqual(selection(stockBefore),selection(result));
 check('all three CSV input files match the fictional JSON project and read recipe costs and past sales');
 const newData=JSON.parse(await readFile('examples/second-cafe.json','utf8'));
 const settings={...state.settings,festival:'Diwali',days:10};
 const newResult=Merry.plan(newData,settings);
 assert.equal(newResult.items.length,5);assert.ok(newResult.net>0);
 assert.notDeepEqual(selection(newResult),selection(result));
 assert.ok(newResult.stock.every(x=>x.remaining>=0));
 const inventory=new Map(newData.inventory.map(i=>[i.name,i]));
 for(const item of newResult.items){
  const cost=Object.entries(item.ingredients).reduce((sum,[name,quantity])=>sum+inventory.get(name).cost*quantity,0);
  assert.ok(Math.abs(item.cost-cost)<.011);
  assert.ok(Math.abs(item.margin-(item.price-item.cost)/item.price*100)<.11);
 }
 assert.ok(newResult.impacts.every(x=>x.lost>=0&&x.lost<=x.baseline&&x.after===x.baseline-x.lost));
 assert.equal(Merry.round(newResult.gross-newResult.lostProfit),newResult.net);
 const saved=await request('/api/workspace','PUT',{revision:0,plan:planState(newData,settings,newResult,'QA imported cafe')},cookie);
 assert.equal(saved.status,200);assert.equal(saved.json.workspace.revision,1);
 check('unseen café JSON import, five new stocked specials, exact costs, margins, sales switching and shared stock');
 const repriced=Merry.plan(newData,settings,newResult.selected.map((c,i)=>i===0?{...c,price:c.price+20}:c));
 assert.notEqual(repriced.revenue,newResult.revenue);
 assert.ok(repriced.stock.every(x=>x.remaining>=0));
 const priceSave=await request('/api/workspace','PUT',{revision:1,plan:planState(newData,settings,repriced,'QA imported cafe')},cookie);
 assert.equal(priceSave.status,200);
 let changed;
 for(const candidate of repriced.alternatives){
  const repl=Merry.plan(newData,settings,[candidate,...repriced.selected.slice(1)]);
  if(repl.items.length===5&&repl.items.every(x=>x.units>0)){changed=repl;break;}
 }
 assert.ok(changed,'No feasible alternative found');
 const swapped=await request('/api/workspace','PUT',{revision:2,plan:planState(newData,settings,changed,'QA imported cafe')},cookie);
 assert.equal(swapped.status,200);assert.ok(changed.stock.every(x=>x.remaining>=0));
 const refreshed=await request('/api/session','GET',undefined,cookie);
 assert.equal(refreshed.json.workspace.revision,3);
 const restored=Merry.plan(refreshed.json.workspace.plan.data,refreshed.json.workspace.plan.settings,refreshed.json.workspace.plan.selected);
 assert.deepEqual(restored.items.map(i=>[i.name,i.price,i.units]),changed.items.map(i=>[i.name,i.price,i.units]));
 check('price edit, recipe swap and persisted changes survive a fresh session request');
 const report=Merry.toCsv('report',changed.items.map(i=>({item:i.name,price:i.price,margin:i.margin,profit:i.gross})));
 assert.equal(report.split('\r\n').length,6);assert.match(report,/item,price,margin,profit/);
 const impact=Merry.toCsv('report',changed.impacts);assert.equal(impact.split('\r\n').length,newData.recipes.length+1);
 check('plan and cannibalization CSV payloads contain every expected row');
 const noKey=await request('/api/claude','POST',{data:newData,settings},cookie);
 assert.equal(noKey.status,401);
 assert.equal((await request('/api/claude','POST',{mode:'check'},cookie)).status,401);
 const viewer=await request('/api/auth/demo','POST',{role:'viewer'});
 assert.equal(viewer.status,201);assert.notEqual(viewer.json.workspace.id,owner.json.workspace.id);
 assert.equal((await request('/api/workspace','PUT',{revision:0,plan:state},viewer.cookie)).status,403);
 assert.equal((await request('/api/team','GET',undefined,viewer.cookie)).status,403);
 assert.equal((await request('/api/claude','POST',{data:newData,settings},viewer.cookie)).status,403);
 assert.equal((await request('/api/claude','POST',{mode:'check'},viewer.cookie)).status,403);
 assert.equal((await request('/api/session','GET',undefined,viewer.cookie)).json.workspace.plan.dataset,'Sample data');
 const logout=await request('/api/auth/logout','POST',{},cookie);
 assert.equal(logout.status,200);
 assert.equal((await request('/api/session','GET',undefined,cookie)).status,401);
 check('Claude missing-key handling, viewer restrictions, isolated demo workspaces and logout');
 const blank=Merry.sample();blank.inventory.forEach(i=>i.stock=0);
 const zero=Merry.plan(blank);assert.equal(zero.items.length,0);assert.equal(zero.net,0);
 assert.throws(()=>Merry.plan(imported,{days:1.5}),/Invalid scenario/);
 assert.throws(()=>Merry.plan(imported,{festival:'Unknown'}),/Invalid scenario/);
 check('edge cases: no stock is handled safely, fractional days and unknown festivals are rejected');
} finally {await rm(dir,{recursive:true,force:true});}
