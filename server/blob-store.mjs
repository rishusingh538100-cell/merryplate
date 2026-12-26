/** Deployment storage adapter. The application still performs every permission and
 * revision check inside its transaction. Conditional writes prevent lost updates
 * when two independent serverless instances read the same workspace database. */
const empty = () => ({users:[],workspaces:[],sessions:[]});
const conflict = error => error?.name === 'BlobPreconditionFailedError' || /already exists|precondition failed/i.test(error?.message||'');
export function blobStore({get,put,head}, pathname='merryplate/workspaces-v1.json', {maxAttempts=6,maxBytes=5*1024*1024}={}) {
  const metadata=async()=>{
    try{return await head(pathname);}catch(e){if(e?.name==='BlobNotFoundError'||/not found/i.test(e?.message||''))return null;throw e;}
  };
  const read = async () => {
    // The write precondition needs the storage metadata ETag (head), not the
    // HTTP delivery-layer ETag in a GET response. Bracket the read so the
    // representation cannot change between the snapshot and its metadata.
    const before=await metadata();
    const current=await get(pathname,{access:'private',useCache:false});
    if(!current){if(before)return null;return {db:empty(),etag:null};}
    if(current.statusCode!==200||!current.stream)throw Error('Invalid storage response');
    const db=await new Response(current.stream).json();
    if(!db||!['users','workspaces','sessions'].every(k=>Array.isArray(db[k])))throw Error('Invalid workspace store');
    const after=await metadata();
    if(!before?.etag||!after?.etag||before.etag!==after.etag)return null;
    return {db,etag:after.etag};
  };
  return async fn=>{
    for(let i=0;i<maxAttempts;i++){
      const snapshot=await read();
      if(!snapshot)continue;
      const {db,etag}=snapshot;
      const result=await fn(db);
      if(!result?.write)return result?.value;
      const payload=JSON.stringify(db);
      if(Buffer.byteLength(payload)>maxBytes)throw Object.assign(Error('The competition workspace storage limit has been reached.'),{status:503});
      try{
        await put(pathname,payload,{access:'private',contentType:'application/json',addRandomSuffix:false,allowOverwrite:!!etag,...(etag?{ifMatch:etag}:{})});
        return result.value;
      }catch(error){
        if(!conflict(error))throw error;
        if(i===0)console.warn('MerryPlate storage contention:',error?.name||'Error');
        if(i+1<maxAttempts)await new Promise(resolve=>setTimeout(resolve,20+Math.random()*50*(i+1)));
      }
    }
    throw Object.assign(Error('The workspace is busy. Please retry.'),{status:409});
  };
}
