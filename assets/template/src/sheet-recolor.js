// FX-SHEET-ASSET-01 slice D: non-destructive palette variants with an exact-match
// remap table. Alpha bytes are copied unchanged, unknown colors are untouched, the
// source pixels are never mutated and source provenance is carried through by
// reference. No HSL approximation, no chroma keying, no wall clock.
(function(root,make){
 'use strict';const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSheetRecolor=api;
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({dimension:4096,pixels:16777216,frames:3600,colors:4096,paletteKeys:262144,recipeBytes:1048576});
 const RIGHTS=Object.freeze(['user-owned','licensed','unknown']);
 const fail=m=>{throw Error('FX-SHEET-RECOLOR: '+m);};
 const object=(v,k)=>{if(!v||typeof v!=='object'||Array.isArray(v))fail('invalid '+k);return v;};
 const exact=(o,keys)=>{object(o,'object');if(Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('unexpected fields');};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected field '+k);};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 const id=(v,k)=>{if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail('invalid '+k);return v;};
 const hex=(v,k)=>{if(typeof v!=='string'||!/^[a-f0-9]{64}$/.test(v))fail('invalid '+k);return v;};
 const rgba=(v,w,h,k)=>{if(!(v instanceof Uint8Array||v instanceof Uint8ClampedArray)||v.length!==w*h*4)fail('invalid '+k);return v;};
 const pack=c=>(c[0]<<16)|(c[1]<<8)|c[2];

 // A color key is exactly three 8-bit channels. Alpha is deliberately not part of a
 // key: every rule preserves the source alpha byte, so translucent and opaque pixels
 // of the same RGB always receive the same target color.
 function color(v,k){
  if(!Array.isArray(v)||v.length!==3)fail('invalid '+k);
  return Object.freeze(v.map((x,i)=>int(x,0,255,k+' channel '+i)));
 }
 function parseSource(v){
  exact(v,['assetId','clipId','sourceFileDigest','rights']);
  const assetId=id(v.assetId,'source asset ID'),clipId=id(v.clipId,'source clip ID'),sourceFileDigest=hex(v.sourceFileDigest,'source file digest');
  if(!RIGHTS.includes(v.rights))fail('invalid source rights');
  return Object.freeze({assetId,clipId,sourceFileDigest,rights:v.rights});
 }
 // Rules are canonicalized by packed source color so a recipe has exactly one frozen
 // representation regardless of authoring order; changedByRule indexes that order.
 function canonicalRules(list){
  if(!Array.isArray(list)||!list.length||list.length>LIMITS.colors)fail('rules required');
  const seen=new Set(),out=[];
  for(const [index,rule] of list.entries()){
   exact(rule,['from','to']);
   const from=color(rule.from,'rule '+index+' from'),to=color(rule.to,'rule '+index+' to'),key=pack(from);
   if(seen.has(key))fail('duplicate source color in rule '+index);
   if(pack(to)===key)fail('rule '+index+' maps a color to itself');
   seen.add(key);out.push(Object.freeze({from,to}));
  }
  out.sort((a,b)=>pack(a.from)-pack(b.from));
  return Object.freeze(out);
}

 function defineRecolor(input){
  allowed(input,['schemaVersion','variantId','source','rules']);
  if(input.schemaVersion!==undefined&&input.schemaVersion!==1)fail('invalid schema version');
  const variantId=id(input.variantId,'variant ID'),source=parseSource(input.source),rules=canonicalRules(input.rules);
  return Object.freeze({schemaVersion:1,variantId,source,rules,ruleCount:rules.length});
 }
 // Recipes are immutable values: undo is keeping the previous recipe, and a saved
 // variant round-trips through canonical JSON without losing IDs or provenance.
 function useRecipe(recipe){
  object(recipe,'recipe');
  allowed(recipe,['schemaVersion','variantId','source','rules','ruleCount']);
  if(recipe.schemaVersion!==1)fail('invalid recipe schema');
  const variantId=id(recipe.variantId,'variant ID'),source=parseSource(recipe.source),rules=canonicalRules(recipe.rules);
  if(recipe.ruleCount!==undefined&&recipe.ruleCount!==rules.length)fail('rule count mismatch');
  return {variantId,source:Object.isFrozen(recipe.source)?recipe.source:source,rules};
 }
 function serializeRecipe(recipe){
  const r=useRecipe(recipe);
  return JSON.stringify({schemaVersion:1,variantId:r.variantId,source:{assetId:r.source.assetId,clipId:r.source.clipId,sourceFileDigest:r.source.sourceFileDigest,rights:r.source.rights},rules:r.rules.map(rule=>({from:Array.from(rule.from),to:Array.from(rule.to)}))});
 }
 function parseRecipe(text){
  if(typeof text!=='string'||!text.length||text.length>LIMITS.recipeBytes)fail('invalid recipe text');
  let value;
  try{value=JSON.parse(text);}catch(error){fail('invalid recipe JSON');}
  return defineRecolor(value);
 }

 function frameEntries(list){
  if(!Array.isArray(list)||!list.length||list.length>LIMITS.frames)fail('frames required');
  return list.map((entry,index)=>{
   object(entry,'frame '+index);
   allowed(entry,['width','height','pixels','colorProfile']);
   const width=int(entry.width,1,LIMITS.dimension,'frame width'),height=int(entry.height,1,LIMITS.dimension,'frame height');
   if(width*height>LIMITS.pixels)fail('pixel budget');
   return {index,width,height,pixels:rgba(entry.pixels,width,height,'frame pixels'),colorProfile:entry.colorProfile};
  });
 }

 // Opaque-only sampling by default, matching palette review: translucent pixels are
 // counted but not bucketed unless explicitly requested. Entries are ordered by count
 // then RGB so the same sheet always produces the same swatch list.
 function analyzePalette(frames,input){
  const list=frameEntries(frames);
  if(input===undefined)input={};
  allowed(input,['includeTranslucent']);
  const includeTranslucent=input.includeTranslucent===undefined?false:bool(input.includeTranslucent,'includeTranslucent');
  const buckets=new Map();
  let opaquePixels=0,translucentPixels=0,transparentPixels=0;
  for(const frame of list){
   const pixels=frame.pixels;
   for(let o=0;o<pixels.length;o+=4){
    const alpha=pixels[o+3];
    if(!alpha){transparentPixels++;continue;}
    if(alpha!==255){translucentPixels++;if(!includeTranslucent)continue;}
    else opaquePixels++;
    const key=(pixels[o]<<16)|(pixels[o+1]<<8)|pixels[o+2];
    let bucket=buckets.get(key);
    if(!bucket){if(buckets.size>=LIMITS.paletteKeys)fail('palette exceeds key budget');bucket={count:0,opaqueCount:0,translucentCount:0};buckets.set(key,bucket);}
    bucket.count++;
    if(alpha===255)bucket.opaqueCount++;else bucket.translucentCount++;
   }
  }
  const sorted=Array.from(buckets,([key,bucket])=>({key,rgb:[key>>16&255,key>>8&255,key&255],count:bucket.count,opaqueCount:bucket.opaqueCount,translucentCount:bucket.translucentCount})).sort((a,b)=>b.count-a.count||a.key-b.key);
  const warnings=[];
  if(sorted.length>LIMITS.colors)warnings.push(Object.freeze({code:'PALETTE_TRUNCATED',dropped:sorted.length-LIMITS.colors}));
  const entries=Object.freeze(sorted.slice(0,LIMITS.colors).map(entry=>Object.freeze({rgb:Object.freeze(entry.rgb),count:entry.count,opaqueCount:entry.opaqueCount,translucentCount:entry.translucentCount})));
  return Object.freeze({schemaVersion:1,entries,bucketCount:sorted.length,opaquePixels,translucentPixels,transparentPixels,warnings:Object.freeze(warnings)});
 }

 // Fresh output buffers; `sources` aliases the caller's frames and `source` is the
 // recipe's provenance object itself. Fully transparent pixels keep all four bytes
 // unless recolorTransparent is explicitly set, so hidden RGB never creates halos.
 function applyRecolor(frames,recipe,input){
  const list=frameEntries(frames),r=useRecipe(recipe);
  if(input===undefined)input={};
  allowed(input,['recolorTransparent']);
  const recolorTransparent=input.recolorTransparent===undefined?false:bool(input.recolorTransparent,'recolorTransparent');
  const table=new Map(r.rules.map((rule,index)=>[pack(rule.from),{to:rule.to,index}]));
  const out=[];
  let opaquePixels=0,translucentPixels=0,transparentPixels=0,matchedPixels=0,changedPixels=0;
  for(const frame of list){
   const src=frame.pixels,dst=new Uint8Array(src.length),changedByRule=new Array(r.rules.length).fill(0);
   let changed=0,matched=0;
   for(let o=0;o<src.length;o+=4){
    const alpha=src[o+3];
    dst[o]=src[o];dst[o+1]=src[o+1];dst[o+2]=src[o+2];dst[o+3]=alpha;
    if(!alpha)transparentPixels++;else if(alpha===255)opaquePixels++;else translucentPixels++;
    if(!alpha&&!recolorTransparent)continue;
    const hit=table.get((src[o]<<16)|(src[o+1]<<8)|src[o+2]);
    if(!hit)continue;
    matched++;
    if(hit.to[0]===src[o]&&hit.to[1]===src[o+1]&&hit.to[2]===src[o+2])continue;
    dst[o]=hit.to[0];dst[o+1]=hit.to[1];dst[o+2]=hit.to[2];
    changed++;changedByRule[hit.index]++;
   }
   matchedPixels+=matched;changedPixels+=changed;
   out.push(Object.freeze({index:frame.index,width:frame.width,height:frame.height,pixels:dst,colorProfile:frame.colorProfile===undefined?null:frame.colorProfile,matchedPixels:matched,changedPixels:changed,changedByRule:Object.freeze(changedByRule)}));
  }
  const warnings=matchedPixels?[]:[Object.freeze({code:'NO_MATCHING_COLORS'})];
  return Object.freeze({schemaVersion:1,variantId:r.variantId,source:r.source,frames:Object.freeze(out),sources:Object.freeze(frames.slice()),stats:Object.freeze({opaquePixels,translucentPixels,transparentPixels,matchedPixels,changedPixels}),warnings:Object.freeze(warnings)});
 }

 return {LIMITS,RIGHTS,defineRecolor,serializeRecipe,parseRecipe,analyzePalette,applyRecolor};
});
