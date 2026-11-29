(function(root,factory){
 const api=Object.freeze(factory(root.FxFogField||(typeof require==='function'?require('./fog-field.js'):null),root.FxCurves||(typeof require==='function'?require('../../template/src/curve-core.js'):null),root.FxColors||(typeof require==='function'?require('../../template/src/color-core.js'):null),root.FxFogWisps||(typeof require==='function'?require('./fog-wisps.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFogScene=api;
})(globalThis,function(Field,Curves,Colors,Wisps){
 'use strict';
 if(!Field||!Curves||!Colors||!Wisps)throw Error('AIR-04 requires FxFogField, FxCurves, FxColors and FxFogWisps');
 const fail=name=>{throw RangeError('AIR-04 invalid '+name);};
 function number(v,name,min,max){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(name);return v;}
 function integer(v,name,min,max){number(v,name,min,max);if(!Number.isInteger(v))fail(name);return v;}
 function bool(v,name){if(typeof v!=='boolean')fail(name);return v;}
 function pick(v,choices,name){if(!choices.includes(v))fail(name);return v;}
 function exact(v,keys,name){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))fail(name);}
 function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
 const smooth=v=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};
 function hash(id){let h=2166136261;for(let i=0;i<id.length;i++)h=Math.imul(h^id.charCodeAt(i),16777619);return h|0;}
 function anchor(){return {type:'world',space:'world',name:'',slot:'',x:256,y:256,rotation:0};}
 function layer(id,kind,seed,y,alpha,color,enabled=true){return {id,kind,seed,x:0,y,rotation:0,timeOffsetFrames:0,enabled,visible:true,alpha,color,width:512,heightScale:1,anchor:anchor()};}
 function curve(key,domain,unit,knots){return Curves.normalize({schemaVersion:1,parameterKey:key,domain,inputUnit:unit,valueUnit:'multiplier',inputRange:[0,1],valueRange:[0,1],defaultValue:1,clamp:'hold',monotonic:false,keys:knots.map(([x,y],i)=>({id:'key'+i,x,y,mode:'linear'}))});}
 function defaultAppearance(){return {fogDensityCurve:curve('fogDensityCurve','effectTime','normalized-duration',[[0,.35],[.4,.8],[1,.35]]),verticalFalloffCurve:curve('verticalFalloffCurve','pathPosition','normalized-path',[[0,0],[.35,1],[.8,.6],[1,0]]),bankPalette:null};}
 function bankPalette(style){
  const styles={natural:[[206,211,219,1],[129,141,157,1]],stylized:[[235,225,248,1],[132,149,184,.85]],magical:[[149,233,255,1],[143,101,211,.8]]};
  if(!Object.hasOwn(styles,style))fail('bank palette style');
  return Colors.normalize({schemaVersion:1,parameterKey:'bankPalette',domain:'effectTime',inputUnit:'normalized-duration',space:'linear-rgb',clamp:'hold',stops:styles[style].map((rgba,i)=>({id:'stop'+i,position:i,rgba}))});
 }
 function normalizeAppearance(input,mode){
  if(input===null)return null;
  exact(input,Object.keys(defaultAppearance()),'appearance');
  const result={};
  for(const [key,domain,unit] of [['fogDensityCurve','effectTime','normalized-duration'],['verticalFalloffCurve','pathPosition','normalized-path']]){
   const c=Curves.normalize(input[key]);if(c.parameterKey!==key||c.domain!==domain||c.inputUnit!==unit||c.valueUnit!=='multiplier'||c.valueRange[0]!==0||c.valueRange[1]!==1||c.clamp!=='hold')fail(key);result[key]=c;
  }
  const keys=result.fogDensityCurve.keys,last=keys.at(-1),previous=keys.at(-2);
  if(mode==='loop'&&(keys[0].y!==last.y||(previous.mode==='stepped'&&previous.y!==last.y)))fail('density loop seam');
  if(input.bankPalette!==null&&(!Array.isArray(input.bankPalette?.stops)||Array.from(input.bankPalette.stops).some(s=>!s||!Array.isArray(s.rgba)||!Array.from(s.rgba).every(Number.isFinite))))fail('bank palette stops');
  result.bankPalette=input.bankPalette===null?null:Colors.normalize(input.bankPalette);
  if(result.bankPalette&&(result.bankPalette.parameterKey!=='bankPalette'||result.bankPalette.domain!=='effectTime'))fail('bank palette binding');
  return result;
 }
 function defaults(){return {schemaVersion:1,mode:'loop',...Field.defaults(),appearance:defaultAppearance(),wisps:null,layers:[
  layer('far-bank','far',71,-15,.7,[129,141,157]),layer('far-bank-2','far',89,12,.55,[157,169,182]),
  layer('near-bank','near',113,0,1,[206,211,219]),{...layer('tendril','tendril',137,-30,.5,[206,211,219],false),heightScale:.25,width:320}
 ]};}
 const configKeys=Object.keys(defaults()),layerKeys=Object.keys(defaults().layers[0]),anchorKeys=Object.keys(anchor());
 function normalizeAnchor(a){
  exact(a,anchorKeys,'anchor');const type=pick(a.type,['world','skeleton','bone','slot','attachment'],'anchor type');
  if(typeof a.name!=='string'||a.name.length>128||typeof a.slot!=='string'||a.slot.length>128||(['bone','slot','attachment'].includes(type)&&!a.name.trim())||(type==='attachment'&&!a.slot.trim()))fail('anchor name');
  return {type,space:pick(a.space,['world','local'],'anchor space'),name:a.name,slot:a.slot,x:number(a.x,'anchor x',-10000,10000),y:number(a.y,'anchor y',-10000,10000),rotation:number(a.rotation,'anchor rotation',-360,360)};
 }
 function normalize(input){
  if(input&&typeof input==='object'&&!Array.isArray(input)&&!Object.hasOwn(input,'appearance'))input={...input,appearance:null};
  if(input&&typeof input==='object'&&!Array.isArray(input)&&!Object.hasOwn(input,'wisps'))input={...input,wisps:null};
  exact(input,configKeys,'settings');if(input.schemaVersion!==1)fail('schemaVersion');
  const base=Field.createField(Object.fromEntries(Object.keys(Field.defaults()).map(k=>[k,input[k]]))).settings;
  const mode=pick(input.mode,['loop','oneShot'],'mode');if(mode==='oneShot'&&base.durationFrames!==40)fail('oneShot duration');
  if(!Array.isArray(input.layers)||input.layers.length<1||input.layers.length>8)fail('layer count');
  const ids=new Set();const layers=Array.from(input.layers,l=>{
   exact(l,layerKeys,'layer');if(typeof l.id!=='string'||!/^[a-z][a-z0-9_-]{0,63}$/i.test(l.id)||ids.has(l.id))fail('layer ID');ids.add(l.id);
   if(!Array.isArray(l.color)||l.color.length!==3)fail('color');
   return {id:l.id,kind:pick(l.kind,['near','far','tendril'],'kind'),seed:integer(l.seed,'layer seed',-2147483648,2147483647),x:number(l.x,'layer x',-10000,10000),y:number(l.y,'layer y',-10000,10000),rotation:number(l.rotation,'layer rotation',-360,360),timeOffsetFrames:integer(l.timeOffsetFrames,'time offset',-3600,3600),enabled:bool(l.enabled,'enabled'),visible:bool(l.visible,'visible'),alpha:number(l.alpha,'layer alpha',0,1),color:Array.from(l.color,v=>integer(v,'RGB',0,255)),width:number(l.width,'width',15,1024),heightScale:number(l.heightScale,'height scale',.1,1),anchor:normalizeAnchor(l.anchor)};
  });return freeze({schemaVersion:1,mode,...base,appearance:normalizeAppearance(input.appearance,mode),wisps:Wisps.normalize(input.wisps),layers});
 }
 function phase(t,frames){const authored=t*60,nearest=Math.round(authored),v=Math.abs(authored-nearest)<=6e-8?nearest:authored;return ((v%frames)+frames)%frames/60;}
 function createPlan(input){
  const settings=normalize(input),period=settings.durationFrames/60,one=settings.mode==='oneShot',end=(settings.durationFrames-1)/60;
  const base=Object.fromEntries(Object.keys(Field.defaults()).map(k=>[k,settings[k]]));
  const compiled=settings.layers.map(l=>({layer:l,wisps:Wisps.createLayerPlan(settings,l),field:Field.createField({...base,height:Math.max(15,base.height*l.heightScale),seed:(settings.seed^l.seed^hash(l.id))|0})}));
  const fade=t=>t<=0||t>=end?0:Math.min(smooth(t/(end*.2)),smooth((end-t)/(end*.2)));
  const appearance=settings.appearance,falloffCache=new Map();
  function falloff(position){
   if(!appearance)return 1;
   if(falloffCache.has(position))return falloffCache.get(position);
   const value=Curves.evaluate(appearance.verticalFalloffCurve,position);
   if(falloffCache.size<4096)falloffCache.set(position,value);
   return value;
  }
  function frameAt(seconds,resolveAnchor){
   number(seconds,'seconds',0,1e8);if(resolveAnchor!==undefined&&typeof resolveAnchor!=='function')fail('anchor resolver');
   const t=one?seconds:phase(seconds,settings.durationFrames),frameFade=one?fade(t):1;
   const rows=compiled.map(({layer:l,field,wisps})=>{
    const offset=l.timeOffsetFrames/60,local=one?t-offset:phase(t-offset,settings.durationFrames),envelope=l.alpha*frameFade*(one?fade(local):1);
    if(!l.enabled||!l.visible||!envelope||!settings.maximumAlpha)return {layer:l,sample:()=>[0,0,0,0]};
    const progress=local/(one?end:period),density=appearance?Curves.evaluate(appearance.fogDensityCurve,progress):1;
    const rgba=appearance?.bankPalette?Colors.sample(appearance.bankPalette,one?progress:1-Math.abs(2*progress-1)):[...l.color,1];
    const alpha=envelope*density*rgba[3];
    const a=l.anchor,pose=a.type==='world'?a:resolveAnchor?.(a,seconds);
    if(pose==null)return {layer:l,sample:()=>[0,0,0,0]};
    const px=number(pose.x,'resolved x',-100000,100000),py=number(pose.y,'resolved y',-100000,100000),ar=number(pose.rotation,'resolved rotation',-360000,360000)*Math.PI/180;
    const x=px+l.x*Math.cos(ar)-l.y*Math.sin(ar),y=py+l.x*Math.sin(ar)+l.y*Math.cos(ar),r=ar+l.rotation*Math.PI/180,co=Math.cos(r),si=Math.sin(r);
    const particles=wisps?wisps.particles(local,envelope):[];
    return {layer:l,color:rgba.slice(0,3),particles,sample:(wx,wy)=>{
     const dx=wx-x,dy=wy-y,lx=dx*co+dy*si,ly=-dx*si+dy*co,edge=1-Math.abs(lx)/(l.width/2);
     const raw=edge>0&&alpha?field.sample(lx,ly,local):0;
     const opacity=raw?alpha*smooth(edge/(.05+.45*settings.softness))*raw*falloff(ly/field.settings.height+.5):0;
     const bank=opacity?[...rgba.slice(0,3),opacity]:[0,0,0,0];
     return particles.length?Wisps.composite(bank,particles,lx,ly):bank;
    }};
   });
   function coordinates(x,y){number(x,'x',-100000,100000);number(y,'y',-100000,100000);}
   function sampleLayer(id,x,y){coordinates(x,y);const row=rows.find(v=>v.layer.id===id);if(!row)fail('layer ID');return row.sample(x,y);}
   function compositePixel(selected,x,y){
    coordinates(x,y);let r=0,g=0,b=0,a=0;
    for(const row of selected){const [red,green,blue,opacity]=row.sample(x,y);if(!opacity)continue;const remain=1-opacity;r=red*opacity+r*remain;g=green*opacity+g*remain;b=blue*opacity+b*remain;a=opacity+a*remain;}
    const byte=Math.round(a*255);return byte?[Math.round(r/a),Math.round(g/a),Math.round(b/a),byte]:[0,0,0,0];
   }
   function samplePixel(x,y){return compositePixel(rows,x,y);}
   function rasterize(width,height,ids){
    integer(width,'raster width',1,512);integer(height,'raster height',1,512);
    let selected=rows;if(ids!==undefined){if(!Array.isArray(ids)||new Set(ids).size!==ids.length||Array.from(ids).some(id=>!rows.some(row=>row.layer.id===id)))fail('raster layer IDs');const set=new Set(ids);selected=rows.filter(row=>set.has(row.layer.id));}
    const rgba=new Uint8Array(width*height*4);if(!selected.length)return rgba;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)rgba.set(compositePixel(selected,(x+.5)*512/width,(y+.5)*512/height),(y*width+x)*4);return rgba;
   }
   function wispParticles(id){const row=rows.find(v=>v.layer.id===id);if(!row)fail('layer ID');return row.particles||[];}
   return Object.freeze({sampleLayer,samplePixel,rasterize,wispParticles});
  }
  function wispSchedule(id){const row=compiled.find(v=>v.layer.id===id);if(!row)fail('layer ID');return row.wisps?.trace||null;}
  return Object.freeze({settings,period,frameAt,wispSchedule});
 }
 return {defaults,normalize,createPlan,bankPalette};
});
