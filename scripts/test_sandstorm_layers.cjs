'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const L=()=>require('../assets/sandstorm/src/sandstorm-layer-ui.js');
const layer={id:'grains',kind:'grains',seed:31,timeOffsetFrames:-12,x:0,y:-26,alpha:.85,enabled:true,anchor:{type:'world',space:'world',name:'',slot:'',x:256,y:256,rotation:0}};
function values(overrides={}){return {...L().toFields(layer),...overrides};}
test('round trip layer details keeps kind, independent seed, timing and anchor',()=>{
 const l=L(),fields=l.toFields(layer);
 assert.equal(fields.kind,'grains');assert.equal(fields.seed,'31');assert.equal(fields.timeOffsetFrames,'-12');
 assert.deepEqual(l.parseDetails(fields),{kind:layer.kind,seed:layer.seed,timeOffsetFrames:layer.timeOffsetFrames,anchor:layer.anchor});
});
test('each anchor type has canonical name and slot semantics',()=>{
 const l=L();
 for(const type of ['world','skeleton','bone','slot','attachment']){
  const p=l.parseDetails(values({anchorType:type,anchorSpace:'local',anchorName:'head',anchorSlot:'face',anchorX:'-15.5',anchorY:'12',anchorRotation:'-30'}));
  assert.equal(p.anchor.type,type);assert.equal(p.anchor.space,type==='world'?'world':'local');
  assert.equal(p.anchor.name,['world','skeleton'].includes(type)?'':'head');
  assert.equal(p.anchor.slot,type==='attachment'?'face':'');assert.equal(p.anchor.x,-15.5);assert.equal(p.anchor.y,12);assert.equal(p.anchor.rotation,-30);
 }
});
test('strict range, empty and missing target checks',()=>{
 for(const changes of [{kind:'unknown'},{seed:'2147483648'},{seed:'1.1'},{timeOffsetFrames:'3601'},{timeOffsetFrames:'1.5'},{timeOffsetFrames:''},{anchorX:''},{anchorY:'Infinity'},{anchorRotation:'361'},{anchorType:'bone',anchorName:' '},{anchorType:'attachment',anchorName:'head',anchorSlot:''},{anchorType:'invalid'},{anchorSpace:'invalid'},{anchorName:'a'.repeat(129),anchorType:'slot'}])assert.throws(()=>L().parseDetails(values(changes)),undefined,JSON.stringify(changes));
});
test('model name suggestions preserve exact names and active attachments',()=>{
 const slot=(name,attachment)=>({data:{name},getAttachment:()=>attachment?{name:attachment}:null});
 const skeleton={bones:[{data:{name:'head'}},{data:{name:'arm'}},{data:{name:'head'}}],slots:[slot('face','eyes'),slot('body','coat'),slot('empty',null)]};
 const l=L();
 assert.deepEqual(l.suggestions(skeleton,'bone'),['head','arm']);
 assert.deepEqual(l.suggestions(skeleton,'slot'),['face','body','empty']);
 assert.deepEqual(l.suggestions(skeleton,'attachment','face'),['eyes']);
 assert.deepEqual(l.suggestions(skeleton,'attachment','empty'),[]);
 assert.deepEqual(l.suggestions(null,'bone'),[]);
});
test('atomic update leaves siblings and unchanged fields intact, unknown id rejected',()=>{
 const l=L(),original=structuredClone(layer),other={...structuredClone(layer),id:'haze'};
 const settings={layers:[structuredClone(layer),other]};
 const p=l.parseDetails(values({kind:'streaks',seed:'-3',timeOffsetFrames:'40',anchorType:'attachment',anchorName:'eyes',anchorSlot:'face'}));
 l.applyDetails(settings,'grains',p);
 assert.deepEqual(settings.layers[1],other);
 for(const key of ['x','y','alpha','enabled','id'])assert.deepEqual(settings.layers[0][key],original[key]);
 assert.equal(settings.layers[0].kind,'streaks');assert.equal(settings.layers[0].seed,-3);
 assert.equal(settings.layers[0].timeOffsetFrames,40);assert.equal(settings.layers[0].anchor.name,'eyes');
 assert.throws(()=>l.applyDetails(settings,'absent',p));
});
test('layer form stages edits until apply and rejects invalid values',()=>{
 const l=L(),calls=[];
 function node(tag){return {tag,children:[],value:'',append(...items){this.children.push(...items);},replaceChildren(){this.children=[];},setAttribute(k,v){this[k]=v;}};}
 const host={...node('root'),ownerDocument:{createElement:node}};
 l.mount(host,{layer,getSkeleton:()=>({bones:[{data:{name:'head'}}],slots:[]}),onApply:(id,patch)=>calls.push({id,patch})});
 const body=host.children[0].children[1];
 const fields=Object.fromEntries(body.children.filter(c=>c.tag==='label').map(c=>[c.textContent.trim(),c.children[0]]));
 const apply=body.children.find(c=>c.tag==='button');
 assert.equal(fields['Target name'].disabled,true);
 fields['Anchor type'].value='bone';fields['Anchor type'].onchange();
 assert.equal(fields['Target name'].disabled,false);
 fields['Target name'].value='future-head';fields['Offset space'].value='local';
 assert.equal(calls.length,0);
 apply.onclick();
 assert.equal(calls[0].id,layer.id);assert.equal(calls[0].patch.anchor.name,'future-head');assert.equal(calls[0].patch.anchor.space,'local');
 fields['Timing offset (frames)'].value='4000';apply.onclick();
 assert.equal(calls.length,1);assert.match(body.children.at(-1).textContent,/invalid layer time offset/);
});
