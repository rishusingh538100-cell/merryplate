import assert from 'node:assert/strict';
import {propose,decodeClaudeMessage} from '../server/claude.mjs';
import {readFile} from 'node:fs/promises';
const data=JSON.parse(await readFile(new URL('../examples/hearth-cafe.json',import.meta.url),'utf8'));
assert.equal((await propose({data,settings:{}})).status,401);
const valid={name:'Ginger Cream Cappuccino',category:'Coffee',ingredients:{Espresso:40,Milk:130,Ginger:2,Cream:10},description:'Spiced cappuccino'};
const invalid={name:'Invented ingredient',category:'Coffee',ingredients:{Unstocked:2},description:'Invalid'};
const sse=(parts,{stop='end_turn',complete=true}={})=>[
 {type:'message_start',message:{}}, {type:'content_block_start',content_block:{type:'text',text:''}},
 ...parts.map(text=>({type:'content_block_delta',delta:{type:'text_delta',text}})),
 {type:'message_delta',delta:{stop_reason:stop}}, ...(complete?[{type:'message_stop'}]:[])
].map(e=>`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join('');
function reply(text){return new Response(sse([text.slice(0,15),text.slice(15)]),{headers:{'content-type':'text/event-stream'}});}
assert.equal(decodeClaudeMessage(sse(['hello ','world']),'text/event-stream'),'hello world');
assert.equal(decodeClaudeMessage(JSON.stringify({content:[{type:'text',text:'hello'}]}),'application/json'),'hello');
assert.throws(()=>decodeClaudeMessage(sse(['partial'],{complete:false})),/before completion/);
assert.throws(()=>decodeClaudeMessage(sse(['partial'],{stop:'max_tokens'})),/output limit/);
assert.throws(()=>decodeClaudeMessage('data: {"type":"error"}\n\n'),/provider stream error/);
assert.throws(()=>decodeClaudeMessage('<html>Oops</html>'),/non-JSON/);
let calls=0;
globalThis.fetch=async(url,req)=>{calls++;assert.equal(url,'https://builders.strideschool.ai/ai-api/access/v1/messages');assert.equal(req.headers['x-api-key'],'test-key');assert.equal(req.headers['anthropic-version'],'2023-06-01');assert.equal(req.redirect,'error');const body=JSON.parse(req.body);assert.equal(body.stream,true);assert.equal(body.model,'claude-haiku-5-5');if(calls===1){assert.equal(body.messages[0].content,'Say hello');return reply('Hello!');}return reply(JSON.stringify([valid,invalid]));};
assert.deepEqual((await propose({mode:'check',key:'test-key'})).body,{connected:true,model:'claude-haiku-5-5'});
const r=await propose({data,settings:{festival:'Christmas'},key:'test-key'});
assert.equal(calls,3);assert.equal(r.status,200);assert.deepEqual(r.body.candidates,[valid]);
globalThis.fetch=async()=>new Response('not authorized',{status:401});
assert.deepEqual(await propose({mode:'check',key:'test-key'}),{status:502,body:{error:'Connection check: Stride returned HTTP 401.'}});
globalThis.fetch=async()=>reply('Unstructured response');
assert.deepEqual(await propose({data,settings:{festival:'Christmas'},key:'test-key'}),{status:502,body:{error:'Recipe generation: returned no complete recipe list.'}});
console.log('PASS: Stride guide connection check, Anthropic SSE parsing, two-stage agent protocol, provider failure diagnostics, missing-key handling and invalid recipe rejection (mocked responses).');
