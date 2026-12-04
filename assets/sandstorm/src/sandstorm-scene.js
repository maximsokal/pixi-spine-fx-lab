(function(root,factory){
 const api=Object.freeze(factory(root.FxSandField||(typeof require==='function'?require('./sandstorm-field.js'):null),root.FxSandParticles||(typeof require==='function'?require('./sandstorm-particles.js'):null),root.FxCurves||(typeof require==='function'?require('../../template/src/curve-core.js'):null),root.FxColors||(typeof require==='function'?require('../../template/src/color-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSandstormScene=api;
})(globalThis,function(Field,Particles,Curves,Colors){
 'use strict';
 if(!Field||!Particles||!Curves||!Colors)throw Error('AIR-06 requires FxSandField, FxSandParticles, FxCurves and FxColors');
 const fail=name=>{throw RangeError('AIR-06 invalid '+name);};
 const QUALITIES=['low','balanced','high'],DISTRIBUTIONS=['even','random','clustered'],MODES=['loop','oneShot'],LAYER_KINDS=['grains','haze','streaks'];
 // The 13 AIR-06 artist parameters, exactly as registered in references/fx/air/sandstorm.md.
 const PARAMETERS=Object.freeze({
  particleRate:{type:'number',default:90,min:0,max:500,integer:false},
  windSpeed:{type:'number',default:210,min:0,max:900,integer:false},
  grainRadius:{type:'number',default:2,min:.5,max:8,integer:false},
  stormDensity:{type:'number',default:.75,min:0,max:1,integer:false},
  layerParallax:{type:'number',default:.45,min:0,max:1,integer:false},
  gustAngle:{type:'number',default:5,min:-80,max:80,integer:false},
  grainGap:{type:'number',default:6,min:1,max:45,integer:false},
  spatialJitter:{type:'number',default:.45,min:0,max:.45,integer:false},
  timeJitter:{type:'number',default:0,min:0,max:.45,integer:false},
  seed:{type:'integer',default:6041,min:-2147483648,max:2147483647,integer:true},
  distribution:{type:'enum',default:'even',choices:DISTRIBUTIONS},
  quality:{type:'enum',default:'balanced',choices:QUALITIES},
  spacingCurveEnabled:{type:'boolean',default:false}
 });
 function number(v,name,min,max){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max)fail(name);return v;}
 function integer(v,name,min,max){number(v,name,min,max);if(!Number.isInteger(v))fail(name);return v;}
 function bool(v,name){if(typeof v!=='boolean')fail(name);return v;}
 function pick(v,choices,name){if(!choices.includes(v))fail(name);return v;}
 function exact(v,keys,name){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(k=>!Object.hasOwn(v,k)))fail(name);}
 function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){for(const x of Object.values(v))freeze(x);Object.freeze(v);}return v;}
 function parameter(key,value){const spec=PARAMETERS[key];if(spec.type==='number')return number(value,key,spec.min,spec.max);if(spec.type==='integer')return integer(value,key,spec.min,spec.max);if(spec.type==='boolean')return bool(value,key);return pick(value,spec.choices,key);}
 function params(input){return Object.fromEntries(Object.keys(PARAMETERS).map(key=>[key,parameter(key,input[key])]));}
 const smooth=v=>{const t=Math.max(0,Math.min(1,v));return t*t*(3-2*t);};
 function anchor(){return {type:'world',space:'world',name:'',slot:'',x:256,y:256,rotation:0};}
 function layer(id,kind,seed,y,alpha,enabled=true){return {id,kind,seed,x:0,y,rotation:0,timeOffsetFrames:kind==='grains'?-12:kind==='haze'?0:8,enabled,visible:true,alpha,anchor:anchor()};}
 function curve(key,domain,inputUnit,valueUnit,valueRange,defaultValue,knots){
  return Curves.normalize({schemaVersion:1,parameterKey:key,domain,inputUnit,valueUnit,inputRange:[0,1],valueRange,defaultValue,clamp:'hold',monotonic:false,keys:knots.map(([x,y],i)=>({id:'key'+i,x,y,mode:'linear'}))});
 }
 function defaultCurves(){return {
  windIntensity:curve('windIntensity','effectTime','normalized-duration','multiplier',[0,1],.3,[[0,.3],[.3,1],[.75,.7],[1,.3]]),
  fogAlpha:curve('fogAlpha','particleAge','normalized-lifetime','multiplier',[0,1],0,[[0,0],[.2,.5],[1,0]]),
  grainSpeed:curve('grainSpeed','particleAge','normalized-lifetime','multiplier',[0,2],1,[[0,1.1],[1,.75]])
 };}
 const PALETTE_STOPS=['#ECD2A4','#BD976A','#876341'];
 function palette(key){return Colors.normalize({schemaVersion:1,parameterKey:key,domain:'particleAge',inputUnit:'normalized-lifetime',space:'srgb',clamp:'hold',stops:PALETTE_STOPS.map((hex,index)=>({id:'stop'+index,position:index/(PALETTE_STOPS.length-1),rgba:[...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)),1]}))});}
 function defaultPalettes(){return {grainsColor:palette('grainsColor'),hazeColor:palette('hazeColor'),streaksColor:palette('streaksColor')};}
 function defaults(){return {schemaVersion:1,mode:'loop',durationFrames:120,...Object.fromEntries(Object.entries(PARAMETERS).map(([key,spec])=>[key,spec.default])),curves:defaultCurves(),palettes:defaultPalettes(),layers:[
  layer('grains','grains',31,-26,.85),layer('haze','haze',47,0,.18),layer('streaks','streaks',59,24,.55)
 ]};}
 const configKeys=Object.keys(defaults()),layerKeys=Object.keys(defaults().layers[0]),anchorKeys=Object.keys(anchor());
 const curveSpecs=[['windIntensity','effectTime','normalized-duration',[0,1]],['fogAlpha','particleAge','normalized-lifetime',[0,1]],['grainSpeed','particleAge','normalized-lifetime',[0,2]]];
 function normalizeCurves(input,mode){
  exact(input,curveSpecs.map(s=>s[0]),'curves');
  const result={};
  for(const [key,domain,unit,range] of curveSpecs){
   const c=Curves.normalize(input[key]);
   if(c.parameterKey!==key||c.domain!==domain||c.inputUnit!==unit||c.valueUnit!=='multiplier'||c.valueRange[0]!==range[0]||c.valueRange[1]!==range[1]||c.clamp!=='hold')fail(key);
   result[key]=c;
  }
  const keys=result.windIntensity.keys,last=keys.at(-1),previous=keys.at(-2);
  if(mode==='loop'&&(keys[0].y!==last.y||(previous.mode==='stepped'&&previous.y!==last.y)))fail('wind loop seam');
  if(result.fogAlpha.keys[0].y!==0||result.fogAlpha.keys.at(-1).y!==0)fail('fog alpha endpoints');
  if(result.grainSpeed.keys[0].y<=0)fail('grain speed start');
  return result;
 }
 function normalizePalettes(input){
  exact(input,['grainsColor','hazeColor','streaksColor'],'palettes');
  const result={};
  for(const key of ['grainsColor','hazeColor','streaksColor']){
   if(!Array.isArray(input[key]?.stops)||Array.from(input[key].stops).some(s=>!s||!Array.isArray(s.rgba)||!Array.from(s.rgba).every(Number.isFinite)))fail(key+' stops');
   const p=Colors.normalize(input[key]);
   if(p.parameterKey!==key||p.domain!=='particleAge')fail(key);
   result[key]=p;
  }
  return result;
 }
 function normalizeAnchor(a){
  exact(a,anchorKeys,'anchor');const type=pick(a.type,['world','skeleton','bone','slot','attachment'],'anchor type');
  if(typeof a.name!=='string'||a.name.length>128||typeof a.slot!=='string'||a.slot.length>128||(['bone','slot','attachment'].includes(type)&&!a.name.trim())||(type==='attachment'&&!a.slot.trim()))fail('anchor name');
  return {type,space:pick(a.space,['world','local'],'anchor space'),name:a.name,slot:a.slot,x:number(a.x,'anchor x',-10000,10000),y:number(a.y,'anchor y',-10000,10000),rotation:number(a.rotation,'anchor rotation',-360,360)};
 }
 function normalize(input){
  if(!input||typeof input!=='object'||Array.isArray(input))fail('settings');
  exact(input,configKeys,'settings');if(input.schemaVersion!==1)fail('schemaVersion');
  const mode=pick(input.mode,MODES,'mode'),durationFrames=integer(input.durationFrames,'durationFrames',1,3600);
  if(mode==='oneShot'&&durationFrames!==40)fail('oneShot duration');
  const base={mode,durationFrames,...params(input)};
  if(!Array.isArray(input.layers)||input.layers.length<1||input.layers.length>8)fail('layer count');
  const ids=new Set();const layers=Array.from(input.layers,l=>{
   exact(l,layerKeys,'layer');if(typeof l.id!=='string'||!/^[a-z][a-z0-9_-]{0,63}$/i.test(l.id)||ids.has(l.id))fail('layer ID');ids.add(l.id);
   return {id:l.id,kind:pick(l.kind,LAYER_KINDS,'kind'),seed:integer(l.seed,'layer seed',-2147483648,2147483647),x:number(l.x,'layer x',-10000,10000),y:number(l.y,'layer y',-10000,10000),rotation:number(l.rotation,'layer rotation',-360,360),timeOffsetFrames:integer(l.timeOffsetFrames,'time offset',-3600,3600),enabled:bool(l.enabled,'enabled'),visible:bool(l.visible,'visible'),alpha:number(l.alpha,'layer alpha',0,1),anchor:normalizeAnchor(l.anchor)};
  });
  return freeze({schemaVersion:1,...base,curves:normalizeCurves(input.curves,mode),palettes:normalizePalettes(input.palettes),layers});
 }
 function phase(t,frames){const authored=t*60,nearest=Math.round(authored),v=Math.abs(authored-nearest)<=6e-8?nearest:authored;return ((v%frames)+frames)%frames/60;}
 function createPlan(input){
  const settings=normalize(input),period=settings.durationFrames/60,one=settings.mode==='oneShot',end=(settings.durationFrames-1)/60;
  const base=Object.fromEntries(['particleRate','windSpeed','grainRadius','stormDensity','layerParallax','gustAngle','grainGap','spatialJitter','timeJitter','seed','distribution','quality','spacingCurveEnabled','mode','durationFrames'].map(k=>[k,settings[k]]));
  const paletteFor={grains:settings.palettes.grainsColor,haze:settings.palettes.hazeColor,streaks:settings.palettes.streaksColor};
  const compiled=settings.layers.map(l=>({layer:l,plan:Particles.createLayerPlan(base,l,{windCurve:settings.curves.windIntensity,palette:paletteFor[l.kind],grainSpeedCurve:settings.curves.grainSpeed,fogAlphaCurve:settings.curves.fogAlpha})}));
  const fade=t=>t<=0||t>=end?0:Math.min(smooth(t/(end*.2)),smooth((end-t)/(end*.2)));
  const gust=settings.curves.windIntensity;
  function frameAt(seconds,resolveAnchor){
   number(seconds,'seconds',0,1e8);if(resolveAnchor!==undefined&&typeof resolveAnchor!=='function')fail('anchor resolver');
   const t=one?seconds:phase(seconds,settings.durationFrames),frameFade=one?fade(t):1;
   const rows=compiled.map(({layer:l,plan})=>{
    const offset=l.timeOffsetFrames/60,local=one?t-offset:phase(t-offset,settings.durationFrames),envelope=l.alpha*frameFade*(one?fade(local):1);
    if(!l.enabled||!l.visible||!envelope)return {layer:l,particles:[],sample:()=>[0,0,0,0]};
    const a=l.anchor,pose=a.type==='world'?a:resolveAnchor?.(a,seconds);
    if(pose==null)return {layer:l,particles:[],sample:()=>[0,0,0,0]};
    const px=number(pose.x,'resolved x',-100000,100000),py=number(pose.y,'resolved y',-100000,100000),ar=number(pose.rotation,'resolved rotation',-360000,360000)*Math.PI/180;
    const x=px+l.x*Math.cos(ar)-l.y*Math.sin(ar),y=py+l.x*Math.sin(ar)+l.y*Math.cos(ar),r=ar+l.rotation*Math.PI/180,co=Math.cos(r),si=Math.sin(r);
    const wind=Curves.evaluate(gust,one?local/(one?end:period):local/period);
    const particles=plan.particles(local,envelope*wind);
    return {layer:l,particles,sample:(wx,wy)=>{
     const dx=wx-x,dy=wy-y,lx=dx*co+dy*si,ly=-dx*si+dy*co,edge=1-Math.abs(lx)/512;
     if(edge<=0)return [0,0,0,0];
     return Particles.composite([0,0,0,0],particles,lx,ly);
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
   function particles(id){const row=rows.find(v=>v.layer.id===id);if(!row)fail('layer ID');return row.particles||[];}
   return Object.freeze({sampleLayer,samplePixel,rasterize,particles});
  }
  function schedule(id){const row=compiled.find(v=>v.layer.id===id);if(!row)fail('layer ID');return row.plan.trace;}
  return Object.freeze({settings,period,frameAt,schedule});
 }
 function paletteHexes(p){return p.stops.map(s=>Colors.hex(s.rgba));}
 return {PARAMETERS,QUALITIES,DISTRIBUTIONS,MODES,LAYER_KINDS,PALETTE_STOPS,defaults,normalize,createPlan,palette,paletteHexes,phase};
});
