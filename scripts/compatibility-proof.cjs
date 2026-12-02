'use strict';
const {createHash}=require('node:crypto');
const fail=message=>{throw Error('COMPAT PROOF: '+message);};
function exact(value,keys,label){if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==keys.length||keys.some(k=>!Object.hasOwn(value,k)))fail('invalid '+label);}
function text(value,label,max=256){if(typeof value!=='string'||!value.trim()||value.length>max||/[\x00-\x1f\x7f]/.test(value))fail('invalid '+label);return value;}
function hex(value,length,label){if(typeof value!=='string'||value.length!==length||!/^[a-f0-9]+$/.test(value))fail('invalid '+label);return value;}
function proofKey(input){
 exact(input,['schemaVersion','profileId','runtime','asset','backend','fixture','sourceCommit','proofRevision'],'identity');
 if(input.schemaVersion!==1||input.profileId!=='spine4.2-pixi8-baseline')fail('unsupported profile');
 const {runtime:r,asset:a,backend:b,fixture:f}=input;
 exact(r,['pixi','spine','adapterSha256','pixiSha256','spineSha256'],'runtime');
 if(r.pixi!=='8.22.0'||r.spine!=='4.2.120')fail('runtime pin mismatch');
 exact(a,['exportVersion','format','skeletonSha256','atlasSha256','pages'],'asset');
 if(typeof a.exportVersion!=='string'||!/^4\.2\.(0|[1-9]\d{0,8})$/.test(a.exportVersion)||!['json','skel'].includes(a.format))fail('export family or format mismatch');
 if(!Array.isArray(a.pages)||a.pages.length<1||a.pages.length>256)fail('invalid atlas pages');
 const seen=new Set(),pages=Array.from(a.pages,page=>{exact(page,['name','sha256'],'atlas page');const name=text(page.name,'page name',1024);if(seen.has(name))fail('duplicate atlas page');seen.add(name);return [name,hex(page.sha256,64,'page hash')];});
 pages.sort((left,right)=>left[0]<right[0]?-1:left[0]>right[0]?1:0);
 exact(b,['requested','actual','browser','gpu'],'backend');
 if(!['webgl1','webgl2','webgpu'].includes(b.actual)||!(b.requested===b.actual||(b.requested==='webgl'&&b.actual.startsWith('webgl'))))fail('backend mismatch');
 exact(f,['id','sha256','settingsSha256','transformSha256'],'fixture');
 const payload=[1,input.profileId,[r.pixi,r.spine,hex(r.adapterSha256,64,'adapter hash'),hex(r.pixiSha256,64,'Pixi hash'),hex(r.spineSha256,64,'Spine hash')],[a.exportVersion,a.format,hex(a.skeletonSha256,64,'skeleton hash'),hex(a.atlasSha256,64,'atlas hash'),pages],[b.requested,b.actual,text(b.browser,'browser'),text(b.gpu,'GPU')],[text(f.id,'fixture ID'),hex(f.sha256,64,'fixture hash'),hex(f.settingsSha256,64,'settings hash'),hex(f.transformSha256,64,'transform hash')],hex(input.sourceCommit,40,'source commit'),hex(input.proofRevision,40,'proof revision')];
 return createHash('sha256').update(JSON.stringify(payload),'utf8').digest('hex');
}
function associate(input,receipt,checkId){
 const key=proofKey(input);
 if(typeof checkId!=='string'||!/^VC-(0[1-9]|1[0-6])$/.test(checkId))fail('invalid check ID');
 const matches=!!receipt&&Object.keys(receipt).length===3&&Object.hasOwn(receipt,'proofKey')&&Object.hasOwn(receipt,'checkId')&&Object.hasOwn(receipt,'status')&&receipt.proofKey===key&&receipt.checkId===checkId&&['PASS','FAIL','NOT_RUN'].includes(receipt.status);
 return {matches,priorStatus:matches?receipt.status:null,currentStatus:'NOT_RUN'};
}
module.exports=Object.freeze({proofKey,associate});
