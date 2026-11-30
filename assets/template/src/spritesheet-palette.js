(function(root,make){const api=Object.freeze(make(root.FxSpritesheet||(typeof require==='function'?require('./spritesheet-core.js'):null)));if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSpritesheetPalette=api;})(globalThis,function(Core){
 'use strict';
 const GROUPS=12,NEUTRAL_CHROMA=12,fail=m=>{throw RangeError('FX-SHEET PALETTE: '+m);};
 function exact(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('shape');}
 function integer(v,min,max,label){if(!Number.isSafeInteger(v)||v<min||v>max)fail(label);return v;}
 function id(v,label){if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail(label);return v;}
 function freeze(o){if(o&&typeof o==='object'){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
 function identity(sheet){
  const m=sheet?.manifest,L=Core?.LIMITS;if(!L||!m||m.schemaVersion!==1||m.alphaMode!=='straight'||m.normalization!=='fixed-cell-top-left-padding'||typeof sheet.frame!=='function'||typeof sheet.sampleFxFrame!=='function')fail('source sheet');
  const assetId=id(m.assetId,'source asset ID'),clipId=id(m.clipId,'source clip ID'),sourceFileDigest=m.sourceFileDigest,digestStatus=m.digestStatus,rights=m.rights;
  if(typeof sourceFileDigest!=='string'||!/^[a-f0-9]{64}$/.test(sourceFileDigest)||!['declared-not-rehashed','verified-encoded-bytes'].includes(digestStatus)||!['user-owned','licensed','unknown'].includes(rights))fail('source provenance');
  const width=integer(m.width,1,L.dimension,'source width'),height=integer(m.height,1,L.dimension,'source height'),frameWidth=integer(m.frameWidth,1,L.dimension,'source frame width'),frameHeight=integer(m.frameHeight,1,L.dimension,'source frame height'),frameCount=integer(m.frameCount,1,L.frames,'source frame count'),fps=integer(m.fps,1,L.fps,'source FPS'),loop=m.loop;
  if(typeof loop!=='boolean'||width*height>L.pixels||frameWidth*frameHeight*frameCount>L.outputPixels||!Array.isArray(m.cells)||m.cells.length!==frameCount)fail('source limits');
  const cells=Array.from(m.cells,c=>{exact(c,['x','y','width','height']);const x=integer(c.x,0,width-1,'source cell x'),y=integer(c.y,0,height-1,'source cell y');return {x,y,width:integer(c.width,1,Math.min(frameWidth,width-x),'source cell width'),height:integer(c.height,1,Math.min(frameHeight,height-y),'source cell height')};});
  return {assetId,clipId,sourceFileDigest,digestStatus,rights,width,height,frameWidth,frameHeight,frameCount,fps,loop,cells};
 }
 function readFrame(sheet,m,index){integer(index,0,m.frameCount-1,'frame index');const p=sheet.frame(index);if(!(p instanceof Uint8Array)||p.length!==m.frameWidth*m.frameHeight*4)fail('source frame bytes');return p;}
 function hue(r,g,b,min,max){const d=max-min;let h=max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d;return h<0?h+6:h;}
 function group(h){return Math.floor(h*2+.5)%GROUPS;}
 function analyze(sheet){const m=identity(sheet),bins=Array.from({length:GROUPS},()=>({count:0,r:0,g:0,b:0}));let opaquePixels=0,neutralPixels=0;
  for(let i=0;i<m.frameCount;i++){const p=readFrame(sheet,m,i);for(let k=0;k<p.length;k+=4){if(p[k+3]!==255)continue;opaquePixels++;const r=p[k],g=p[k+1],b=p[k+2],min=Math.min(r,g,b),max=Math.max(r,g,b);if(max-min<=NEUTRAL_CHROMA){neutralPixels++;continue;}const v=bins[group(hue(r,g,b,min,max))];v.count++;v.r+=r;v.g+=g;v.b+=b;}}
  return freeze({opaquePixels,neutralPixels,groups:bins.map((v,i)=>({id:i,centerDegrees:i*30,count:v.count,rgb:v.count?[v.r,v.g,v.b].map(x=>Math.round(x/v.count)):null}))});
 }
 function recipe(sheet,variantId,rules){const source=identity(sheet);id(variantId,'variant ID');if(!Array.isArray(rules)||rules.length>GROUPS)fail('rules');const seen=new Set(),canonical=Array.from(rules,r=>{exact(r,['from','to']);const from=integer(r.from,0,GROUPS-1,'source group'),to=integer(r.to,0,GROUPS-1,'target group');if(seen.has(from))fail('duplicate source group');seen.add(from);return {from,to};}).sort((a,b)=>a.from-b.from);return freeze({schemaVersion:1,variantId,source,rules:canonical});}
 function equal(a,b){if(a===b)return true;if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));}
 function createVariant(sheet,input){exact(input,['schemaVersion','variantId','source','rules']);if(input.schemaVersion!==1)fail('schema version');const settings=recipe(sheet,input.variantId,input.rules),m=settings.source;if(!equal(m,input.source))fail('source mismatch');const shifts=new Int8Array(GROUPS);for(const {from,to} of settings.rules)shifts[from]=to-from;
  function preview(index){const rgba=new Uint8Array(readFrame(sheet,m,index)),changedByGroup=Array(GROUPS).fill(0);let changedPixels=0;
   for(let k=0;k<rgba.length;k+=4){if(!rgba[k+3])continue;const r=rgba[k],g=rgba[k+1],b=rgba[k+2],min=Math.min(r,g,b),max=Math.max(r,g,b),d=max-min;if(d<=NEUTRAL_CHROMA)continue;const h=hue(r,g,b,min,max),i=group(h),shift=shifts[i];if(!shift)continue;
    const rotated=(h+shift/2+6)%6,sector=Math.floor(rotated),t=rotated-sector,mid=Math.round(min+d*(sector%2?1-t:t));let rr,gg,bb;
    switch(sector){case 0:rr=max;gg=mid;bb=min;break;case 1:rr=mid;gg=max;bb=min;break;case 2:rr=min;gg=max;bb=mid;break;case 3:rr=min;gg=mid;bb=max;break;case 4:rr=mid;gg=min;bb=max;break;default:rr=max;gg=min;bb=mid;}
    if(rr!==r||gg!==g||bb!==b){rgba[k]=rr;rgba[k+1]=gg;rgba[k+2]=bb;changedPixels++;changedByGroup[i]++;}
   }
   return {rgba,changedPixels,changedByGroup};
  }
  return Object.freeze({recipe:settings,frame:index=>preview(index).rgba,preview,sampleFxFrame:(frame,direction=1)=>sheet.sampleFxFrame(frame,direction)});
 }
 return {GROUPS,NEUTRAL_CHROMA,analyze,recipe,createVariant};
});
