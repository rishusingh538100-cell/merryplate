import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
const Merry=createRequire(import.meta.url)('../dist/engine.js');
const source=await readFile('dist/app.js','utf8');
// A minimal DOM double exercises the real frontend's event and rendering logic.
// This is a component test, not a substitute for a real browser or layout test.
function harness(role){
 const entries=new Map(),events={},saved=[],exports=[],imports=[],requests=[];
 let nextFile=null,printed=false;const fetches=[];
 const el=selector=>{
  if(entries.has(selector))return entries.get(selector);
  const classes=new Set(),attributes=new Map();
  const element={innerHTML:'',textContent:'',value:'',className:'',dataset:{},hidden:false,open:false,disabled:false,
   classList:{contains:name=>classes.has(name),remove:name=>classes.delete(name),toggle(name,force=!classes.has(name)){if(force)classes.add(name);else classes.delete(name);return force;}},
   setAttribute:(name,value)=>attributes.set(name,value),getAttribute:name=>attributes.get(name),matches(){return false;},replaceChildren(){this.innerHTML='';},showModal(){this.open=true;},close(){this.open=false;},remove(){}};
  entries.set(selector,element);return element;
 };
 const document={querySelector:el,querySelectorAll:()=>[],addEventListener:(type,fn)=>events[type]=fn,
  createElement:tag=>({tag,dataset:{},click(){if(tag==='input'){assert.ok(nextFile,'Unexpected file chooser');this.files=[nextFile];nextFile=null;imports.push(this.onchange());}else if(tag==='a'){exports.push({name:this.download,blob:this.href});}},remove(){}}),
  body:{append(element){entries.set('.print-menu',element);}}};
 const account={user:{id:'owner',name:'Test Café Owner',role,demo:false},workspace:{id:'cafe',name:'QA Café'}};
 const fixture={members:[{id:'owner',name:'Test Café Owner',email:'owner@example.test',role:'owner'},{id:'member',name:'Test viewer',email:'viewer@example.test',role:'viewer'}]};
 const Auth={account,generation:1,canEdit:()=>role!=='viewer',hasRole:(...roles)=>roles.includes(role),
   start:()=>ctx.loadWorkspace({data:Merry.sample(),dataset:'Sample data',settings:{festival:'Christmas',days:14,margin:65,intensity:42,switchRate:48}}),
   save:async p=>{saved.push(JSON.parse(JSON.stringify(p)));return true;},
   request:async (path,method='GET',body)=>{requests.push({path,method,body});return path==='/api/team'?fixture:{ok:true};},
   changePassword:async()=>{}};
 const ctx=vm.createContext({document,Intl,JSON,console,Merry,MerryAuth:Auth,Blob,fetch:async(path,req)=>{fetches.push({path,method:req.method,body:JSON.parse(req.body)});return {ok:true,json:async()=>({connected:true,model:'claude-haiku-5-5'})};},
  setTimeout:(fn)=>{queueMicrotask(fn);return 1;},clearTimeout:()=>{},
  URL:{createObjectURL:blob=>blob,revokeObjectURL:()=>{}},location:{hash:''},
  history:{replaceState(_,_title,hash){ctx.location.hash=hash;}},scrollTo:()=>{},addEventListener:()=>{},
  print:()=>{printed=true;}});
 ctx.window=ctx;vm.runInContext(source,ctx,{filename:'app.js'});
 const click=(dataset)=>events.click({target:{closest:()=>({dataset})}});
 const change=(key,value,attrs)=>events.change({target:{value,dataset:attrs,matches:s=>s===key}});
 const content=()=>el('#content').innerHTML;
 const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();await Promise.all(imports.splice(0));};
 return {el,ctx,saved,exports,requests,fetches,click,change,content,flush,events,importFile(file){nextFile=file;},get printed(){return printed;}};
}
const owner=harness('owner');
assert.match(owner.content(),/Welcome, Test/);assert.match(owner.content(),/Recommended specials/);assert.match(owner.content(),/Gingerbread Cappuccino/);assert.match(owner.content(),/23,788/);
assert.match(owner.content(),/<details class="trace-panel"><summary>Planning trace<\/summary>/);
assert.match(owner.content(),/campaign-hero/);
owner.el('#mobileNav').onclick();assert.equal(owner.el('.sidebar').classList.contains('open'),true);assert.equal(owner.el('#mobileNav').getAttribute('aria-expanded'),'true');
owner.el('#sidebarBackdrop').onclick();assert.equal(owner.el('.sidebar').classList.contains('open'),false);assert.equal(owner.el('#mobileNav').getAttribute('aria-expanded'),'false');
owner.el('#mobileNav').onclick();owner.events.keydown({key:'Escape'});assert.equal(owner.el('.sidebar').classList.contains('open'),false);
owner.el('#mobileNav').onclick();
owner.click({page:'data'});assert.equal(owner.el('.sidebar').classList.contains('open'),false);assert.match(owner.content(),/Data editor/);assert.match(owner.content(),/Apply & regenerate/);
const fixture=await readFile('examples/second-cafe.json','utf8');
owner.importFile({name:'second-cafe.json',size:fixture.length,text:async()=>fixture});
owner.click({action:'importJson'});await owner.flush();
owner.click({action:'apply'});
assert.match(owner.content(),/Festive menu/);assert.equal(owner.saved.length,1);assert.equal(owner.saved[0].data.inventory.length,JSON.parse(fixture).inventory.length);
const name=owner.saved[0].selected[0].name, old=owner.saved[0].selected[0].price;
owner.change('[data-price]',String(old+15),{price:name});
assert.equal(owner.saved.at(-1).selected.find(c=>c.name===name).price,old+15);
assert.match(owner.el('#toast').textContent,/Price updated/);
owner.click({action:'detail',name});assert.match(owner.el('#dialogContent').innerHTML,/Recipe per serving/);
owner.click({action:'close'});assert.equal(owner.el('#dialog').open,false);
owner.click({action:'swap',name});assert.match(owner.el('#dialogContent').innerHTML,/Alternative/);
const selected=owner.saved.at(-1), r=Merry.plan(selected.data,selected.settings,selected.selected), alternative=r.alternatives.find(c=>Merry.plan(selected.data,selected.settings,[...selected.selected.filter(x=>x.name!==name),c]).items.every(i=>i.units>0));
assert.ok(alternative);owner.click({action:'swapApply',old:name,name:alternative.name});
assert.ok(owner.saved.at(-1).selected.some(c=>c.name===alternative.name));assert.equal(owner.saved.at(-1).selected.length,5);
owner.click({page:'impact'});assert.match(owner.content(),/Before vs. after/);assert.match(owner.content(),/Likely substitutes/);
owner.click({action:'exportImpact'});assert.equal(owner.exports.at(-1).name,'merryplate-sales-impact.csv');assert.match(await owner.exports.at(-1).blob.text(),/baseline/);
owner.el('#export').onclick();assert.equal(owner.exports.at(-1).name,'merryplate-festive-plan.csv');assert.match(await owner.exports.at(-1).blob.text(),/selling_price/);
owner.click({page:'stock'});assert.match(owner.content(),/Ingredient consumption/);
owner.click({page:'menu'});owner.click({action:'print'});assert.equal(owner.printed,true);assert.match(owner.el('.print-menu').innerHTML,/QA Café/);
owner.click({action:'settings'});assert.match(owner.el('#dialogContent').innerHTML,/Scenario settings/);
owner.el('#festival').value='Diwali';owner.el('#days').value='10';owner.el('#margin').value='65';owner.el('#intensity').value='42';owner.el('#switchRate').value='48';owner.el('#useClaude').checked=false;
owner.click({action:'run'});await owner.flush();await owner.flush();
assert.equal(owner.saved.at(-1).settings.festival,'Diwali');assert.equal(owner.saved.at(-1).settings.days,10);
assert.equal(owner.saved.at(-1).selected.length,5);assert.match(owner.content(),/Diwali specials/);
owner.click({page:'team'});await owner.flush();assert.match(owner.content(),/Workspace members/);assert.match(owner.content(),/Test viewer/);assert.match(owner.content(),/Add teammate/);
owner.click({action:'teamAdd'});assert.match(owner.el('#dialogContent').innerHTML,/Initial password/);
owner.click({action:'close'});
owner.click({page:'method'});owner.click({action:'claude'});assert.match(owner.el('#dialogContent').innerHTML,/Test connection/);
owner.el('#claudeInput').value='test-key';owner.click({action:'claudeCheck'});await owner.flush();
assert.deepEqual(owner.fetches.at(-1),{path:'/api/claude',method:'POST',body:{mode:'check',key:'test-key'}});assert.match(owner.el('#claudeCheckStatus').textContent,/Connected to Claude Haiku/);
owner.click({action:'claudeSave'});assert.equal(owner.el('#claudeInput').value,'');assert.ok(!JSON.stringify(owner.saved).includes('test-key'));
const viewer=harness('viewer');
assert.doesNotMatch(viewer.content(),/data-action="generate"/);
viewer.click({page:'menu'});assert.doesNotMatch(viewer.content(),/data-action="swap"/);assert.doesNotMatch(viewer.content(),/data-action="settings"/);
viewer.click({action:'generate'});assert.match(viewer.el('#toast').textContent,/read-only/);
viewer.change('[data-price]','999',{price:'Gingerbread Cappuccino'});assert.equal(viewer.saved.length,0);
viewer.click({page:'team'});assert.match(viewer.content(),/Welcome, Test/);assert.doesNotMatch(viewer.content(),/Workspace members/);
viewer.click({page:'data'});assert.doesNotMatch(viewer.content(),/data-action="apply"/);
console.log('PASS: frontend component navigation, import/apply, price, detail, swap, scenario, stock, export, print, team view and viewer action restrictions (DOM double).');
