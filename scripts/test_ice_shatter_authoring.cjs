'use strict';
const A=require('node:assert/strict'),{test}=require('node:test'),Core=require('../assets/ice-shatter/src/shatter-core.js'),Fx=require('../assets/ice-shatter/src/shatter-authoring.js'),Curves=require('../assets/template/src/curve-core.js');
const near=(a,b,t=1e-7)=>A.ok(Math.abs(a-b)<=t,`${a} != ${b}`);
const compile=(settings={},authoring={})=>Fx.compile({...Core.defaults(),...settings},{...Fx.defaults(),...authoring});
function line(length,closed=false){return {schemaVersion:1,closed,segments:[{p0:[0,0],p1:[length/3,0],p2:[2*length/3,0],p3:[length,0]}]};}
test('physical gap, origin, count and seeded placement are independent from trajectory',()=>{
 const p=compile({count:5,staggerFrames:0,speedPxPerSec:0,gravityPxPerSec2:0},{path:line(100)});near(p.pathLengthPx,100);A.ok(p.arcErrorBoundPx<=.25);
 p.shards.forEach((s,i)=>{near(s.pathDistancePx,(i+1)*10);near(s.offsetX,(i+1)*10);near(s.offsetY,0);});
 p.sample(3/60).forEach((s,i)=>{near(s.x,256+(i+1)*10);near(s.y,256);});
 const q=compile({count:5,staggerFrames:0,speedPxPerSec:850,gravityPxPerSec2:1000},{path:line(100)});A.deepEqual(q.shards.map(s=>s.pathDistancePx),p.shards.map(s=>s.pathDistancePx));
 const g=compile({count:5,staggerFrames:0},{path:line(100),fractureGapPx:15});g.shards.forEach((s,i)=>near(s.pathDistancePx,(i+1)*15));
});
test('spacing curve and jitter obey the independent minimum gap',()=>{
 const c=Fx.defaultCurve('spacingCurve');c.keys[0].y=20;c.keys[1].y=20;
 const a=compile({count:4},{path:line(150),spacingCurve:c});a.shards.forEach((s,i)=>near(s.pathDistancePx,(i+1)*20));
 const b=compile({count:10,seed:7},{path:line(300),fractureGapPx:10,minGapPx:9,jitter:.45}),d=compile({count:10,seed:7},{path:line(300),fractureGapPx:10,minGapPx:9,jitter:.45});A.deepEqual(b.shards,d.shards);
 let prev=0;for(const s of b.shards){A.ok(s.pathDistancePx-prev>=9-1e-9);A.ok(s.pathDistancePx-prev<=14.5+1e-9);prev=s.pathDistancePx;}
 A.notDeepEqual(b.shards,compile({count:10,seed:8},{path:line(300),fractureGapPx:10,minGapPx:9,jitter:.45}).shards);
});
test('curved path is sampled by distance rather than cubic parameter or vertex count',()=>{
 const p=compile({count:5},{path:{schemaVersion:1,closed:false,segments:[{p0:[0,0],p1:[0,0],p2:[0,0],p3:[100,0]}]}});
 p.shards.forEach((s,i)=>near(s.offsetX,(i+1)*10));
 const q=compile({count:4},{path:{schemaVersion:1,closed:false,segments:[{p0:[0,0],p1:[0,80],p2:[80,80],p3:[80,0]}]}});A.ok(q.arcErrorBoundPx<=.25);A.ok(q.shards.every(s=>s.offsetY>0));
});
test('capacity and closed seam never silently duplicate fragments',()=>{
 A.throws(()=>compile({count:4},{path:line(30)}),/capacity/);A.throws(()=>compile({count:3},{path:line(0)}),/capacity/);
 const p=compile({count:5},{path:line(30,true)});A.deepEqual(p.shards.map(s=>s.pathDistancePx),[10,20,30,40,50]);A.throws(()=>compile({count:6},{path:line(30,true)}),/capacity/);
});
test('expansion curve controls velocity displacement only; gravity retains its units',()=>{
 const p=compile({count:3,staggerFrames:0,gravityPxPerSec2:300}),t=5/60,s=p.shards[0],a=p.sample(t)[0],dt=t-3/60,m=Curves.evaluate(p.authoring.expansion,t/Core.END);
 near(a.x,256+s.offsetX+s.vx*dt*m);near(a.y,256+s.offsetY+s.vy*dt*m+150*dt*dt);
 const curve=Fx.defaultCurve('expansion');curve.keys=[{id:'start',x:0,y:0,mode:'stepped'},{id:'end',x:1,y:1,mode:'linear'}];const q=compile({count:3,staggerFrames:0,gravityPxPerSec2:300},{expansion:curve});
 near(q.sample(t)[0].x,256+s.offsetX);near(q.sample(t)[0].y,256+s.offsetY+150*dt*dt);A.deepEqual(q.shards,p.shards);
});
test('age curves use shared Bezier/step evaluation and preserve snapshots across seek',()=>{
 const size=Fx.defaultCurve('size');size.keys=[{id:'start',x:0,y:.5,mode:'bezier',out:[.25,.9]},{id:'end',x:1,y:1,mode:'linear',in:[.75,.9]}];
 const alpha=Fx.defaultCurve('alpha');alpha.keys=[{id:'start',x:0,y:.2,mode:'stepped'},{id:'end',x:1,y:0,mode:'linear'}];const p=compile({staggerFrames:0},{size,alpha}),t=.3,age=(t-3/60)/(Core.END-3/60),a=p.sample(t);
 a.forEach(s=>{near(s.scale,Curves.evaluate(size,age));near(s.alpha,.2);});p.sample(.6);p.sample(.1);A.deepEqual(p.sample(t),a);size.keys[0].y=.9;alpha.keys[0].y=.8;a[0].vertices.fill(0);A.notDeepEqual(p.sample(t),a);near(p.sample(t)[0].alpha,.2);A.ok(Object.isFrozen(p.authoring.size.keys[0].out));A.deepEqual(p.sample(Core.END),[]);
});
test('preset round-trip, sparse input, curve binding and endpoint validation',()=>{
 const p=compile(),q=Fx.compile(JSON.parse(JSON.stringify(p.settings)),JSON.parse(JSON.stringify(p.authoring)));A.deepEqual(p.sample(.35),q.sample(.35));
 for(const patch of [{fractureGapPx:0},{fractureGapPx:71},{minGapPx:11},{jitter:.46},{extra:1},{size:Fx.defaultCurve('alpha')},{spacingCurve:Fx.defaultCurve('size')},{path:{...line(100),segments:Array(1)}}])A.throws(()=>compile({},patch));
 const a=Fx.defaultCurve('alpha');a.keys.at(-1).y=.1;A.throws(()=>compile({},{alpha:a}),/endpoint/);
 const e=Fx.defaultCurve('expansion');e.keys[0].y=.1;A.throws(()=>compile({},{expansion:e}),/endpoint/);
 const s=Fx.defaultCurve('size');delete s.keys[1];A.throws(()=>compile({},{size:s}),/sparse/);
});

test('capacity diagnostic uses identical seeded placement, reports cap and permits atomic count/gap edits',()=>{
 const settings=Core.defaults(),authoring=Fx.defaults(),a=Fx.inspectCapacity(settings,authoring);A.equal(a.capacity,30);near(a.lengthPx,300);A.throws(()=>Fx.compile({...settings,count:140},authoring),/capacity/);
 const edited={...authoring,fractureGapPx:2,minGapPx:1},c=Fx.inspectCapacity({...settings,count:140},edited);A.equal(c.capacity,140);A.equal(c.capped,true);const p=Fx.compile({...settings,count:140},edited);A.deepEqual(p.shards.map(s=>s.pathDistancePx),c.points.map(q=>q.distance));
 for(const seed of [0,1,42,-42,2147483647]){const s={...settings,seed,count:10},x={...authoring,jitter:.45,minGapPx:8};const info=Fx.inspectCapacity(s,x),plan=Fx.compile(s,x);A.deepEqual(plan.shards.map(q=>[q.offsetX,q.offsetY,q.pathDistancePx]),info.points.slice(0,10).map(q=>[q.x,q.y,q.distance]));A.ok(Object.isFrozen(info.points));}
 const closed=Fx.inspectCapacity(settings,{...authoring,path:line(30,true)});A.equal(closed.capacity,5);A.throws(()=>Fx.inspectCapacity(settings,{...authoring,minGapPx:11}));
});
