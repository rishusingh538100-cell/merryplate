import assert from 'node:assert/strict';
import {blobStore} from '../server/blob-store.mjs';
let current=null,version=0;
const get=async (_path,options)=>{
  assert.deepEqual(options,{access:'private',useCache:false});
  return current?{statusCode:200,blob:{etag:'delivery-'+current.etag},stream:new Response(current.payload).body}:null;
};
const head=async()=>current?{etag:current.etag}:null;
const put=async (_path,payload,options)=>{
  assert.equal(options.access,'private');
  if(current?(options.ifMatch!==current.etag||!options.allowOverwrite):options.allowOverwrite)throw Object.assign(new Error('Precondition failed'),{name:'BlobPreconditionFailedError'});
  current={etag:String(++version),payload};
};
const a=blobStore({get,put,head}), b=blobStore({get,put,head});
assert.deepEqual(await a(db=>({value:db.users})),[]);
await Promise.all([a(db=>{db.users.push('a');return {write:true,value:'a'};}),b(db=>{db.users.push('b');return {write:true,value:'b'};})]);
assert.deepEqual((await a(db=>({value:db.users}))).sort(),['a','b']);
await Promise.all([a(db=>{db.workspaces.push('a');return {write:true};}),b(db=>{db.workspaces.push('b');return {write:true};})]);
assert.deepEqual((await b(db=>({value:db.workspaces}))).sort(),['a','b']);
const old=version;
await a(db=>({value:db.sessions}));assert.equal(version,old);
await assert.rejects(blobStore({get,put,head},'test',{maxBytes:2})(db=>({write:true})),e=>e.status===503);
console.log('PASS: private Blob persistence, initial/concurrent CAS updates, read-only operations and capacity limit.');
