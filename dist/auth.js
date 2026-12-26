'use strict';
(function(){
  const $=s=>document.querySelector(s);
  const screen=$('#authScreen'), shell=$('#workspaceShell'), form=$('#authForm');
  let account=null, signup=false, revision=0, pending=Promise.resolve(), generation=0;
  const roleName=r=>({owner:'Owner',manager:'Manager',viewer:'Viewer'}[r]||'Guest');
  async function request(path,method='GET',body){
    const r=await fetch(path,{method,credentials:'same-origin',headers:body===undefined?{}:{'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
    let result;try{result=await r.json();}catch{throw Error('Start the MerryPlate server with npm start.');}
    if(!r.ok)throw Object.assign(Error(result.error||'Request failed.'),{status:r.status});
    return result;
  }
  const hasRole=(...roles)=>!!account&&roles.includes(account.user.role);
  const canEdit=()=>hasRole('owner','manager');
  function error(message){
    const el=$('#authError');el.hidden=!message;el.textContent=message||'';
  }
  function mode(next){
    signup=next;
    $('#authHeading').textContent=signup?'Create your workspace':'Sign in';
    $('#authSubtitle').textContent=signup?'Start with fictional café data and invite your team.':'Access your café’s private menu plans.';
    $('#signupFields').hidden=!signup;
    $('#fullName').required=signup;$('#cafeName').required=signup;
    $('#password').autocomplete=signup?'new-password':'current-password';
    $('#password').minLength=signup?10:0;
    $('#password').placeholder=signup?'At least 10 characters':'Your password';
    $('#authSubmit').innerHTML=(signup?'Create workspace':'Sign in')+' <span>→</span>';
    $('#authSwitchLabel').textContent=signup?'Already have an account?':'New to MerryPlate?';
    $('#authToggle').textContent=signup?'Sign in':'Create an account';
    error('');
  }
  function setBusy(busy){[...screen.querySelectorAll('button')].forEach(b=>b.disabled=busy);}
  function showLogin(message=''){
    generation++;account=null;revision=0;
    shell.hidden=true;screen.hidden=false;form.reset();mode(false);error(message);
    $('#dialog').open&&$('#dialog').close();
    if(window.clearWorkspace)window.clearWorkspace();
  }
  function enter(value){
    generation++;account=value;revision=value.workspace.revision;
    $('#workspaceName').textContent=value.workspace.name;
    $('#workspaceAvatar').textContent=value.workspace.name.trim().slice(0,1).toUpperCase()||'M';
    $('#workspaceSub').textContent=value.user.demo?'Temporary demo':'Private workspace';
    $('#accountAvatar').textContent=value.user.name.trim().slice(0,1).toUpperCase()||'M';
    $('#accountName').textContent=value.user.name;
    $('#accountRole').textContent=roleName(value.user.role)+(value.user.demo?' · Demo':'');
    $('#rolePill').textContent=roleName(value.user.role);
    $('#rolePill').dataset.role=value.user.role;
    $('#teamNav').hidden=!hasRole('owner');$('#accountSettings').hidden=value.user.demo;
    $('#reset').hidden=!canEdit();$('#topGenerate').hidden=!canEdit();
    screen.hidden=true;shell.hidden=false;
    form.reset();
    window.loadWorkspace(value.workspace.plan);
  }
  async function signIn(task){
    error('');setBusy(true);
    try{enter(await task());}catch(e){error(e.message);}
    finally{setBusy(false);}
  }
  form.addEventListener('submit',e=>{
    e.preventDefault();
    const body=Object.fromEntries(new FormData(form));
    signIn(()=>request(signup?'/api/auth/signup':'/api/auth/login','POST',body));
  });
  $('#authToggle').onclick=()=>mode(!signup);
  $('#demoOwner').onclick=()=>signIn(()=>request('/api/auth/demo','POST',{role:'owner'}));
  $('#demoViewer').onclick=()=>signIn(()=>request('/api/auth/demo','POST',{role:'viewer'}));
  $('#logout').onclick=async()=>{
    $('#logout').disabled=true;
    try{await pending;await request('/api/auth/logout','POST',{});showLogin();}
    catch(e){window.authToast(e.message);}
    finally{$('#logout').disabled=false;}
  };
  function save(plan){
    if(!canEdit())return Promise.resolve(false);
    const current=generation, snapshot=JSON.parse(JSON.stringify(plan));
    pending=pending.then(async()=>{
      if(current!==generation||!canEdit())return false;
      try{
        const value=await request('/api/workspace','PUT',{revision,plan:snapshot});
        revision=value.workspace.revision;account=value;return true;
      }catch(e){
        if(e.status===401)showLogin('Your session expired. Sign in again.');
        else window.authToast('Plan not saved: '+e.message);
        return false;
      }
    });
    return pending;
  }
  // Exposed to the planner; authorization also runs independently on every server API.
  async function changePassword(current,next){await pending;const value=await request('/api/auth/password','POST',{current,next});account=value;revision=value.workspace.revision;}
  window.MerryAuth={request,save,changePassword,canEdit,hasRole,roleName,get account(){return account;},get generation(){return generation;},start:async()=>{
    if(location.protocol==='file:'){
      $('#localNotice').hidden=false;setBusy(true);return;
    }
    try{enter(await request('/api/session'));}
    catch(e){showLogin(e.status===401?'':e.message);}
  }};
})();
