'use strict';
// Fixed-pool renderer against a minimal Pixi-compatible fixture; no GPU or browser.
function run(H,A,Rr,test){
 const PIXEL=64;
 class Point{constructor(){this.x=0;this.y=0;}set(x,y){this.x=x;this.y=y;}}
 class Container{constructor(){this.children=[];this.destroyed=false;this.label='';this.eventMode='';this.visible=true;}addChild(...v){this.children.push(...v);v.forEach(x=>{x.parent=this;});}removeChild(v){this.children=this.children.filter(x=>x!==v);}removeFromParent(){this.parent?.removeChild(this);}toLocal(p){return {x:p.x,y:p.y};}destroy(){this.destroyed=true;this.children.forEach(c=>c.destroy?.());}}
 class View extends Container{constructor(){super();this.position=new Point();this.scale=new Point();this.scale.set(1,1);this.anchor=new Point();this.rotation=0;this.tint=0xffffff;this.alpha=1;this.blendMode='normal';}}
 class Sprite extends View{constructor(texture){super();this.texture=texture;}}
 class Mesh extends View{constructor({geometry,texture}){super();this.geometry=geometry;this.texture=texture;}}
 class Buffer{constructor(data){this.data=data;this.updates=0;}update(){this.updates++;}}
 class MeshGeometry{constructor({positions,uvs,indices}){this.buffers={aPosition:new Buffer(positions),aUV:new Buffer(uvs),indices:new Buffer(indices)};this.destroyed=false;}getBuffer(n){if(!this.buffers[n])throw Error('buffer '+n);return this.buffers[n];}destroy(){this.destroyed=true;}}
 class BufferImageSource{constructor(o){Object.assign(this,o);this.destroyed=false;}destroy(){this.destroyed=true;}}
 class Texture{constructor({source}){this.source=source;this.destroyed=false;}destroy(){this.destroyed=true;}}
 class Application{constructor(){this.stage=new Container();this.canvas={};this.renderer={context:{webGLVersion:2},gl:{}};this.destroyed=false;}async init(o={}){this.renderer.context.webGLVersion=o.preferWebGLVersion===1?1:2;return this;}render(){}destroy(){this.destroyed=true;}}
 const PIXI={Container,Sprite,Mesh,MeshGeometry,BufferImageSource,Texture,Application};
 const mk=()=>{const world=new Container(),host=new Container(),behind=new Container();world.addChild(host,behind);return {world,host,behind};};
 test('backend selection and fallback contract',async()=>{
  for(const [backend,actual] of [['webgl2','webgl2'],['webgl1','webgl1']]){const i=await Rr.initApplication({PIXI,backend,width:512,height:512});A.equal(i.actual,actual);A.equal(i.fallback,false);}
  const bad={...PIXI,Application:class{constructor(){this.renderer={context:{webGLVersion:1},gl:{}};this.stage=new Container();}async init(){}destroy(){}}};
  await A.rejects(Rr.initApplication({PIXI:bad,backend:'webgl2',allowFallback:false}));
  const gpu={...PIXI,Application:class{constructor(){this.renderer={gpu:{device:{}},context:{webGLVersion:2}};this.stage=new Container();}async init(){}destroy(){}}};
  const g=await Rr.initApplication({PIXI:gpu,backend:'webgpu'});A.equal(g.actual,'webgpu');
  await A.rejects(Rr.initApplication({PIXI,backend:'auto'}));
 });
 test('pool allocation follows the compiled primitive bound',()=>{
  const p=mk(),r=Rr.createRenderer({PIXI,...p,settings:H.defaults(),host:p.host,behindHost:p.behind,world:p.world});
  try{A.equal(r.allocated,H.compile(H.defaults()).meta.primitiveBound);A.ok(r.owned.behind instanceof Container&&r.owned.front instanceof Container);A.equal(r.broken,false);
   const s=r.seek(.2);A.equal(s.primitives,r.sample.primitives);
   const low=H.defaults();low.quality='low';r.configure(low);A.equal(r.allocated,H.compile(low).meta.primitiveBound);
   A.throws(()=>r.configure({...H.defaults(),mainBranches:0}));A.equal(r.allocated,H.compile(low).meta.primitiveBound);A.ok(r.seek(.3));
  }finally{r.destroy();r.destroy();}
  A.equal(r.owned,null);
 });
 test('seek validates time, hides on error and recovers',()=>{
  const p=mk(),r=Rr.createRenderer({PIXI,...p,settings:H.defaults(),world:p.world,host:p.host,behindHost:p.behind});
  try{A.throws(()=>r.seek(NaN));A.equal(r.sample,null);A.equal(r.owned.front.visible,false);A.ok(r.seek(.5));A.equal(r.sample.primitives,H.compile(H.defaults()).sample(.5).primitives);
   A.ok(r.setModel(null));A.equal(r.broken,false);
  }finally{r.destroy();}
 });
 test('primitives stay inside capacity for every sampled frame',()=>{
  const p=mk(),r=Rr.createRenderer({PIXI,...p,settings:H.defaults(),world:p.world,host:p.host,behindHost:p.behind});
  try{for(let i=0;i<40;i++){const s=r.seek(i/60);A.ok(s.primitives<=r.meta.primitiveBound);const visible=r.owned.front.children.concat(r.owned.behind.children).flatMap(g=>g.children).filter(v=>v.visible).length;A.equal(visible,s.primitives);}
  }finally{r.destroy();}
 });
}
module.exports=run;
if(require.main===module){run(require('../assets/ground-cracks/src/ground-cracks-core.js'),require('node:assert/strict'),require('../assets/ground-cracks/src/ground-cracks-runtime.js'),require('node:test').test);}
