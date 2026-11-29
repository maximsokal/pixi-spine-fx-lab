(function(root,factory){
 const api=Object.freeze(factory(root.FxCurves||(typeof require==='function'?require('../../template/src/curve-core.js'):null),root.FxColors||(typeof require==='function'?require('../../template/src/color-core.js'):null),root.FxSpacing||(typeof require==='function'?require('../../template/src/spacing-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFogWisps=api;
})(globalThis,function(Curves,Colors,Spacing){
 'use strict';
 if(!Curves||!Colors||!Spacing)throw Error('AIR-04 requires shared curve, color and spacing modules');
 const fail=name=>{throw RangeError('AIR-04 invalid wisp '+name);};
 function num(v,name,min,max){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(name);return v;}
 function exact(v,keys){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))fail('settings');}
 function defaults(){return {baseRate:12,spacingPx:25,spatialMode:'even',spatialJitter:0,lifeFrames:48,spacingCurve:null,wispAlphaCurve:Curves.normalize({schemaVersion:1,parameterKey:'wispAlphaCurve',domain:'particleAge',inputUnit:'normalized-lifetime',valueUnit:'multiplier',inputRange:[0,1],valueRange:[0,1],defaultValue:0,clamp:'hold',monotonic:false,keys:[{id:'start',x:0,y:0,mode:'linear'},{id:'peak',x:.25,y:1,mode:'linear'},{id:'end',x:1,y:0,mode:'linear'}]}),palette:Colors.normalize({schemaVersion:1,parameterKey:'palette',domain:'particleAge',inputUnit:'normalized-lifetime',space:'linear-rgb',clamp:'hold',stops:[{id:'start',position:0,rgba:[206,211,219,1]},{id:'end',position:1,rgba:[129,141,157,1]}]})};}
 function normalize(input){
  if(input===null)return null;
  exact(input,Object.keys(defaults()));const {baseRate,spacingPx,spatialMode,spatialJitter,lifeFrames}=input;
  num(baseRate,'rate',0,40);num(spacingPx,'spacing',1,100);num(spatialJitter,'jitter',0,.45);num(lifeFrames,'life',1,60);if(!Number.isInteger(lifeFrames)||!['even','random','clustered'].includes(spatialMode))fail('life/mode');
  const wispAlphaCurve=Curves.normalize(input.wispAlphaCurve),keys=wispAlphaCurve.keys;
  if(wispAlphaCurve.parameterKey!=='wispAlphaCurve'||wispAlphaCurve.domain!=='particleAge'||wispAlphaCurve.inputUnit!=='normalized-lifetime'||wispAlphaCurve.valueUnit!=='multiplier'||wispAlphaCurve.valueRange[0]!==0||wispAlphaCurve.valueRange[1]!==1||wispAlphaCurve.clamp!=='hold'||keys[0].y!==0||keys.at(-1).y!==0||(keys.at(-2).mode==='stepped'&&keys.at(-2).y!==0))fail('alpha curve');
  const spacingCurve=input.spacingCurve===null?null:Curves.normalize(input.spacingCurve);
  if(spacingCurve&&(spacingCurve.parameterKey!=='spacingPx'||spacingCurve.domain!=='pathPosition'||spacingCurve.inputUnit!=='normalized-path'||spacingCurve.valueUnit!=='px'||spacingCurve.valueRange[0]<1||spacingCurve.valueRange[1]>100))fail('spacing curve');
  if(!Array.isArray(input.palette?.stops)||Array.from(input.palette.stops).some(s=>!s||!Array.isArray(s.rgba)||!Array.from(s.rgba).every(Number.isFinite)))fail('palette stops');
  const palette=Colors.normalize(input.palette);if(palette.parameterKey!=='palette'||palette.domain!=='particleAge')fail('palette');
  return {baseRate,spacingPx,spatialMode,spatialJitter,lifeFrames,spacingCurve,wispAlphaCurve,palette};
 }
 function hash(id){let h=2166136261;for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);return h|0;}
 function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
 function createLayerPlan(settings,layer){
  const c=settings.wisps;if(!c||layer.kind!=='tendril')return null;
  const period=settings.durationFrames/60,one=settings.mode==='oneShot',duration=one?(settings.durationFrames-1)/60:period,life=Math.min(c.lifeFrames/60,period);
  const seed=(settings.seed^layer.seed^hash(layer.id))|0;
  const rateCurve=settings.appearance?{...settings.appearance.fogDensityCurve,parameterKey:'emissionRate',domain:'emitterTime'}:null;
  const schedule=Spacing.createTemporalSchedule({mode:'custom',baseRate:c.baseRate,duration,seed,maxEvents:512,rateCurve});
  const h=Math.max(15,settings.height*layer.heightScale),w=layer.width;
  const path={schemaVersion:1,closed:false,segments:[{p0:[-.4*w,0],p1:[-.25*w,-.3*h],p2:[.15*w,.3*h],p3:[.4*w,0]}]};
  const placement=Spacing.createSpatialPlacement({path,mode:c.spatialMode,baseSpacingPx:c.spacingPx,minSpacing:1,maxSpacing:100,jitter:c.spatialJitter,seed:seed^0x27182818,maxPoints:1024,spacingCurve:c.spacingCurve,pathFollow:'wrap'});
  if(schedule.capped||placement.capped)fail('schedule budget');
  const sites=placement.points.map(({distance,x,y})=>({distance,x,y}));
  const events=sites.length?schedule.events.filter(e=>!one||e.time<duration).map(e=>{const site=sites[e.index%sites.length];return {id:e.index,time:!one&&e.time>=period?0:e.time,...site};}).sort((a,b)=>a.time-b.time||a.id-b.id):[];
  const trace=freeze({events,sites,arcErrorBound:placement.table.errorBound});
  function particles(local,alpha){
   if(!alpha)return [];
   const result=[];
   for(const e of events){
    let elapsed=local-e.time;if(!one&&elapsed<0)elapsed+=period;
    if(elapsed<=0||elapsed>=life)continue;
    const age=elapsed/life,rgba=Colors.sample(c.palette,age),opacity=rgba[3]*Curves.evaluate(c.wispAlphaCurve,age)*alpha*settings.maximumAlpha;
    if(!opacity)continue;
    result.push({id:e.id,x:e.x+settings.flowSpeed*elapsed,y:e.y,rx:Math.max(5,w*.09),ry:Math.max(2,h*.25),rgba:[...rgba.slice(0,3),opacity]});
   }
   return freeze(result);
  }
  return Object.freeze({trace,particles});
 }
 function over(bottom,top){const a=top[3]+bottom[3]*(1-top[3]);return a?[0,1,2].map(i=>(top[i]*top[3]+bottom[i]*bottom[3]*(1-top[3]))/a).concat(a):[0,0,0,0];}
 function composite(bank,particles,x,y){let out=bank;for(const p of particles){const q=((x-p.x)/p.rx)**2+((y-p.y)/p.ry)**2;if(q>=1)continue;const a=p.rgba[3]*(1-q)**2;if(a)out=over(out,[...p.rgba.slice(0,3),a]);}return out;}
 return {defaults,normalize,createLayerPlan,composite};
});
