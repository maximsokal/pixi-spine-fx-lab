'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const PATHS=Object.freeze(['vendor/pixi-8.22.0.min.js','vendor/spine-pixi-v8-4.2.120.min.js','licenses/pixi.txt','licenses/spine.txt']);
const fail=m=>{throw Error('COMPAT INTEGRITY: '+m);};
function readLocal(root,relative,maxBytes){
 const target=path.join(root,relative),real=fs.realpathSync(target),rel=path.relative(root,real);
 if(rel.startsWith('..'+path.sep)||rel==='..'||path.isAbsolute(rel))fail('path escapes project: '+relative);
 const initial=fs.statSync(real);if(!initial.isFile()||initial.size<1||initial.size>maxBytes)fail('invalid file size or type: '+relative);
 const fd=fs.openSync(real,fs.constants.O_RDONLY|(fs.constants.O_NONBLOCK??0));try{const stat=fs.fstatSync(fd);if(!stat.isFile()||stat.size!==initial.size)fail('file changed before read: '+relative);const data=Buffer.alloc(stat.size+1);let length=0;while(length<data.length){const n=fs.readSync(fd,data,length,data.length-length,null);if(!n)break;length+=n;}if(length!==stat.size)fail('file changed during read: '+relative);return data.subarray(0,length);}finally{fs.closeSync(fd);}
}
function verifyRuntime(project,trusted,declared){
 const root=fs.realpathSync(project),pins={pixi:'8.22.0',spinePixiV8:'4.2.120',spineExport:'4.2.x'};
 for(const manifest of [trusted,declared]){
  if(manifest?.schemaVersion!==1||!Object.keys(pins).every(k=>manifest.runtime?.[k]===pins[k]))fail('manifest runtime pins');
  if(!Array.isArray(manifest.browserScripts)||manifest.browserScripts.length!==2||manifest.browserScripts.some((v,i)=>v!==PATHS[i]))fail('browser script order or inventory');
 }
 const files={};for(const relative of PATHS){const expected=trusted.protectedFiles?.[relative];if(typeof expected!=='string'||! /^[a-f0-9]{64}$/.test(expected)||declared.protectedFiles?.[relative]!==expected)fail('declared hash mismatch: '+relative);const actual=createHash('sha256').update(readLocal(root,relative,16*1024*1024)).digest('hex');if(actual!==expected)fail('byte hash mismatch: '+relative);files[relative]=actual;}
 return {algorithm:'sha256',status:'verified-runtime-bytes',files};
}
function verifyProjectRuntime(project,trusted){const root=fs.realpathSync(project),declared=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readLocal(root,'template.json',1024*1024)));return {declared,integrity:verifyRuntime(root,trusted,declared)};}
module.exports=Object.freeze({verifyRuntime,verifyProjectRuntime});
