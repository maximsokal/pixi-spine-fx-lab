'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const get=()=>require('../assets/sandstorm/src/sandstorm-scene.js');
const points=[[256,256],[200,230],[280,240],[310,270],[150,250]];
const samples=(frame,id)=>points.map(([x,y])=>frame.sampleLayer(id,x,y));
const parts=(frame,id)=>JSON.stringify(frame.particles(id));
const constant=(c,value)=>({...c,keys:[{id:'start',x:0,y:value,mode:'linear'},{id:'end',x:1,y:value,mode:'linear'}]});
function worldOf(layer,local,rotation=0){
 const a=layer.anchor,r=(rotation+layer.rotation)*Math.PI/180,co=Math.cos(r),si=Math.sin(r);
 return [a.x+layer.x+local.x*co-local.y*si,a.y+layer.y+local.x*si+local.y*co];
}
test('three default layers are bounded, immutable and round trip through JSON',()=>{
 const Scene=get(),p=Scene.createPlan(Scene.defaults());
 assert.equal(p.settings.layers.length,3);
 assert.deepEqual(p.settings.layers.map(l=>l.id),['grains','haze','streaks']);
 assert.equal(p.settings.mode,'loop');assert.equal(p.settings.durationFrames,120);
 assert.ok(Object.isFrozen(p.settings));assert.ok(Object.isFrozen(p.settings.layers[0].anchor));
 assert.ok(Object.isFrozen(p.settings.curves.windIntensity.keys[0]));
 assert.deepEqual(p.settings,Scene.createPlan(JSON.parse(JSON.stringify(p.settings))).settings);
});
test('layer seeds, timing offsets and toggles never perturb sibling layers',()=>{
 const Scene=get(),defaults=Scene.defaults(),base=Scene.createPlan(defaults).frameAt(.75);
 for(const changes of [{seed:100},{timeOffsetFrames:17},{enabled:false},{visible:false}]){
  const input=Scene.defaults();Object.assign(input.layers[0],changes);
  const frame=Scene.createPlan(input).frameAt(.75);
  assert.notEqual(parts(frame,'grains'),parts(base,'grains'),JSON.stringify(changes));
  assert.equal(parts(frame,'haze'),parts(base,'haze'));assert.equal(parts(frame,'streaks'),parts(base,'streaks'));
 }
 for(const [key,value] of [['x',40],['y',18],['rotation',30]]){
  const input=Scene.defaults();input.layers[0][key]=value;
  const frame=Scene.createPlan(input).frameAt(.75),particle=base.particles('grains').find(p=>p.rgba[3]>0);
  assert.ok(particle);
  const [wx,wy]=worldOf(input.layers[0],particle),[bx,by]=worldOf(defaults.layers[0],particle);
  assert.ok(Math.abs(frame.sampleLayer('grains',wx,wy)[3]-base.sampleLayer('grains',bx,by)[3])<1e-9,key);
 }
});
test('loop samples repeat exactly at authored times and seek order is independent',()=>{
 const Scene=get(),p=Scene.createPlan(Scene.defaults()),frame=p.frameAt(17/60);
 p.frameAt(91/60);p.frameAt(0);
 for(const [x,y] of points){
  assert.deepEqual(frame.samplePixel(x,y),p.frameAt(137/60).samplePixel(x,y));
  assert.deepEqual(frame.samplePixel(x,y),p.frameAt(17/60).samplePixel(x,y));
 }
 for(let i=0;i<120;i+=2)assert.deepEqual(p.frameAt((i/2)/30).samplePixel(256,256),p.frameAt(i/60).samplePixel(256,256));
});
test('non-world anchors resolve once per frame; missing anchors hide only the owned layer',()=>{
 const Scene=get(),c=Scene.defaults();
 c.layers[0].anchor={type:'bone',space:'local',name:'hip',slot:'',x:0,y:0,rotation:0};
 let calls=0;
 const p=Scene.createPlan(c),missing=p.frameAt(.7,()=>{calls++;return null;});
 assert.equal(calls,1);
 assert.deepEqual(missing.sampleLayer('grains',256,256),[0,0,0,0]);
 assert.ok(missing.sampleLayer('haze',256,256)[3]>0);
 const resolved=p.frameAt(.7,()=>({x:256,y:256,rotation:90}));
 const world=Scene.defaults();world.layers[0].anchor.rotation=90;
 assert.deepEqual(samples(resolved,'grains'),samples(Scene.createPlan(world).frameAt(.7),'grains'));
 assert.throws(()=>p.frameAt(.7,()=>({x:NaN,y:0,rotation:0})),/AIR-06/);
});
test('one-shot is causal and transparent at both authored endpoints even with negative offsets',()=>{
 const Scene=get(),c=Scene.defaults();c.mode='oneShot';c.durationFrames=40;c.layers[0].timeOffsetFrames=-12;
 const p=Scene.createPlan(c);
 for(const t of [0,39/60,40/60,2])for(const [x,y] of points)assert.deepEqual(p.frameAt(t).samplePixel(x,y),[0,0,0,0]);
 assert.ok(p.frameAt(20/60).rasterize(16,16).some((v,i)=>i%4===3&&v>0));
});
test('straight RGBA composition agrees with an independent source-over oracle',()=>{
 const Scene=get(),c=Scene.defaults(),f=Scene.createPlan(c).frameAt(.8),x=256,y=256;
 let rgb=[0,0,0],alpha=0;
 for(const layer of c.layers){const [r,g,b,a]=f.sampleLayer(layer.id,x,y);const next=a+alpha*(1-a);if(next){rgb=[r,g,b].map((v,i)=>(v*a+rgb[i]*alpha*(1-a))/next);alpha=next;}}
 const byte=Math.round(alpha*255);
 assert.deepEqual(f.samplePixel(x,y),byte?[...rgb.map(Math.round),byte]:[0,0,0,0]);
 for(const [px,py] of [[-256,256],[768,256],[256,-256],[256,768]])assert.deepEqual(f.samplePixel(px,py),[0,0,0,0]);
});
test('bounded raster is deterministic straight RGBA with no hidden RGB at zero alpha',()=>{
 const Scene=get(),p=Scene.createPlan(Scene.defaults()),f=p.frameAt(.7),a=f.rasterize(32,32),b=p.frameAt(.7).rasterize(32,32);
 assert.equal(a.length,4096);assert.deepEqual(a,b);assert.ok(a.some((v,i)=>i%4===3&&v>0));
 for(let i=0;i<a.length;i+=4)if(!a[i+3])assert.deepEqual(Array.from(a.slice(i,i+4)),[0,0,0,0]);
 assert.notDeepEqual(a,p.frameAt(1.2).rasterize(32,32));
 for(const pair of [[0,1],[513,1],[1,1.2],[Infinity,1]])assert.throws(()=>f.rasterize(...pair),/AIR-06/);
});
test('strict validation rejects malformed presets and duplicate stable IDs',()=>{
 const Scene=get();
 for(const mutate of [c=>c.layers=[],c=>delete c.layers[0],c=>c.layers=Array(9).fill(c.layers[0]),c=>c.layers[1].id=c.layers[0].id,c=>c.layers[0].alpha=NaN,c=>c.layers[0].anchor.type='bad',c=>c.layers[0].extra=true,c=>c.layers[0].enabled='yes',c=>c.schemaVersion=2,c=>c.mode='oneShot',c=>c.seed=1.5,c=>c.durationFrames=0,c=>c.curves.windIntensity.parameterKey='other',c=>delete c.palettes.hazeColor,c=>c.extra=1]){
  const c=Scene.defaults();mutate(c);assert.throws(()=>Scene.createPlan(c),/AIR-06/);
 }
 const p=Scene.createPlan(Scene.defaults());
 assert.throws(()=>p.frameAt(NaN),/AIR-06/);assert.throws(()=>p.frameAt(0).samplePixel(NaN,0),/AIR-06/);
 assert.throws(()=>p.schedule('missing'),/AIR-06/);
});
test('browser-global loading gives identical CPU output without Node imports',()=>{
 const Scene=get(),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ctx=vm.createContext({});
 for(const file of ['template/src/curve-core.js','template/src/color-core.js','template/src/spacing-core.js','sandstorm/src/sandstorm-field.js','sandstorm/src/sandstorm-particles.js','sandstorm/src/sandstorm-scene.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/'+file),'utf8'),ctx);
 const actual=vm.runInContext('Array.from(FxSandstormScene.createPlan(FxSandstormScene.defaults()).frameAt(.7).rasterize(8,8))',ctx);
 assert.deepEqual(Array.from(actual),Array.from(Scene.createPlan(Scene.defaults()).frameAt(.7).rasterize(8,8)));
});
test('eight layers are supported and ordering affects composition but not individual samples',()=>{
 const Scene=get(),c=Scene.defaults();c.layers=Array.from({length:8},(_,i)=>({...structuredClone(c.layers[1]),id:'haze-'+i,seed:i}));
 const frame=Scene.createPlan(c).frameAt(.7);c.layers.reverse();
 const after=Scene.createPlan(c).frameAt(.7);
 assert.notDeepEqual(after.rasterize(16,16),frame.rasterize(16,16));
 assert.deepEqual(after.sampleLayer('haze-2',256,256),frame.sampleLayer('haze-2',256,256));
});
test('wind, haze alpha, grain speed curves and palettes change actual sampled output',()=>{
 const Scene=get(),c=Scene.defaults(),base=Scene.createPlan(c).frameAt(.8);
 const peak={...c.curves.fogAlpha,keys:[{id:'start',x:0,y:0,mode:'linear'},{id:'peak',x:.5,y:1,mode:'linear'},{id:'end',x:1,y:0,mode:'linear'}]};
 assert.notEqual(parts(Scene.createPlan({...c,curves:{...c.curves,grainSpeed:constant(c.curves.grainSpeed,.5)}}).frameAt(.8),'grains'),parts(base,'grains'));
 assert.notEqual(parts(Scene.createPlan({...c,curves:{...c.curves,fogAlpha:peak}}).frameAt(.8),'haze'),parts(base,'haze'));
 const zero=structuredClone(c);zero.curves.fogAlpha=constant(zero.curves.fogAlpha,0);assert.deepEqual(Scene.createPlan(zero).frameAt(.8).samplePixel(256,256),[0,0,0,0]);
 const red=structuredClone(c);red.palettes.grainsColor.stops.forEach(s=>s.rgba=[255,0,0,1]);
 const reds=Scene.createPlan(red).frameAt(.8).particles('grains');assert.ok(reds.length&&reds.every(p=>p.rgba[0]===255&&p.rgba[1]===0&&p.rgba[2]===0));
 const gust=structuredClone(c);gust.gustAngle=60;assert.notEqual(parts(Scene.createPlan(gust).frameAt(.8),'grains'),parts(base,'grains'));
 const still=structuredClone(c);still.windSpeed=0;assert.notEqual(parts(Scene.createPlan(still).frameAt(.8),'grains'),parts(base,'grains'));
 const seam=structuredClone(c);seam.curves.windIntensity.keys.at(-1).y=.9;assert.throws(()=>Scene.createPlan(seam),/AIR-06/);
 const fog=structuredClone(c);fog.curves.fogAlpha.keys[0].y=.2;assert.throws(()=>Scene.createPlan(fog),/AIR-06/);
 const speed=structuredClone(c);speed.curves.grainSpeed.keys[0].y=0;assert.throws(()=>Scene.createPlan(speed),/AIR-06/);
});
