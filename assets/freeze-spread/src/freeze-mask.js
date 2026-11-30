(function(root,factory){const api=Object.freeze(factory(root.FxCellularFront||(typeof require==='function'?require('../../template/src/cellular-front.js'):null)));if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFreezeMask=api;})(globalThis,function(Front){
 'use strict';
 const fail=label=>{throw RangeError('FREEZE invalid '+label);};
 function number(v,min,max,label,integer=false){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isInteger(v)))fail(label);return v;}
 function color(v){if(!Array.isArray(v)||v.length!==3)fail('RGB');return Array.from(v,n=>number(n,0,255,'RGB',true));}
 function compile(input){
  const keys=['width','height','rgba','originX','originY','growthRadius','edgeWidth','neighborhood','frostColor','edgeColor'];
  if(!Front)fail('cellular dependency');
  if(!input||typeof input!=='object'||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))fail('configuration');
  const w=number(input.width,1,1024,'width',true),h=number(input.height,1,1024,'height',true),size=w*h;
  const x=number(input.originX,0,w-1,'origin X',true),y=number(input.originY,0,h-1,'origin Y',true);
  const radius=number(input.growthRadius,10,300,'growth radius',true),edgeWidth=number(input.edgeWidth,.5,45,'edge width');
  if(![4,8].includes(input.neighborhood))fail('neighborhood');
  if(!(input.rgba instanceof Uint8Array)||input.rgba.length!==size*4)fail('RGBA raster');
  const source=new Uint8Array(input.rgba),frost=color(input.frostColor),bright=color(input.edgeColor),cells=new Uint8Array(size);
  for(let i=0;i<size;i++)if(source[i*4+3]===0)cells[i]=2;
  const origin=y*w+x;if(cells[origin]!==2)cells[origin]=1;
  const front=Front.compile({width:w,height:h,cells,neighborhood:input.neighborhood,boundary:'closed',maxSteps:radius});
  function sample(progress){
   number(progress,0,1,'coverage progress');const step=Math.floor(progress*radius),reached=front.maskAt(step),innerStep=Math.floor(step-edgeWidth),inner=innerStep>=0?front.maskAt(innerStep):null;
   const coverage=new Uint8Array(size),edge=new Uint8Array(size),rgba=source.slice();
   for(let i=0;i<size;i++){
    const k=i*4,alpha=source[k+3];if(alpha===0){rgba[k]=rgba[k+1]=rgba[k+2]=0;continue;}
    if(!reached[i])continue;
    coverage[i]=alpha;const isEdge=!inner||!inner[i];if(isEdge)edge[i]=alpha;
    rgba.set(isEdge?bright:frost,k);
   }
   return {step,coverage,edge,rgba};
  }
  return Object.freeze({width:w,height:h,growthRadius:radius,sample});
 }
 return {compile};
});
