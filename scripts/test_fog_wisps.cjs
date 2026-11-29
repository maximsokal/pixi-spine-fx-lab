'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const W=()=>require('../assets/rolling-fog/src/fog-wisps.js');
const S=require('../assets/rolling-fog/src/fog-scene.js');
function fixture(){const c=S.defaults();c.layers=[{...c.layers[3],enabled:true,x:0,y:0,alpha:1}];c.wisps=W().defaults();return c;}
const constant=(curve,y)=>({...curve,keys:[{id:'start',x:0,y,mode:'linear'},{id:'end',x:1,y,mode:'linear'}]});
function schedule(c){return S.createPlan(c).wispSchedule('tendril');}
test('rate curve changes timestamps independently of spatial spacing and flow',()=>{
 const c=fixture(),a=schedule(c);assert.ok(a.events.length>0);assert.ok(a.arcErrorBound<=.25);
 const d=structuredClone(c);d.appearance.fogDensityCurve=constant(d.appearance.fogDensityCurve,1);const b=schedule(d);
 assert.ok(b.events.length>a.events.length);assert.deepEqual(a.sites,b.sites);
 d.wisps.spacingPx=40;const e=schedule(d);assert.deepEqual(b.events.map(x=>x.time),e.events.map(x=>x.time));assert.notDeepEqual(b.sites,e.sites);
 d.flowSpeed=0;assert.deepEqual(schedule(d),e);
});
test('arc-length spacing is exact without jitter; random and clustered are seeded',()=>{
 const c=fixture();c.wisps.spatialJitter=0;const a=schedule(c);assert.ok(a.sites.length>3);
 for(let i=0;i<a.sites.length;i++)assert.ok(Math.abs(a.sites[i].distance-(i+1)*25)<1e-9);
 for(const mode of ['random','clustered']){c.wisps.spatialMode=mode;const b=schedule(c);assert.deepEqual(b,schedule(c));assert.notDeepEqual(a.sites,b.sites);}
 c.wisps.spatialMode='random';c.layers[0].seed++;assert.notDeepEqual(schedule(c).sites,a.sites);
});
test('spatial curve overrides base spacing without changing time schedule',()=>{
 const c=fixture(),a=schedule(c);c.wisps.spacingCurve={schemaVersion:1,parameterKey:'spacingPx',domain:'pathPosition',inputUnit:'normalized-path',valueUnit:'px',inputRange:[0,1],valueRange:[1,100],defaultValue:40,clamp:'hold',monotonic:false,keys:[{id:'start',x:0,y:40,mode:'linear'},{id:'end',x:1,y:40,mode:'linear'}]};
 const b=schedule(c);assert.notDeepEqual(a.sites,b.sites);assert.deepEqual(a.events.map(x=>x.time),b.events.map(x=>x.time));
 c.wisps.spacingPx=10;assert.deepEqual(b,schedule(c));
});
test('particle-age alpha and palette visibly affect actual sampled pixels',()=>{
 const c=fixture(),p=S.createPlan(c),t=.8,frame=p.frameAt(t),particles=frame.wispParticles('tendril');assert.ok(particles.length>0);
 const w=particles.find(x=>x.rgba[3]>0);assert.ok(w);const baseline=structuredClone(c);baseline.wisps=null;
 const xy=[256+w.x,256+w.y];assert.notDeepEqual(frame.samplePixel(...xy),S.createPlan(baseline).frameAt(t).samplePixel(...xy));
 c.wisps.wispAlphaCurve=constant(c.wisps.wispAlphaCurve,0);assert.deepEqual(S.createPlan(c).frameAt(t).samplePixel(...xy),S.createPlan(baseline).frameAt(t).samplePixel(...xy));
 c.wisps=W().defaults();c.wisps.palette.stops.forEach(s=>s.rgba=[255,0,0,1]);const red=S.createPlan(c).frameAt(t).wispParticles('tendril');assert.ok(red.every(w=>Math.abs(w.rgba[0]-255)<1e-9&&w.rgba[1]===0&&w.rgba[2]===0));
});
test('loop pre-roll is deterministic and one-shot is causal and terminal-transparent',()=>{
 const c=fixture(),p=S.createPlan(c);for(const t of [0,1/60,.4,.8,1.9]){const a=p.frameAt(t);p.frameAt(1.7);assert.deepEqual(a.wispParticles('tendril'),p.frameAt(t+2).wispParticles('tendril'));assert.deepEqual(a.rasterize(16,16),p.frameAt(t+2).rasterize(16,16));}
 c.mode='oneShot';c.durationFrames=40;c.layers[0].timeOffsetFrames=-10;const one=S.createPlan(c);for(const t of [0,39/60,1]){assert.deepEqual(one.frameAt(t).wispParticles('tendril'),[]);assert.ok(one.frameAt(t).rasterize(8,8).every(v=>v===0));}
});
test('layer toggles and missing anchor hide wisps and never perturb siblings',()=>{
 const c=fixture();c.layers.push({...structuredClone(c.layers[0]),id:'other',seed:2});const p=S.createPlan(c),original=p.frameAt(.8).wispParticles('other');assert.ok(original.length);
 c.layers[0].enabled=false;let f=S.createPlan(c).frameAt(.8);assert.deepEqual(f.wispParticles('tendril'),[]);assert.deepEqual(f.wispParticles('other'),original);
 c.layers[0].enabled=true;c.layers[0].anchor.type='bone';c.layers[0].anchor.name='hip';f=S.createPlan(c).frameAt(.8);assert.deepEqual(f.wispParticles('tendril'),[]);assert.deepEqual(f.wispParticles('other'),original);
});
test('strict budgets, legacy presets, and invalid settings',()=>{
 const c=fixture();const p=S.createPlan(c);assert.deepEqual(S.createPlan(JSON.parse(JSON.stringify(p.settings))).settings,p.settings);assert.ok(Object.isFrozen(p.settings.wisps.palette.stops[0]));
 for(const mutate of [x=>x.wisps.baseRate=NaN,x=>x.wisps.lifeFrames=61,x=>x.wisps.spatialJitter=.5,x=>x.wisps.wispAlphaCurve.domain='effectTime',x=>x.wisps.extra=true,x=>{x.durationFrames=3600;x.wisps.baseRate=40;}]){const bad=fixture();mutate(bad);assert.throws(()=>S.createPlan(bad));}
 delete c.wisps;assert.equal(S.createPlan(c).settings.wisps,null);
 const max=fixture();max.wisps.baseRate=40;max.wisps.lifeFrames=60;max.layers=Array.from({length:8},(_,i)=>({...max.layers[0],id:'wisp-'+i}));const frame=S.createPlan(max).frameAt(.9);assert.ok(max.layers.reduce((sum,l)=>sum+frame.wispParticles(l.id).length,0)<=320);
});
