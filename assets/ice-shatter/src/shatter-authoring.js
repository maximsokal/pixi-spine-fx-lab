(function(root,factory){
 const api=Object.freeze(factory(
  root.FxIceShatter||(typeof require==='function'?require('./shatter-core.js'):null),
  root.FxCurves||(typeof require==='function'?require('../../template/src/curve-core.js'):null),
  root.FxSpacing||(typeof require==='function'?require('../../template/src/spacing-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxIceShatterAuthoring=api;
})(globalThis,function(Core,Curves,Spacing){
 'use strict';
 if(!Core||!Curves||!Spacing)throw Error('ICE-02 authoring dependencies missing');
 const fail=label=>{throw RangeError('ICE-02 authoring invalid '+label);};
 const fields=['path','fractureGapPx','minGapPx','jitter','spacingCurve','expansion','size','alpha'];
 const specs={expansion:['shardExpansion','effectTime','normalized-duration','multiplier',[0,1],true,[[0,0],[.18,1],[1,1]]],size:['shardSize','particleAge','normalized-lifetime','multiplier',[0,1],false,[[0,1],[.75,.85],[1,.3]]],alpha:['shardAlpha','particleAge','normalized-lifetime','multiplier',[0,1],false,[[0,1],[.65,.8],[1,0]]],spacingCurve:['spacingPx','pathPosition','normalized-path','px',[1,70],false,[[0,10],[1,10]]]};
 function defaultCurve(key){const [parameterKey,domain,inputUnit,valueUnit,valueRange,monotonic,points]=specs[key];return Curves.normalize({schemaVersion:1,parameterKey,domain,inputUnit,valueUnit,valueRange:valueRange.slice(),inputRange:[0,1],defaultValue:points[0][1],clamp:'hold',monotonic,keys:points.map(([x,y],i)=>({id:'k'+i,x,y,mode:'linear'}))});}
 function defaults(){return {path:{schemaVersion:1,closed:false,segments:[{p0:[-150,0],p1:[-50,0],p2:[50,0],p3:[150,0]}]},fractureGapPx:10,minGapPx:1,jitter:0,spacingCurve:null,expansion:defaultCurve('expansion'),size:defaultCurve('size'),alpha:defaultCurve('alpha')};}
 function number(v,min,max,key){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(key);return v;}
 function dense(a){if(!Array.isArray(a))fail('array');for(let i=0;i<a.length;i++)if(!Object.hasOwn(a,i))fail('sparse array');}
 function shape(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('configuration fields');}
 function freeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
 function curve(input,key){
  if(!input||typeof input!=='object')fail(key);
  dense(input.inputRange);dense(input.valueRange);dense(input.keys);
  for(const k of input.keys){if(!k||typeof k!=='object')fail(key);if(k.in!=null)dense(k.in);if(k.out!=null)dense(k.out);}
  const c=Curves.normalize(input),[parameterKey,domain,inputUnit,valueUnit,valueRange,monotonic]=specs[key];
  if(c.parameterKey!==parameterKey||c.domain!==domain||c.inputUnit!==inputUnit||c.valueUnit!==valueUnit||c.clamp!=='hold'||c.monotonic!==monotonic||c.valueRange.some((v,i)=>v!==valueRange[i]))fail(key+' binding');
  if(key==='expansion'&&(c.keys[0].y!==0||c.keys.at(-1).y!==1))fail('expansion endpoints');
  if(key==='alpha'&&c.keys.at(-1).y!==0)fail('alpha endpoint');
  return c;
 }
 function normalize(input){
  shape(input,fields);shape(input.path,['schemaVersion','closed','segments']);dense(input.path.segments);
  for(const s of input.path.segments){shape(s,['p0','p1','p2','p3']);for(const p of Object.values(s))dense(p);}
  const path=Spacing.normalizePath(input.path),fractureGapPx=number(input.fractureGapPx,1,70,'fracture gap'),minGapPx=number(input.minGapPx,1,fractureGapPx,'minimum gap'),jitter=number(input.jitter,0,.45,'jitter');
  return freeze({path,fractureGapPx,minGapPx,jitter,spacingCurve:input.spacingCurve===null?null:curve(input.spacingCurve,'spacingCurve'),expansion:curve(input.expansion,'expansion'),size:curve(input.size,'size'),alpha:curve(input.alpha,'alpha')});
 }
 function placementFor(settings,c,maxPoints){return Spacing.createSpatialPlacement({path:c.path,baseSpacingPx:c.fractureGapPx,minSpacing:c.minGapPx,maxSpacing:70,jitter:c.jitter,spacingCurve:c.spacingCurve,mode:'even',seed:(settings.seed^0x41e37b21)|0,maxPoints,tolerancePx:.25});}
 function inspectCapacity(settings,authoring=defaults()){const s=Core.compile(settings).settings,c=normalize(authoring),p=placementFor(s,c,140);return freeze({capacity:p.points.length,capped:p.capped,lengthPx:p.table.length,arcErrorBoundPx:p.table.errorBound,points:p.points.map(q=>({x:q.x,y:q.y,distance:q.distance}))});}
 function compile(settings,authoring=defaults()){
  const base=Core.compile(settings),c=normalize(authoring),placement=placementFor(base.settings,c,base.settings.count);
  if(placement.points.length!==base.settings.count)fail('insufficient fracture path capacity');
  const shards=freeze(base.shards.map((s,i)=>({...s,offsetX:placement.points[i].x,offsetY:placement.points[i].y,pathDistancePx:placement.points[i].distance})));
  function sample(seconds){
   const visible=base.sample(seconds);if(!visible.length)return visible;
   const frame=Math.round(seconds*Core.FPS);if(Math.abs(seconds-frame/Core.FPS)<=1e-9)seconds=frame/Core.FPS;
   const expansion=Curves.evaluate(c.expansion,seconds/Core.END);
   return visible.map(p=>{const s=shards[p.id],born=s.birthFrame/Core.FPS,dt=seconds-born,age=dt/(Core.END-born),velocityAdjustment=dt*(expansion-1);
    return {...p,x:p.x+s.offsetX+s.vx*velocityAdjustment,y:p.y+s.offsetY+s.vy*velocityAdjustment,scale:Curves.evaluate(c.size,age),alpha:Curves.evaluate(c.alpha,age)};
   });
  }
  return Object.freeze({settings:base.settings,authoring:c,shards,pathLengthPx:placement.table.length,arcErrorBoundPx:placement.table.errorBound,sample});
 }
 return {defaults,defaultCurve,normalize,inspectCapacity,compile};
});
