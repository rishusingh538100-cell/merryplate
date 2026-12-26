import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {Readable} from 'node:stream';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.jpg':'image/jpeg'};
/** The HTTP transport is independently testable without opening a listening port. */
export function createHttpHandler({api,root=resolve('dist'),publicOrigin=process.env.PUBLIC_ORIGIN}){
 return async function handler(req,res){
  try{
   if(!publicOrigin&&!req.headers.host){res.writeHead(400).end('Host required');return;}
   const origin=publicOrigin||'http://'+req.headers.host;
   const url=new URL(req.url,origin);
   if(url.origin!==new URL(origin).origin){res.writeHead(400).end('Invalid origin');return;}
   if(url.pathname.startsWith('/api/')){
     const request=new Request(url,{method:req.method,headers:req.headers,...(!['GET','HEAD'].includes(req.method)?{body:Readable.toWeb(req),duplex:'half'}:{})});
     const response=await api(request,{ip:req.socket.remoteAddress});
     res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
   }
   if(!['GET','HEAD'].includes(req.method)){res.writeHead(405).end();return;}
   if(url.pathname==='/healthz'){res.writeHead(200,{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'});res.end(req.method==='HEAD'?undefined:'ok');return;}
   const p=url.pathname==='/'?'/index.html':url.pathname;
   if(!/^\/(index\.html|app\.js|auth\.js|engine\.js|style\.css|assets\/[a-z0-9-]+\.jpg)$/.test(p)){res.writeHead(404).end('Not found');return;}
   let bytes;
   try{bytes=await readFile(resolve(root,'.'+p));}catch(e){if(e.code==='ENOENT'){res.writeHead(404).end('Not found');return;}throw e;}
   res.writeHead(200,{'content-type':types[extname(p)]||'application/octet-stream','cache-control':'no-cache','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"});
   res.end(req.method==='HEAD'?undefined:bytes);
  }catch{if(!res.headersSent)res.writeHead(400);res.end('Request failed');}
 };
}
