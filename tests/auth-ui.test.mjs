import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApi,fileStore} from '../server/auth.mjs';
const dir=await mkdtemp(join(tmpdir(),'merryplate-auth-ui-'));
const api=createApi({transact:fileStore(join(dir,'store.json'))});
const src=await readFile('dist/auth.js','utf8');
const origin='http://127.0.0.1:4173';
// Frontend auth logic uses the real API via in-process Request objects and a small DOM double.
function browser(initialCookie=''){
 let cookie=initialCookie,loaded=null,cleared=0,notifications=[],values={},lastRequest=null;
 const elements=new Map(),buttons=[],events={};
 function get(s){
  if(elements.has(s))return elements.get(s);
  const el={hidden:false,disabled:false,value:'',dataset:{},textContent:'',innerHTML:'',open:false,
   querySelectorAll:()=>buttons,addEventListener:(type,fn)=>events[type]=fn,reset(){values={};},close(){this.open=false;}};
  elements.set(s,el);if(['#authToggle','#authSubmit','#demoOwner','#demoViewer'].includes(s))buttons.push(el);return el;
 }
 const context=vm.createContext({document:{querySelector:get},location:{protocol:'http:'},
  FormData:class {constructor(){}*[Symbol.iterator](){for(const pair of Object.entries(values))yield pair;}},
  fetch:async(path,{method,headers,body})=>{
    const request=new Request(origin+path,{method,headers:{...headers,origin,...(cookie?{Cookie:cookie}:{})},...(body?{body}:{})});
    lastRequest=api(request,{ip:'auth-ui'});
    const response=await lastRequest;
    const updated=response.headers.get('set-cookie');
    if(updated)cookie=updated.split(';')[0];
    return response;
  },
  loadWorkspace(plan){loaded=plan;},clearWorkspace(){loaded=null;cleared++;},authToast(message){notifications.push(message);}
 });
 context.window=context;vm.runInContext(src,context,{filename:'auth.js'});
 const auth=context.MerryAuth;
 async function flush(){if(lastRequest)await lastRequest;for(let i=0;i<15;i++)await Promise.resolve();}
 return {get,auth,notifications,async submit(fields){values=fields;events.submit({preventDefault(){}});await flush();},
  async start(){await auth.start();},async click(s){await get(s).onclick();await flush();},
  get cookie(){return cookie;},get loaded(){return loaded;},get cleared(){return cleared;}};
}
try{
 const owner=browser();
 await owner.start();
 assert.equal(owner.get('#authScreen').hidden,false);
 assert.equal(owner.get('#workspaceShell').hidden,true);
 await owner.click('#authToggle');
 assert.equal(owner.get('#authHeading').textContent,'Create your workspace');
 assert.equal(owner.get('#fullName').required,true);
 const pw='Owner-strong-test-password';
 await owner.submit({name:'QA owner',workspace:'QA Café',email:'owner-ui@example.test',password:pw});
 assert.equal(owner.auth.account.user.role,'owner');
 assert.equal(owner.get('#workspaceShell').hidden,false);
 assert.equal(owner.get('#authScreen').hidden,true);
 assert.equal(owner.get('#workspaceName').textContent,'QA Café');
 assert.equal(owner.get('#teamNav').hidden,false);
 assert.equal(owner.get('#topGenerate').hidden,false);
 assert.ok(owner.loaded.data.inventory.length);
 const initial=owner.loaded;
 const next={...initial,settings:{...initial.settings,days:8}};
 assert.equal(await owner.auth.save(next),true);
 assert.equal(owner.auth.account.workspace.revision,1);
 // Reload the same session into a separate frontend instance.
 const refreshed=browser(owner.cookie);
 await refreshed.start();
 assert.equal(refreshed.loaded.settings.days,8);
 await owner.auth.request('/api/team','POST',{name:'QA viewer',email:'viewer-ui@example.test',password:'Viewer-strong-test-password',role:'viewer'});
 await owner.auth.request('/api/team','POST',{name:'QA manager',email:'manager-ui@example.test',password:'Manager-strong-test-password',role:'manager'});
 const viewer=browser();await viewer.start();
 await viewer.submit({email:'viewer-ui@example.test',password:'incorrect password'});
 assert.match(viewer.get('#authError').textContent,/incorrect/);
 assert.equal(viewer.get('#workspaceShell').hidden,true);
 await viewer.submit({email:'viewer-ui@example.test',password:'Viewer-strong-test-password'});
 assert.equal(viewer.auth.account.user.role,'viewer');
 assert.equal(viewer.get('#teamNav').hidden,true);
 assert.equal(viewer.get('#reset').hidden,true);
 assert.equal(viewer.get('#topGenerate').hidden,true);
 assert.equal(viewer.loaded.settings.days,8);
 assert.equal(await viewer.auth.save(next),false);
 const manager=browser();await manager.start();
 await manager.submit({email:'manager-ui@example.test',password:'Manager-strong-test-password'});
 assert.equal(manager.auth.account.user.role,'manager');
 assert.equal(manager.get('#teamNav').hidden,true);
 assert.equal(manager.get('#topGenerate').hidden,false);
 assert.equal(await manager.auth.save({...next,settings:{...next.settings,days:12}}),true);
 assert.equal(manager.auth.account.workspace.revision,2);
 // The stale owner cannot silently overwrite a later revision.
 assert.equal(await owner.auth.save(next),false);
 assert.match(owner.notifications.at(-1),/Another teammate updated the plan/);
 const currentOwner=browser(owner.cookie);await currentOwner.start();
 const otherOwnerSession=browser(owner.cookie);await otherOwnerSession.start();
 await currentOwner.auth.changePassword(pw,'New-owner-test-password');
 await otherOwnerSession.start();
 assert.equal(otherOwnerSession.auth.account,null);
 assert.equal(otherOwnerSession.get('#authScreen').hidden,false);
 await currentOwner.click('#logout');
 assert.equal(currentOwner.auth.account,null);
 assert.equal(currentOwner.get('#workspaceShell').hidden,true);
 assert.equal(currentOwner.loaded,null);
 await currentOwner.submit({email:'owner-ui@example.test',password:'New-owner-test-password'});
 assert.equal(currentOwner.auth.account.user.role,'owner');
 assert.equal(currentOwner.loaded.settings.days,12);
 const demo=browser();await demo.start();await demo.click('#demoViewer');
 assert.equal(demo.auth.account.user.demo,true);assert.equal(demo.auth.account.user.role,'viewer');
 assert.equal(demo.get('#accountSettings').hidden,true);
 await demo.click('#logout');await demo.click('#demoOwner');
 assert.equal(demo.auth.account.user.role,'owner');assert.equal(demo.auth.account.user.demo,true);
 assert.equal(demo.get('#topGenerate').hidden,false);
 assert.notEqual(demo.auth.account.workspace.id,currentOwner.auth.account.workspace.id);
 console.log('PASS: real auth frontend + API integration covers signup, invalid login, owner/manager/viewer visibility, isolated demos, saved state, stale-write handling, password change, session revocation, reload and logout (in-process).');
}finally{await rm(dir,{recursive:true,force:true});}
