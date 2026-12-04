// EARTH-05 L03: immutable root/layer authoring and one-shot transport.
(function(root,make){
 'use strict';const api=Object.freeze(make(root.FxVineGrowth||(typeof require==='function'?require('./vine-core.js'):null),root.FxVineAnchors||(typeof require==='function'?require('./vine-anchors.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxVineAuthoring=api;
})(globalThis,function(H,A){
 'use strict';
 const FPS=60,finite=Number.isFinite,fail=m=>{throw Error('Vine Growth authoring: '+m);},clone=v=>JSON.parse(JSON.stringify(v));
 function seek(t,m){if(!finite(t)||!Number.isInteger(m?.frames)||m.frames<6||m.frames>3600||m.loop!==false)fail('one-shot time/frames');return Math.max(0,Math.min(t,(m.frames-1)/FPS));}
 function frame(t,m){return Math.min(m.frames-1,Math.floor(seek(t,m)*FPS+1e-8));}
 function advance(t,dt,m){if(!finite(dt)||dt<0)fail('elapsed');return seek(seek(t,m)+dt,m);}
 function pointer(x,y,r){if(!r||![x,y,r.left,r.top,r.width,r.height].every(finite)||r.width<=0||r.height<=0)fail('viewport');return {x:(x-r.left)*512/r.width,y:(y-r.top)*512/r.height};}
 function edit(c,fn){const n=clone(H.normalize(c));fn(n);return H.normalize(n);}
 function checked(b,x,y){if(!b||![b.x,b.y,b.rotation,b.scale,x,y].every(finite)||b.scale<=0)fail('unresolved anchor');}
 function transform(b,x,y){checked(b,x,y);const a=b.rotation*Math.PI/180;return {x:b.x+b.scale*(x*Math.cos(a)-y*Math.sin(a)),y:b.y+b.scale*(x*Math.sin(a)+y*Math.cos(a)),rotation:b.rotation,scale:b.scale};}
 function inverse(b,x,y){checked(b,x,y);const a=b.rotation*Math.PI/180,dx=(x-b.x)/b.scale,dy=(y-b.y)/b.scale;return {x:dx*Math.cos(a)+dy*Math.sin(a),y:-dx*Math.sin(a)+dy*Math.cos(a)};}
 function base(c,context){return A.resolve(c.root,context);}
 function moveRoot(c,x,y,context){
  const b=base(c,context);
  return edit(c,n=>{
   if(n.root.type==='world'){const p=inverse(b,x,y);n.root.x=Math.max(-10000,Math.min(10000,b.x+p.x));n.root.y=Math.max(-10000,Math.min(10000,b.y+p.y));}
   else{const p=inverse(b,x,y);n.root.x=Math.max(-10000,Math.min(10000,p.x));n.root.y=Math.max(-10000,Math.min(10000,p.y));}
  });
 }
 function moveLayer(c,layer,x,y,context){
  return edit(c,n=>{
   if(!H.LAYERS.includes(layer))fail('unknown layer');
   const b=base(n,context),p=inverse(b,x,y);
   n.layers[layer].x=Math.max(-10000,Math.min(10000,p.x));
   n.layers[layer].y=Math.max(-10000,Math.min(10000,p.y));
  });
 }
 function setLayer(c,layer,patch){
  return edit(c,n=>{
   if(!H.LAYERS.includes(layer))fail('unknown layer');
   for(const [k,v] of Object.entries(patch)){
    if(!Object.hasOwn(n.layers[layer],k))fail('unknown layer field '+k);
    n.layers[layer][k]=v;
   }
  });
 }
 function bases(c,layer,context){const b=base(c,context);return b?{base:b,target:transform(b,c.layers[layer].x,c.layers[layer].y)}:null;}
 return {FPS,seek,frame,advance,pointer,edit,transform,inverse,base,moveRoot,moveLayer,setLayer,bases};
});
