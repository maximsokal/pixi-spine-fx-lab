// ICE-03/ELEC-01 L03: immutable endpoint authoring and one-shot transport.
(function(root,make){
 'use strict';const api=Object.freeze(make(root.FxLightningStrike||(typeof require==='function'?require('./strike-core.js'):null),root.FxStrikeAnchors||(typeof require==='function'?require('./strike-anchors.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxStrikeAuthoring=api;
})(globalThis,function(H,A){
 'use strict';
 const FPS=60,finite=Number.isFinite,fail=m=>{throw Error('Lightning Strike authoring: '+m);},clone=v=>JSON.parse(JSON.stringify(v));
 function seek(t,m){if(!finite(t)||!Number.isInteger(m?.frames)||m.frames<6||m.frames>3600||m.loop!==false)fail('one-shot time/frames');return Math.max(0,Math.min(t,(m.frames-1)/FPS));}
 function frame(t,m){return Math.min(m.frames-1,Math.floor(seek(t,m)*FPS+1e-8));}
 function advance(t,dt,m){if(!finite(dt)||dt<0)fail('elapsed');return seek(seek(t,m)+dt,m);}
 function pointer(x,y,r){if(!r||![x,y,r.left,r.top,r.width,r.height].every(finite)||r.width<=0||r.height<=0)fail('viewport');return {x:(x-r.left)*512/r.width,y:(y-r.top)*512/r.height};}
 function edit(c,fn){const n=clone(H.normalize(c));fn(n);return H.normalize(n);}
 function checked(b,x,y){if(!b||![b.x,b.y,b.rotation,b.scale,x,y].every(finite)||b.scale<=0)fail('unresolved anchor');}
 function transform(b,x,y){checked(b,x,y);const a=b.rotation*Math.PI/180;return {x:b.x+b.scale*(x*Math.cos(a)-y*Math.sin(a)),y:b.y+b.scale*(x*Math.sin(a)+y*Math.cos(a))};}
 function inverse(b,x,y){checked(b,x,y);const a=b.rotation*Math.PI/180,dx=(x-b.x)/b.scale,dy=(y-b.y)/b.scale;return {x:dx*Math.cos(a)+dy*Math.sin(a),y:-dx*Math.sin(a)+dy*Math.cos(a)};}
 function bases(c,id,context){
  if(id==='start'){const base=A.resolve(c.source,context);return base?{base,start:base}:null;}
  if(id!=='end')fail('unknown endpoint');
  const t=c.target,base=A.resolve(t.anchor,context);return base?{base,target:{...base,...transform(base,t.x,t.y)}}:null;
 }
 function moveAnchor(c,id,x,y,context){return edit(c,n=>{const b=bases(n,id,context),p=inverse(b?.base,x,y);if(id==='start'){if(n.source.type==='world'){n.source.x=x;n.source.y=y;}else Object.assign(n.source,p);}else Object.assign(n.target,p);});}
 function moveLayer(c,k,x,y,context){return edit(c,n=>{if(!H.LAYERS.includes(k))fail('unknown layer');const b=bases(n,'end',context),p=inverse(b?.target,x,y);Object.assign(n.target.layers[k],p);});}
 return {FPS,seek,frame,advance,pointer,transform,inverse,bases,moveAnchor,moveLayer};
});
