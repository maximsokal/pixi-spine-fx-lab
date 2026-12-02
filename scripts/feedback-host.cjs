'use strict';
const {createHash}=require('node:crypto');
const Feedback=require('./feedback.cjs');
const DEST='maximsokal/pixi-spine-fx-lab',BASE='https://github.com/'+DEST+'/issues/';
const MAX_PAGES=20,PAGE_SIZE=100;
const fail=message=>{throw Error('Feedback host: '+message);};
const titleKey=value=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const positive=n=>Number.isSafeInteger(n)&&n>0;
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function snapshot(input){
 if(!input||typeof input!=='object'||Array.isArray(input))fail('request');
 const keys=['action','issue','title','summary','expected','actual','reproduction','environment','hypothesis'];
 if(Object.keys(input).some(k=>!keys.includes(k)))fail('unexpected request field');
 const copy={...input};if(!Array.isArray(copy.reproduction)||copy.reproduction.length<1||copy.reproduction.length>10)fail('reproduction');
 const steps=[];for(let i=0;i<copy.reproduction.length;i++){if(!Object.hasOwn(copy.reproduction,i))fail('reproduction step');steps.push(copy.reproduction[i]);}copy.reproduction=steps;return copy;
}
function repository(value){
 if(!value||value.destination!==DEST||value.connected!==true||value.canWriteIssues!==true||!['public','private','unknown'].includes(value.visibility))fail('connector unavailable or issue write permission unverified');
 return value.visibility;
}
function issueRow(row){
 if(!row||!positive(row.number)||typeof row.title!=='string'||!row.title.trim()||!['open','closed'].includes(row.state)||typeof row.isPullRequest!=='boolean'||row.url!==(row.isPullRequest?'https://github.com/'+DEST+'/pull/':BASE)+row.number)fail('invalid issue listing');
 return Object.freeze({number:row.number,title:row.title,state:row.state,url:row.url,isPullRequest:row.isPullRequest});
}
function createHost({connector,confirm}={}){
 if(!connector||['repository','listIssues','createIssue','commentIssue','readIssue','readComment'].some(k=>typeof connector[k]!=='function')||typeof confirm!=='function')fail('trusted connector and confirmation required');
 let busy=false,uncertain=false;const consumed=new Set();
 async function inspect(input){
  const visibility=repository(await connector.repository(DEST)),rows=[],seen=new Set();
  for(let page=1;page<=MAX_PAGES;page++){
   const data=await connector.listIssues({destination:DEST,state:'all',page,perPage:PAGE_SIZE});
   if(!data||!Array.isArray(data.items)||data.items.length>PAGE_SIZE||typeof data.hasMore!=='boolean'||(data.hasMore&&data.items.length!==PAGE_SIZE))fail('incomplete issue listing');
   for(const raw of data.items){const row=issueRow(raw);if(seen.has(row.number))fail('inconsistent issue pagination');seen.add(row.number);if(!row.isPullRequest)rows.push(row);}
   if(!data.hasMore)break;if(page===MAX_PAGES)fail('dedup scan limit');
  }
  if(typeof input.title!=='string')fail('title');const matches=rows.filter(r=>titleKey(r.title)===titleKey(input.title));
  const target=input.action==='comment'?rows.find(r=>r.number===input.issue):null;
  if(input.action==='comment'&&(!target||target.title!==input.title))fail('comment target changed or missing');
  return {visibility,matches:Object.freeze(matches),target:target??null};
 }
 function stateKey(info){return JSON.stringify({visibility:info.visibility,matches:info.matches.map(r=>[r.number,r.title,r.state]).sort((a,b)=>a[0]-b[0]),target:info.target});}
 async function run(request){
  if(busy)fail('another review in progress');if(uncertain)fail('previous publication uncertain; reconcile outside this session');busy=true;
  let draft=null;
  try{
   const input=snapshot(request);
   const before=await inspect(input);
   draft=Feedback.prepare({...input,visibility:before.visibility,dedup:'checked'});
   if(input.action==='create'&&before.matches.length)return Object.freeze({status:'duplicate',draft,matches:before.matches});
   const payload=Object.freeze({destination:draft.destination,action:draft.action,...(draft.action==='comment'?{issue:draft.issue}:{title:draft.title}),body:draft.body});
   const key=digest(payload);if(consumed.has(key))fail('publication already attempted in this session');
   const review=Object.freeze({draft,payload,matches:before.matches,target:before.target,warning:draft.warning,digest:draft.digest,attachments:Object.freeze([])});
   const decision=await confirm(review);
   if(decision?.decision!=='approve'||decision.digest!==draft.digest)return Object.freeze({status:'declined',draft});
   const after=await inspect(input);if(stateKey(before)!==stateKey(after))return Object.freeze({status:'changed',draft});
   const gate=Feedback.createGate(draft,async p=>{
    consumed.add(key);
    if(p.action==='create'){
     const sent=await connector.createIssue(p);if(!positive(sent?.number)||sent.url!==BASE+sent.number)fail('invalid create response');
     const actual=await connector.readIssue({destination:DEST,number:sent.number});
     if(!actual||actual.isPullRequest!==false||actual.number!==sent.number||actual.url!==sent.url||actual.title!==p.title||actual.body!==p.body)fail('created issue verification failed');
     return {number:actual.number,url:actual.url};
    }
    const sent=await connector.commentIssue(p);if(!positive(sent?.id)||sent.number!==p.issue||sent.url!==BASE+p.issue+'#issuecomment-'+sent.id)fail('invalid comment response');
    const actual=await connector.readComment({destination:DEST,number:p.issue,id:sent.id});
    if(!actual||actual.id!==sent.id||actual.number!==p.issue||actual.url!==sent.url||actual.body!==p.body)fail('comment verification failed');
    return {number:actual.number,url:actual.url};
   });
   gate.approve(draft.digest);
   try{const receipt=await gate.publish();return Object.freeze({status:'published',receipt});}catch{uncertain=true;return Object.freeze({status:'uncertain',draft});}
  }finally{busy=false;}
 }
 return Object.freeze({run,get busy(){return busy;},get uncertain(){return uncertain;}});
}
module.exports=Object.freeze({createHost});
