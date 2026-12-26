import http from 'node:http';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {fileStore,createApi} from './auth.mjs';
import {createHttpHandler} from './http.mjs';
const project=fileURLToPath(new URL('../',import.meta.url));
const api=createApi({transact:fileStore(resolve(project,process.env.MERRYPLATE_DB||'.local/workspaces.json'))});
const port=Number(process.env.PORT||4173),host=process.env.HOST||'127.0.0.1';
const server=http.createServer(createHttpHandler({api,root:resolve(project,'dist')}));
server.requestTimeout=30000;
server.on('error',e=>{
 console.error('MerryPlate could not start: '+e.message);
 if(e.code==='EADDRINUSE')console.error('Port '+port+' is already in use. Open the existing server or choose another PORT.');
 process.exitCode=1;
});
server.listen(port,host,()=>console.log('MerryPlate: '+(process.env.PUBLIC_ORIGIN||'http://'+host+':'+port)));
