// ICE-01: blueprint-faithful Freeze Spread plan over the shared frost growth.
// The frost geometry is FxFreezeStatic; this module owns the 12 mirrored
// parameters, deterministic seeded nuclei and the branches/mist layers.
(function(root,factory){
 const load=(key,path)=>root[key]||(typeof require==='function'?require(path):null);
 const api=Object.freeze(factory(
  load('FxFreezeStatic','./freeze-static.js'),
  load('FxCurves','../../template/src/curve-core.js'),
  load('FxSpritesheetPng','../../template/src/spritesheet-png.js')));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFreezeSpread=api;
})(globalThis,function(Freeze,Curves,Png){
 'use strict';
 if(!Freeze||!Curves||!Png)throw Error('ICE-01 missing shared core');
 const EFFECT_ID='fx.ice.freeze-spread',COUNT=40,FPS=60,TAU=2*Math.PI;
 const LAYERS=Object.freeze(['frost','branches','mist']);
 const QUALITY=Object.freeze({low:Object.freeze({branches:16,mist:4}),balanced:Object.freeze({branches:48,mist:10}),high:Object.freeze({branches:96,mist:20})});
 const fail=m=>{throw RangeError('FREEZE SPREAD '+m);};
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const mod=(x,n)=>{const v=x%n;return v<0?v+n:v||0;};
 function number(v,min,max,label,integer=false){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isInteger(v)))fail('invalid '+label);return v;}
 function boolean(v,label){if(typeof v!=='boolean')fail('invalid '+label);return v;}
 function one(v,choices,label){if(!choices.includes(v))fail('invalid '+label);return v;}
 function shape(o,keys,label){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('invalid '+label+' fields');}
 function freeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
 function hash(seed,i){let v=(seed^Math.imul(i+1,0x9e3779b1))|0;v=Math.imul(v^(v>>>16),0x7feb352d);v=Math.imul(v^(v>>>15),0x846ca68b);return ((v^(v>>>16))>>>0)/4294967296;}
 function hashText(s){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h|0;}

 // Exact mirror of references/fx/ice/freeze-spread.md parameters[].
 const PARAMETERS=Object.freeze([
  Object.freeze({key:'growthRadius',type:'integer',default:60,min:10,max:300,step:1,unit:'px',controlGroup:'Frost',exportPath:'settings.growthRadius'}),
  Object.freeze({key:'edgeWidth',type:'number',default:8,min:.5,max:45,step:.5,unit:'px',controlGroup:'Frost',exportPath:'settings.edgeWidth'}),
  Object.freeze({key:'frostOpacity',type:'number',default:1,min:0,max:1,step:.01,unit:'normalized',controlGroup:'Frost',exportPath:'settings.frostOpacity'}),
  Object.freeze({key:'edgeGlow',type:'number',default:.6,min:0,max:1,step:.01,unit:'normalized',controlGroup:'Frost',exportPath:'settings.edgeGlow'}),
  Object.freeze({key:'nucleiCount',type:'integer',default:1,min:0,max:64,step:1,unit:'nuclei',controlGroup:'Nuclei',exportPath:'settings.nucleiCount'}),
  Object.freeze({key:'branchDensity',type:'number',default:.3,min:0,max:1,step:.01,unit:'normalized',controlGroup:'Branches',exportPath:'settings.branchDensity'}),
  Object.freeze({key:'mistDensity',type:'number',default:.2,min:0,max:1,step:.01,unit:'normalized',controlGroup:'Mist',exportPath:'settings.mistDensity'}),
  Object.freeze({key:'spatialJitter',type:'number',default:.2,min:0,max:.45,step:.01,unit:'normalized',controlGroup:'Spacing',exportPath:'settings.spatialJitter'}),
  Object.freeze({key:'timeJitter',type:'number',default:0,min:0,max:.45,step:.01,unit:'normalized',controlGroup:'Timing',exportPath:'settings.timeJitter'}),
  Object.freeze({key:'seed',type:'integer',default:4411,min:-2147483648,max:2147483647,step:1,unit:'seed',controlGroup:'Random',exportPath:'settings.seed'}),
  Object.freeze({key:'neighborhood',type:'enum',default:'8',choices:Object.freeze(['4','8']),unit:'mode',controlGroup:'Frost',exportPath:'settings.neighborhood'}),
  Object.freeze({key:'quality',type:'enum',default:'balanced',choices:Object.freeze(['low','balanced','high']),unit:'mode',controlGroup:'Random',exportPath:'settings.quality'})
 ]);
 const CURVES=Object.freeze([
  Object.freeze({key:'coverage',domain:'effectTime',inputUnit:'normalized-duration',valueUnit:'normalized',monotonic:true,points:Object.freeze([[0,0],[1,1]])}),
  Object.freeze({key:'edgeGlowCurve',domain:'effectTime',inputUnit:'normalized-duration',valueUnit:'normalized',monotonic:false,points:Object.freeze([[0,.2],[.5,1],[1,.4]])}),
  Object.freeze({key:'branchAlpha',domain:'particleAge',inputUnit:'normalized-lifetime',valueUnit:'normalized',monotonic:false,points:Object.freeze([[0,0],[.3,1],[1,0]])}),
  Object.freeze({key:'mistAlpha',domain:'particleAge',inputUnit:'normalized-lifetime',valueUnit:'normalized',monotonic:false,points:Object.freeze([[0,0],[.4,.5],[1,0]])})
 ]);
 const PALETTES=Object.freeze([
  Object.freeze({key:'frostColor',domain:'pathPosition',stops:Object.freeze(['#EAF6FF','#8FD3FF'])}),
  Object.freeze({key:'edgeColor',domain:'pathPosition',stops:Object.freeze(['#FFFFFF','#4FA8E8'])}),
  Object.freeze({key:'mistColor',domain:'particleAge',stops:Object.freeze(['#EAF6FF','#8FD3FF'])})
 ]);
 const LAYER_DEFAULTS=Object.freeze({
  frost:Object.freeze({enabled:true,x:256,y:256,timeOffset:0,seed:0}),
  branches:Object.freeze({enabled:true,x:256,y:256,timeOffset:2,seed:101}),
  mist:Object.freeze({enabled:true,x:256,y:256,timeOffset:-2,seed:202})
 });
 function curve(spec,points=spec.points){
  return Curves.normalize({schemaVersion:1,parameterKey:spec.key,domain:spec.domain,inputUnit:spec.inputUnit,valueUnit:spec.valueUnit,inputRange:[0,1],valueRange:[0,1],defaultValue:points[0][1],clamp:'hold',monotonic:spec.monotonic,keys:points.map(([x,y],i)=>({id:'k'+i,x,y,mode:'linear'}))});
 }
 function defaults(){
  return {schemaVersion:1,effectId:EFFECT_ID,
   growthRadius:60,edgeWidth:8,frostOpacity:1,edgeGlow:.6,nucleiCount:1,branchDensity:.3,mistDensity:.2,spatialJitter:.2,timeJitter:0,seed:4411,neighborhood:'8',quality:'balanced',
   layers:Object.fromEntries(LAYERS.map(k=>[k,{...LAYER_DEFAULTS[k]}])),
   curves:Object.fromEntries(CURVES.map(spec=>[spec.key,curve(spec)])),
   palettes:Object.fromEntries(PALETTES.map(spec=>[spec.key,[...spec.stops]]))};
 }
 const HEX=/^#[0-9a-f]{6}$/i;
 function normalize(input){
  const base=defaults();shape(input,Object.keys(base),'settings');if(input.schemaVersion!==1)fail('schemaVersion');if(input.effectId!==EFFECT_ID)fail('effectId');
  const c={schemaVersion:1,effectId:EFFECT_ID};
  for(const p of PARAMETERS){
   if(p.type==='enum')c[p.key]=one(input[p.key],p.choices,p.key);
   else c[p.key]=number(input[p.key],p.min,p.max,p.key,p.type==='integer');
  }
  shape(input.layers,LAYERS,'layers');c.layers={};
  for(const k of LAYERS){const l=input.layers[k];shape(l,Object.keys(LAYER_DEFAULTS[k]),'layer '+k);c.layers[k]={enabled:boolean(l.enabled,'enabled'),x:number(l.x,-16384,16384,'layer x',true),y:number(l.y,-16384,16384,'layer y',true),timeOffset:number(l.timeOffset,-3600,3600,'layer timeOffset'),seed:number(l.seed,-2147483648,2147483647,'layer seed',true)};}
  shape(input.curves,CURVES.map(v=>v.key),'curves');c.curves={};
  for(const spec of CURVES){
   const v=Curves.normalize(input.curves[spec.key]);if(v.parameterKey!==spec.key||v.domain!==spec.domain||v.inputUnit!==spec.inputUnit||v.valueUnit!==spec.valueUnit||v.inputRange[0]!==0||v.inputRange[1]!==1||v.valueRange[0]!==0||v.valueRange[1]!==1||v.clamp!=='hold'||v.monotonic!==spec.monotonic)fail('curve binding '+spec.key);
   if(spec.monotonic&&(v.keys[0].y!==0||v.keys.at(-1).y!==1))fail('coverage endpoints');c.curves[spec.key]=v;
  }
  shape(input.palettes,PALETTES.map(v=>v.key),'palettes');c.palettes={};
  for(const spec of PALETTES){const stops=input.palettes[spec.key];if(!Array.isArray(stops)||stops.length<2||stops.length>4||stops.some(s=>typeof s!=='string'||!HEX.test(s)))fail('palette '+spec.key);c.palettes[spec.key]=stops.map(s=>s.toLowerCase());}
  return freeze(c);
 }
 function paletteAt(stops,t){
  if(stops.length===1)return rgb(stops[0]);const x=clamp(t,0,1)*(stops.length-1),i=Math.min(stops.length-2,Math.floor(x)),f=x-i,a=rgb(stops[i]),b=rgb(stops[i+1]);
  return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
 }
 function rgb(hex){return [parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16)];}
 function layerPhase(c,id,phase){
  const layer=c.layers[id],jitter=(hash((c.seed^layer.seed)|0,hashText(id))*2-1)*c.timeJitter*12;
  return clamp((phase*39-layer.timeOffset-jitter)/39,0,1);
 }
 // Deterministic, spread-out nuclei chosen from visible alpha only.
 function selectNuclei(c,pixels,width,height,originX,originY){
  const count=c.nucleiCount;if(!count)return [];
  const origin=originY*width+originX,seed=(c.seed^c.layers.frost.seed)|0,candidates=[];
  for(let i=0;i<width*height;i++)if(pixels[i*4+3]>0&&i!==origin)candidates.push(i);
  const ranked=candidates.map(i=>({i,r:hash(seed,i)})).sort((a,b)=>a.r-b.r||a.i-b.i);
  const chosen=[],minGap=Math.max(2,Math.round(Math.sqrt(width*height/(count+1))/3));
  for(const v of ranked){if(chosen.length>=count)break;const x=v.i%width,y=Math.floor(v.i/width);if(chosen.every(j=>{const q=j%width,p=Math.floor(j/width);return (q-x)*(q-x)+(p-y)*(p-y)>=minGap*minGap;}))chosen.push(v.i);}
  if(chosen.length<count)for(const v of ranked){if(chosen.length>=count)break;if(!chosen.includes(v.i))chosen.push(v.i);}
  return chosen.map(i=>[i%width,Math.floor(i/width)]);
 }
 function branchMap(c,edge,width,height,originX,originY,phase){
  const alpha=new Float32Array(width*height);if(!c.layers.branches.enabled||c.branchDensity<=0)return {alpha,count:0};
  const budget=QUALITY[c.quality].branches,count=Math.round(c.branchDensity*budget);if(!count)return {alpha,count:0};
  const cells=[];for(let i=0;i<width*height;i++)if(edge[i])cells.push(i);
  const seed=(c.seed^c.layers.branches.seed)|0,strength=Curves.evaluate(c.curves.branchAlpha,phase);
  cells.sort((a,b)=>hash(seed,a)-hash(seed,b)||a-b);let drawn=0;
  for(const [n,cell] of cells.slice(0,count).entries()){
   const x=cell%width,y=Math.floor(cell/width);let dx=x-originX,dy=y-originY;const len=Math.hypot(dx,dy)||1;let angle=Math.atan2(dy/len,dx/len),px=x,py=y;
   const segments=2+Math.floor(hash(seed,cell+':'+n)*2);
   for(let s=0;s<segments;s++){
    angle+=(hash(seed,hashText(cell+':'+s))*2-1)*.8;const step=2+hash(seed,hashText(cell+':'+s+':len'))*4,nx=px+Math.cos(angle)*step,ny=py+Math.sin(angle)*step;
    line(alpha,width,height,px,py,nx,ny,strength);px=nx;py=ny;
   }
   drawn++;
  }
  return {alpha,count:drawn};
 }
 function line(out,width,height,x0,y0,x1,y1,value){
  if(value<=0)return;const steps=Math.max(1,Math.ceil(Math.hypot(x1-x0,y1-y0)));
  for(let s=0;s<=steps;s++){const x=Math.round(x0+(x1-x0)*s/steps),y=Math.round(y0+(y1-y0)*s/steps);if(x<0||y<0||x>=width||y>=height)continue;const i=y*width+x;if(value>out[i])out[i]=value;}
 }
 function mistMap(c,width,height,phase){
  const alpha=new Float32Array(width*height);if(!c.layers.mist.enabled||c.mistDensity<=0)return {alpha,count:0};
  const budget=QUALITY[c.quality].mist,count=Math.round(c.mistDensity*budget);if(!count)return {alpha,count:0};
  const seed=(c.seed^c.layers.mist.seed)|0,cx=clamp(c.layers.mist.x,0,width-1),cy=clamp(c.layers.mist.y,0,height-1),reach=c.growthRadius,strength=Curves.evaluate(c.curves.mistAlpha,phase);
  for(let n=0;n<count;n++){
   const angle=hash(seed,hashText(n+':a'))*TAU,dist=reach*(.3+.9*hash(seed,hashText(n+':d'))),x=cx+Math.cos(angle)*dist,y=cy+Math.sin(angle)*dist,r=16+hash(seed,hashText(n+':r'))*40;
   for(let py=Math.max(0,Math.floor(y-r));py<=Math.min(height-1,Math.ceil(y+r));py++)for(let px=Math.max(0,Math.floor(x-r));px<=Math.min(width-1,Math.ceil(x+r));px++){
    const d=Math.hypot(px-x,py-y);if(d>=r)continue;const i=py*width+px,v=(1-d/r)*(1-d/r)*strength;if(v>alpha[i])alpha[i]=v;
   }
  }
  return {alpha,count};
 }
 async function compile(bytes,input=defaults()){
  if(!(bytes instanceof Uint8Array)||bytes.length<24)fail('PNG bytes');
  const c=normalize(input);
  const sheet=await Png.create({bytes,assetId:'freeze-spread-source',clipId:'still',rights:'unknown',layout:{mode:'grid',columns:1,rows:1,frameCount:1},fps:FPS,loop:false});
  const width=sheet.manifest.width,height=sheet.manifest.height,pixels=sheet.frame(0);
  const source=await Freeze.loadPng(bytes);
  if(source.width!==width||source.height!==height)fail('source dimensions changed');
  const originX=clamp(c.layers.frost.x,0,width-1),originY=clamp(c.layers.frost.y,0,height-1);
  const nuclei=selectNuclei(c,pixels,width,height,originX,originY);
  // FxFreezeStatic binds its edge curve to parameterKey 'edgeGlow'; the
  // blueprint curve is 'edgeGlowCurve'. Same normalized samples, explicit key.
  const edgeGlowCurve=Curves.normalize({...c.curves.edgeGlowCurve,parameterKey:'edgeGlow'});
  const frost=Freeze.compile(source,{schemaVersion:1,originX,originY,growthRadius:c.growthRadius,edgeWidth:c.edgeWidth,neighborhood:Number(c.neighborhood),seed:(c.seed^c.layers.frost.seed)|0,noiseRoughness:c.spatialJitter,additionalNuclei:nuclei,maskEnabled:true,edgeEnabled:true,frostOpacity:1,glow:1,frostColor:[255,255,255],edgeColor:[255,255,255],coverageCurve:c.curves.coverage,edgeGlowCurve});
  const snapshot=pixels.slice(),size=width*height;
  const diagnostics=freeze({transparentOrigin:snapshot[(originY*width+originX)*4+3]===0,clampedOrigin:originX!==c.layers.frost.x||originY!==c.layers.frost.y,visiblePixels:Array.from({length:size},(_,i)=>snapshot[i*4+3]).filter(Boolean).length,nuclei:nuclei.length});
  function sample(frame){
   number(frame,0,COUNT-1,'frame',true);
   const phase=frame/(COUNT-1),frostPhase=layerPhase(c,'frost',phase),frostFrame=Math.round(frostPhase*(COUNT-1));
   const s=c.layers.frost.enabled?frost.sample(frostFrame):{step:0,coverageProgress:0,coverage:new Uint8Array(size),edge:new Uint8Array(size)};
   const mistPhase=layerPhase(c,'mist',phase),mist=c.layers.mist.enabled?mistMap(c,width,height,mistPhase):{alpha:new Float32Array(size),count:0};
   const branches=c.layers.branches.enabled?branchMap(c,s.edge,width,height,clamp(c.layers.branches.x,0,width-1),clamp(c.layers.branches.y,0,height-1),phase):{alpha:new Float32Array(size),count:0};
   const frostColor=paletteAt(c.palettes.frostColor,s.coverageProgress),edgeColor=paletteAt(c.palettes.edgeColor,s.coverageProgress),mistColor=paletteAt(c.palettes.mistColor,mistPhase),branchColor=paletteAt(c.palettes.frostColor,1);
   const edgeAmount=clamp(c.edgeGlow*Curves.evaluate(c.curves.edgeGlowCurve,phase),0,1),mistAmount=clamp(c.mistDensity*Curves.evaluate(c.curves.mistAlpha,mistPhase),0,1),rgba=snapshot.slice();
   for(let i=0;i<size;i++){
    const k=i*4;if(!snapshot[k+3]){rgba[k]=rgba[k+1]=rgba[k+2]=0;continue;}
    let r=snapshot[k],g=snapshot[k+1],b=snapshot[k+2];
    if(mist.alpha[i]>0){const a=mist.alpha[i]*mistAmount;r+=(mistColor[0]-r)*a;g+=(mistColor[1]-g)*a;b+=(mistColor[2]-b)*a;}
    if(s.coverage[i]){r+=(frostColor[0]-r)*c.frostOpacity;g+=(frostColor[1]-g)*c.frostOpacity;b+=(frostColor[2]-b)*c.frostOpacity;}
    if(s.edge[i]&&edgeAmount>0){r+=(edgeColor[0]-r)*edgeAmount;g+=(edgeColor[1]-g)*edgeAmount;b+=(edgeColor[2]-b)*edgeAmount;}
    if(branches.alpha[i]>0){const a=branches.alpha[i];r+=(branchColor[0]-r)*a;g+=(branchColor[1]-g)*a;b+=(branchColor[2]-b)*a;}
    rgba[k]=Math.round(clamp(r,0,255));rgba[k+1]=Math.round(clamp(g,0,255));rgba[k+2]=Math.round(clamp(b,0,255));
   }
   return {width,height,frame,timeSeconds:frame/FPS,phase,frostFrame,coverageProgress:s.coverageProgress,step:s.step,rgba,coverage:s.coverage,edge:s.edge,layers:{frost:{enabled:c.layers.frost.enabled,frame:frostFrame,phase:frostPhase},branches:{enabled:c.layers.branches.enabled,count:branches.count},mist:{enabled:c.layers.mist.enabled,count:mist.count}}};
  }
  return Object.freeze({width,height,source,settings:c,nuclei:freeze(nuclei.map(p=>[...p])),diagnostics,sample});
 }
 function preset(input){
  const c=normalize(input),settings=Object.fromEntries(PARAMETERS.map(p=>[p.key,c[p.key]]));
  return freeze({schemaVersion:1,effectId:EFFECT_ID,parameterMap:Object.fromEntries(PARAMETERS.map(p=>[p.key,p.exportPath])),settings,layers:c.layers,curves:c.curves,palettes:c.palettes});
 }
 return {EFFECT_ID,COUNT,FPS,LAYERS,PARAMETERS,CURVES,PALETTES,LAYER_DEFAULTS,QUALITY,defaults,normalize,compile,preset,paletteAt,selectNuclei,branchMap,mistMap,layerPhase};
});
