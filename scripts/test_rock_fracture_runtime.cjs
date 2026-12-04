'use strict';
// Executes real pinned CPU runtime objects, not a GPU renderer.
const fs=require('node:fs'),path=require('node:path');
const F=require('../assets/rock-fracture/src/fracture-core.js'),Au=require('../assets/rock-fracture/src/fracture-authoring.js'),L=require('../assets/rock-fracture/src/fracture-layers.js'),R=require('../assets/rock-fracture/src/fracture-runtime.js');
const A=require('node:assert/strict'),{test}=require('node:test');
const root=path.resolve(__dirname,'..'),read=p=>fs.readFileSync(path.join(root,p),'utf8');
const doc={createElement:()=>({style:{},getContext:()=>null}),createElementNS:()=>({style:{}})},win={};
const P=new Function('navigator','document','window','self',read('assets/template/vendor/pixi-8.22.0.min.js')+'\nreturn PIXI;')({userAgent:'Chromium',platform:'Linux'},doc,win,win);win.PIXI=P;
const Sp=new Function('PIXI','window','self','require',read('assets/template/vendor/spine-pixi-v8-4.2.120.min.js')+'\nreturn spine;')(P,win,win,n=>{if(n==='pixi.js')return P;throw Error(n);});
const near=(a,b,e=1e-6)=>A.ok(Math.abs(a-b)<=e,a+' != '+b);
function scene(rig=false){
 const camera=new P.Container(),world=new P.Container(),behindHost=new P.Container(),host=new P.Container();
 camera.addChild(world);world.addChild(behindHost);
 let model=null;
 if(rig){
  const data={skeleton:{spine:'4.2.43'},bones:[{name:'root',x:8,y:12},{name:'hip',parent:'root',x:20,y:3,rotation:25,scaleX:1.5,scaleY:.7}],slots:[{name:'impact',bone:'hip',attachment:'tip'}],skins:[{name:'default',attachments:{impact:{tip:{type:'point',x:12,y:5}}}}],animations:{idle:{}}};
  model=new Sp.Spine({skeletonData:new Sp.SkeletonJson({newPointAttachment:(skin,name)=>new Sp.PointAttachment(name)}).readSkeletonData(data),autoUpdate:false});
  world.addChild(model);model.skeleton.setSkinByName('default');model.skeleton.setToSetupPose();model.update(0);model.position.set(15,30);model.rotation=.4;model.scale.set(1.2);
 }
 world.addChild(host);
 return {camera,world,behindHost,host,model,Spine:Sp};
}
function create(s,cfg={}){
 return R.createRenderer({...s,PIXI:P,settings:F.defaults(),authoring:Au.defaults(),layerSettings:L.defaults(),...cfg});
}
const group=(f,k,order)=>f.owned[order].children.find(x=>x.label===k);
test('default bindings and strict binding validation',()=>{
 const d=R.defaultBindings();A.equal(d.chunks.placement,'front');A.equal(d.chips.placement,'front');A.equal(d.dust.placement,'behind');
 A.deepEqual(R.normalizeBindings(d),d);
 for(const mutate of [b=>b.chunks.type='auto',b=>b.chunks.space='local',b=>b.chunks.rotation=361,b=>b.chunks.name='x',b=>b.chunks.placement='middle',b=>delete b.dust,b=>b.chunks.extra=1,b=>b.chips.type='bone',b=>b.chips.slot='x']){
  const b=JSON.parse(JSON.stringify(d));mutate(b);A.throws(()=>R.normalizeBindings(b),/EARTH-02/,String(mutate));
 }
 const a=JSON.parse(JSON.stringify(d));a.chunks={type:'attachment',name:'tip',slot:'impact',space:'local',rotation:0,placement:'front'};A.doesNotThrow(()=>R.normalizeBindings(a));
});
test('actual Spine bone/slot/attachment anchors and camera-invariant logical plane',()=>{
 const s=scene(true);try{
  A.deepEqual(R.resolveAnchor({type:'world',name:'',space:'world',rotation:0,placement:'front'},s.world,null,Sp),{x:0,y:0,rotation:0,scale:1,a:1,b:0,c:0,d:1});
  const bone=s.model.skeleton.findBone('hip'),p=s.world.toLocal({x:bone.worldX,y:bone.worldY},s.model),v=s.world.toLocal({x:bone.worldX+bone.a,y:bone.worldY+bone.c},s.model);
  const base=R.resolveAnchor({type:'bone',name:'hip',space:'local',rotation:0,placement:'front'},s.world,s.model,Sp);
  near(base.x,p.x);near(base.y,p.y);near(base.scale,Math.hypot(v.x-p.x,v.y-p.y));
  A.deepEqual(R.resolveAnchor({type:'slot',name:'impact',space:'local',rotation:0,placement:'front'},s.world,s.model,Sp),base);
  A.ok(R.resolveAnchor({type:'attachment',name:'tip',slot:'impact',space:'local',rotation:0,placement:'front'},s.world,s.model,Sp));
  A.equal(R.resolveAnchor({type:'bone',name:'missing',space:'local',rotation:0,placement:'front'},s.world,s.model,Sp),null);
  s.camera.position.set(180,90);s.camera.rotation=.6;s.camera.scale.set(2.5);
  const after=R.resolveAnchor({type:'bone',name:'hip',space:'local',rotation:0,placement:'front'},s.world,s.model,Sp);
  near(after.x,base.x);near(after.y,base.y);near(after.rotation,base.rotation);near(after.scale,base.scale);
 }finally{s.camera.destroy({children:true});}
});
test('preallocated graphics pools, layer placement, finite frame and stable objects',()=>{
 const s=scene(),f=create(s);
 try{
  A.equal(P.VERSION,'8.22.0');A.equal(f.allocated,15+24+12);
  A.ok(group(f,'chunks','front'));A.ok(group(f,'chips','front'));A.ok(group(f,'dust','behind'));A.equal(group(f,'dust','front'),undefined);
  const frame=f.seek(30/60);A.deepEqual(frame.counts,{chunks:15,chips:24,dust:12});A.deepEqual(frame.missing,[]);A.deepEqual(frame.dropped,{chunks:0,chips:0,dust:0});
  for(const k of L.IDS){const g=group(f,k,k==='dust'?'behind':'front');const views=g.children;A.ok(views.every(v=>v instanceof P.Graphics));A.equal(views.filter(v=>v.visible).length,frame.counts[k]);for(const v of views.filter(x=>x.visible)){A.ok(v.alpha>0&&v.alpha<=1);A.ok(Number.isInteger(v.tint));}}
  const objects=f.owned.front.children.flatMap(g=>g.children);
  for(let i=0;i<80;i++)f.seek((i%40)/60);
  A.deepEqual(f.owned.front.children.flatMap(g=>g.children),objects);A.equal(f.allocated,15+24+12);
  f.seek(39/60);A.equal(f.owned.front.children.flatMap(g=>g.children).filter(v=>v.visible).length,0);
  const json=JSON.stringify(frame);A.ok(!json.includes('null'));
 }finally{f.destroy();s.camera.destroy({children:true});}
});
test('layer XY origin, delay and quality caps stay per layer',()=>{
 const s=scene(),l=L.defaults();l.layers.chunks.x=17;l.layers.chunks.y=-9;l.layers.chunks.delayFrames=5;l.layers.chips.delayFrames=39;l.layers.dust.delayFrames=39;
 const f=create(s,{layerSettings:l});
 try{
  const frame=f.seek(30/60);A.equal(frame.counts.chunks,15);A.equal(frame.counts.chips,0);A.equal(frame.counts.dust,0);
  const g=group(f,'chunks','front');A.equal(g.pivot.x,17);A.equal(g.pivot.y,-9);A.equal(g.position.x,17);A.equal(g.position.y,-9);
  A.equal(group(f,'chips','front').pivot.x,0);A.equal(group(f,'dust','behind').pivot.y,0);
  A.equal(f.seek(3/60).counts.chunks,0);
 }finally{f.destroy();s.camera.destroy({children:true});}
 const s2=scene(),f2=create(s2,{settings:{...F.defaults(),quality:'low'}});
 try{A.equal(f2.allocated,15+24+8);A.equal(f2.seek(30/60).counts.dust,8);}finally{f2.destroy();s2.camera.destroy({children:true});}
});
test('missing anchor, plane mismatch, rollback and failed configure keep the accepted frame',()=>{
 const s=scene(true),b=R.defaultBindings();b.chunks={type:'bone',name:'missing',space:'local',rotation:0,placement:'front'};
 const f=create(s,{bindings:b,model:s.model});
 try{
  const frame=f.seek(30/60);A.deepEqual(frame.missing,['chunks']);A.equal(frame.counts.chunks,0);A.equal(group(f,'chunks','front').visible,false);A.ok(group(f,'chips','front').visible);
  const old=f.owned;
  A.throws(()=>f.configure({settings:{...F.defaults(),pieces:2},authoring:Au.defaults(),layerSettings:L.defaults(),bindings:R.defaultBindings()}),/EARTH-02/);
  A.equal(f.owned.front,old.front);A.equal(f.owned.behind,old.behind);
  s.host.position.set(1,0);A.throws(()=>f.seek(.2),/logical plane/);s.host.position.set(0,0);
  const ok=f.seek(.2);A.ok(ok.counts.chips>0);
  f.configure({settings:{...F.defaults(),quality:'high'},authoring:Au.defaults(),layerSettings:L.defaults(),bindings:R.defaultBindings()});
  A.ok(old.front.destroyed&&old.behind.destroyed);A.ok(group(f,'chunks','front').children.every(v=>!v.destroyed));
 }finally{f.destroy();s.camera.destroy({children:true});}
});
test('ownership, all-off removal and idempotent destroy',()=>{
 const s=scene(),f=create(s),foreign=new P.Container();s.host.addChild(foreign);
 const roots=f.owned;
 const off=L.defaults();for(const l of Object.values(off.layers))l.enabled=false;f.configure({settings:F.defaults(),authoring:Au.defaults(),layerSettings:off,bindings:R.defaultBindings()});
 A.equal(f.allocated,0);A.equal(roots.front.destroyed,true);A.equal(roots.behind.destroyed,true);
 f.configure({settings:F.defaults(),authoring:Au.defaults(),layerSettings:L.defaults(),bindings:R.defaultBindings()});A.ok(f.seek(30/60).counts.chunks>0);
 f.destroy();f.destroy();A.deepEqual(s.host.children,[foreign]);A.equal(foreign.destroyed,false);A.throws(()=>f.seek(0),/EARTH-02/);
 s.camera.destroy({children:true});
});
