// Single-process persistent workspace API. Credentials and sessions never enter static files.
import { randomBytes, scrypt, timingSafeEqual, createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
import { propose } from './claude.mjs';
const Merry = createRequire(import.meta.url)('../dist/engine.js');
const derive = promisify(scrypt);
const COOKIE = 'merryplate_session';
const SESSION_MS = 24*60*60*1000, DEMO_MS = 2*60*60*1000;
const defaults = {festival:'Christmas',days:14,margin:65,intensity:42,switchRate:48};
const initialPlan = () => ({data:Merry.sample(),settings:{...defaults},dataset:'Sample data',selected:null});
const empty = () => ({users:[],workspaces:[],sessions:[]});
const digest = value => createHash('sha256').update(value).digest('hex');
const passwordHash = async password => {
  const salt = randomBytes(16).toString('hex');
  return {salt, hash:(await derive(password,salt,64)).toString('hex')};
};
const passwordMatches = async (password, record) => {
  const value = await derive(password,record?.salt || '00000000000000000000000000000000',64);
  return !!record && timingSafeEqual(value,Buffer.from(record.hash,'hex'));
};
const safeUser = u => ({id:u.id,name:u.name,email:u.email,role:u.role, demo:!!u.demo});
const clean = (s, max=100) => typeof s === 'string' ? s.trim().slice(0,max) : '';
const emailOf = s => clean(s,200).toLowerCase();
function fail(status,message){throw Object.assign(new Error(message),{status});}
function credentials(body){
  const name = clean(body.name,70), email = emailOf(body.email), password = body.password;
  if(!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(400,'Enter a name and a valid email address.');
  if(typeof password!=='string'||password.length<10||password.length>128)fail(400,'Use a password with 10–128 characters.');
  return {name,email,password};
}
export function fileStore(path){
  let queue = Promise.resolve();
  return fn => {
    const job=queue.then(async()=>{
      let db;try{db=JSON.parse(await readFile(path,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;db=empty();}
      const value=await fn(db);
      if(value?.write){
        await mkdir(dirname(path),{recursive:true,mode:0o700});
        const temp=path+'.'+randomBytes(8).toString('hex')+'.tmp';
        await writeFile(temp,JSON.stringify(db),{mode:0o600});
        await rename(temp,path);
      }
      return value?.value;
    });
    queue=job.catch(()=>{});
    return job;
  };
}
function prune(db){
  const now=Date.now(), expired=new Set(db.workspaces.filter(w=>w.expiresAt&&w.expiresAt<=now).map(w=>w.id));
  db.workspaces=db.workspaces.filter(w=>!expired.has(w.id));
  db.users=db.users.filter(u=>!expired.has(u.workspaceId));
  db.sessions=db.sessions.filter(s=>s.expiresAt>now&&db.users.some(u=>u.id===s.userId));
}
function tokenFrom(request){
  const entry=(request.headers.get('cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='));
  const token=entry?.slice(COOKIE.length+1)||'';
  return /^[a-f0-9]{64}$/.test(token)?token:null;
}
function setCookie(request,token,seconds){
  return COOKIE+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+seconds+(new URL(request.url).protocol==='https:'?'; Secure':'');
}
function revoke(db,request){const token=tokenFrom(request);if(token)db.sessions=db.sessions.filter(s=>s.token!==digest(token));}
function session(db,request){
  const token=tokenFrom(request), s=token&&db.sessions.find(s=>s.token===digest(token)&&s.expiresAt>Date.now());
  const u=s&&db.users.find(u=>u.id===s.userId);
  const w=u&&db.workspaces.find(w=>w.id===u.workspaceId&&(!w.expiresAt||w.expiresAt>Date.now()));
  if(!u||!w)fail(401,'Sign in to continue.');
  return {u,w};
}
function issue(db,request,u,w){
  revoke(db,request);
  const token=randomBytes(32).toString('hex'), ms=w.expiresAt?Math.min(SESSION_MS,w.expiresAt-Date.now()):SESSION_MS;
  db.sessions.push({token:digest(token),userId:u.id,expiresAt:Date.now()+ms});
  return {body:{user:safeUser(u),workspace:{name:w.name,id:w.id,revision:w.revision,plan:w.plan}},cookie:setCookie(request,token,Math.max(0,Math.floor(ms/1000)))};
}
function view(u,w){return {user:safeUser(u),workspace:{name:w.name,id:w.id,revision:w.revision,plan:w.plan}};}
function requireRole(user,allowed){if(!allowed.includes(user.role))fail(403,'Your role does not permit this action.');}
function normalizedPlan(body){
  if(!body||typeof body!=='object')fail(400,'Invalid plan.');
  try{
    const data=Merry.validate(body.data);
    const settings={};
    for(const k of ['days','margin','intensity','switchRate'])settings[k]=Number(body.settings?.[k]);
    const festival=body.settings?.festival;
    if(!['Christmas','New Year','Diwali','Eid','Winter'].includes(festival))throw Error('Invalid festival.');
    settings.festival=festival;
    if(!Number.isInteger(settings.days)||settings.days<1||settings.days>90||!Number.isFinite(settings.margin)||settings.margin<20||settings.margin>85||!Number.isFinite(settings.intensity)||settings.intensity<0||settings.intensity>150||!Number.isFinite(settings.switchRate)||settings.switchRate<0||settings.switchRate>100)throw Error('Invalid scenario settings.');
    if(Array.isArray(body.settings?.aiCandidates)){
      settings.aiCandidates=body.settings.aiCandidates.slice(0,8).filter(c=>c&&typeof c.name==='string'&&typeof c.category==='string'&&typeof c.description==='string'&&c.ingredients&&typeof c.ingredients==='object'&&!Array.isArray(c.ingredients)).map(c=>({name:clean(c.name,120),category:clean(c.category,80),description:clean(c.description,400),ingredients:c.ingredients}));
    }
    let selected=null;
    if(body.selected!==null&&body.selected!==undefined){
      if(!Array.isArray(body.selected)||body.selected.length>5||new Set(body.selected.map(s=>s?.name)).size!==body.selected.length||body.selected.some(s=>typeof s?.name!=='string'||typeof s.price!=='number'||!Number.isFinite(s.price)||s.price<=0||s.price>100000))throw Error('Invalid selected recipes.');
      selected=body.selected.map(({name,price})=>({name,price}));
    }
    // Verify submitted recipe selection against the authoritative data and settings.
    const result=Merry.plan(data,settings,selected);
    return {data,settings,dataset:clean(body.dataset,80)||'Custom sample',selected:result.selected.map(({name,price})=>({name,price}))};
  }catch(e){fail(400,e.message||'Invalid plan.');}
}
async function input(request,max=5000000){
  if(!(request.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))fail(415,'JSON required.');
  const length=Number(request.headers.get('content-length')||0);
  if(length>max)fail(413,'Request too large.');
  const reader=request.body?.getReader();
  if(!reader)fail(400,'Request body is required.');
  let bytes=0;const parts=[];
  for(;;){const {value,done}=await reader.read();if(done)break;if((bytes+=value.byteLength)>max){await reader.cancel();fail(413,'Request too large.');}parts.push(value);}
  try{return JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{fail(400,'Invalid JSON.');}
}
export function createApi({transact, ai=propose, now=()=>Date.now()}){
  const attempts=new Map();
  function rate(key,limit){
    const t=now();
    for(const [k,v] of attempts)if(v.until<=t)attempts.delete(k);
    const a=attempts.get(key)||{count:0,until:t+10*60*1000};
    if(a.count>=limit)fail(429,'Too many attempts. Try again in 10 minutes.');
    a.count++;attempts.set(key,a);
  }
  return async function api(request,{ip='local'}={}){
    const url=new URL(request.url),p=url.pathname,m=request.method;
    const json=(body,status=200,cookie)=>Response.json(body,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...(cookie?{'Set-Cookie':cookie}:{})}});
    try{
      // No CORS. Every state change must originate on this exact application origin.
      if(m!=='GET'&&m!=='HEAD'&&request.headers.get('origin')!==url.origin)fail(403,'Cross-origin request rejected.');
      if(p==='/api/session'&&m==='GET')return json(await transact(db=>{const {u,w}=session(db,request);return {value:view(u,w)};}));
      if(p==='/api/auth/signup'&&m==='POST'){
        rate('signup:'+ip,12);const body=await input(request,16000),c=credentials(body),name=clean(body.workspace,70);
        if(!name)fail(400,'Enter your café name.');
        const secret=await passwordHash(c.password);
        const r=await transact(db=>{
          prune(db);if(db.users.some(u=>u.email===c.email))fail(409,'This email is already registered.');
          const w={id:randomUUID(),name,revision:0,plan:initialPlan()},u={id:randomUUID(),name:c.name,email:c.email,role:'owner',workspaceId:w.id,secret};
          db.users.push(u);db.workspaces.push(w);return {write:true,value:issue(db,request,u,w)};
        });return json(r.body,201,r.cookie);
      }
      if(p==='/api/auth/login'&&m==='POST'){
        rate('login:'+ip,30);const body=await input(request,16000),email=emailOf(body.email);
        if(typeof body.password!=='string'||body.password.length>128)fail(401,'Email or password is incorrect.');
        rate('account:'+email,8);
        const r=await transact(async db=>{
          prune(db);const u=db.users.find(u=>u.email===email&&!u.demo);
          if(!await passwordMatches(body.password,u?.secret))fail(401,'Email or password is incorrect.');
          const w=db.workspaces.find(w=>w.id===u.workspaceId);
          if(!w)fail(401,'Email or password is incorrect.');
          attempts.delete('account:'+email);
          return {write:true,value:issue(db,request,u,w)};
        });return json(r.body,200,r.cookie);
      }
      if(p==='/api/auth/demo'&&m==='POST'){
        rate('demo:'+ip,30);const body=await input(request,16000),role=body.role==='viewer'?'viewer':'owner';
        const r=await transact(db=>{
          prune(db);const w={id:randomUUID(),name:'Hearth Café',revision:0,plan:initialPlan(),expiresAt:Date.now()+DEMO_MS};
          const u={id:randomUUID(),name:role==='viewer'?'Demo analyst':'Demo owner',email:'',role,workspaceId:w.id,demo:true};
          db.users.push(u);db.workspaces.push(w);return {write:true,value:issue(db,request,u,w)};
        });return json(r.body,201,r.cookie);
      }
      if(p==='/api/auth/logout'&&m==='POST'){
        await transact(db=>{revoke(db,request);prune(db);return {write:true};});
        return json({ok:true},200,setCookie(request,'',0));
      }
      if(p==='/api/auth/password'&&m==='POST'){
        const body=await input(request,16000);
        const r=await transact(async db=>{
          const {u,w}=session(db,request);
          if(u.demo)fail(403,'Temporary demos do not have passwords.');
          rate('password:'+u.id,8);
          if(typeof body.current!=='string'||body.current.length>128||!await passwordMatches(body.current,u.secret))fail(400,'Current password is incorrect.');
          if(typeof body.next!=='string'||body.next.length<10||body.next.length>128)fail(400,'Use a new password with 10–128 characters.');
          u.secret=await passwordHash(body.next);
          db.sessions=db.sessions.filter(s=>s.userId!==u.id);
          return {write:true,value:issue(db,request,u,w)};
        });return json(r.body,200,r.cookie);
      }
      if(p==='/api/workspace'&&m==='PUT'){
        const body=await input(request);
        const updated=await transact(db=>{
          const {u,w}=session(db,request);requireRole(u,['owner','manager']);
          if(!Number.isInteger(body.revision)||body.revision!==w.revision)fail(409,'Another teammate updated the plan. Reload to continue.');
          w.plan=normalizedPlan(body.plan);w.revision++;
          return {write:true,value:view(u,w)};
        });return json(updated);
      }
      if(p==='/api/team'&&m==='GET'){
        return json(await transact(db=>{const {u,w}=session(db,request);requireRole(u,['owner']);return {value:{members:db.users.filter(x=>x.workspaceId===w.id).map(safeUser)}};}));
      }
      if(p==='/api/team'&&m==='POST'){
        const body=await input(request,16000);
        const member=await transact(async db=>{
          const {u,w}=session(db,request);requireRole(u,['owner']);
          if(u.demo)fail(403,'Create a permanent account to invite teammates.');
          const c=credentials(body);if(!['manager','viewer'].includes(body.role))fail(400,'Choose manager or viewer.');
          if(db.users.some(x=>x.email===c.email))fail(409,'This email is already registered.');
          if(db.users.filter(x=>x.workspaceId===w.id).length>=30)fail(400,'Workspace member limit reached.');
          const x={id:randomUUID(),name:c.name,email:c.email,role:body.role,workspaceId:w.id,secret:await passwordHash(c.password)};
          db.users.push(x);return {write:true,value:safeUser(x)};
        });return json({member},201);
      }
      if(p.startsWith('/api/team/')&&m==='PATCH'){
        const body=await input(request,16000);
        const member=await transact(db=>{
          const {u,w}=session(db,request);requireRole(u,['owner']);
          const x=db.users.find(x=>x.id===p.slice('/api/team/'.length)&&x.workspaceId===w.id&&x.role!=='owner');
          if(!x)fail(404,'Team member not found.');
          if(!['manager','viewer'].includes(body.role))fail(400,'Choose manager or viewer.');
          x.role=body.role;return {write:true,value:safeUser(x)};
        });return json({member});
      }
      if(p.startsWith('/api/team/')&&m==='DELETE'){
        await transact(db=>{
          const {u,w}=session(db,request);requireRole(u,['owner']);
          const x=db.users.find(x=>x.id===p.slice('/api/team/'.length)&&x.workspaceId===w.id&&x.role!=='owner');
          if(!x)fail(404,'Team member not found.');
          db.users=db.users.filter(a=>a.id!==x.id);db.sessions=db.sessions.filter(a=>a.userId!==x.id);return {write:true};
        });return json({ok:true});
      }
      if(p==='/api/claude'&&m==='POST'){
        const actor=await transact(db=>{const {u}=session(db,request);requireRole(u,['owner','manager']);return {value:u};});
        rate('claude:'+actor.id,12);
        const body=await input(request,150000);
        // Each visitor supplies their own authorized credential; no shared paid key.
        const r=await ai(body);
        return json(r.body,r.status);
      }
      return json({error:'Endpoint not found.'},404);
    }catch(e){return json({error:e.status?e.message:'Something went wrong on the server.'},e.status||500);}
  };
}
