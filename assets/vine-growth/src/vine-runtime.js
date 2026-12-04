// EARTH-05 L02: preallocated native Pixi resources, shared absolute-time sampling.
(function(root,make){
 'use strict';const api=Object.freeze(make(root.FxVineGrowth||(typeof require==='function'?require('./vine-core.js'):null),root.FxVineAnchors||(typeof require==='function'?require('./vine-anchors.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxVineRuntime=api;
})(globalThis,function(H,A){
 'use strict';
 const ORDER=['vine','branches','leaves'],MAX_VERTICES=H.MAX_VERTICES,PIXEL=64,finite=Number.isFinite;
 const fail=m=>{throw Error('Vine Growth renderer: '+m);};
 function num(v,min,max){if(!finite(v)||v<min||v>max)fail('numeric range');return v;}
 function color(v){if(!Array.isArray(v)||v.length!==4)fail('RGBA');return v.map((x,i)=>num(x,0,i===3?1:255));}
 const active=l=>l.enabled&&l.visible&&l.opacity>0;
 function actualBackend(renderer,GL2=globalThis.WebGL2RenderingContext){
  if(renderer?.gl){const v=renderer.context?.webGLVersion;if(v===2||v===1)return 'webgl'+v;return typeof GL2==='function'&&renderer.gl instanceof GL2?'webgl2':'webgl1';}
  return renderer?.gpu?.device?'webgpu':'unsupported';
 }
 async function initApplication({PIXI,backend,width=512,height=512,allowFallback=true,GL2=globalThis.WebGL2RenderingContext}){
  if(!['webgl1','webgl2','webgpu'].includes(backend)||typeof PIXI?.Application!=='function')fail('backend/dependency');
  num(width,1,16384);num(height,1,16384);const attempts=backend==='webgpu'&&allowFallback?['webgpu','webgl2','webgl1']:[backend];let last;
  for(const requested of attempts){
   const app=new PIXI.Application();try{await app.init({width,height,resolution:1,backgroundAlpha:0,autoStart:false,preference:requested==='webgpu'?'webgpu':'webgl',preferWebGLVersion:requested==='webgl1'?1:2});
    const actual=actualBackend(app.renderer,GL2);if(actual!==requested)fail('requested '+requested+', got '+actual);
    return {app,requested:backend,actual,fallback:actual!==backend};
   }catch(e){last=e;if(app.renderer)try{app.destroy(true,{children:true});}catch{}}
  }
  throw last??Error('Vine Growth renderer: no backend');
 }
 function samePlane(host,world){if(host===world)return;for(const p of [{x:0,y:0},{x:1,y:0},{x:0,y:1}]){const q=host.toLocal(p,world);if(![q.x,q.y].every(finite)||Math.hypot(q.x-p.x,q.y-p.y)>1e-5)fail('hosts must share logical world plane');}}
 // Premultiplied leaf mask: a pointed blade with a soft edge and a darker vein.
 function leafMask(size=PIXEL){
  const data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
   const nx=(x+.5)/size*2-1,ny=(y+.5)/size*2-1,t=(ny+1)/2;
   if(t<=0||t>=1)continue;
   const half=Math.pow(Math.sin(Math.PI*t),.72)*(1-.22*t),d=Math.abs(nx);
   if(d>half)continue;
   const coverage=Math.max(0,Math.min(1,(half-d)*size/2)),shade=d<.028?150:d<half*.55?232:245;
   const i=(y*size+x)*4,a=Math.round(255*coverage),v=Math.round(shade*coverage);
   data[i]=data[i+1]=data[i+2]=v;data[i+3]=a;
  }
  return data;
 }
 function createRenderer({PIXI,world,host,behindHost=host,model=null,Spine=null,settings}){
  if(!H||!A||!world||world.destroyed||!host||host.destroyed||!behindHost||behindHost.destroyed||['Container','Sprite','Mesh','MeshGeometry','BufferImageSource','Texture'].some(k=>typeof PIXI?.[k]!=='function'))fail('dependencies');
  let current=null,seconds=0,last=null,dead=false;
  function live(){if(dead||host.destroyed||behindHost.destroyed||world.destroyed)fail('destroyed');}
  function planes(){samePlane(host,world);samePlane(behindHost,world);}
  function texture(g,data,w,h){const source=new PIXI.BufferImageSource({resource:data,width:w,height:h,format:'rgba8unorm',alphaMode:'premultiplied-alpha',scaleMode:'linear',autoGenerateMipmaps:false});try{const t=new PIXI.Texture({source});g.textures.push(t);return t;}catch(e){source.destroy();throw e;}}
  function group(label){const v=new PIXI.Container();v.label=label;v.eventMode='none';return v;}
  function dispose(g){if(!g)return;for(const r of g.roots)if(!r.destroyed){r.removeFromParent();r.destroy({children:true,texture:false,textureSource:false});}for(const v of g.geometries)v.destroy();for(const t of g.textures)if(!t.destroyed)t.destroy(true);}
  // One native mesh per ribbon layer and fixed sprites for leaves; the ramp
  // texture carries one color per primitive and buffers never change size.
  function batch(g,parent,vertices,primitives){
   if(!Number.isInteger(vertices)||vertices<4||vertices>MAX_VERTICES||!Number.isInteger(primitives)||primitives<1||primitives>512)fail('mesh capacity');
   const h=1,ramp=new Uint8Array(primitives*h*4),tex=texture(g,ramp,primitives,h),pos=new Float32Array(vertices*2),uv=new Float32Array(vertices*2),idx=new Uint16Array(vertices*3);
   const geo=new PIXI.MeshGeometry({positions:pos,uvs:uv,indices:idx,topology:'triangle-list'});g.geometries.push(geo);
   const view=new PIXI.Mesh({geometry:geo,texture:tex});view.visible=false;view.eventMode='none';parent.addChild(view);
   return {view,geo,pos,uv,idx,ramp,source:tex.source,vertices,primitives,h};
  }
  function sprite(parent,tex){const v=new PIXI.Sprite(tex);v.anchor.set(.5);v.visible=false;v.eventMode='none';parent.addChild(v);return v;}
  function prepare(config){
   const plan=H.compile(config),c=plan.settings,m=plan.meta,groups={},g={plan,roots:[],textures:[],geometries:[],pools:{},count:0,vertices:0,views:0};
   try{
    const back=group('vine:behind'),front=group('vine:front');g.roots.push(back,front);
    const layers={behind:{},front:{}};for(const [order,root] of [['behind',back],['front',front]])for(const k of ORDER){const v=group(k);root.addChild(v);layers[order][k]=v;}
    const leafActive=active(c.layers.leaves),leaf=leafActive?texture(g,leafMask(),PIXEL,PIXEL):null;
    for(const k of ORDER){
     const l=c.layers[k],parent=layers[l.order][k];if(!active(l))continue;
     if(k==='vine'&&m.budgets.vineVertices>0){g.pools.vine=batch(g,parent,m.budgets.vineVertices,1);g.count++;g.vertices+=m.budgets.vineVertices;g.views++;}
     if(k==='branches'&&m.branchCount>0){g.pools.branches=batch(g,parent,m.budgets.branchVertices,m.branchCount);g.count+=m.branchCount;g.vertices+=m.budgets.branchVertices;g.views++;}
     if(k==='leaves'&&m.budgets.leafPrimitives>0){g.pools.leaves=Array.from({length:m.budgets.leafPrimitives},()=>sprite(parent,leaf));g.count+=m.budgets.leafPrimitives;g.vertices+=m.budgets.leafPrimitives*4;g.views+=m.budgets.leafPrimitives;}
    }
    if(g.vertices>MAX_VERTICES)fail('reserved draw-group capacity exceeds whole effect budget');
    return g;
   }catch(e){dispose(g);throw e;}
  }
  function hide(g){for(const v of g.roots)v.visible=false;}
  function paintBatch(b,rows){
   b.view.visible=false;if(!rows.length)return;
   if(rows.length>b.primitives)fail('primitive capacity');
   b.pos.fill(0);b.uv.fill(0);b.idx.fill(0);b.ramp.fill(0);
   let v=0,j=0;
   for(let i=0;i<rows.length;i++){
    const p=rows[i],n=p.positions.length/2,[r,gc,blue,a]=color(p.rgba),u=(i+.5)/b.primitives;
    if(p.kind!=='ribbon'||!Number.isInteger(n)||n<4||n%2||p.uvs.length!==n*2||p.indices.length!==(n/2-1)*6||v+n>b.vertices||j+p.indices.length>b.idx.length||p.blend!==rows[0].blend)fail('ribbon shape/capacity');
    for(let y=0;y<b.h;y++){const alpha=a;b.ramp.set([Math.round(r*alpha),Math.round(gc*alpha),Math.round(blue*alpha),Math.round(255*alpha)],(y*b.primitives+i)*4);}
    for(let k=0;k<n;k++){b.pos[(v+k)*2]=num(p.positions[k*2],-8e6,8e6);b.pos[(v+k)*2+1]=num(p.positions[k*2+1],-8e6,8e6);
     b.uv[(v+k)*2]=u;b.uv[(v+k)*2+1]=(.5+num(p.uvs[k*2+1],0,1)*(b.h-1))/b.h;}
    for(const ix of p.indices){if(!Number.isInteger(ix)||ix<0||ix>=n)fail('ribbon index');b.idx[j++]=v+ix;}v+=n;
   }
   // Padding is degenerate; copy the last real vertex instead of (0,0).
   for(let k=v;k<b.vertices;k++){b.pos.set(b.pos.subarray((v-1)*2,v*2),k*2);b.uv.set(b.uv.subarray((v-1)*2,v*2),k*2);}
   b.geo.getBuffer('aPosition').update();b.geo.getBuffer('aUV').update();b.geo.indexBuffer.update();b.source.update();b.view.blendMode=rows[0].blend;b.view.visible=true;
  }
  function paintLeaf(v,p){
   const [r,g,b,a]=color(p.rgba);
   v.position.set(num(p.x,-8e6,8e6),num(p.y,-8e6,8e6));v.rotation=num(p.rotation,-36000,36000)*Math.PI/180;
   v.width=num(p.width,0,100000);v.height=num(p.height,0,100000);
   v.tint=(Math.round(r)<<16)|(Math.round(g)<<8)|Math.round(b);v.alpha=a;v.blendMode=p.blend;v.visible=a>0;
  }
  function paint(g,t,nextModel){
   try{const resolved=A.resolvePoses(g.plan.settings,{world,model:nextModel,Spine}),sample=g.plan.sample(t,resolved.poses),rows={vine:[],branches:[],leaves:[]};
    for(const k of ORDER)for(const v of sample[k]){if(!['normal','add'].includes(v.blend))fail('primitive blend');rows[k].push(v);}
    for(const [k,p] of Object.entries(g.pools)){
     if(k==='leaves'){const list=rows.leaves;if(list.length>p.length)fail('leaf capacity');for(let i=0;i<p.length;i++){const v=p[i];v.visible=false;if(i<list.length)paintLeaf(v,list[i]);}}
     else paintBatch(p,rows[k]);
    }
    for(const v of g.roots)v.visible=true;return {sample,missing:sample.missing};
   }catch(e){hide(g);throw e;}
  }
  function configure(next){live();planes();const staged=prepare(next);let value;try{value=paint(staged,seconds,model);behindHost.addChild(staged.roots[0]);host.addChild(staged.roots[1]);}catch(e){dispose(staged);throw e;}const old=current;current=staged;last=value;dispose(old);return current.plan.settings;}
  function seek(t){live();planes();num(t,0,3600);const value=paint(current,t,model);seconds=t;last=value;return value.sample;}
  function setModel(next){live();planes();const value=paint(current,seconds,next);model=next;last=value;return value.sample;}
  function destroy(){if(dead)return;dead=true;dispose(current);current=null;last=null;model=null;}
  configure(settings);
  return Object.freeze({configure,seek,setModel,destroy,get owned(){return current?Object.freeze({behind:current.roots[0],front:current.roots[1]}):null;},get settings(){return current?.plan.settings??null;},get meta(){return current?.plan.meta??null;},get sample(){return last?.sample??null;},get missing(){return last?.missing.slice()??[];},get capacityExceeded(){return last?.sample.capacityExceeded?.slice()??[];},get allocated(){return current?.count??0;},get allocatedVertices(){return current?.vertices??0;},get allocatedViews(){return current?.views??0;}});
 }
 return {VERSION:1,PIXEL,leafMask,actualBackend,initApplication,createRenderer};
});
