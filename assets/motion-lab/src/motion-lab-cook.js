// MOTION-M09: deterministic frame cooking and straight-alpha rasterization shared by preview and bake.
// Same compiled plan in, same pixels out: no accumulation between frames, no wall clock, no RNG.
(function(root,factory){
 const api=Object.freeze(factory(root.FxMotionLab||(typeof require==='function'?require('./motion-lab-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionLabCook=api;
})(globalThis,function(H){
 'use strict';
 if(!H||H.VERSION!==1)throw Error('Motion Lab cook requires FxMotionLab v1');
 const VERSION=1,DEFAULT_SIZE=512,PALETTE=Object.freeze([[0,229,255],[255,170,64],[255,96,160],[140,255,120],[180,140,255],[255,230,90],[90,200,255],[255,120,90]]);
 const fail=m=>{throw Error('Motion Lab cook: '+m);};
 const integer=(v,k,min,max)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid '+k);return v;};
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function frameTimes(count,fps=60){integer(count,'frame count',1,3600);integer(fps,'fps',1,240);return Array.from({length:count},(_,i)=>i/fps);}
 function cook(plan,{count=plan.meta.frames,fps=plan.meta.fps}={}){
  if(!plan||typeof plan.sample!=='function')fail('compiled plan required');
  return frameTimes(count,fps).map((seconds,frame)=>{const s=plan.sample(seconds);let min=Infinity,max=-Infinity;for(const e of s.elements){min=Math.min(min,e.value);max=Math.max(max,e.value);}return {frame,seconds,phase:s.phase,elements:s.elements,min:min===Infinity?0:min,max:max===-Infinity?0:max};});
 }
 function fnv(text){let h=2166136261;for(let i=0;i<text.length;i++)h=Math.imul(h^text.charCodeAt(i),16777619);return (h>>>0).toString(16).padStart(8,'0');}
 // Parity witness: quantized element value/velocity over the whole cooked sequence.
 function cookDigest(plan,{count=plan.meta.frames,fps=plan.meta.fps}={}){
  let text='';
  for(const f of cook(plan,{count,fps}))for(const e of f.elements)text+=e.id+':'+e.value.toFixed(9)+':'+e.velocity.toFixed(9)+';';
  return fnv(text);
 }
 const caches=new WeakMap();
 function waveform(plan,index,width){
  let byPlan=caches.get(plan);if(!byPlan){byPlan=new Map();caches.set(plan,byPlan);}
  const key=index+':'+width;if(byPlan.has(key))return byPlan.get(key);
  const span=plan.meta.span,ys=new Float64Array(width);let min=Infinity,max=-Infinity;
  for(let x=0;x<width;x++){const t=width===1?0:x/(width-1)*span,y=plan.sample(t).elements[index].value;ys[x]=y;min=Math.min(min,y);max=Math.max(max,y);}
  if(!(max>min)){min-=1;max+=1;}
  const value={ys,min,max};byPlan.set(key,value);return value;
 }
 function blend(dst,i,r,g,b,a){
  if(a===0)return;
  const da=dst[i+3];
  if(a===255||da===0){dst[i]=r;dst[i+1]=g;dst[i+2]=b;dst[i+3]=a;return;}
  const sa=a/255,dd=da/255,oa=sa+dd*(1-sa);
  dst[i]=Math.round((r*sa+dst[i]*dd*(1-sa))/oa);
  dst[i+1]=Math.round((g*sa+dst[i+1]*dd*(1-sa))/oa);
  dst[i+2]=Math.round((b*sa+dst[i+2]*dd*(1-sa))/oa);
  dst[i+3]=Math.round(oa*255);
 }
 function line(dst,w,h,x0,y0,x1,y1,[r,g,b],a){
  const dx=Math.abs(x1-x0),dy=-Math.abs(y1-y0),sx=x0<x1?1:-1,sy=y0<y1?1:-1;let err=dx+dy,x=x0,y=y0,guard=0;
  for(;;){
   if(x>=0&&x<w&&y>=0&&y<h)blend(dst,(y*w+x)*4,r,g,b,a);
   if((x===x1&&y===y1)||guard++>w+h+Math.abs(dx)+Math.abs(dy))break;
   const e2=2*err;if(e2>=dy){err+=dy;x+=sx;}if(e2<=dx){err+=dx;y+=sy;}
  }
 }
 function disc(dst,w,h,cx,cy,radius,[r,g,b]){
  for(let y=cy-radius;y<=cy+radius;y++)for(let x=cx-radius;x<=cx+radius;x++){
   const dx=x-cx,dy=y-cy;if(dx*dx+dy*dy>radius*radius||x<0||y<0||x>=w||y>=h)continue;
   blend(dst,(y*w+x)*4,r,g,b,255);
  }
 }
 function rasterize(plan,sample,{width=DEFAULT_SIZE,height=DEFAULT_SIZE}={}){
  integer(width,'width',1,4096);integer(height,'height',1,4096);
  if(!plan||!sample||!Array.isArray(sample.elements)||sample.elements.length!==plan.meta.elementCount)fail('plan/sample mismatch');
  const out=new Uint8ClampedArray(width*height*4),n=sample.elements.length,rowHeight=height/(n+1);
  for(let i=0;i<n;i++){
   const center=(i+1)*rowHeight,wf=waveform(plan,i,width),mid=(wf.min+wf.max)/2,scale=rowHeight*.36/Math.max(wf.max-wf.min,1e-9),color=PALETTE[i%PALETTE.length];
   const map=v=>clamp(Math.round(center-(v-mid)*scale),Math.floor(i*rowHeight)+1,Math.ceil((i+1)*rowHeight)-2);
   for(let x=0;x<width-1;x++)line(out,width,height,x,map(wf.ys[x]),x+1,map(wf.ys[x+1]),color,90);
   const zero=map(0);if(zero>=0&&zero<height)line(out,width,height,0,zero,width-1,zero,[120,132,150],40);
   const px=clamp(Math.round(sample.phase*(width-1)),0,width-1),py=map(sample.elements[i].value);
   disc(out,width,height,px,py,4,color);
  }
  const head=clamp(Math.round(sample.phase*(width-1)),0,width-1);line(out,width,height,head,0,head,height-1,[220,230,245],64);
  return out;
 }
 function renderFrame(plan,frame,{width=DEFAULT_SIZE,height=DEFAULT_SIZE}={}){
  integer(frame,'frame',0,3599);const seconds=frame/plan.meta.fps,sample=plan.sample(seconds),pixels=rasterize(plan,sample,{width,height});
  return {frame,seconds,width,height,alpha:'straight',pixels,sample};
 }
 return {VERSION,DEFAULT_SIZE,PALETTE,frameTimes,cook,cookDigest,waveform,rasterize,renderFrame};
});
