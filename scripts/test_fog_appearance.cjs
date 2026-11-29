'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const Scene=require('../assets/rolling-fog/src/fog-scene.js');
const Curves=require('../assets/template/src/curve-core.js');
const Colors=require('../assets/template/src/color-core.js');
const points=[[256,256],[230,235],[265,275],[300,250]];
const samples=(plan,t)=>points.map(([x,y])=>plan.frameAt(t).samplePixel(x,y));
const constant=(c,value)=>({...c,keys:[{id:'start',x:0,y:value,mode:'linear'},{id:'end',x:1,y:value,mode:'linear'}]});
function single(){const c=Scene.defaults();c.layers=[c.layers[0]];c.layers[0].y=0;return c;}
test('new defaults carry authored density and falloff curves',()=>{
 const c=Scene.defaults();
 assert.deepEqual(c.appearance.fogDensityCurve.keys.map(k=>[k.x,k.y]),[[0,.35],[.4,.8],[1,.35]]);
 assert.deepEqual(c.appearance.verticalFalloffCurve.keys.map(k=>[k.x,k.y]),[[0,0],[.35,1],[.8,.6],[1,0]]);
 const plan=Scene.createPlan(c);assert.ok(Object.isFrozen(plan.settings.appearance.fogDensityCurve.keys[0]));
 assert.deepEqual(Scene.createPlan(JSON.parse(JSON.stringify(plan.settings))).settings,plan.settings);
});
test('density curve changes actual alpha without moving or recoloring a layer',()=>{
 const c=single();c.flowSpeed=0;c.appearance.verticalFalloffCurve=constant(c.appearance.verticalFalloffCurve,1);
 const p=Scene.createPlan(c),start=p.frameAt(0).sampleLayer('far-bank',256,256),peak=p.frameAt(.8).sampleLayer('far-bank',256,256);
 assert.deepEqual(start.slice(0,3),peak.slice(0,3));assert.ok(start[3]>0);assert.ok(Math.abs(peak[3]/start[3]-.8/.35)<1e-10);
 c.appearance.fogDensityCurve=constant(c.appearance.fogDensityCurve,0);assert.deepEqual(Scene.createPlan(c).frameAt(.8).samplePixel(256,256),[0,0,0,0]);
});
test('falloff multiplies actual field in layer-local coordinates including rotation',()=>{
 const c=single();c.appearance.fogDensityCurve=constant(c.appearance.fogDensityCurve,1);
 const baseline=structuredClone(c);baseline.appearance.verticalFalloffCurve=constant(c.appearance.verticalFalloffCurve,1);
 for(const rotation of [0,90]){
  c.layers[0].rotation=baseline.layers[0].rotation=rotation;
  const a=Scene.createPlan(c).frameAt(.6),b=Scene.createPlan(baseline).frameAt(.6);
  for(const y of [-30,0,30]){
   const pos=rotation===0?[256,256+y]:[256-y,256],actual=a.sampleLayer('far-bank',...pos)[3],raw=b.sampleLayer('far-bank',...pos)[3];
   assert.ok(raw>0);assert.ok(Math.abs(actual/raw-Curves.evaluate(c.appearance.verticalFalloffCurve,(y+50)/100))<1e-10);
  }
 }
});
test('linear, stepped and Bezier use shared curve evaluation',()=>{
 const c=single();c.flowSpeed=0;c.appearance.verticalFalloffCurve=constant(c.appearance.verticalFalloffCurve,1);
 const base=structuredClone(c);base.appearance.fogDensityCurve=constant(c.appearance.fogDensityCurve,1);
 const baseline=Scene.createPlan(base).frameAt(.3).sampleLayer('far-bank',256,256)[3];
 for(const mode of ['linear','stepped','bezier']){
  const curve=structuredClone(c.appearance.fogDensityCurve);curve.keys[0].mode=mode;
  if(mode==='bezier'){curve.keys[0].out=[.1,.9];curve.keys[1].in=[.3,.8];}
  c.appearance.fogDensityCurve=curve;const value=Scene.createPlan(c).frameAt(.3).sampleLayer('far-bank',256,256)[3];
  assert.ok(Math.abs(value/baseline-Curves.evaluate(curve,.15))<1e-10);
 }
});
test('loop endpoints cannot introduce an alpha jump including stepped last segments',()=>{
 const c=single();c.appearance.fogDensityCurve.keys.at(-1).y=.1;assert.throws(()=>Scene.createPlan(c),/AIR-04/);
 c.appearance.fogDensityCurve.keys.at(-1).y=.35;c.appearance.fogDensityCurve.keys[1].mode='stepped';assert.throws(()=>Scene.createPlan(c),/AIR-04/);
 const good=Scene.createPlan(single());assert.deepEqual(samples(good,0),samples(good,2));
 assert.deepEqual(samples(good,.25),samples(good,2.25));
});
test('optional bank palette affects straight RGB and alpha with loop-safe sampling',()=>{
 const c=single(),base=Scene.createPlan(c),original=base.frameAt(.5).sampleLayer('far-bank',256,256);
 for(const style of ['natural','stylized','magical']){
  c.appearance.bankPalette=Scene.bankPalette(style);const p=Scene.createPlan(c),rgba=p.frameAt(.5).sampleLayer('far-bank',256,256),expected=Colors.sample(c.appearance.bankPalette,.5);
  assert.deepEqual(rgba.slice(0,3),expected.slice(0,3));assert.ok(Math.abs(rgba[3]-original[3]*expected[3])<1e-12);
  assert.deepEqual(samples(p,0),samples(p,2));
 }
 c.appearance.bankPalette.stops.forEach(s=>s.rgba[3]=0);assert.deepEqual(Scene.createPlan(c).frameAt(.5).samplePixel(256,256),[0,0,0,0]);
});
test('legacy settings retain constant appearance and invalid bindings fail closed',()=>{
 const c=single();delete c.appearance;const p=Scene.createPlan(c);assert.equal(p.settings.appearance,null);
 const explicit={...c,appearance:null};assert.deepEqual(samples(p,.8),samples(Scene.createPlan(explicit),.8));
 for(const mutate of [x=>x.appearance.fogDensityCurve.domain='particleAge',x=>x.appearance.verticalFalloffCurve.parameterKey='other',x=>x.appearance.extra=true,x=>x.appearance.fogDensityCurve.valueRange=[0,2],x=>x.appearance.bankPalette={bad:true},x=>{x.appearance.bankPalette=Scene.bankPalette('natural');delete x.appearance.bankPalette.stops[0].rgba[0];},x=>{x.appearance.bankPalette=Scene.bankPalette('natural');delete x.appearance.bankPalette.stops[0];}]){
  const bad=single();mutate(bad);assert.throws(()=>Scene.createPlan(bad));
 }
});
