(function(root,factory){
 const api=Object.freeze(factory(root.FxSandField||(typeof require==='function'?require('./sandstorm-field.js'):null),root.FxCurves||(typeof require==='function'?require('../../template/src/curve-core.js'):null),root.FxColors||(typeof require==='function'?require('../../template/src/color-core.js'):null),root.FxSpacing||(typeof require==='function'?require('../../template/src/spacing-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSandParticles=api;
})(globalThis,function(Field,Curves,Colors,Spacing){
 'use strict';
 if(!Field||!Curves||!Colors||!Spacing)throw Error('AIR-06 requires FxSandField, FxCurves, FxColors and FxSpacing');
 const KIND={'grains':{kinds:['grains'],width:512,heightScale:1,radiusScale:1,alpha:.85,lifeFrames:26,streak:0},
  'haze':{kinds:['haze'],width:512,heightScale:1,radiusScale:22,alpha:.16,lifeFrames:120,streak:0},
  'streaks':{kinds:['streaks'],width:512,heightScale:1,radiusScale:2.4,alpha:.6,lifeFrames:18,streak:9}};
 const MAX_PARTICLES=2048;
 const fail=name=>{throw RangeError('AIR-06 invalid particle '+name);};
 function num(v,name,min,max){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(name);return v;}
 function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
 function kindProfile(kind){if(typeof kind!=='string'||!Object.hasOwn(KIND,kind))fail('kind');return KIND[kind];}
 function createLayerPlan(settings,layer,extra={}){
  if(!settings||typeof settings!=='object'||Array.isArray(settings))fail('settings');
  if(!layer||typeof layer!=='object'||!Object.hasOwn(KIND,layer.kind))fail('layer');
  const profile=KIND[layer.kind];
  const {particleRate,windSpeed,grainRadius,stormDensity,layerParallax,gustAngle,grainGap,spatialJitter,timeJitter,distribution,quality}=settings;
  for(const [value,name,min,max] of [[particleRate,'rate',0,500],[windSpeed,'wind',0,900],[grainRadius,'radius',.5,8],[stormDensity,'density',0,1],[layerParallax,'parallax',0,1],[grainGap,'gap',1,45],[spatialJitter,'spatial jitter',0,.45],[timeJitter,'time jitter',0,.45]])num(value,name,min,max);
  if(!['even','random','clustered'].includes(distribution))fail('distribution');
  if(!['low','balanced','high'].includes(quality))fail('quality');
  const period=settings.durationFrames/60,one=settings.mode==='oneShot',duration=one?(settings.durationFrames-1)/60:period;
  const ring=profile.width*Math.max(.25,layerParallax);
  const life=Math.min(profile.lifeFrames/60,period);
  const seed=(settings.seed^layer.seed^Field.hash(layer.id))|0;
  const rate=particleRate*stormDensity*(quality==='low'?.6:quality==='high'?1.2:1);
  const windCurve=extra.windCurve??null;
  const rateCurve=windCurve?{...windCurve,parameterKey:'emissionRate',domain:'emitterTime'}:null;
  const schedule=Spacing.createTemporalSchedule({mode:'custom',baseRate:rate,duration,seed,jitter:timeJitter,maxEvents:512,rateCurve});
  const spacingCurve=settings.spacingCurveEnabled?{schemaVersion:1,parameterKey:'spacingPx',domain:'pathPosition',inputUnit:'normalized-path',valueUnit:'px',inputRange:[0,1],valueRange:[1,45],defaultValue:grainGap,clamp:'hold',monotonic:false,keys:[{id:'start',x:0,y:grainGap,mode:'linear'},{id:'end',x:1,y:Math.max(1,Math.min(45,grainGap*2)),mode:'linear'}]}:null;
  const placement=Spacing.createSpatialPlacement({path:{schemaVersion:1,closed:true,segments:[{p0:[-ring/2,0],p1:[-ring/6,0],p2:[ring/6,0],p3:[ring/2,0]}]},mode:distribution,baseSpacingPx:grainGap,minSpacing:1,maxSpacing:45,jitter:spatialJitter,seed:seed^0x27182818,maxPoints:1024,spacingCurve,pathFollow:'wrap'});
  if(schedule.capped||placement.capped)fail('schedule budget');
  const sites=placement.points.map(({distance,x,y})=>({distance,x,y}));
  const random=Field.rng(seed^0x5f356495);
  const strength=profile.alpha*stormDensity,radius=grainRadius*profile.radiusScale,wind=Field.windVector(gustAngle);
  const events=sites.length?schedule.events.filter(e=>!one||e.time<duration).map(e=>{
   const site=sites[e.index%sites.length];
   return {id:e.index,time:!one&&e.time>=period?0:e.time,x:site.x,y:site.y,jitter:random(),size:.75+.5*random()};
  }).sort((a,b)=>a.time-b.time||a.id-b.id):[];
  const trace=freeze({events,sites,arcErrorBound:placement.table.errorBound});
  function particles(local,alpha){
   if(!alpha)return [];
   const result=[];
   for(const e of events){
    let elapsed=local-e.time;if(!one&&elapsed<0)elapsed+=period;
    if(elapsed<=0||elapsed>=life)continue;
    const age=elapsed/life;
    const rgba=extra.palette?Colors.sample(extra.palette,age):[236,210,164,1];
    const speed=extra.grainSpeedCurve?Curves.evaluate(extra.grainSpeedCurve,age):1;
    const fade=extra.fogAlphaCurve?Curves.evaluate(extra.fogAlphaCurve,age):1;
    const opacity=rgba[3]*fade*alpha*strength;
    if(!opacity)continue;
    result.push({id:e.id,x:e.x+wind.x*windSpeed*elapsed*speed,y:e.y+wind.y*windSpeed*elapsed*speed,rx:Math.max(.5,radius*e.size),ry:Math.max(.5,radius*e.size*(1+profile.streak*age)),rgba:[...rgba.slice(0,3),opacity]});
    if(result.length>=MAX_PARTICLES)fail('budget');
   }
   return freeze(result);
  }
  return Object.freeze({trace,particles});
 }
 function over(bottom,top){const a=top[3]+bottom[3]*(1-top[3]);return a?[0,1,2].map(i=>(top[i]*top[3]+bottom[i]*bottom[3]*(1-top[3]))/a).concat(a):[0,0,0,0];}
 function composite(bank,particles,x,y){
  Field.number(x,'x');Field.number(y,'y');
  let out=bank;
  for(const p of particles){const q=((x-p.x)/p.rx)**2+((y-p.y)/p.ry)**2;if(q>=1)continue;const a=p.rgba[3]*(1-q)**2;if(a)out=over(out,[...p.rgba.slice(0,3),a]);}
  return out;
 }
 return {KIND,MAX_PARTICLES,kindProfile,createLayerPlan,composite};
});
