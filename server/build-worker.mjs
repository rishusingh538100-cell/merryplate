import {readFile,writeFile,mkdir} from 'node:fs/promises';
// Preview-only static worker. Authentication and data access fail closed: Sites
// requires a durable authenticated backend before this bundle can be published.
const routes={};
for(const [path,type] of [['index.html','text/html; charset=utf-8'],['style.css','text/css; charset=utf-8'],['engine.js','text/javascript; charset=utf-8'],['app.js','text/javascript; charset=utf-8'],['auth.js','text/javascript; charset=utf-8'],...Array.from({length:9},(_,i)=>['assets/food-'+i+'.jpg','image/jpeg']),['assets/winter-cafe.jpg','image/jpeg']]){
 routes['/'+path]={type,base64:(await readFile('dist/'+path)).toString('base64')};
}
routes['/']=routes['/index.html'];
const source='const routes='+JSON.stringify(routes)+';\nexport default {async fetch(req){const p=new URL(req.url).pathname;if(p.startsWith("/api/"))return Response.json({error:"Authenticated workspace service is not configured. Run the Node server."},{status:503,headers:{"Cache-Control":"no-store"}});const route=routes[p];if(!route)return new Response("Not found",{status:404});return new Response(Uint8Array.from(atob(route.base64),c=>c.charCodeAt(0)),{headers:{"Content-Type":route.type,"Cache-Control":"no-cache","X-Content-Type-Options":"nosniff"}});}};';
await mkdir('dist/server',{recursive:true});await writeFile('dist/server/index.js',source);
