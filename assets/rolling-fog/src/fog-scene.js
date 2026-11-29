(function(root,factory){
 const api=Object.freeze(factory(root.FxFogField||(typeof require==='function'?require('./fog-field.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFogScene=api;
})(globalThis,function(Field){
 'use strict';
 if(!Field)throw Error('AIR-04 requires FxFogField');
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
 function defaults(){return {schemaVersion:1,mode:'loop',...Field.defaults(),layers:[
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
  exact(input,configKeys,'settings');if(input.schemaVersion!==1)fail('schemaVersion');
  const base=Field.createField(Object.fromEntries(Object.keys(Field.defaults()).map(k=>[k,input[k]]))).settings;
  const mode=pick(input.mode,['loop','oneShot'],'mode');if(mode==='oneShot'&&base.durationFrames!==40)fail('oneShot duration');
  if(!Array.isArray(input.layers)||input.layers.length<1||input.layers.length>8)fail('layer count');
  const ids=new Set();const layers=Array.from(input.layers,l=>{
   exact(l,layerKeys,'layer');if(typeof l.id!=='string'||!/^[a-z][a-z0-9_-]{0,63}$/i.test(l.id)||ids.has(l.id))fail('layer ID');ids.add(l.id);
   if(!Array.isArray(l.color)||l.color.length!==3)fail('color');
   return {id:l.id,kind:pick(l.kind,['near','far','tendril'],'kind'),seed:integer(l.seed,'layer seed',-2147483648,2147483647),x:number(l.x,'layer x',-10000,10000),y:number(l.y,'layer y',-10000,10000),rotation:number(l.rotation,'layer rotation',-360,360),timeOffsetFrames:integer(l.timeOffsetFrames,'time offset',-3600,3600),enabled:bool(l.enabled,'enabled'),visible:bool(l.visible,'visible'),alpha:number(l.alpha,'layer alpha',0,1),color:Array.from(l.color,v=>integer(v,'RGB',0,255)),width:number(l.width,'width',15,1024),heightScale:number(l.heightScale,'height scale',.1,1),anchor:normalizeAnchor(l.anchor)};
  });return freeze({schemaVersion:1,mode,...base,layers});
 }
 function phase(t,frames){const authored=t*60,nearest=Math.round(authored),v=Math.abs(authored-nearest)<=6e-8?nearest:authored;return ((v%frames)+frames)%frames/60;}
 function createPlan(input){
  const settings=normalize(input),period=settings.durationFrames/60,one=settings.mode==='oneShot',end=(settings.durationFrames-1)/60;
  const base=Object.fromEntries(Object.keys(Field.defaults()).map(k=>[k,settings[k]]));
  const compiled=settings.layers.map(l=>({layer:l,field:Field.createField({...base,height:Math.max(15,base.height*l.heightScale),seed:(settings.seed^l.seed^hash(l.id))|0})}));
  const fade=t=>t<=0||t>=end?0:Math.min(smooth(t/(end*.2)),smooth((end-t)/(end*.2)));
  function frameAt(seconds,resolveAnchor){
   number(seconds,'seconds',0,1e8);if(resolveAnchor!==undefined&&typeof resolveAnchor!=='function')fail('anchor resolver');
   const t=one?seconds:phase(seconds,settings.durationFrames),frameFade=one?fade(t):1;
   const rows=compiled.map(({layer:l,field})=>{
    const offset=l.timeOffsetFrames/60,local=one?t-offset:phase(t-offset,settings.durationFrames),alpha=l.alpha*frameFade*(one?fade(local):1);
    if(!l.enabled||!l.visible||!alpha||!settings.maximumAlpha)return {layer:l,sample:()=>0};
    const a=l.anchor,pose=a.type==='world'?a:resolveAnchor?.(a,seconds);
    if(pose==null)return {layer:l,sample:()=>0};
    const px=number(pose.x,'resolved x',-100000,100000),py=number(pose.y,'resolved y',-100000,100000),ar=number(pose.rotation,'resolved rotation',-360000,360000)*Math.PI/180;
    const x=px+l.x*Math.cos(ar)-l.y*Math.sin(ar),y=py+l.x*Math.sin(ar)+l.y*Math.cos(ar),r=ar+l.rotation*Math.PI/180,co=Math.cos(r),si=Math.sin(r);
    return {layer:l,sample:(wx,wy)=>{
     const dx=wx-x,dy=wy-y,lx=dx*co+dy*si,ly=-dx*si+dy*co,edge=1-Math.abs(lx)/(l.width/2);
     if(edge<=0)return 0;
     return alpha*smooth(edge/(.05+.45*settings.softness))*field.sample(lx,ly,local);
    }};
   });
   function coordinates(x,y){number(x,'x',-100000,100000);number(y,'y',-100000,100000);}
   function sampleLayer(id,x,y){coordinates(x,y);const row=rows.find(v=>v.layer.id===id);if(!row)fail('layer ID');const a=row.sample(x,y);return a?[...row.layer.color,a]:[0,0,0,0];}
   function samplePixel(x,y){
    coordinates(x,y);let r=0,g=0,b=0,a=0;
    for(const row of rows){const opacity=row.sample(x,y);if(!opacity)continue;const [red,green,blue]=row.layer.color,remain=1-opacity;r=red*opacity+r*remain;g=green*opacity+g*remain;b=blue*opacity+b*remain;a=opacity+a*remain;}
    const byte=Math.round(a*255);return byte?[Math.round(r/a),Math.round(g/a),Math.round(b/a),byte]:[0,0,0,0];
   }
   function rasterize(width,height){integer(width,'raster width',1,512);integer(height,'raster height',1,512);const rgba=new Uint8Array(width*height*4);for(let y=0;y<height;y++)for(let x=0;x<width;x++)rgba.set(samplePixel((x+.5)*512/width,(y+.5)*512/height),(y*width+x)*4);return rgba;}
   return Object.freeze({sampleLayer,samplePixel,rasterize});
  }
  return Object.freeze({settings,period,frameAt});
 }
 return {defaults,normalize,createPlan};
});
