// Run against a running local npm start server. No permanent account is created.
// It uses the real network, cookie exchange, demo workspaces, and persistence API.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const Merry=createRequire(import.meta.url)('../dist/engine.js');
const origin=new URL(process.env.MERRYPLATE_TEST_URL||'http://127.0.0.1:4173').origin;
if(!['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname))throw Error('Live smoke test is restricted to localhost.');
const cookies=[];
async function request(path,method='GET',body,cookie){
 const response=await fetch(origin+path,{method,headers:{origin,...(cookie?{Cookie:cookie}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const ct=response.headers.get('content-type')||'';
 return {status:response.status,body:ct.includes('application/json')?await response.json():await response.text(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
}
try{
 const home=await request('/');assert.equal(home.status,200);assert.match(home.body,/MerryPlate/);
 for(const asset of ['/auth.js','/app.js','/engine.js','/style.css','/assets/winter-cafe.jpg']){const r=await fetch(origin+asset);assert.equal(r.status,200,asset);assert.ok((await r.arrayBuffer()).byteLength>0);}
 console.log('PASS live: page, scripts, CSS and hero image');
 const owner=await request('/api/auth/demo','POST',{role:'owner'});assert.equal(owner.status,201);cookies.push(owner.cookie);
 const state=owner.body.workspace.plan;
 const result=Merry.plan(state.data,{...state.settings,festival:'New Year',days:10});
 assert.equal(result.items.length,5);assert.ok(result.stock.every(x=>x.remaining>=0));
 const plan={data:state.data,settings:result.opts,dataset:'Live smoke test',selected:result.selected.map(({name,price})=>({name,price}))};
 const save=await request('/api/workspace','PUT',{revision:0,plan},owner.cookie);assert.equal(save.status,200);
 const current=await request('/api/session','GET',undefined,owner.cookie);
 assert.equal(current.body.workspace.plan.settings.days,10);assert.equal(current.body.workspace.revision,1);
 console.log('PASS live: owner sign-in, generation and persisted workspace');
 const viewer=await request('/api/auth/demo','POST',{role:'viewer'});assert.equal(viewer.status,201);cookies.push(viewer.cookie);
 assert.notEqual(viewer.body.workspace.id,owner.body.workspace.id);
 assert.equal((await request('/api/workspace','PUT',{revision:0,plan},viewer.cookie)).status,403);
 assert.equal((await request('/api/team','GET',undefined,viewer.cookie)).status,403);
 assert.equal((await request('/api/claude','POST',{},viewer.cookie)).status,403);
 console.log('PASS live: viewer permissions and workspace isolation');
}finally{
 for(const cookie of cookies){try{await request('/api/auth/logout','POST',{},cookie);assert.equal((await request('/api/session','GET',undefined,cookie)).status,401);}catch(e){console.error('Session cleanup:',e.message);process.exitCode=1;}}
}
console.log('Live localhost smoke test finished.');
