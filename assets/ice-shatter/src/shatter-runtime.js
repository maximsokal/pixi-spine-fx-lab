(function(root,factory){const api=Object.freeze(factory(root.FxIceShatterLayers||(typeof require==='function'?require('./shatter-layers.js'):null)));if(typeof module==='object'&&module.exports)module.exports=api;else root.FxIceShatterRuntime=api;})(globalThis,function(Layers){
 'use strict';
 const IDS=['cracks','large','fine','flash','mist'],SIZE=64,DEG=Math.PI/180;
 const LIMITS=Object.freeze({low:Object.freeze([17,35,32,1,12]),balanced:Object.freeze([17,80,64,1,24]),high:Object.freeze([17,140,128,1,48])});
 const fail=m=>{throw Error('ICE-02 renderer: '+m);};
 const finite=Number.isFinite;
 function fields(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('fields');}
 function defaultBindings(){return Object.fromEntries(IDS.map(id=>[id,{type:'world',name:'',space:'world',rotation:0,placement:'front'}]));}
 function normalizeBindings(input){fields(input,IDS);return Object.freeze(Object.fromEntries(IDS.map(id=>{const a=input[id];fields(a,a?.type==='attachment'?['type','name','slot','space','rotation','placement']:['type','name','space','rotation','placement']);if(!['world','skeleton','bone','slot','attachment'].includes(a.type)||!['world','local'].includes(a.space)||!['front','behind'].includes(a.placement)||typeof a.name!=='string'||a.name.length>256||(['bone','slot','attachment'].includes(a.type)?!a.name.trim():a.name!=='')||(a.type==='attachment'&&(typeof a.slot!=='string'||!a.slot.trim()||a.slot.length>256))||!finite(a.rotation)||Math.abs(a.rotation)>360||(a.type==='world'&&a.space!=='world'))fail('binding '+id);return [id,Object.freeze({...a})];})));}
 function attachmentBasis(slot,a,Spine){
  const att=slot?.getAttachment?.(),b=slot?.bone;
  if(!Spine||!att||att.name!==a.name||!b?.active)return null;
  let x,y,r=0;
  if(Spine.PointAttachment&&att instanceof Spine.PointAttachment){const p=att.computeWorldPosition(b,{x:NaN,y:NaN});x=p?.x;y=p?.y;r=att.rotation;}
  else{
   const mesh=Spine.MeshAttachment&&att instanceof Spine.MeshAttachment,region=Spine.RegionAttachment&&att instanceof Spine.RegionAttachment;
   if(!mesh&&!region)return null;const n=mesh?att.worldVerticesLength:8;if(!Number.isInteger(n)||n<6||n>65536||n%2)return null;
   const v=new Float32Array(n);v.fill(NaN);if(mesh)att.computeWorldVertices(slot,0,n,v,0,2);else att.computeWorldVertices(slot,v,0,2);
   let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;for(let i=0;i<n;i+=2){if(!finite(v[i])||!finite(v[i+1]))return null;left=Math.min(left,v[i]);right=Math.max(right,v[i]);top=Math.min(top,v[i+1]);bottom=Math.max(bottom,v[i+1]);}
   x=(left+right)/2;y=(top+bottom)/2;r=mesh?0:att.rotation;
  }
  if(![x,y,r,b.a,b.b,b.c,b.d].every(finite))return null;const co=Math.cos(r*DEG),si=Math.sin(r*DEG);
  return {active:true,worldX:x,worldY:y,a:b.a*co+b.b*si,b:-b.a*si+b.b*co,c:b.c*co+b.d*si,d:-b.c*si+b.d*co};
 }
 function resolveAnchor(a,world,model,Spine=null){
  if(a.type==='world')return {x:0,y:0,rotation:0,scale:1,a:1,b:0,c:0,d:1};
  if(!model?.skeleton||model.destroyed)return null;
  try{const sk=model.skeleton,b=a.type==='bone'?sk.findBone(a.name):a.type==='slot'?sk.findSlot(a.name)?.bone:a.type==='attachment'?attachmentBasis(sk.findSlot(a.slot),a,Spine):null;
   if(a.type!=='skeleton'&&(!b?.active||![b.worldX,b.worldY,b.a,b.b,b.c,b.d].every(finite)))return null;
   const x=b?.worldX??0,y=b?.worldY??0,o=world.toLocal({x,y},model);
   if(![o.x,o.y].every(finite))return null;
   if(a.space==='world')return {x:o.x,y:o.y,rotation:0,scale:1,a:1,b:0,c:0,d:1};
   const u=world.toLocal({x:x+(b?.a??1),y:y+(b?.c??0)},model),v=world.toLocal({x:x+(b?.b??0),y:y+(b?.d??1)},model),dx=u.x-o.x,dy=u.y-o.y,ex=v.x-o.x,ey=v.y-o.y,scale=Math.hypot(dx,dy),det=dx*ey-dy*ex;
   if(![scale,det].every(finite)||scale<1e-8||scale>100||Math.abs(det)<1e-8)return null;
   return {x:o.x,y:o.y,rotation:Math.atan2(dy,dx),scale,a:dx,b:ex,c:dy,d:ey};
  }catch{return null;}
 }
 function maskRGBA(kind){if(!['flash','mist'].includes(kind))fail('mask kind');const bytes=new Uint8Array(SIZE*SIZE*4);for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++){const r=Math.hypot((x+.5-SIZE/2)/(SIZE/2),(y+.5-SIZE/2)/(SIZE/2)),a=Math.round(255*Math.max(0,1-r)**(kind==='mist'?2:3));bytes.fill(a,(y*SIZE+x)*4,(y*SIZE+x+1)*4);}return bytes;}
 function createRenderer({PIXI,world,host=world,behindHost=host,model=null,Spine=null,settings,authoring,layerSettings,bindings=defaultBindings(),quality='high'}){
  if(!Layers||PIXI?.VERSION!=='8.22.0'||!world||!host||!behindHost||['Container','Graphics','Sprite','BufferImageSource','Texture'].some(k=>typeof PIXI[k]!=='function'))fail('dependencies');
  let current=null,clock=0,last=null,dead=false,broken=false;
  function guard(){if(dead||broken||world.destroyed||host.destroyed||behindHost.destroyed)fail('unavailable');}
  function planes(){for(const target of [host,behindHost])if(target!==world)for(const p of [{x:0,y:0},{x:1,y:0},{x:0,y:1}]){const q=target.toLocal(p,world);if(![q.x,q.y].every(finite)||Math.hypot(q.x-p.x,q.y-p.y)>1e-6)fail('logical plane mismatch');}}
  function dispose(g){if(!g)return;for(const v of g.views)if(!v.destroyed){v.removeFromParent();v.destroy({texture:false,textureSource:false,context:true});}for(const v of g.groups)if(!v.destroyed){v.removeFromParent();v.destroy({children:false});}for(const v of g.roots)if(!v.destroyed){v.removeFromParent();v.destroy({children:false});}for(const t of g.textures)if(!t.destroyed)t.destroy(true);}
  function group(label){const v=new PIXI.Container();v.label=label;v.eventMode='none';return v;}
  function prepare(cfg){if(!Object.hasOwn(LIMITS,cfg.quality))fail('quality');const plan=Layers.compile(cfg.settings,cfg.authoring,cfg.layerSettings),bindings=normalizeBindings(cfg.bindings),g={plan,bindings,quality:cfg.quality,roots:[],groups:[],views:[],textures:[],pools:{},layers:{}};
   try{for(const order of ['behind','front'])g.roots.push(group('ice-shatter:'+order));for(const [index,id] of IDS.entries()){const parent=group(id);g.groups.push(parent);g.layers[id]=parent;g.roots[bindings[id].placement==='behind'?0:1].addChild(parent);const l=plan.layerSettings.layers[id],active=l.enabled&&l.visible&&l.opacity>0&&l.delayFrames<39,n=active?Math.min(LIMITS[cfg.quality][index],id==='large'?plan.settings.count:id==='fine'?plan.fineSchedule.length:id==='cracks'?1+plan.layerSettings.branchCount:id==='mist'?plan.layerSettings.mistCount:1):0;g.pools[id]=[];let texture;
    if(n&&['flash','mist'].includes(id)){const source=new PIXI.BufferImageSource({resource:maskRGBA(id),width:SIZE,height:SIZE,format:'rgba8unorm',alphaMode:'premultiplied-alpha',autoGenerateMipmaps:false});try{texture=new PIXI.Texture({source});g.textures.push(texture);}catch(e){source.destroy();throw e;}}
    for(let i=0;i<n;i++){const view=texture?new PIXI.Sprite(texture):new PIXI.Graphics();g.views.push(view);view.eventMode='none';view.visible=false;if(texture)view.anchor.set(.5);parent.addChild(view);g.pools[id].push({view,key:null});}
   }return g;}catch(e){dispose(g);throw e;}
  }
  function paint(g,t,m){const sampled=g.plan.sample(t),missing=[],counts={},dropped={};for(const id of IDS){const parent=g.layers[id],pool=g.pools[id],l=g.plan.layerSettings.layers[id],a=g.bindings[id];parent.visible=false;for(const b of pool)b.view.visible=false;counts[id]=0;dropped[id]=0;if(!l.enabled||!l.visible||l.opacity===0||l.delayFrames===39)continue;const p=resolveAnchor(a,world,m,Spine);if(!p){missing.push(id);continue;}
   const ox=g.plan.settings.originX,oy=g.plan.settings.originY;parent.pivot.set(ox+l.x,oy+l.y);parent.position.set(a.type==='world'?ox+l.x:p.x+p.a*l.x+p.b*l.y,a.type==='world'?oy+l.y:p.y+p.c*l.x+p.d*l.y);parent.rotation=p.rotation+a.rotation*DEG;parent.scale.set(p.scale);const items=sampled[id],n=Math.min(items.length,pool.length);dropped[id]=items.length-n;counts[id]=n;
   for(let i=0;i<n;i++){const item=items[i],b=pool[i],v=b.view,[r,green,blue,alpha]=item.rgba;v.tint=(Math.round(r)<<16)|(Math.round(green)<<8)|Math.round(blue);v.alpha=alpha;v.blendMode='normal';
    if(id==='cracks'){v.clear();v.moveTo(...item.points[0]);for(const point of item.points.slice(1))v.lineTo(...point);v.stroke({width:item.width,color:0xffffff,cap:'round',join:'round'});}
    else if(id==='large'||id==='fine'){const key=item.vertices.join(',');if(key!==b.key){v.clear().poly(item.vertices,true).fill({color:0xffffff});b.key=key;}v.position.set(item.x,item.y);v.rotation=item.rotation;v.scale.set(item.scale);}
    else{v.position.set(item.x,item.y);v.width=v.height=item.radius*2;}
    v.visible=true;
   }parent.visible=true;
  }for(const root of g.roots)root.visible=true;return {sampled,missing,counts,dropped};}
  function hide(g){if(g)for(const v of g.roots)v.visible=false;}
  function configure(cfg){guard();planes();const staged=prepare(cfg);let frame;try{frame=paint(staged,clock,model);behindHost.addChild(staged.roots[0]);host.addChild(staged.roots[1]);}catch(e){dispose(staged);throw e;}const old=current;current=staged;last=frame;dispose(old);return current.plan.layerSettings;}
  function seek(t){guard();try{planes();const next=paint(current,t,model);clock=t;last=next;return next;}catch(e){last=null;hide(current);throw e;}}
  function setModel(next){guard();planes();try{const frame=paint(current,clock,next);model=next;last=frame;return frame;}catch(e){try{last=paint(current,clock,model);}catch(rollback){broken=true;last=null;hide(current);throw new AggregateError([e,rollback],'ICE-02 model rollback failed');}throw e;}}
  function destroy(){if(dead)return;dead=true;dispose(current);current=null;last=null;model=null;}
  configure({settings,authoring,layerSettings,bindings,quality});return Object.freeze({configure,seek,setModel,destroy,get frame(){return last;},get allocated(){return current?.views.length??0;},get owned(){return current?{behind:current.roots[0],front:current.roots[1]}:null;},get quality(){return current?.quality??null;}});
 }
 return {LIMITS,defaultBindings,normalizeBindings,resolveAnchor,maskRGBA,createRenderer};
});