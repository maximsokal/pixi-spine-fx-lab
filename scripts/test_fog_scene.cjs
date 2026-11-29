'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const get=()=>require('../assets/rolling-fog/src/fog-scene.js');
const points=[[256,256],[200,230],[280,240],[310,270],[150,250]];
const samples=(frame,id)=>points.map(([x,y])=>frame.sampleLayer(id,x,y));
function single(api){const c=api.defaults();c.layers=[c.layers[0]];return c;}
test('four default layers, optional tendril and bounded immutable settings',()=>{
 const api=get(),c=api.defaults(),p=api.createPlan(c);
 assert.equal(p.settings.layers.length,4);assert.equal(p.settings.layers.filter(l=>l.enabled).length,3);
 const f=p.frameAt(.7),before=samples(f,'far-bank');c.layers[0].x+=50;
 assert.deepEqual(samples(p.frameAt(.7),'far-bank'),before);
 assert.ok(Object.isFrozen(p.settings.layers[0].anchor));
 assert.deepEqual(p.frameAt(.7).sampleLayer('tendril',256,256),[0,0,0,0]);
});
test('layer seeds, offsets, ordering and visibility never perturb siblings',()=>{
 const api=get(),c=api.defaults(),base=api.createPlan(c).frameAt(.75),near=samples(base,'near-bank'),far=samples(base,'far-bank');
 for(const changes of [{seed:100},{x:90},{timeOffsetFrames:17},{enabled:false},{visible:false}]){
  const input=api.defaults();Object.assign(input.layers[0],changes);
  const frame=api.createPlan(input).frameAt(.75);
  assert.deepEqual(samples(frame,'near-bank'),near);assert.notDeepEqual(samples(frame,'far-bank'),far);
 }
 c.layers.reverse();assert.deepEqual(samples(api.createPlan(c).frameAt(.75),'far-bank'),far);
});
test('loop samples repeat exactly at authored times and seek order is independent',()=>{
 const api=get(),p=api.createPlan(api.defaults()),frame=p.frameAt(17/60);
 p.frameAt(91/60);p.frameAt(0);
 for(const [x,y] of points){assert.deepEqual(frame.samplePixel(x,y),p.frameAt(137/60).samplePixel(x,y));assert.deepEqual(frame.samplePixel(x,y),p.frameAt(17/60).samplePixel(x,y));}
 for(let i=0;i<120;i+=2)assert.deepEqual(p.frameAt((i/2)/30).samplePixel(256,256),p.frameAt(i/60).samplePixel(256,256));
});
test('nonworld anchors are resolved once per frame; missing and disabled anchors hide only owned layers',()=>{
 const api=get(),c=api.defaults();c.layers[0].anchor={type:'bone',space:'local',name:'hip',slot:'',x:0,y:0,rotation:0};
 c.layers[3].anchor={...c.layers[0].anchor};let calls=0;
 const p=api.createPlan(c),missing=p.frameAt(.7,()=>{calls++;return null;});
 assert.equal(calls,1);assert.deepEqual(missing.sampleLayer('far-bank',256,256),[0,0,0,0]);
 assert.ok(missing.sampleLayer('near-bank',256,256)[3]>0);
 const resolved=p.frameAt(.7,()=>({x:256,y:256,rotation:90}));
 const world=api.defaults();world.layers[0].anchor.rotation=90;
 assert.deepEqual(samples(resolved,'far-bank'),samples(api.createPlan(world).frameAt(.7),'far-bank'));
 assert.throws(()=>p.frameAt(.7,()=>({x:NaN,y:0,rotation:0})),/AIR-04/);
});
test('one-shot is causal and transparent at final authored sample even with negative offsets',()=>{
 const api=get(),c=api.defaults();c.mode='oneShot';c.durationFrames=40;c.layers[0].timeOffsetFrames=-12;
 const p=api.createPlan(c);
 for(const t of [0,39/60,40/60,2])for(const [x,y] of points)assert.deepEqual(p.frameAt(t).samplePixel(x,y),[0,0,0,0]);
 assert.ok(p.frameAt(20/60).samplePixel(256,256)[3]>0);
});
test('straight RGBA composition agrees with independent source-over oracle',()=>{
 const api=get(),c=api.defaults(),f=api.createPlan(c).frameAt(.8),x=256,y=256;
 let rgb=[0,0,0],alpha=0;
 for(const layer of c.layers){const [r,g,b,a]=f.sampleLayer(layer.id,x,y);const next=a+alpha*(1-a);if(next){rgb=[r,g,b].map((v,i)=>(v*a+rgb[i]*alpha*(1-a))/next);alpha=next;}}
 assert.deepEqual(f.samplePixel(x,y),[...rgb.map(Math.round),Math.round(alpha*255)]);
 for(const [px,py] of [[-256,256],[768,256],[256,-256],[256,768]])assert.deepEqual(f.samplePixel(px,py),[0,0,0,0]);
});
test('bounded raster is deterministic straight RGBA with no hidden RGB at zero alpha',()=>{
 const api=get(),p=api.createPlan(api.defaults()),f=p.frameAt(.7),a=f.rasterize(32,32),b=p.frameAt(.7).rasterize(32,32);
 assert.equal(a.length,4096);assert.deepEqual(a,b);assert.ok(a.some((v,i)=>i%4===3&&v>0));
 for(let i=0;i<a.length;i+=4)if(!a[i+3])assert.deepEqual(Array.from(a.slice(i,i+4)),[0,0,0,0]);
 assert.notDeepEqual(a,p.frameAt(1.2).rasterize(32,32));
 for(const pair of [[0,1],[513,1],[1,1.2],[Infinity,1]])assert.throws(()=>f.rasterize(...pair),/AIR-04/);
});
test('strict validation rejects malformed presets and duplicate stable IDs',()=>{
 const api=get();for(const mutate of [c=>c.layers=[],c=>delete c.layers[0],c=>c.layers=Array(9).fill(c.layers[0]),c=>c.layers[1].id=c.layers[0].id,c=>c.layers[0].alpha=NaN,c=>c.layers[0].color=[256,0,0],c=>c.layers[0].anchor.type='bad',c=>c.layers[0].extra=true,c=>c.layers[0].enabled='yes',c=>c.schemaVersion=2,c=>c.mode='oneShot']){const c=api.defaults();mutate(c);assert.throws(()=>api.createPlan(c),/AIR-04/);}
 const p=api.createPlan(single(api));assert.throws(()=>p.frameAt(NaN),/AIR-04/);assert.throws(()=>p.frameAt(0).samplePixel(NaN,0),/AIR-04/);
 assert.deepEqual(p.settings,api.createPlan(JSON.parse(JSON.stringify(p.settings))).settings);
});
test('browser-global loading gives identical CPU output without Node imports',()=>{
 const api=get(),context=vm.createContext({});
 for(const file of ['template/src/curve-core.js','template/src/color-core.js','template/src/spacing-core.js','rolling-fog/src/fog-wisps.js','rolling-fog/src/fog-field.js','rolling-fog/src/fog-scene.js'])vm.runInContext(fs.readFileSync(require.resolve('../assets/'+file),'utf8'),context);
 const actual=vm.runInContext('Array.from(FxFogScene.createPlan(FxFogScene.defaults()).frameAt(.7).rasterize(8,8))',context);
 assert.deepEqual(Array.from(actual),Array.from(api.createPlan(api.defaults()).frameAt(.7).rasterize(8,8)));
});
test('eight layers are supported and ordering affects composition but not individual samples',()=>{
 const api=get(),c=api.defaults();c.layers=Array.from({length:8},(_,i)=>({...c.layers[0],id:'bank-'+i,seed:i,color:[i*30,40,255-i*30]}));
 const frame=api.createPlan(c).frameAt(.7),before=frame.samplePixel(256,256);c.layers.reverse();const after=api.createPlan(c).frameAt(.7);
 assert.notDeepEqual(after.samplePixel(256,256),before);assert.deepEqual(after.sampleLayer('bank-2',256,256),frame.sampleLayer('bank-2',256,256));
});
