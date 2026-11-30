'use strict';
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const {proofKey}=require('./compatibility-proof.cjs');
const fail=message=>{throw Error('COMPAT RECEIPT: '+message);};
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const runtimePaths=['vendor/pixi-8.22.0.min.js','vendor/spine-pixi-v8-4.2.120.min.js','licenses/pixi.txt','licenses/spine.txt'];
const assetNames=['spineboy-pro.json','spineboy-pro.skel','spineboy-pma.atlas','spineboy-pma.png'];
function bytes(value,label){if(!Buffer.isBuffer(value)||!value.length)fail('missing bytes: '+label);return value;}
function prepare({template,html,raw,runner,revision}){
 const manifest=JSON.parse(fs.readFileSync(path.join(template,'template.json'),'utf8'));
 const r=manifest.runtime;
 if(r?.pixi!=='8.22.0'||r.spinePixiV8!=='4.2.120'||r.spineExport!=='4.2.x')fail('runtime pins');
 const hashes=runtimePaths.map(p=>{const actual=sha(bytes(fs.readFileSync(path.join(template,p)),p));if(actual!==manifest.protectedFiles?.[p])fail('integrity mismatch: '+p);return actual;});
 const assets=Object.fromEntries(assetNames.map(n=>[n,sha(bytes(raw?.[n],n))]));
 const atlas=raw['spineboy-pma.atlas'].toString('utf8');
 const pages=atlas.split(/\r?\n/).filter(line=>line.trim()&&/\.(png|jpe?g|webp)$/i.test(line.trim())).map(line=>line.trim());
 if(pages.length!==1||pages[0]!=='spineboy-pma.png')fail('unexpected pinned fixture page mapping');
 if(typeof revision!=='string'||!/^[a-f0-9]{40}$/.test(revision))fail('invalid checkout revision');
 const fixtureSha=sha(JSON.stringify([sha(bytes(runner,'runner')),assets]));
 const runtime=Object.freeze({pixi:r.pixi,spine:r.spinePixiV8,adapterSha256:sha(bytes(html,'built HTML')),pixiSha256:hashes[0],spineSha256:hashes[1]});
 return Object.freeze({identity({format,version,backend,settings,transform}){
  if(!['json','skel'].includes(format))fail('invalid format');
  if(!settings||!transform||typeof settings!=='object'||typeof transform!=='object')fail('missing scenario parameters');
  const identity={schemaVersion:1,profileId:'spine4.2-pixi8-baseline',runtime:{...runtime},asset:{exportVersion:version,format,skeletonSha256:assets['spineboy-pro.'+format],atlasSha256:assets['spineboy-pma.atlas'],pages:[{name:'spineboy-pma.png',sha256:assets['spineboy-pma.png']}]},backend:{...backend},fixture:{id:'official-spineboy-loader-'+format,sha256:fixtureSha,settingsSha256:sha(JSON.stringify(settings)),transformSha256:sha(JSON.stringify(transform))},sourceCommit:revision,proofRevision:revision};
  proofKey(identity);return identity;
 }});
}
function passedLoaderReceipt(identity){
 const key=proofKey(identity),checkId=identity.asset.format==='json'?'VC-02':'VC-03';
 return {identity,receipt:{proofKey:key,checkId,status:'PASS'}};
}
module.exports=Object.freeze({prepare,passedLoaderReceipt});
