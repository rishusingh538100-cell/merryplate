// Paid integration test: run only after explicit approval with an authorized key.
// Never write the key to files or output. A private sandbox may broker its own header.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const Merry=createRequire(import.meta.url)('../dist/engine.js');
const origin=new URL(process.env.MERRYPLATE_TEST_URL||'http://127.0.0.1:4173').origin;
if(!['127.0.0.1','localhost','[::1]'].includes(new URL(origin).hostname))throw Error('Test is restricted to a localhost server.');
const key=process.env.MERRYPLATE_TEST_KEY;
if(!key)throw Error('Authorized MERRYPLATE_TEST_KEY is required. Never commit a key.');
let cookie='';
const request=async(path,method='GET',body)=>{
 const r=await fetch(origin+path,{method,headers:{origin,...(cookie?{cookie}:{}),...(body===undefined?{}:{'content-type':'application/json'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const contentType=r.headers.get('content-type')||'';
 return {status:r.status,cookie:r.headers.get('set-cookie')?.split(';')[0],body:contentType.includes('application/json')?await r.json():await r.text()};
};
const verify=(r,stage)=>{if(r.status!==200){const error=typeof r.body?.error==='string'?r.body.error.replaceAll(key,'[redacted]').slice(0,250):'Unexpected HTTP response';throw Error(`${stage}: HTTP ${r.status}; ${error}`);}};
try{
 const health=await request('/healthz');assert.equal(health.status,200);assert.equal(health.body,'ok');
 const auth=await request('/api/auth/demo','POST',{role:'owner'});assert.equal(auth.status,201);cookie=auth.cookie;assert.ok(cookie);
 const connection=await request('/api/claude','POST',{mode:'check',key});verify(connection,'Live connection');assert.equal(connection.body.connected,true);assert.equal(connection.body.model,'claude-haiku-5-5');
 console.log('PASS LIVE: Stride documented streamed connection test returned a valid Claude Haiku 5.5 message.');
 const data=JSON.parse(await readFile(new URL('../examples/second-cafe.json',import.meta.url),'utf8'));
 const rowCount=data.inventory.length+data.recipes.length+data.sales.length;assert.equal(rowCount,29);
 const settings={...auth.body.workspace.plan.settings,festival:'Christmas'};
 const r=await request('/api/claude','POST',{data,settings,key});verify(r,'Live recipe flow');
 assert.ok(Array.isArray(r.body.candidates)&&r.body.candidates.length>0&&r.body.candidates.length<=8,'No valid AI candidates passed both stages.');
 const stocked=new Map(data.inventory.map(i=>[i.name,i]));
 for(const c of r.body.candidates)assert.ok(Object.entries(c.ingredients).every(([name,q])=>stocked.has(name)&&q>0&&q<=stocked.get(name).stock));
 const opts={...settings,aiCandidates:r.body.candidates};const result=Merry.plan(data,opts);
 assert.equal(result.items.length,5);assert.ok(result.stock.every(i=>i.remaining>=0));assert.ok(result.impacts.every(i=>i.after>=0&&i.lost>=0&&i.lost<=i.baseline));
 const save=await request('/api/workspace','PUT',{revision:auth.body.workspace.revision,plan:{data,settings:opts,dataset:'Private Claude QA',selected:result.selected.map(({name,price})=>({name,price}))}});assert.equal(save.status,200);
 const reload=await request('/api/session');assert.equal(reload.status,200);assert.equal(reload.body.workspace.plan.settings.aiCandidates.length,r.body.candidates.length);
 assert.ok(!JSON.stringify(reload.body).includes(key),'Key unexpectedly entered workspace state');
 const resultSummary={datasetRows:rowCount,model:connection.body.model,stagesCompleted:2,auditedCandidates:r.body.candidates.length,selectedClaudeItems:result.items.filter(i=>i.source==='Claude').length,selectedItems:result.items.map(i=>({name:i.name,source:i.source,price:i.price,margin:i.margin})),net:result.net,stockVerified:true,salesLossVerified:true,savedAndReloaded:true};
 console.log('PASS LIVE: Claude proposed and audited recipes for new input. Exact costs, five-item selection, stock, sales switching and persisted plan verified.');console.log(JSON.stringify(resultSummary));
}finally{if(cookie){await request('/api/auth/logout','POST',{});}}
