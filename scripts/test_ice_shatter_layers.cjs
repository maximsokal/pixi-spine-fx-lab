'use strict';
const A=require('node:assert/strict'),{test}=require('node:test'),Core=require('../assets/ice-shatter/src/shatter-core.js'),Author=require('../assets/ice-shatter/src/shatter-authoring.js'),L=require('../assets/ice-shatter/src/shatter-layers.js');
const near=(a,b)=>A.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
function plan(change=()=>{},settings={},authoring=Author.defaults()){const d=L.defaults();change(d);return L.compile({...Core.defaults(),...settings},authoring,d);}
test('stress cracks precede shatter, flash is bounded, all layers terminate',()=>{
 const p=plan(d=>d.layers.mist.enabled=true,{staggerFrames:0});A.deepEqual(Object.keys(p.sample(0)),L.IDS);A.ok(Object.values(p.sample(0)).every(a=>a.length===0));
 const a=p.sample(1/60);A.ok(a.cracks.length>0);A.equal(a.large.length,0);A.equal(a.flash.length,0);
 const b=p.sample(3/60);A.equal(b.large.length,25);A.equal(b.flash.length,1);A.ok(b.cracks.length>1);
 A.equal(p.sample(9/60).cracks.length,0);A.equal(p.sample(9/60).flash.length,0);A.ok(p.sample(18/60).fine.length>0);A.ok(p.sample(18/60).mist.length>0);
 A.ok(Object.values(p.sample(Core.END)).every(a=>a.length===0));
});
test('fracture reveal follows true authored path and offsets independently',()=>{
 const a=Author.defaults();a.path={schemaVersion:1,closed:false,segments:[{p0:[0,0],p1:[0,0],p2:[0,0],p3:[300,0]}]};
 const p=plan(()=>{}, {},a),q=plan(d=>{d.layers.cracks.x=12;d.layers.cracks.y=-7;}, {},a);
 const b=p.sample(1/60),c=q.sample(1/60);near(b.cracks[0].points.at(-1)[0],356);near(b.cracks[0].points.at(-1)[1],256);
 for(let i=0;i<b.cracks[0].points.length;i++){near(c.cracks[0].points[i][0]-b.cracks[0].points[i][0],12);near(c.cracks[0].points[i][1]-b.cracks[0].points[i][1],-7);}
 A.deepEqual(p.sample(.3).large,q.sample(.3).large);A.deepEqual(p.sample(.3).fine,q.sample(.3).fine);
});
test('independent layer toggles, visibility, opacity, seed, and offsets',()=>{
 const a=plan(d=>d.layers.mist.enabled=true),t=.12,base=a.sample(t);
 for(const id of L.IDS){for(const k of ['enabled','visible','opacity']){const p=plan(d=>{d.layers.mist.enabled=true;d.layers[id][k]=k==='opacity'?0:false;});const b=p.sample(t);A.equal(b[id].length,0);for(const other of L.IDS.filter(x=>x!==id))A.deepEqual(b[other],base[other]);}}
 const p=plan(d=>{d.layers.mist.enabled=true;d.layers.fine.seed=888;});for(const k of L.IDS.filter(x=>x!=='fine'))A.deepEqual(p.sample(.3)[k],a.sample(.3)[k]);A.notDeepEqual(p.sample(.3).fine,a.sample(.3).fine);
});
test('independent rate and interval selection, decaying emission and jitter replay',()=>{
 const p=plan(),q=plan(d=>{d.fine.rate=0;});A.ok(p.fineSchedule.length>0);A.equal(q.fineSchedule.length,0);
 const r=plan(d=>{d.fine.interval=.01;});A.deepEqual(r.fineSchedule,p.fineSchedule);
 const i=plan(d=>{d.fine.frequencySource='interval';d.fine.interval=.02;d.fine.rate=0;});A.ok(i.fineSchedule.length>0);
 const a=plan(d=>{d.fine.jitter=.3;}),b=plan(d=>{d.fine.jitter=.3;});A.deepEqual(a.fineSchedule,b.fineSchedule);A.notDeepEqual(a.fineSchedule,p.fineSchedule);
 A.ok(a.fineSchedule.every((t,n,v)=>t>=3/60&&t<=21/60+1e-9&&(n===0||t>v[n-1])));
});
test('straight RGBA palette and layer opacity multiply alpha only once',()=>{
 const p=plan(d=>{d.layers.large.opacity=.5;d.layers.large.palette.stops=[{id:'single',position:0,rgba:[228,250,255,.4]}];},{staggerFrames:0});
 const a=p.sample(3/60).large;A.equal(a.length,25);for(const v of a){A.deepEqual(v.rgba,[228,250,255,.2]);A.ok(!Object.hasOwn(v,'alpha'));}
 const q=plan(d=>{d.layers.large.palette.stops=[{id:'single',position:0,rgba:[228,250,255,0]}];});A.equal(q.sample(.3).large.length,0);
});
test('per-layer delay uses local clock, seek and JSON snapshots remain deterministic',()=>{
 const p=plan(d=>{d.layers.large.delayFrames=4;d.layers.mist.enabled=true;},{staggerFrames:0});A.equal(p.sample(6/60).large.length,0);A.equal(p.sample(7/60).large.length,25);
 const a=p.sample(.3);p.sample(.5);p.sample(.1);A.deepEqual(p.sample(.3),a);a.large[0].vertices[0]=999;A.notDeepEqual(p.sample(.3),a);
 const q=L.compile(JSON.parse(JSON.stringify(p.settings)),JSON.parse(JSON.stringify(p.authoring)),JSON.parse(JSON.stringify(p.layerSettings)));A.deepEqual(q.sample(.3),p.sample(.3));A.ok(Object.isFrozen(p.layerSettings.layers.large.palette.stops[0].rgba));
});
test('strict schema, bounded primitive counts and terminal truncation',()=>{
 for(const edit of [d=>d.branchCount=17,d=>d.mistCount=49,d=>d.layers.large.opacity=2,d=>d.layers.large.delayFrames=40,d=>d.fine.rate=101,d=>d.fine.rateCurve.parameterKey='wrong',d=>d.layers.fine.palette.domain='effectTime',d=>delete d.layers.fine.palette.stops[0].rgba[1]])A.throws(()=>plan(edit));
 const p=plan(d=>{d.layers.mist.enabled=true;d.mistCount=48;d.branchCount=16;d.fine.rate=100;d.fine.rateCurve.keys[0].y=4;d.fine.rateCurve.keys[1].y=4;});for(let frame=0;frame<40;frame++){const o=p.sample(frame/60);A.ok(o.cracks.length<=17&&o.large.length<=140&&o.fine.length<=128&&o.flash.length<=1&&o.mist.length<=48);for(const l of Object.values(o))for(const v of l)A.ok(v.rgba.every(Number.isFinite)&&v.rgba[3]>0&&v.rgba[3]<=1);}
 const delayed=plan(d=>{d.layers.large.delayFrames=39;});A.equal(delayed.sample(38/60).large.length,0);A.throws(()=>delayed.sample(NaN));
});

test('every delayed layer has exact frame boundaries and immutable event metadata',()=>{
 for(let delay=0;delay<=35;delay++){const p=plan(d=>{d.layers.large.delayFrames=delay;d.layers.flash.delayFrames=delay;},{staggerFrames:0});A.equal(p.sample((delay+2)/60).large.length,0);A.equal(p.sample((delay+3)/60).large.length,25);A.equal(p.sample((delay+3)/60).flash.length,1);}
 const p=plan();A.ok(Object.isFrozen(p.fineSchedule));A.throws(()=>p.fineSchedule.push(1));
 const a=p.sample(3/60).cracks,trunk=a[0];for(const b of a.slice(1))A.ok(trunk.points.some(v=>Math.hypot(v[0]-b.points[0][0],v[1]-b.points[0][1])<1e-8));
 const q=Author.compile(Core.defaults(),Author.defaults());A.deepEqual(p.sample(.3).large.map(({rgba,...v})=>v),q.sample(.3).filter(v=>v.alpha>0&&v.scale>0).map(({alpha,...v})=>v));
});
