(function(root,factory){
 const api=Object.freeze(factory(
  root.FxRockFracture||(typeof require==='function'?require('./fracture-core.js'):null),
  root.FxCurves||(typeof require==='function'?require('../../template/src/curve-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxRockFractureAuthoring=api;
})(globalThis,function(Core,Curves){
 'use strict';
 if(!Core||!Curves)throw Error('EARTH-02 authoring dependencies missing');
 const fail=label=>{throw RangeError('EARTH-02 authoring invalid '+label);};
 const fields=['expansion','spin','alpha'];
 const specs={expansion:['expansion','effectTime','normalized-duration','multiplier',[0,1],true,[[0,0],[.2,1],[1,1]]],spin:['spin','particleAge','normalized-lifetime','multiplier',[0,1],false,[[0,1],[.8,.8],[1,.4]]],alpha:['alpha','particleAge','normalized-lifetime','multiplier',[0,1],false,[[0,1],[.75,1],[1,0]]]};
 function defaultCurve(key){const [parameterKey,domain,inputUnit,valueUnit,valueRange,monotonic,points]=specs[key];return Curves.normalize({schemaVersion:1,parameterKey,domain,inputUnit,valueUnit,valueRange:valueRange.slice(),inputRange:[0,1],defaultValue:points[0][1],clamp:'hold',monotonic,keys:points.map(([x,y],i)=>({id:'k'+i,x,y,mode:'linear'}))});}
 function defaults(){return {expansion:defaultCurve('expansion'),spin:defaultCurve('spin'),alpha:defaultCurve('alpha')};}
 function shape(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('configuration fields');}
 function dense(a){if(!Array.isArray(a))fail('array');for(let i=0;i<a.length;i++)if(!Object.hasOwn(a,i))fail('sparse array');}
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
  shape(input,fields);
  return freeze({expansion:curve(input.expansion,'expansion'),spin:curve(input.spin,'spin'),alpha:curve(input.alpha,'alpha')});
 }
 function compile(settings,authoring=defaults()){
  const base=Core.compile(settings),c=normalize(authoring),chunks=base.chunks;
  function sample(seconds){
   const visible=base.sample(seconds);if(!visible.length)return visible;
   const expansion=Curves.evaluate(c.expansion,seconds/Core.END);
   return visible.map(p=>{
    const q=chunks[p.id],born=q.birthFrame/Core.FPS,dt=seconds-born,age=dt/(Core.END-born),velocityAdjustment=dt*(expansion-1);
    return {...p,x:p.x+q.vx*velocityAdjustment,y:p.y+q.vy*velocityAdjustment,rotation:q.rotation+q.omega*dt*Curves.evaluate(c.spin,age),alpha:Curves.evaluate(c.alpha,age)};
   });
  }
  return Object.freeze({settings:base.settings,authoring:c,chunks,sample});
 }
 return {defaults,defaultCurve,normalize,compile};
});
