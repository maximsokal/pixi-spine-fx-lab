(function(root,factory){
 const api=Object.freeze(factory(
  root.FxRockFracture||(typeof require==='function'?require('./fracture-core.js'):null),
  root.FxRockFractureAuthoring||(typeof require==='function'?require('./fracture-authoring.js'):null),
  root.FxRockFracturePose||(typeof require==='function'?require('./fracture-pose.js'):null),
  root.FxColors||(typeof require==='function'?require('../../template/src/color-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxRockFractureLayers=api;
})(globalThis,function(Core,Authoring,Pose,Colors){
 'use strict';
 if(!Core||!Authoring||!Pose||!Colors)throw Error('EARTH-02 layer dependencies missing');
 const IDS=Object.freeze(['chunks','chips','dust']),FPS=Core.FPS,END=Core.END,TAU=2*Math.PI;
 const fail=key=>{throw RangeError('EARTH-02 layers invalid '+key);};
 const clamp=v=>Math.max(0,Math.min(1,v));
 function shape(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('fields');}
 function num(v,min,max,key,integer=false){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isInteger(v)))fail(key);return v;}
 function dense(a){if(!Array.isArray(a))fail('array');for(let i=0;i<a.length;i++)if(!Object.hasOwn(a,i))fail('sparse array');}
 function freeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
 function rand(seed,i,salt){let x=seed^Math.imul(i+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b);x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296;}
 function palette(id){return Colors.normalize({schemaVersion:1,parameterKey:id+'Color',domain:'particleAge',inputUnit:'normalized-lifetime',space:'srgb',clamp:'hold',stops:[{id:'stone',position:0,rgba:[179,167,155,1]},{id:'shadow',position:1,rgba:[101,90,86,1]}]});}
 function defaults(){return {schemaVersion:1,layers:Object.fromEntries(IDS.map((id,i)=>[id,{id,enabled:true,visible:true,x:0,y:0,seed:i*109,delayFrames:i===1?2:0,opacity:id==='dust'?.45:id==='chips'?.9:1,palette:palette(id)}])),chipPieces:24,chipSizePx:6,dustCount:12,dustRadiusPx:16};}
 function normalize(input){
  const d=defaults();shape(input,Object.keys(d));if(input.schemaVersion!==1)fail('version');shape(input.layers,IDS);const layers={};
  for(const id of IDS){const v=input.layers[id];shape(v,Object.keys(d.layers[id]));if(v.id!==id||typeof v.enabled!=='boolean'||typeof v.visible!=='boolean')fail('layer '+id);
   if(!v.palette||typeof v.palette!=='object')fail('palette');dense(v.palette.stops);for(const stop of v.palette.stops){if(!stop||typeof stop!=='object')fail('palette stop');dense(stop.rgba);}
   const p=Colors.normalize(v.palette),ref=d.layers[id].palette;if(p.parameterKey!==ref.parameterKey||p.domain!==ref.domain||p.inputUnit!==ref.inputUnit)fail('palette binding');
   layers[id]={id,enabled:v.enabled,visible:v.visible,x:num(v.x,-1024,1024,'x'),y:num(v.y,-1024,1024,'y'),seed:num(v.seed,-2147483648,2147483647,'seed',true),delayFrames:num(v.delayFrames,0,39,'delay',true),opacity:num(v.opacity,0,1,'opacity'),palette:p};
  }
  return freeze({schemaVersion:1,layers,chipPieces:num(input.chipPieces,0,100,'chip pieces',true),chipSizePx:num(input.chipSizePx,4,24,'chip size'),dustCount:num(input.dustCount,0,48,'dust count',true),dustRadiusPx:num(input.dustRadiusPx,1,60,'dust radius')});
 }
 function compile(settings,authoring,layerSettings=defaults()){
  const base=Authoring.compile(settings,authoring),c=normalize(layerSettings),s=base.settings,active=id=>{const l=c.layers[id];return l.enabled&&l.visible&&l.opacity>0&&l.delayFrames<39;};
  const seed=id=>(s.seed^c.layers[id].seed)|0;
  const chunks=active('chunks')?Authoring.compile({...s,seed:seed('chunks')},authoring):null;
  const chips=active('chips')&&c.chipPieces>0?Authoring.compile({...s,seed:seed('chips'),pieces:Math.max(3,c.chipPieces),fragmentSize:c.chipSizePx,throwSpeed:Math.min(850,s.throwSpeed*1.25),spinRate:Math.max(-720,Math.min(720,s.spinRate*1.5)),gravity:Math.min(1400,s.gravity*.85)},authoring):null;
  const dust=active('dust')?Array.from({length:c.dustCount},(_,i)=>{const a=TAU*rand(seed('dust'),i,1),v=12+40*rand(seed('dust'),i,2);return Object.freeze({id:i,born:(1+Math.floor(8*rand(seed('dust'),i,3)))/FPS,vx:Math.cos(a)*v,vy:Math.sin(a)*v-24,radius:c.dustRadiusPx*(.5+.5*rand(seed('dust'),i,4))});}):[];
  function paint(id,t,alpha){const rgba=Colors.sample(c.layers[id].palette,clamp(t));return [rgba[0],rgba[1],rgba[2],clamp(rgba[3]*alpha*c.layers[id].opacity)];}
  function piece(out,id,plan,t,l){
   for(const p of plan.sample(t)){const q=plan.chunks[p.id],age=(t-q.birthFrame/FPS)/(END-q.birthFrame/FPS),rgba=paint(id,age,p.alpha);if(rgba[3]>0&&p.scale>0){const {alpha,...geometry}=p;out[id].push({...geometry,x:p.x+l.x,y:p.y+l.y,rgba});}}
  }
  function sample(seconds){
   num(seconds,0,END,'time');const frame=Math.round(seconds*FPS);if(Math.abs(seconds-frame/FPS)<=1e-9)seconds=frame/FPS;
   const out=Object.fromEntries(IDS.map(id=>[id,[]]));if(seconds===END)return out;
   for(const id of IDS){if(!active(id))continue;const l=c.layers[id];let t;try{t=Pose.layerClock(seconds,l.delayFrames);}catch{continue;}if(t< -1e-9)continue;const localFrame=Math.round(t*FPS);if(Math.abs(t-localFrame/FPS)<=1e-9)t=localFrame/FPS;
    if(id==='chunks')piece(out,id,chunks,t,l);
    else if(id==='chips'&&chips)piece(out,id,chips,t,l);
    else if(id==='dust'){for(const q of dust){if(t<q.born)continue;const dt=t-q.born,age=dt/(END-q.born),rgba=paint(id,age,Math.sin(Math.PI*age));if(rgba[3]>0)out[id].push({id:q.id,x:Core.ORIGIN_X+l.x+q.vx*dt,y:Core.ORIGIN_Y+l.y+q.vy*dt,radius:q.radius*(1+age),rgba});}}
   }
   return out;
  }
  return Object.freeze({settings:s,authoring:base.authoring,layerSettings:c,layerIds:IDS,sample});
 }
 return {IDS,defaults,normalize,compile};
});
