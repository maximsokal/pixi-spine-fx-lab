'use strict';
const A=require('node:assert/strict'),{test}=require('node:test'),F=require('../assets/ice-shatter/src/shatter-core.js');
const close=(a,b)=>A.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`);
const plan=patch=>F.compile({...F.defaults(),...patch});
test('40-frame authored timing and bounded independent stagger',()=>{
 const p=plan({count:140});A.equal(F.FRAMES,40);A.equal(F.END,39/60);A.equal(p.sample(2/60).length,0);A.equal(p.sample(9/60).length,140);A.deepEqual(p.sample(F.END),[]);
 const births=new Set(p.shards.map(s=>s.birthFrame));A.equal(births.size,7);for(const s of p.shards)A.ok(s.birthFrame>=3&&s.birthFrame<=9);
 const q=plan({staggerFrames:0});A.equal(q.sample(3/60).length,25);A.equal(q.sample(3/60-1e-6).length,0);
});
test('convex angular geometry, centered vertices and bounded size',()=>{
 for(const sizePx of [3,14,45])for(const s of plan({count:140,sizePx}).shards){const [x,y,u,v,w,z]=s.vertices;close(x+u+w,0);close(y+v+z,0);A.ok((u-x)*(z-y)-(v-y)*(w-x)>0);close(Math.max(Math.hypot(x,y),Math.hypot(u,v),Math.hypot(w,z)),sizePx/2);}
 A.equal(plan({count:3}).shards.length,3);A.notDeepEqual(plan({seed:1}).shards,plan({seed:2}).shards);
});
test('analytic motion, independent gravity, velocity and rotation',()=>{
 const p=plan({staggerFrames:0,gravityPxPerSec2:300}),t=15/60,dt=t-3/60,s=p.shards[0],a=p.sample(t)[0];close(a.x,256+s.vx*dt);close(a.y,256+s.vy*dt+150*dt*dt);close(a.rotation,s.rotation+s.omega*dt);
 const zero=plan({staggerFrames:0,speedPxPerSec:0,angularVelocityDegPerSec:0,gravityPxPerSec2:0});for(const v of zero.sample(t)){close(v.x,256);close(v.y,256);close(v.rotation,zero.shards[v.id].rotation);}
 const q=plan({staggerFrames:0,gravityPxPerSec2:0});close(a.y-q.sample(t)[0].y,150*dt*dt);A.deepEqual(p.shards,q.shards);
});
test('seek, snapshot isolation, seed and control independence',()=>{
 const input=F.defaults(),p=F.compile(input),a=p.sample(.4);p.sample(.1);p.sample(.6);A.deepEqual(p.sample(.4),a);input.seed=0;a[0].vertices.fill(0);A.notDeepEqual(p.sample(.4),a);A.deepEqual(p.sample(.4),plan().sample(.4));
 const shifted=plan({originX:300,originY:200});A.deepEqual(shifted.shards,p.shards);for(const [i,v] of shifted.sample(.4).entries()){close(v.x-p.sample(.4)[i].x,44);close(v.y-p.sample(.4)[i].y,-56);}
 const resized=plan({sizePx:28});for(const [i,s] of resized.shards.entries()){const old=p.shards[i];A.equal(s.birthFrame,old.birthFrame);A.equal(s.vx,old.vx);A.equal(s.omega,old.omega);s.vertices.forEach((v,j)=>close(v,old.vertices[j]*2));}
});
test('authored default size and alpha endpoints, finite extremes',()=>{
 const p=plan({count:140,staggerFrames:0,sizePx:45,speedPxPerSec:850,angularVelocityDegPerSec:720,gravityPxPerSec2:1000}),born=3/60,life=F.END-born;for(const a of p.sample(born)){close(a.scale,1);close(a.alpha,1);}
 close(p.sample(born+.65*life)[0].alpha,.8);close(p.sample(born+.75*life)[0].scale,.85);
 for(let frame=0;frame<39;frame++)for(const a of p.sample(frame/60)){A.ok(a.alpha>0&&a.alpha<=1);A.ok(a.scale>=.3&&a.scale<=1);for(const k of ['x','y','rotation','alpha','scale'])A.ok(Number.isFinite(a[k]));}
});
test('strict validation and fractional absolute time',()=>{
 for(const bad of [{count:2},{count:141},{sizePx:Infinity},{seed:1.5},{speedPxPerSec:-1},{angularVelocityDegPerSec:721},{gravityPxPerSec2:1001},{originX:-1},{originY:513},{staggerFrames:7},{extra:true}])A.throws(()=>plan(bad),/ICE-02/);
 const p=plan({staggerFrames:0});for(const t of [-1,NaN,Infinity,F.END+.01,'0'])A.throws(()=>p.sample(t),/ICE-02/);A.deepEqual(p.sample(3/60+1e-12),p.sample(3/60));A.notDeepEqual(p.sample(.101),p.sample(.1));
});
