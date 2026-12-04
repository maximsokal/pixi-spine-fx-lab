'use strict';
// MOTION-M07 acceptance: primitive → v1 curve conversion, protected extrema, range and monotonic contracts.
const {test}=require('node:test'),A=require('node:assert/strict');
const B=require('../assets/template/src/motion-curve.js');
const C=require('../assets/template/src/curve-core.js');
const opts=(v={})=>({parameterKey:'motion',domain:'effectTime',inputUnit:'normalized-duration',valueUnit:'normalized',valueRange:[-2,2],defaultValue:0,monotonic:false,tolerance:.01,protectedSeconds:[],...v});
const near=(a,b,e=1e-9)=>A.ok(Math.abs(a-b)<=e,`${a} != ${b} (tol ${e})`);
function audit(r,oracle,duration,tolerance){
 A.deepEqual(C.deserialize(C.serialize(r.curve)),r.curve);
 A.ok(r.curve.keys.length>=2&&r.curve.keys.length<=64);
 A.ok(r.diagnostics.errorBound<=tolerance);
 let err=0;for(let i=0;i<=4096;i++){const t=duration*i/4096,x=r.curve.inputUnit==='seconds'?t:t/duration;err=Math.max(err,Math.abs(C.evaluate(r.curve,x)-oracle(t)));}
 A.ok(err<=r.diagnostics.errorBound+1e-10,`independent error ${err} exceeds ${r.diagnostics.errorBound}`);
 A.ok(r.diagnostics.measuredMaxError<=r.diagnostics.errorBound);
}
const derivative=(f,t,h=1e-6)=>(f(t+h)-f(t-h))/(2*h);
function extremaTimes(f,from,to,n=4096){
 const out=[];let a=from+1e-9,b=from+(to-from)/n,da=derivative(f,a),db=derivative(f,b);
 for(let i=1;i<n;i++){
  a=b;b=from+(i+1)*(to-from)/n;da=db;db=derivative(f,b);
  if(da===0||da*db<0){
   let lo=a,hi=b,dlo=da;
   for(let k=0;k<80;k++){const m=(lo+hi)/2,dm=derivative(f,m);if((dlo<0)!==(dm<0))hi=m;else{lo=m;dlo=dm;}}
   out.push((lo+hi)/2);
  }
 }
 return out;
}
function assertProtected(r,oracle,duration){
 for(const t of extremaTimes(oracle,0,duration)){
  const x=r.curve.inputUnit==='seconds'?t:t/duration;
  const key=r.curve.keys.find(k=>Math.abs(k.x-x)<1e-5);
  A.ok(key,`missing protected extremum key at ${t}`);
  A.ok(Math.abs(key.y-oracle(t))<1e-6,`extremum ${t}: ${key.y} != ${oracle(t)}`);
 }
}
const elasticValue=(s,t)=>{
 const {durationSeconds:d,cycles,restitution,overshoot}=s;
 if(d===0)return t<=0?0:1;
 const u=Math.min(1,t/d),q=1-u,attenuation=restitution===1?0:-Math.log(restitution)*cycles,angle=2*Math.PI*cycles,offset=1-overshoot;
 return 1-q*q*Math.exp(-attenuation*u)*(offset+overshoot*Math.cos(angle*u));
};
const springValue=(frequencyHz,dampingRatio,x,v,t)=>{
 const w=2*Math.PI*frequencyHz,a=dampingRatio*w,delta=w*Math.sqrt(Math.abs((1-dampingRatio)*(1+dampingRatio)));
 if(t===0)return x;
 if(dampingRatio<1){const decay=Math.exp(-a*t);return decay*(x*Math.cos(delta*t)+(v+a*x)*Math.sin(delta*t)/delta);}
 if(dampingRatio===1){const decay=Math.exp(-a*t);return decay*(x+(v+a*x)*t);}
 const slow=Math.exp((-w*w/(a+delta))*t),fast=Math.exp((-a-delta)*t),c=(slow+fast)/2,sh=slow*(-Math.expm1(-2*delta*t))/(2*delta);
 return x*c+(v+a*x)*sh;
};
const followValue=(s,t)=>{
 const d=s.durationSeconds;if(d===0)return 0;
 const u=Math.min(1,t/d),q=springValue(s.frequencyHz,s.dampingRatio,s.amplitude,s.initialVelocity,u*d);
 if(s.fadeFraction===0||u<=1-s.fadeFraction)return q;
 const v=(u-(1-s.fadeFraction))/s.fadeFraction,fade=(1-v)*(1-v)*(1+2*v);
 return q*fade;
};
const smooth=u=>u*u*(3-2*u);
const anticipationValue=(s,t)=>{
 const d=s.durationSeconds;if(d===0)return t<=0?0:1;
 const u=Math.min(1,t/d),hold=s.anticipationSeconds;
 if(hold===0)return smooth(u);
 if(t<=hold)return -s.amplitude*smooth(t/hold);
 const q=(Math.min(t,d)-hold)/(d-hold);
 return -s.amplitude+(1+s.amplitude)*smooth(q);
};
const breathingValue=(s,t)=>{
 const phase=(((t%s.periodSeconds)/s.periodSeconds)+s.phaseCycles)%1;
 return s.center+s.amplitude*Math.cos(2*Math.PI*phase);
};

test('elastic conversion protects every local extremum and meets the oracle',()=>{
 const s={durationSeconds:2,cycles:3,restitution:.5,overshoot:1};
 const r=B.convertPrimitive({type:'elastic',...s},opts());
 audit(r,t=>elasticValue(s,t),2,.01);
 assertProtected(r,t=>elasticValue(s,t),2);
 A.deepEqual(B.convertPrimitive({type:'elastic',...s},opts()),r);
 A.equal(r.diagnostics.loopDurationSeconds,null);
});

test('follow-through conversion protects extrema and the fade breakpoint',()=>{
 const s={durationSeconds:2,frequencyHz:2,dampingRatio:.3,amplitude:1,initialVelocity:0,fadeFraction:.5};
 const r=B.convertPrimitive({type:'followThrough',...s},opts({tolerance:.005}));
 audit(r,t=>followValue(s,t),2,.005);
 assertProtected(r,t=>followValue(s,t),2);
 A.ok(r.curve.keys.some(k=>k.x===.5),'fade start must be a key');
 A.equal(r.diagnostics.loopDurationSeconds,null);
});

test('anticipation is an exact cubic with the dip protected',()=>{
 const s={durationSeconds:1,anticipationSeconds:.25,amplitude:.4};
 const r=B.convertPrimitive({type:'anticipation',...s},opts());
 audit(r,t=>anticipationValue(s,t),1,.01);
 const key=r.curve.keys.find(k=>k.x===.25);
 A.ok(key);near(key.y,-.4,1e-12);
 A.ok(r.diagnostics.errorBound<1e-8,`cubic should be near exact, got ${r.diagnostics.errorBound}`);
});

test('breathing extrema are exact keys and whole periods report a loop',()=>{
 const s={durationSeconds:4,periodSeconds:2,center:1,amplitude:.5,phaseCycles:.125};
 const r=B.convertPrimitive({type:'breathing',...s},opts({valueRange:[0,2],tolerance:.001}));
 audit(r,t=>breathingValue(s,t),4,.001);
 for(let m=0;m<2;m++)for(const k of [0,1]){
  const t=(m+k/2-.125)*2;if(!(t>0&&t<4))continue;
  const key=r.curve.keys.find(x=>Math.abs(x.x-t/4)<1e-12);
  A.ok(key,`missing breathing extremum at ${t}`);A.equal(key.y,k?0.5:1.5);
 }
 A.equal(r.diagnostics.loopDurationSeconds,2);
 const partial=B.convertPrimitive({type:'breathing',...s,durationSeconds:3},opts({valueRange:[0,2],tolerance:.001}));
 A.equal(partial.diagnostics.loopDurationSeconds,null);
});

test('value range is audited, never silently clamped',()=>{
 const breathing={type:'breathing',durationSeconds:2,periodSeconds:2,center:1,amplitude:.5,phaseCycles:0};
 const elastic={type:'elastic',durationSeconds:1,cycles:3,restitution:.5,overshoot:1};
 A.throws(()=>B.convertPrimitive(breathing,opts({valueRange:[0,1.2]})),/range/i);
 A.throws(()=>B.convertPrimitive(elastic,opts({valueRange:[0,1]})),/range/i);
 A.throws(()=>B.convertPrimitive(breathing,opts({valueRange:[0,2],defaultValue:3})),/range/i);
 const r=B.convertPrimitive(breathing,opts({valueRange:[.5,1.5],defaultValue:1}));
 A.equal(r.curve.clamp,'hold');
 A.ok(r.curve.keys.every(k=>k.y>=.5&&k.y<=1.5&&[k.in?.[1]??k.y,k.out?.[1]??k.y].every(y=>y>=.5&&y<=1.5)));
});

test('monotonic time warps reject non-monotonic primitives',()=>{
 const m=o=>opts({monotonic:true,...o});
 A.throws(()=>B.convertPrimitive({type:'elastic',durationSeconds:1,cycles:3,restitution:.5,overshoot:1},m()),/monotonic/i);
 A.throws(()=>B.convertPrimitive({type:'anticipation',durationSeconds:1,anticipationSeconds:.25,amplitude:.4},m()),/monotonic/i);
 A.throws(()=>B.convertPrimitive({type:'breathing',durationSeconds:2,periodSeconds:2,center:1,amplitude:.5,phaseCycles:0},m({valueRange:[0,2]})),/monotonic/i);
 A.throws(()=>B.convertPrimitive({type:'followThrough',durationSeconds:2,frequencyHz:2,dampingRatio:.3,amplitude:1,initialVelocity:0,fadeFraction:0},m()),/monotonic/i);
 const e=B.convertPrimitive({type:'elastic',durationSeconds:1,cycles:3,restitution:.5,overshoot:0},m());
 A.equal(e.curve.monotonic,true);
 const b=B.convertPrimitive({type:'breathing',durationSeconds:2,periodSeconds:2,center:1,amplitude:0,phaseCycles:0},m({valueRange:[0,2]}));
 A.equal(b.curve.keys.length,2);
 const f=B.convertPrimitive({type:'followThrough',durationSeconds:1,frequencyHz:1,dampingRatio:1,amplitude:-1,initialVelocity:0,fadeFraction:0},m());
 A.equal(f.curve.monotonic,true);
});

test('zero durations are rejected with a clear error',()=>{
 for(const input of [
  {type:'elastic',durationSeconds:0,cycles:3,restitution:.5,overshoot:1},
  {type:'followThrough',durationSeconds:0,frequencyHz:2,dampingRatio:.3,amplitude:1,initialVelocity:0,fadeFraction:.5},
  {type:'anticipation',durationSeconds:0,anticipationSeconds:0,amplitude:1},
  {type:'breathing',durationSeconds:0,periodSeconds:2,center:1,amplitude:.5,phaseCycles:0},
 ])A.throws(()=>B.convertPrimitive(input,opts()),/duration/i);
});

test('extreme durations, disabled amplitudes and the 64-key budget',()=>{
 const long=B.convertPrimitive({type:'elastic',durationSeconds:3600,cycles:.25,restitution:.5,overshoot:1},opts());
 A.ok(long.curve.keys.length<=64);A.equal(long.curve.keys[0].y,0);A.equal(long.curve.keys.at(-1).y,1);
 const tiny=B.convertPrimitive({type:'elastic',durationSeconds:1e-9,cycles:3,restitution:.5,overshoot:1},opts());
 A.ok(tiny.curve.keys.every(k=>Number.isFinite(k.x)&&Number.isFinite(k.y)));
 const disabled=B.convertPrimitive({type:'breathing',durationSeconds:2,periodSeconds:2,center:.5,amplitude:0,phaseCycles:0},opts({valueRange:[0,1]}));
 A.equal(disabled.curve.keys.length,2);A.ok(disabled.curve.keys.every(k=>k.y===.5));
 A.throws(()=>B.convertPrimitive({type:'elastic',durationSeconds:1,cycles:100,restitution:.5,overshoot:1},opts({tolerance:.1})),/extrema|64/);
 A.throws(()=>B.convertPrimitive({type:'breathing',durationSeconds:100,periodSeconds:1,center:0,amplitude:1,phaseCycles:0},opts()),/extrema|64/);
 A.throws(()=>B.convertPrimitive({type:'followThrough',durationSeconds:60,frequencyHz:20,dampingRatio:.3,amplitude:1,initialVelocity:0,fadeFraction:0},opts({tolerance:.1})),/extrema|64/);
});

test('protected seconds and input units are honored without mutation',()=>{
 const input={type:'elastic',durationSeconds:2,cycles:3,restitution:.5,overshoot:1};
 const before=JSON.stringify(input);
 const r=B.convertPrimitive(input,opts({protectedSeconds:[.317]}));
 A.equal(JSON.stringify(input),before);
 A.ok(r.curve.keys.some(k=>Math.abs(k.x-.317/2)<1e-12));
 const seconds=B.convertPrimitive(input,opts({inputUnit:'seconds'}));
 A.deepEqual(seconds.curve.inputRange,[0,2]);
 A.equal(seconds.curve.keys.at(-1).x,2);
});

test('primitive inputs and options are strictly validated',()=>{
 for(const bad of [
  {type:'unknown',durationSeconds:1},
  {type:'elastic',durationSeconds:1,cycles:3,restitution:.5},
  {type:'elastic',durationSeconds:1,cycles:3,restitution:.5,overshoot:1,extra:1},
  {type:'breathing',periodSeconds:2,center:1,amplitude:.5,phaseCycles:0},
  {type:'breathing',durationSeconds:3601,periodSeconds:2,center:1,amplitude:.5,phaseCycles:0},
  {type:'elastic',durationSeconds:NaN,cycles:3,restitution:.5,overshoot:1},
 ])A.throws(()=>B.convertPrimitive(bad,opts()));
 const breathing={type:'breathing',durationSeconds:2,periodSeconds:2,center:1,amplitude:.5,phaseCycles:0};
 for(const bad of [{valueUnit:'pixels'},{parameterKey:'transitionProgress'},{protectedSeconds:[2.1]},{tolerance:0},{unknown:1}])A.throws(()=>B.convertPrimitive(breathing,opts(bad)));
});
