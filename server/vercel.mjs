import {Readable} from 'node:stream';
import {get,put,head} from '@vercel/blob';
import {createApi} from './auth.mjs';
import {blobStore} from './blob-store.mjs';
const api=createApi({transact:blobStore({get,put,head})});
function respond(res,status,body,headers={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
  res.end(typeof body==='string'?body:JSON.stringify(body));
}
/** Reuse the actual authenticated application API on Vercel. No shared model key,
 * local database, or public storage URL is exposed by this function. */
export async function handle(req,res){
  try{
    const host=req.headers.host;
    if(!host||!/^[a-z0-9.-]+(?::\d+)?$/i.test(host))return respond(res,400,{error:'Host required.'});
    const origin='https://'+host;
    const incoming=new URL(req.url,origin);
    if(incoming.origin!==origin)return respond(res,400,{error:'Invalid origin.'});
    let path=incoming.pathname;
    const routed=incoming.searchParams.get('mp_route');
    if(path==='/api/backend' && routed!==null)path=routed==='healthz'?'/healthz':'/api/'+routed;
    if(path==='/healthz'){
      res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'});
      return res.end(req.method==='HEAD'?undefined:'ok');
    }
    if(!/^\/api\/[a-zA-Z0-9/_-]+$/.test(path))return respond(res,404,{error:'Endpoint not found.'});
    const method=req.method||'GET';
    const init={method,headers:req.headers};
    if(!['GET','HEAD'].includes(method)){
      const body=req.body;
      if(body!==undefined&&body!==null){init.body=typeof body==='string'||Buffer.isBuffer(body)?body:JSON.stringify(body);}
      else{init.body=Readable.toWeb(req);init.duplex='half';}
    }
    const request=new Request(new URL(path,origin),init);
    const ip=String(req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
    const response=await api(request,{ip});
    res.writeHead(response.status,Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  }catch(error){
    // Never log user payloads or provider tokens.
    console.error('MerryPlate request adapter failure:',error?.name||'Error');
    return respond(res,400,{error:'Request failed.'});
  }
}
