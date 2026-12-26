/* MerryPlate: deterministic constrained menu planning and demand estimation.
   All amounts use the inventory unit; stock is the amount allocated to specials. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.Merry=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), round=(n,d=2)=>Math.round(n*10**d)/10**d;
const sum=a=>a.reduce((s,n)=>s+n,0), key=s=>String(s).trim().toLowerCase(), money=n=>Math.round(n);
// Fictional workshop dataset: 15 ingredients + 5 recipes + 10 sales = 30 rows.
const inventory=[
  {
    "name": "Espresso",
    "unit": "ml",
    "cost": 0.8,
    "stock": 18000,
    "role": "coffee"
  },
  {
    "name": "Milk",
    "unit": "ml",
    "cost": 0.065,
    "stock": 34000,
    "role": "milk"
  },
  {
    "name": "Chocolate",
    "unit": "g",
    "cost": 0.65,
    "stock": 4800,
    "role": "chocolate"
  },
  {
    "name": "Cream",
    "unit": "ml",
    "cost": 0.28,
    "stock": 7000,
    "role": "cream"
  },
  {
    "name": "Ginger",
    "unit": "g",
    "cost": 0.7,
    "stock": 1100,
    "role": "spice"
  },
  {
    "name": "Pistachio",
    "unit": "g",
    "cost": 1.25,
    "stock": 2500,
    "role": "nut"
  },
  {
    "name": "Mint",
    "unit": "g",
    "cost": 0.5,
    "stock": 900,
    "role": "mint"
  },
  {
    "name": "Flour",
    "unit": "g",
    "cost": 0.06,
    "stock": 18000,
    "role": "flour"
  },
  {
    "name": "Butter",
    "unit": "g",
    "cost": 0.55,
    "stock": 7000,
    "role": "butter"
  },
  {
    "name": "Sugar",
    "unit": "g",
    "cost": 0.055,
    "stock": 9000,
    "role": "sweetener"
  },
  {
    "name": "Egg",
    "unit": "g",
    "cost": 0.21,
    "stock": 8000,
    "role": "egg"
  },
  {
    "name": "Black tea",
    "unit": "g",
    "cost": 0.6,
    "stock": 1200,
    "role": "tea"
  },
  {
    "name": "Water",
    "unit": "ml",
    "cost": 0.005,
    "stock": 28000,
    "role": "water"
  },
  {
    "name": "Gingerbread cookie",
    "unit": "g",
    "cost": 0.55,
    "stock": 1800,
    "role": "cookie"
  },
  {
    "name": "Vanilla",
    "unit": "ml",
    "cost": 1.5,
    "stock": 500,
    "role": "aroma"
  }
];
const recipes=[
  {
    "name": "Cappuccino",
    "category": "Coffee",
    "price": 155,
    "ingredients": {
      "Espresso": 40,
      "Milk": 140,
      "Sugar": 8
    }
  },
  {
    "name": "Mocha",
    "category": "Coffee",
    "price": 185,
    "ingredients": {
      "Espresso": 40,
      "Milk": 130,
      "Chocolate": 20,
      "Sugar": 8
    }
  },
  {
    "name": "Brownie",
    "category": "Bakery",
    "price": 150,
    "ingredients": {
      "Flour": 45,
      "Chocolate": 30,
      "Butter": 20,
      "Egg": 30,
      "Sugar": 20
    }
  },
  {
    "name": "Masala chai",
    "category": "Other drinks",
    "price": 100,
    "ingredients": {
      "Black tea": 6,
      "Milk": 100,
      "Water": 70,
      "Ginger": 3,
      "Sugar": 10
    }
  },
  {
    "name": "Cold coffee",
    "category": "Coffee",
    "price": 170,
    "ingredients": {
      "Espresso": 35,
      "Milk": 150,
      "Sugar": 12,
      "Cream": 10
    }
  }
];
const sales=[
  {
    "name": "Cappuccino",
    "period": "2026-10",
    "units": 360
  },
  {
    "name": "Cappuccino",
    "period": "2026-11",
    "units": 400
  },
  {
    "name": "Mocha",
    "period": "2026-10",
    "units": 205
  },
  {
    "name": "Mocha",
    "period": "2026-11",
    "units": 240
  },
  {
    "name": "Brownie",
    "period": "2026-10",
    "units": 205
  },
  {
    "name": "Brownie",
    "period": "2026-11",
    "units": 232
  },
  {
    "name": "Masala chai",
    "period": "2026-10",
    "units": 270
  },
  {
    "name": "Masala chai",
    "period": "2026-11",
    "units": 310
  },
  {
    "name": "Cold coffee",
    "period": "2026-10",
    "units": 190
  },
  {
    "name": "Cold coffee",
    "period": "2026-11",
    "units": 175
  }
];
const sample=()=>JSON.parse(JSON.stringify({inventory,recipes,sales}));
function validate(data){
 if(!data||!Array.isArray(data.inventory)||!Array.isArray(data.recipes)||!Array.isArray(data.sales))throw Error('Provide inventory, recipes and sales.');
 if(!data.inventory.length||!data.recipes.length||!data.sales.length)throw Error('All three datasets need at least one row.');
 if(data.inventory.length>150||data.recipes.length>100||data.sales.length>5000)throw Error('Maximum: 150 ingredients, 100 recipes, 5,000 sales rows.');
 const inv=new Map(),rs=new Map();
 for(const x of data.inventory){
  if(!x.name?.trim()||!x.unit?.trim()||!x.role?.trim()||x.cost===null||x.cost===''||x.stock===null||x.stock===''||!Number.isFinite(+x.cost)||+x.cost<0||!Number.isFinite(+x.stock)||+x.stock<0)throw Error('Invalid inventory row. Name, unit, role, cost and stock are required.');
  if(inv.has(key(x.name)))throw Error('Duplicate ingredient: '+x.name);
  inv.set(key(x.name),{...x,cost:+x.cost,stock:+x.stock});
 }
 const normalized=data.recipes.map(r=>{
  if(!r.name?.trim()||!r.category?.trim()||!Number.isFinite(+r.price)||+r.price<=0||!r.ingredients||Array.isArray(r.ingredients)||!Object.keys(r.ingredients).length)throw Error('Invalid recipe: '+(r.name||'unnamed'));
  if(rs.has(key(r.name)))throw Error('Duplicate recipe: '+r.name);
  const ingredients={};
  for(const [n,q] of Object.entries(r.ingredients)){
   if(!inv.has(key(n))||!Number.isFinite(+q)||+q<=0)throw Error('Unknown ingredient or invalid quantity in '+r.name+': '+n);
   ingredients[inv.get(key(n)).name]=+q;
  }
  const item={...r,price:+r.price,ingredients};rs.set(key(r.name),item);return item;
 });
 const seen=new Set(),ns=data.sales.map(s=>{
  if(!rs.has(key(s.name))||!/^\d{4}-(0[1-9]|1[0-2])$/.test(s.period)||s.units===null||s.units===''||!Number.isInteger(+s.units)||+s.units<0)throw Error('Invalid sales row for '+s.name+' (period must be YYYY-MM).');
  const id=key(s.name)+'|'+s.period;if(seen.has(id))throw Error('Duplicate monthly sales row: '+s.name+' '+s.period);seen.add(id);
  return {...s,name:rs.get(key(s.name)).name,units:+s.units};
 });
 if(normalized.some(r=>!ns.some(s=>s.name===r.name)))throw Error('Each recipe must have at least one sales record.');
 return {inventory:[...inv.values()],recipes:normalized,sales:ns};
}
function csvParse(str){
 const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<str.length;i++){const c=str[i];if(c==='"'){if(quoted&&str[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(c===','&&!quoted){row.push(field);field='';}else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&str[i+1]==='\n')i++;row.push(field);if(row.some(x=>x.trim()))rows.push(row);row=[];field='';}else field+=c;}
 if(quoted)throw Error('Unclosed CSV quote');row.push(field);if(row.some(x=>x.trim()))rows.push(row);
 if(rows.length<2)throw Error('CSV requires headers and at least one data row.');
 const headers=rows.shift().map(x=>x.trim().replace(/^\uFEFF/,'').toLowerCase());
 return rows.map((r,i)=>{if(r.length!==headers.length)throw Error('CSV row '+(i+2)+' has the wrong column count.');return Object.fromEntries(headers.map((h,j)=>[h,r[j].trim()]));});
}
function importCsv(type,str){const rows=csvParse(str);return rows.map(r=>{
 if(type==='inventory')return {name:r.name,unit:r.unit,role:r.role,cost:r.cost===''?NaN:+r.cost,stock:r.stock===''?NaN:+r.stock};
 if(type==='recipes'){let map={};for(const p of String(r.ingredients||'').split('|')){const idx=p.lastIndexOf(':');if(idx<1)throw Error('Use Ingredient:quantity|Ingredient:quantity in recipes.');const name=p.slice(0,idx).trim();map[name]=+p.slice(idx+1);}return {name:r.name,category:r.category,price:+r.price,ingredients:map};}
 return {name:r.name,period:r.period,units:r.units===''?NaN:+r.units};
});}
const quote=x=>'"'+String(x).replace(/"/g,'""')+'"';
function toCsv(type,rows){const h=type==='inventory'?['name','unit','cost','stock','role']:type==='recipes'?['name','category','price','ingredients']:type==='sales'?['name','period','units']:Object.keys(rows[0]||{});return [h.join(','),...rows.map(r=>h.map(k=>quote(k==='ingredients'&&typeof r[k]==='object'?Object.entries(r[k]).map(([a,b])=>a+':'+b).join('|'):r[k]??'')).join(','))].join('\r\n');}
function baseline(data,days){const inv=Object.fromEntries(data.inventory.map(x=>[x.name,x]));const cost=ings=>sum(Object.entries(ings).map(([n,q])=>inv[n].cost*q));return data.recipes.map(r=>{
 const history=data.sales.filter(s=>s.name===r.name).sort((a,b)=>a.period.localeCompare(b.period)).slice(-6).map(s=>s.units);
 const n=history.length, mean=sum(history)/n;
 let slope=0;if(n>1){const center=(n-1)/2;const denom=sum(history.map((_,i)=>(i-center)**2));slope=sum(history.map((v,i)=>(i-center)*(v-mean)))/denom;}
 const forecast=Math.max(0,clamp(history[n-1]+slope*.5,mean*.4,mean*1.6)*days/30);
 return {...r,cost:round(cost(r.ingredients)),baseline:Math.round(forecast),history};
 });}
const festive={Christmas:['Festive','Winter','Snowfall','Noel','Yuletide'], 'New Year':['Midnight','Golden','Celebration','Sparkling','New Year'], Diwali:['Golden','Festive','Celebration','Diya','Festival'], Eid:['Moonlight','Eid Special','Celebration','Golden','Festive'], Winter:['Winter','Fireside','Snowfall','Cozy','Golden']};
function similarity(a,b){let A=Object.keys(a.ingredients),B=Object.keys(b.ingredients);const inter=A.filter(n=>B.includes(n)).length,uni=new Set([...A,...B]).size;const cat=key(a.category)===key(b.category)?1:0;return .54*cat+.32*inter/Math.max(1,uni)+.14*Math.exp(-Math.abs(Math.log(Math.max(1,a.price)/Math.max(1,b.price))));}
function generate(data,base,opts){
 const inv=Object.fromEntries(data.inventory.map(x=>[x.name,x])), flavors=data.inventory.filter(x=>x.stock>0&&['spice','fruit','nut','mint','chocolate','cream','cookie','aroma'].includes(key(x.role)));
 const labels=festive[opts.festival]||festive.Christmas;
 const candidates=[],seen=new Set();
 const cost=ing=>round(sum(Object.entries(ing).map(([n,q])=>inv[n].cost*q)));
 function accept(name,category,ingredients,origin,description,source='Planner',image='',appeal=1,hero=''){
  if(!name||seen.has(key(name))||base.some(r=>key(r.name)===key(name))||!Object.keys(ingredients).length)return;
  if(Object.entries(ingredients).some(([n,q])=>!inv[n]||!Number.isFinite(q)||q<=0||q>inv[n].stock))return;
  const c=cost(ingredients);if(c<=0)return;
  const peers=base.filter(r=>key(r.category)===key(category)),p=peers.length?peers:base;
  const avg=p.reduce((s,r)=>s+r.price,0)/p.length;
  const floor=Math.ceil((c/(1-opts.margin/100))/5)*5;
  const price=round(Math.max(5,floor,Math.round(avg*1.12/5)*5));
  if(price>avg*1.8)return;
  seen.add(key(name));candidates.push({name,category,ingredients,origin,description,source,image,cost:c,price,reference:avg,appeal,hero});
 }
 // Explicit culinary compatibility and quantity ranges. Combine flavor pairs and single additions
 // with each actual recipe, allowing completely new cafés and inventory.
 const compatible=(r,f)=>{const roles=Object.keys(r.ingredients).map(n=>key(inv[n].role)),fr=key(f.role);const baked=roles.includes('flour')||/bak|dessert|cake|pastry/i.test(r.category),coffee=roles.includes('coffee');if(baked)return fr!=='mint'||roles.includes('chocolate'); if(coffee)return fr!=='fruit'||/orange/i.test(f.name); if(fr==='nut'||fr==='cookie')return roles.includes('milk')||roles.includes('cream');return true;};
 const amount=(r,f)=>{const baked=/bak|dessert|cake|pastry/i.test(r.category)||Object.keys(r.ingredients).some(n=>key(inv[n].role)==='flour');const q={spice:2,fruit:baked?20:32,nut:9,mint:3,chocolate:15,cream:22,cookie:12,aroma:2}[key(f.role)]||4;return f.unit.toLowerCase()==='kg'||f.unit.toLowerCase()==='l'?q/1000:/^(pc|piece|pcs|unit)$/i.test(f.unit)?1:q;};
 function imageFor(name){const n=key(name);if(n.includes('ginger')&&/cappuccino|latte|coffee/.test(n))return '0';if(n.includes('cranberry')&&n.includes('roll'))return '1';if(n.includes('mint')&&/mocha|chocolate/.test(n))return '2';if(n.includes('orange')&&n.includes('cake'))return '3';if(n.includes('cranberry')&&/tea|punch/.test(n))return '4';if(n.includes('chai'))return '5';if(n.includes('pistachio')&&n.includes('brownie'))return '6';if(n.includes('coffee')||n.includes('mocha'))return '7';if(n.includes('cake'))return '8';return '';}
 for(const r of base){
  const available=flavors.filter(f=>!Object.hasOwn(r.ingredients,f.name)&&compatible(r,f));
  for(let i=0;i<available.length;i++)for(const j of [-1,...Array.from({length:Math.min(4,available.length-i-1)},(_,k)=>i+k+1)]){
   if(j===i||j< -1)continue;
   const a=available[i],b=j>=0?available[j]:null;if(b&&key(a.role)===key(b.role))continue;
   const ing={...r.ingredients,[a.name]:amount(r,a)};if(b)ing[b.name]=amount(r,b);
   const prefix=labels[(i+(j+1))%labels.length];const fl=[a.name,b?.name].filter(Boolean);const rn=key(r.name),fn=key(fl.join(' '));let appeal=1;let name=prefix+' '+fl.join(' & ')+' '+r.name;const curated=[['cappuccino','gingerbread','Gingerbread Cappuccino','0'],['mocha','mint','Peppermint Mocha','2'],['cinnamon roll','cranberry','Cranberry Cinnamon Roll','1'],['chocolate cake','orange','Chocolate Orange Cake','3'],['iced orange tea','cranberry','Cranberry Orange Tea','4'],['brownie','pistachio','Pistachio Brownie','6'],['masala chai','vanilla','Vanilla Spiced Chai','5'],['cold coffee','chocolate','Chocolate Cold Coffee','7']];let img='';for(const [baseName,flavor,title,art] of curated){if(rn===baseName&&fn.includes(flavor)){appeal=1.45;name=title+(b?' & '+fl.filter(f=>!key(f).includes(flavor)).join(''): '');img=art;break;}}if(b)appeal*=.88;if(fn.includes('mint')&&!/mocha|chocolate|tea/i.test(r.name))appeal*=.7;if(fn.includes('ginger')&&/cold coffee|mocha/i.test(r.name))appeal*=.7;
   accept(name,r.category,ing,r.name,'A seasonal twist on '+r.name+' with '+[a.name,b?.name].filter(Boolean).join(' and ')+'.','Planner',img||imageFor(name),appeal,a.name);
  }
 }
 for(const c of opts.aiCandidates||[]){if(typeof c?.name!=='string'||typeof c.category!=='string'||typeof c.description!=='string'||!c.ingredients||Array.isArray(c.ingredients))continue;
  const ings={};for(const [n,q] of Object.entries(c.ingredients)){const match=data.inventory.find(x=>key(x.name)===key(n));ings[match?match.name:n]=+q;}
  accept(c.name.slice(0,100),c.category.slice(0,40),ings,'Claude proposal',c.description.slice(0,220),'Claude',imageFor(c.name));
 }
 return candidates;
}
function simulate(data,base,selected,opts){
 const remaining=Object.fromEntries(data.inventory.map(x=>[x.name,x.stock])),lost=Object.fromEntries(base.map(r=>[r.name,0])),items=[];
 // Shared stock and finite audience: calculate candidate demand from nearest actual recipes.
 const sorted=[...selected].sort((a,b)=>demand(b)-demand(a)||a.name.localeCompare(b.name));
 function analog(c){return base.map(r=>({r,s:similarity(c,r)})).sort((a,b)=>b.s-a.s).slice(0,3);}
 function demand(c){const peers=analog(c),w=sum(peers.map(x=>x.s||.01));const ref=sum(peers.map(x=>x.r.baseline*(x.s||.01)))/w;const priceFactor=clamp((c.price/c.reference)**-1.25,.28,1.6);return Math.round(Math.max(0,ref*opts.intensity/100*priceFactor*(.65+.35*peers[0].s)*(c.appeal||1)));}
 for(const c of sorted){
  const cap=Math.max(0,Math.floor(Math.min(...Object.entries(c.ingredients).map(([n,q])=>remaining[n]/q+1e-9))));
  const units=Math.min(cap,demand(c));for(const [n,q] of Object.entries(c.ingredients))remaining[n]-=q*units;
  const peers=analog(c),weights=peers.map(x=>Math.max(0,x.s-.25)),weight=sum(weights);
  const shift=Math.min(units,Math.round(units*opts.switchRate/100*peers[0].s));let displaced=0;const impact=[];
  for(let i=0;i<peers.length;i++){const p=peers[i],r=p.r;let target=weight?Math.floor(shift*weights[i]/weight):0;if(i===0&&weight)target+=shift-sum(weights.map(w=>Math.floor(shift*w/weight)));
   const drop=Math.max(0,Math.min(target,r.baseline-lost[r.name],units-displaced));lost[r.name]+=drop;displaced+=drop;if(drop)impact.push({name:r.name,units:drop,similarity:round(p.s,2)});}
  const gross=round(units*(c.price-c.cost));items.push({...c,units,stockCap:cap,margin:round((c.price-c.cost)/c.price*100,1),profit:round(c.price-c.cost),gross,impact,displaced});
 }
 const impacts=base.map(r=>({name:r.name,category:r.category,baseline:r.baseline,after:r.baseline-lost[r.name],lost:lost[r.name],pct:r.baseline?round(lost[r.name]/r.baseline*100,1):0,loss:round(lost[r.name]*(r.price-r.cost))})).sort((a,b)=>b.loss-a.loss);
 const gross=round(sum(items.map(x=>x.gross))),lostProfit=round(sum(impacts.map(x=>x.loss))),baseProfit=round(sum(base.map(x=>x.baseline*(x.price-x.cost))));
 const revenue=round(sum(items.map(x=>x.price*x.units))),units=sum(items.map(x=>x.units)),net=round(gross-lostProfit);
 return {items,impacts,stock:data.inventory.map(x=>({...x,used:round(x.stock-remaining[x.name],3),remaining:round(remaining[x.name],3)})),gross,lostProfit,baseProfit,net,revenue,units,weightedMargin:revenue?round(gross/revenue*100,1):0,afterProfit:round(baseProfit+net),newUnits:units-sum(impacts.map(x=>x.lost))};
}
function plan(input,settings={},selected=null){
 const data=validate(input),opts={festival:'Christmas',days:14,margin:65,intensity:42,switchRate:48,...settings};
 if(!Number.isInteger(opts.days)||opts.days<1||opts.days>90||!Number.isFinite(opts.margin)||opts.margin<20||opts.margin>85||!Number.isFinite(opts.intensity)||opts.intensity<0||opts.intensity>150||!Number.isFinite(opts.switchRate)||opts.switchRate<0||opts.switchRate>100||!Object.hasOwn(festive,opts.festival))throw Error('Invalid scenario settings.');
 const base=baseline(data,opts.days),all=generate(data,base,opts);
 // Rank solo performance, then search a bounded beam for balanced portfolios aware of shared stock,
 // cannibalization and price sensitivity. Retain better alternatives across categories and flavors.
 const ranked=all.map(c=>({c,s:simulate(data,base,[c],opts).net})).sort((a,b)=>b.s-a.s);const groups=new Map();for(const {c,s} of ranked){if(!groups.has(c.origin))groups.set(c.origin,[]);if(groups.get(c.origin).length<5)groups.get(c.origin).push(c);}const pool=[...new Set([...ranked.slice(0,12).map(x=>x.c),...groups.values()].flat())].slice(0,120);
 let chosen=selected,explored=0;
 if(!chosen){let beam=[{list:[],score:0}];
  for(let depth=0;depth<5;depth++){
   const next=[],visited=new Set();for(const b of beam)for(const c of pool){
    if(b.list.includes(c)||groups.size>=5&&b.list.some(x=>x.origin===c.origin&&x.origin!=='Claude proposal')||b.list.filter(x=>x.category===c.category).length>=3&&new Set(base.map(x=>x.category)).size>=2)continue;
    const list=[...b.list,c],id=list.map(x=>x.name).sort().join('|');if(visited.has(id))continue;visited.add(id);
    const r=simulate(data,base,list,opts);explored++;
    if(r.items.some(x=>!x.units))continue;
    const cats=new Set(list.map(x=>x.category)).size,flavors=new Set(list.map(x=>x.hero).filter(Boolean)).size;
    next.push({list,score:r.net*(1+.08*(cats-1)+.035*flavors)});
   }
   if(!next.length)break;beam=next.sort((a,b)=>b.score-a.score).slice(0,9);
  }
  chosen=beam[0].list;
 }else chosen=selected.map(c=>{const existing=all.find(x=>x.name===c.name);if(!existing)throw Error('A selected item is no longer feasible. Generate a fresh menu.');return {...existing,price:Number.isFinite(c.price)&&c.price>0&&c.price<=100000?c.price:existing.price};});
 const result=simulate(data,base,chosen,opts);return {...result,base,opts,candidates:all.length,explored,alternatives:pool.filter(x=>!chosen.some(y=>y.name===x.name)).slice(0,12),selected:chosen};
}
return {sample,validate,baseline,plan,simulate,generate,importCsv,toCsv,similarity,round};
});
