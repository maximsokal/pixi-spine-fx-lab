'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const S=require('../assets/sandstorm/src/sandstorm-scene.js');
const R=()=>require('../assets/sandstorm/src/sandstorm-runtime.js');
function fixture(){
 const sources=[],textures=[],sprites=[],canvases=[];let fault=false;
 const stage={children:[],addChildAt(s,i){this.children.splice(i,0,s);s.parent=this;},getChildIndex(s){return this.children.indexOf(s);},toLocal(p){return {x:(p.x-100)/2,y:(p.y-60)/2};}};
 const host={parent:stage,x:0,y:0,rotation:0,scale:{x:1,y:1}},before={},after={};stage.children=[before,host,after];
 class CanvasSource{constructor(o){if(fault){fault=false;throw Error('allocation fault');}this.options=o;this.updates=0;sources.push(this);}update(){this.updates++;}destroy(){this.dead=true;}}
 class Texture{constructor(o){this.source=o.source;textures.push(this);}destroy(deep){this.dead=true;if(deep)this.source.destroy();}}
 class Sprite{constructor(o){this.texture=o.texture;sprites.push(this);}destroy(){this.dead=true;const p=this.parent;if(p)p.children.splice(p.children.indexOf(this),1);}}
 const makeCanvas=()=>{const canvas={width:0,height:0,getContext(){return {createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(img){canvas.bytes=Array.from(img.data);}};}};canvases.push(canvas);return canvas;};
 const PIXI={VERSION:'8.22.0',CanvasSource,Texture,Sprite};
 const bone={active:true,worldX:30,worldY:40,a:0,b:-3,c:2,d:0};const slot={bone,getAttachment:()=>({name:'point',computeWorldPosition:()=>({x:35,y:45})})};
 const model={toGlobal:p=>({x:100+2*(p.x+100),y:60+2*(p.y+200)}),skeleton:{findBone:n=>n==='head'?bone:null,findSlot:n=>n==='body'?slot:null}};
 return {stage,host,before,after,sources,textures,sprites,canvases,model,PIXI,makeCanvas,fail(){fault=true;},start(settings=S.defaults(),quality='low'){return R().createSandstorm({PIXI,app:{stage,renderer:{name:'webgl'}},host,model,settings,quality,makeCanvas});}};
}
test('split raster uses exact selected layers, canonical order and a transparent empty set',()=>{
 const f=S.createPlan(S.defaults()).frameAt(.8),a=f.rasterize(8,8,['grains']),b=f.rasterize(8,8,['grains','haze']);
 assert.deepEqual(b,f.rasterize(8,8,['haze','grains']));assert.notDeepEqual(a,b);assert.ok(f.rasterize(8,8,[]).every(v=>v===0));
 assert.throws(()=>f.rasterize(8,8,['missing']),/AIR-06/);assert.throws(()=>f.rasterize(8,8,['grains','grains']),/AIR-06/);
});
test('owned sprites bracket the Spine host, haze behind and grains/streaks in front',()=>{
 const f=fixture(),r=f.start(),c=r.settings;r.seek(.8);
 assert.deepEqual(f.stage.children,[f.before,f.sprites[0],f.host,f.sprites[1],f.after]);
 const expected=S.createPlan(c).frameAt(.8);
 for(const [i,haze] of [[0,true],[1,false]]){
  const ids=c.layers.filter(l=>haze?l.kind==='haze':l.kind!=='haze').map(l=>l.id);
  assert.deepEqual(f.canvases[i].bytes,Array.from(expected.rasterize(128,128,ids)));
  assert.equal(f.sources[i].options.alphaMode,'premultiply-alpha-on-upload');assert.equal(f.sprites[i].width,512);
 }
 assert.equal(r.backend,'webgl');assert.equal(r.generation,'cpu-rgba');
 r.destroy();assert.deepEqual(f.stage.children,[f.before,f.host,f.after]);assert.ok(f.sources.every(s=>s.dead));
});
test('seek repeatability, visibility isolation, one-shot and texture reuse',()=>{
 const f=fixture(),r=f.start();r.seek(.8);const a=f.canvases.map(c=>c.bytes.slice());
 r.seek(1.5);r.seek(2.8);assert.deepEqual(f.canvases.map(c=>c.bytes),a);
 const c=structuredClone(r.settings);c.layers[0].enabled=false;r.configure(c);
 assert.deepEqual(f.canvases[0].bytes,a[0]);assert.notDeepEqual(f.canvases[1].bytes,a[1]);assert.equal(f.textures.length,2);
 c.mode='oneShot';c.durationFrames=40;r.configure(c);r.seek(39/60);
 assert.ok(f.canvases.every(c=>c.bytes.every(v=>v===0)));
 r.destroy();r.destroy();assert.throws(()=>r.seek(0),/destroyed/);
});
test('quality changes are bounded and invalid configuration preserves previous textures',()=>{
 const f=fixture(),r=f.start();const c=r.settings;
 assert.throws(()=>r.configure({...c,grainRadius:0}),/AIR-06/);assert.equal(r.settings,c);assert.equal(f.sources.length,2);
 f.fail();assert.throws(()=>r.configure(c,'balanced'),/allocation fault/);assert.equal(r.quality,'low');assert.ok(f.sources.every(s=>!s.dead));
 r.configure(c,'balanced');assert.equal(r.quality,'balanced');assert.equal(f.canvases.at(-1).width,256);
 assert.ok(f.sources.slice(0,2).every(s=>s.dead));assert.equal(f.stage.children.length,5);r.destroy();
});
test('local and world Spine anchor offsets and rotation, camera cancellation and missing attachment',()=>{
 const f=fixture(),r=f.start(),a={type:'bone',name:'head',slot:'',space:'local',x:2,y:3,rotation:10};
 assert.deepEqual(r.resolveAnchor(a),{x:121,y:244,rotation:100});
 assert.deepEqual(r.resolveAnchor({...a,space:'world'}),{x:132,y:243,rotation:10});
 assert.deepEqual(r.resolveAnchor({...a,type:'attachment',name:'point',slot:'body'}),{x:126,y:249,rotation:100});
 assert.equal(r.resolveAnchor({...a,type:'attachment',name:'missing',slot:'body'}),null);
 assert.equal(r.resolveAnchor({...a,name:'missing'}),null);r.destroy();
});
