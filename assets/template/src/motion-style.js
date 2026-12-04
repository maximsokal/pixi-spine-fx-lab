// MOTION-M13: named motion style profiles and game-FX motion presets.
// Pure frozen descriptors built on the FxMotion primitives; no renderer, clock or mutable RNG.
(function(root,make){'use strict';const api=Object.freeze(make(root.FxMotion||(typeof require==='function'?require('./motion-core.js'):null)));if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionStyle=api;})(globalThis,function(M){
 'use strict';
 if(!M||M.VERSION!==1)throw Error('Motion style requires FxMotion v1');
 const VERSION=1;
 const fail=m=>{throw new TypeError('Invalid FX motion style: '+m);};
 const plain=v=>v!==null&&typeof v==='object'&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
 function freezeDeep(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freezeDeep(x);Object.freeze(v);}return v;}
 function exactObject(o,keys,partial,where){
  if(!plain(o))fail(where+' must be a plain object');
  for(const k of Reflect.ownKeys(o)){if(typeof k!=='string'||!keys.includes(k))fail(where+' has unknown key '+String(k));}
  if(!partial)for(const k of keys)if(!Object.hasOwn(o,k))fail(where+' is missing '+k);
 }
 const num=(v,k,lo,hi)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<lo||v>hi)fail(k+' out of range');return v===0?0:v;};
 const integer=(v,k,lo,hi)=>{num(v,k,lo,hi);if(!Number.isSafeInteger(v))fail(k+' must be integer');return v;};
 // One range table for every primitive setting a style may carry. It mirrors the
 // documented FxMotion ranges; the primitives still re-validate when a sampler is built.
 const FIELDS=Object.freeze({
  spring:Object.freeze({frequencyHz:[.1,20],dampingRatio:[0,4],initialDisplacement:[-10,10],initialVelocity:[-100,100]}),
  elastic:Object.freeze({durationSeconds:[0,3600],cycles:[.25,100],restitution:[.001,1],overshoot:[0,2]}),
  followThrough:Object.freeze({durationSeconds:[0,3600],frequencyHz:[.1,20],dampingRatio:[0,4],amplitude:[-10,10],initialVelocity:[-100,100],fadeFraction:[0,1]}),
  anticipation:Object.freeze({durationSeconds:[0,3600],anticipationSeconds:[0,3600],amplitude:[0,10]}),
  breathing:Object.freeze({periodSeconds:[1e-6,3600],center:[-10,10],amplitude:[0,10],phaseCycles:[0,1]}),
  cascade:Object.freeze({lagSeconds:[0,10],jitterSeconds:[0,10]})
 });
 const BLOCKS=Object.freeze(Object.keys(FIELDS));
 // Style intent: snappy = short, high-frequency, quick decay; smooth = moderate
 // frequency with a soft settle; floaty = long, low-frequency, lightly damped;
 // weighty = slow, heavily damped mass with a pronounced anticipation.
 const styles={
  snappy:{spring:{frequencyHz:3.5,dampingRatio:.5,initialDisplacement:1,initialVelocity:0},elastic:{durationSeconds:.45,cycles:4,restitution:.4,overshoot:1.1},followThrough:{durationSeconds:.6,frequencyHz:4,dampingRatio:.45,amplitude:0,initialVelocity:1,fadeFraction:.55},anticipation:{durationSeconds:.3,anticipationSeconds:.08,amplitude:.2},breathing:{periodSeconds:1.2,center:1,amplitude:.15,phaseCycles:0},cascade:{lagSeconds:.025,jitterSeconds:0}},
  smooth:{spring:{frequencyHz:1.5,dampingRatio:.8,initialDisplacement:1,initialVelocity:0},elastic:{durationSeconds:.9,cycles:2.5,restitution:.55,overshoot:.6},followThrough:{durationSeconds:1.2,frequencyHz:1.8,dampingRatio:.7,amplitude:0,initialVelocity:1,fadeFraction:.6},anticipation:{durationSeconds:.6,anticipationSeconds:.16,amplitude:.12},breathing:{periodSeconds:2.4,center:1,amplitude:.2,phaseCycles:0},cascade:{lagSeconds:.06,jitterSeconds:0}},
  floaty:{spring:{frequencyHz:.8,dampingRatio:.35,initialDisplacement:1,initialVelocity:0},elastic:{durationSeconds:1.6,cycles:1.5,restitution:.7,overshoot:.5},followThrough:{durationSeconds:2,frequencyHz:.9,dampingRatio:.3,amplitude:0,initialVelocity:1,fadeFraction:.7},anticipation:{durationSeconds:1,anticipationSeconds:.3,amplitude:.08},breathing:{periodSeconds:3.2,center:1,amplitude:.25,phaseCycles:0},cascade:{lagSeconds:.1,jitterSeconds:0}},
  weighty:{spring:{frequencyHz:1.1,dampingRatio:.95,initialDisplacement:1,initialVelocity:0},elastic:{durationSeconds:1.1,cycles:2,restitution:.35,overshoot:.4},followThrough:{durationSeconds:1.4,frequencyHz:1.2,dampingRatio:.85,amplitude:0,initialVelocity:1,fadeFraction:.5},anticipation:{durationSeconds:.7,anticipationSeconds:.24,amplitude:.35},breathing:{periodSeconds:2.8,center:1,amplitude:.12,phaseCycles:0},cascade:{lagSeconds:.08,jitterSeconds:0}}
 };
 const STYLE_NAMES=Object.freeze(Object.keys(styles));
 function normalizeBlock(block,values){
  const fields=FIELDS[block],out={};
  for(const [k,[lo,hi]] of Object.entries(fields)){if(!Object.hasOwn(values,k))fail(block+'.'+k+' is required');out[k]=num(values[k],block+'.'+k,lo,hi);}
  if(block==='anticipation'&&out.durationSeconds>0&&out.anticipationSeconds>=out.durationSeconds)fail('anticipation.anticipationSeconds must be less than anticipation.durationSeconds');
  if(block==='breathing'&&out.phaseCycles===1)fail('breathing.phaseCycles must be less than 1');
  return Object.freeze(out);
 }
 function normalizeProfile(name,overrides){
  if(!STYLE_NAMES.includes(name))fail('unknown style '+name);
  const o=overrides===undefined?{}:overrides;
  exactObject(o,BLOCKS,true,'style overrides');
  const out={name};
  for(const block of BLOCKS){
   const ov=o[block]===undefined?{}:o[block];
   exactObject(ov,Object.keys(FIELDS[block]),true,block+' overrides');
   out[block]=normalizeBlock(block,{...styles[name][block],...ov});
  }
  return freezeDeep(out);
 }
 const STYLES=freezeDeep(Object.fromEntries(STYLE_NAMES.map(n=>[n,normalizeProfile(n,{})])));
 const PRIMARY_TYPES=Object.freeze(['spring','elastic','followThrough','anticipation','breathing']);
 const SECONDARY_FIELDS=Object.freeze({amplitude:[0,10],attenuation:[0,1]});
 // Game FX preset table: a style plus category-specific timing, element budget,
 // seeded stagger and primitive overrides. Overrides are partial blocks on top of the style.
 const presets={
  impact:{style:'snappy',durationSeconds:.45,elements:6,seed:101,primary:'elastic',secondary:{amplitude:1,attenuation:.65},overrides:{elastic:{cycles:5,restitution:.3,overshoot:1.2},anticipation:{amplitude:.18},breathing:{periodSeconds:.7,amplitude:.06}}},
  explosion:{style:'snappy',durationSeconds:.9,elements:10,seed:202,primary:'elastic',secondary:{amplitude:1.4,attenuation:.55},overrides:{elastic:{cycles:4,restitution:.25,overshoot:1.5},breathing:{periodSeconds:.5,amplitude:.1}}},
  magic:{style:'smooth',durationSeconds:1.6,elements:8,seed:303,primary:'followThrough',secondary:{amplitude:.8,attenuation:.7},overrides:{followThrough:{amplitude:0,initialVelocity:1,fadeFraction:.7},breathing:{periodSeconds:1.6,amplitude:.25}}},
  aura:{style:'smooth',durationSeconds:2.4,elements:4,seed:404,primary:'breathing',secondary:{amplitude:.5,attenuation:.8},overrides:{breathing:{periodSeconds:2.4,amplitude:.18}}},
  smoke:{style:'floaty',durationSeconds:3,elements:6,seed:505,primary:'breathing',secondary:{amplitude:.35,attenuation:.85},overrides:{breathing:{periodSeconds:1.6,amplitude:.3}}},
  water:{style:'floaty',durationSeconds:2.4,elements:8,seed:606,primary:'breathing',secondary:{amplitude:.4,attenuation:.8},overrides:{breathing:{periodSeconds:2,amplitude:.2}}},
  fire:{style:'snappy',durationSeconds:.8,elements:12,seed:707,primary:'breathing',secondary:{amplitude:.6,attenuation:.8},overrides:{breathing:{periodSeconds:.35,amplitude:.35}}},
  sparkle:{style:'snappy',durationSeconds:.7,elements:10,seed:808,primary:'elastic',secondary:{amplitude:.8,attenuation:.6},overrides:{elastic:{cycles:6,restitution:.45,overshoot:1}}},
  quake:{style:'weighty',durationSeconds:1.2,elements:6,seed:909,primary:'anticipation',secondary:{amplitude:1.2,attenuation:.7},overrides:{anticipation:{anticipationSeconds:.3,amplitude:.3},breathing:{periodSeconds:1.1,amplitude:.08}}},
  debris:{style:'weighty',durationSeconds:1.8,elements:8,seed:1010,primary:'followThrough',secondary:{amplitude:1,attenuation:.75},overrides:{followThrough:{frequencyHz:1.6,dampingRatio:.9,fadeFraction:.6}}}
 };
 const PRESET_NAMES=Object.freeze(Object.keys(presets));
 const PRESET_KEYS=Object.freeze(['durationSeconds','elements','seed','primary','secondary',...BLOCKS]);
 function normalizeSecondary(values){
  const out={};
  for(const [k,[lo,hi]] of Object.entries(SECONDARY_FIELDS))out[k]=num(values[k],'secondary.'+k,lo,hi);
  return Object.freeze(out);
 }
 function resolvePreset(name,overrides){
  if(!PRESET_NAMES.includes(name))fail('unknown preset '+name);
  const base=presets[name],o=overrides===undefined?{}:overrides;
  exactObject(o,PRESET_KEYS,true,'preset overrides');
  const durationSeconds=num(o.durationSeconds===undefined?base.durationSeconds:o.durationSeconds,'durationSeconds',.001,3600);
  const elements=integer(o.elements===undefined?base.elements:o.elements,'elements',1,64);
  const seed=integer(o.seed===undefined?base.seed:o.seed,'seed',-2147483648,2147483647);
  const primary=o.primary===undefined?base.primary:o.primary;
  if(!PRIMARY_TYPES.includes(primary))fail('unknown primary type '+primary);
  const secondaryInput=o.secondary===undefined?{}:o.secondary;
  exactObject(secondaryInput,Object.keys(SECONDARY_FIELDS),true,'secondary overrides');
  const secondary=normalizeSecondary({...base.secondary,...secondaryInput});
  const out={name,style:base.style,durationSeconds,elements,seed,primary,secondary};
  for(const block of BLOCKS){
   const ov=o[block]===undefined?{}:o[block];
   exactObject(ov,Object.keys(FIELDS[block]),true,block+' overrides');
   out[block]=normalizeBlock(block,{...STYLES[base.style][block],...(base.overrides[block]||{}),...ov});
  }
  return freezeDeep(out);
 }
 const PRESETS=freezeDeep(Object.fromEntries(PRESET_NAMES.map(n=>[n,resolvePreset(n,{})])));
 function buildPrimary(p){
  const durationSeconds=p.durationSeconds;
  if(p.primary==='elastic')return M.elastic({...p.elastic,durationSeconds});
  if(p.primary==='followThrough')return M.followThrough({...p.followThrough,durationSeconds});
  if(p.primary==='anticipation'){
   if(p.anticipation.anticipationSeconds>=durationSeconds)fail('anticipationSeconds must be less than the preset duration');
   return M.anticipation({...p.anticipation,durationSeconds});
  }
  if(p.primary==='breathing')return M.breathing(p.breathing);
  // The spring block is the same damped response as followThrough with no terminal fade.
  return M.followThrough({durationSeconds,frequencyHz:p.spring.frequencyHz,dampingRatio:p.spring.dampingRatio,amplitude:p.spring.initialDisplacement,initialVelocity:p.spring.initialVelocity,fadeFraction:0});
 }
 function compilePreset(name,overrides){
  const p=resolvePreset(name,overrides),durationSeconds=p.durationSeconds;
  const primary=buildPrimary(p);
  const cascade=M.cascade({count:p.elements,lagSeconds:p.cascade.lagSeconds,jitterSeconds:p.cascade.jitterSeconds,seed:p.seed});
  const elements=Object.freeze(Array.from({length:p.elements},(_,i)=>{
   const delay=cascade.delays[i],amplitude=p.secondary.amplitude*p.secondary.attenuation**i;
   const active=delay<durationSeconds&&amplitude>0;
   const sampler=active?M.followThrough({durationSeconds:durationSeconds-delay,frequencyHz:p.followThrough.frequencyHz,dampingRatio:p.followThrough.dampingRatio,amplitude:0,initialVelocity:amplitude,fadeFraction:p.followThrough.fadeFraction}):null;
   return Object.freeze({index:i,delay,amplitude,active,sampler});
  }));
  const breath=M.breathing(p.breathing);
  function sample(seconds){
   const t=num(seconds,'seconds',0,Number.MAX_VALUE);
   const phase=t>=durationSeconds?1:t/durationSeconds;
   const tau=Math.min(t,durationSeconds);
   const secondary=elements.map(e=>{
    if(!e.active||tau<e.delay||tau>=durationSeconds)return {index:e.index,delay:e.delay,value:0,velocity:0,phase:0};
    const q=e.sampler.sample(tau-e.delay);
    return {index:e.index,delay:e.delay,value:q.value,velocity:q.velocity,phase:q.phase};
   });
   return {seconds:t,phase,primary:primary.sample(tau),secondary,breathing:breath.sample(tau)};
  }
  return Object.freeze({preset:p,sample});
 }
 return {VERSION,STYLE_NAMES,STYLES,PRESET_NAMES,PRESETS,profile:normalizeProfile,preset:resolvePreset,compilePreset};
});
