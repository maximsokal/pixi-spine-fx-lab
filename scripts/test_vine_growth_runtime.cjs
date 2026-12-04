'use strict';
// Executes real pinned CPU runtime objects, not a GPU renderer.
function run(read,A,test){
 const fx='assets/vine-growth/src/',shared='assets/template/src/',vendor='assets/template/vendor/';
 const doc={createElement:()=>({style:{},getContext:()=>null}),createElementNS:()=>({style:{}})},win={};
 const P=new Function('navigator','document','window','self',read(vendor+'pixi-8.22.0.min.js')+'\nreturn PIXI;')({userAgent:'Chromium',platform:'Linux'},doc,win,win);win.PIXI=P;
 const Sp=new Function('PIXI','window','self','require',read(vendor+'spine-pixi-v8-4.2.120.min.js')+'\nreturn spine;')(P,win,win,n=>{if(n==='pixi.js')return P;throw Error(n);});
 const mods={};for(const path of [...['curve','spacing','path','color'].map(n=>shared+n+'-core.js'),...['core','anchors','runtime'].map(n=>fx+'vine-'+n+'.js')]){
  const m={exports:{}};new Function('module','require',read(path))(m,n=>{const k=n.split('/').at(-1);if(!Object.hasOwn(mods,k))throw Error(n);return mods[k];});mods[path.split('/').at(-1)]=m.exports;
 }
 const H=mods['vine-core.js'],An=mods['vine-anchors.js'],R=mods['vine-runtime.js'];
 const near=(a,b,e=1e-5)=>A.ok(Math.abs(a-b)<=e,a+' != '+b);
 function scene(rig=false){const camera=new P.Container(),world=new P.Container(),behindHost=new P.Container(),host=new P.Container();camera.addChild(world);world.addChild(behindHost);
  let model=null;if(rig){const data={skeleton:{spine:'4.2.43'},bones:[{name:'root',x:8,y:12},{name:'weapon',parent:'root',x:20,y:3,rotation:25,scaleX:1.5,scaleY:.7}],slots:[{name:'impact',bone:'weapon',attachment:'tip'}],skins:[{name:'default',attachments:{impact:{tip:{type:'point',x:12,y:5}}}}],animations:{idle:{}}};
   model=new Sp.Spine({skeletonData:new Sp.SkeletonJson({newPointAttachment:(skin,name)=>new Sp.PointAttachment(name)}).readSkeletonData(data),autoUpdate:false});world.addChild(model);model.skeleton.setSkinByName('default');model.skeleton.setToSetupPose();model.update(0);model.position.set(15,30);model.rotation=.4;model.scale.set(1.2,1.2);}
  world.addChild(host);return {camera,world,behindHost,host,model,Spine:Sp};}
 const create=(s,d=H.defaults())=>R.createRenderer({...s,PIXI:P,settings:d});
 const views=g=>g.children.flatMap(v=>v.children);
 const all=f=>[...views(f.owned.behind),...views(f.owned.front)];
 const layerGroup=(f,k,order)=>f.owned[order].children.find(x=>x.label===k);
 const visible=f=>all(f).filter(v=>v.visible);
 test('actual Spine bone/slot/attachment anchors and camera-invariant logical plane',()=>{
  const s=scene(true);try{
   const bone=s.model.skeleton.findBone('weapon'),base=An.resolve({type:'bone',space:'local',name:'weapon',slot:'',x:0,y:0,rotation:0},s);
   A.ok(base);const p=s.world.toLocal({x:bone.worldX,y:bone.worldY},s.model),v=s.world.toLocal({x:bone.worldX+bone.a,y:bone.worldY+bone.c},s.model);
   near(base.x,p.x);near(base.y,p.y);near(base.scale,Math.hypot(v.x-p.x,v.y-p.y));
   A.deepEqual(An.resolve({type:'slot',space:'local',name:'impact',slot:'',x:0,y:0,rotation:0},s),base);
   A.equal(An.resolve({type:'bone',space:'local',name:'missing',slot:'',x:0,y:0,rotation:0},s),null);
   s.camera.position.set(180,90);s.camera.rotation=.6;s.camera.scale.set(2.5);const after=An.resolve({type:'bone',space:'local',name:'weapon',slot:'',x:0,y:0,rotation:0},s);
   near(after.x,base.x);near(after.y,base.y);near(after.rotation,base.rotation);near(after.scale,base.scale);
   A.throws(()=>An.resolve({type:'world',space:'world',name:'',slot:'',x:0,y:0,rotation:0},{world:null}),/live world required/);
  }finally{s.camera.destroy({children:true});}
 });
 test('preallocated native mesh and leaf sprites, PMA ramp, stable buffers across seeks',()=>{
  const s=scene(),d=H.defaults();for(const p of Object.values(d.palettes))p.stops.forEach(x=>x.rgba=[100,50,25,.5]);const f=create(s,d);
  try{A.equal(P.VERSION,'8.22.0');A.equal(f.allocated,15);A.equal(f.allocatedVertices,346);A.equal(f.allocatedViews,10);
   const q=f.seek(20/60),vine=layerGroup(f,'vine','front').children[0],branch=layerGroup(f,'branches','front').children[0],leaf=layerGroup(f,'leaves','front').children[0];
   A.ok(vine instanceof P.Mesh&&branch instanceof P.Mesh&&leaf instanceof P.Sprite);A.ok(vine.geometry instanceof P.MeshGeometry);A.ok(vine.geometry.indices instanceof Uint16Array);
   const row=q.vine[0],[red,g,b,a]=row.rgba;
   A.deepEqual([...vine.geometry.positions.slice(0,row.positions.length)],[...Float32Array.from(row.positions)]);
   A.deepEqual([...vine.geometry.indices.slice(0,row.indices.length)],row.indices);
   A.deepEqual([...vine.texture.source.resource.slice(0,4)],[Math.round(red*a),Math.round(g*a),Math.round(b*a),Math.round(255*a)]);
   A.equal(vine.texture.source.alphaMode,'premultiplied-alpha');
   A.ok(vine.geometry.indices.slice(row.indices.length).every(x=>x===0));
   const mask=leaf.texture.source.resource;A.equal(mask.length,64*64*4);A.equal(mask[(0*64+0)*4+3],0);A.ok(mask[(32*64+32)*4+3]>200);A.ok(mask.every((x,i)=>i%4===3||x<=mask[i-i%4+3]));
   A.equal(leaf.tint,(Math.round(red)<<16)|(Math.round(g)<<8)|Math.round(b));
   const objects=all(f),buffers=[vine.geometry.positions,vine.geometry.uvs,vine.geometry.indices,vine.texture.source.resource],count=f.allocated;
   for(let i=0;i<120;i++)f.seek((i%40)/60);
   A.deepEqual(all(f),objects);A.equal(f.allocated,count);A.equal(vine.geometry.positions,buffers[0]);A.equal(vine.geometry.uvs,buffers[1]);A.equal(vine.geometry.indices,buffers[2]);A.equal(vine.texture.source.resource,buffers[3]);
   A.ok(f.allocatedVertices>=f.meta.vertexBound);A.ok(f.allocatedVertices<=8192);A.ok(f.allocatedViews<f.allocated);
  }finally{f.destroy();s.camera.destroy({children:true});}
 });
 test('layer order, missing root, rollback, ownership and all-off removal',()=>{
  const s=scene(),d=H.defaults();d.layers.leaves.order='behind';d.layers.branches.blend='add';const f=create(s,d),foreign=new P.Container();s.host.addChild(foreign);
  try{const old=f.owned,objects=all(f),textures=[...new Set(objects.map(v=>v.texture))],sources=textures.map(t=>t.source),geometries=objects.filter(v=>v instanceof P.Mesh).map(v=>v.geometry);
   A.ok(layerGroup(f,'leaves','behind').children.length>0);A.equal(layerGroup(f,'leaves','front').children.length,0);
   const q=f.seek(30/60);A.equal(layerGroup(f,'branches','front').children[0].blendMode,q.branches[0].blend);
   const bad=H.defaults();bad.vineLength=10;A.throws(()=>f.configure(bad));A.equal(f.owned.front,old.front);
   s.host.position.set(1,0);A.throws(()=>f.seek(.2),/logical world plane/);s.host.position.set(0,0);
   const missing=H.defaults();missing.root={type:'bone',space:'local',name:'nope',slot:'',x:0,y:0,rotation:0};f.configure(missing);A.deepEqual(f.missing,['root']);A.equal(f.sample.vine.length,0);
   f.setModel(null);A.deepEqual(f.missing,['root']);
   f.configure(H.defaults());A.ok(old.front.destroyed&&old.behind.destroyed);A.ok(objects.every(v=>v.destroyed));A.ok(textures.every(t=>t.destroyed));A.ok(sources.every(t=>t.destroyed));A.ok(geometries.every(g=>g.destroyed===true||g.attributes===null));
   f.seek(39/60);A.equal(visible(f).length,0);f.seek(.2);A.ok(visible(f).length>0);f.seek(0);A.equal(visible(f).length,0);
   const off=H.defaults();for(const l of Object.values(off.layers))l.enabled=false;f.configure(off);A.equal(f.allocated,0);A.equal(f.allocatedVertices,0);A.equal(f.allocatedViews,0);
   const opacity=H.defaults();opacity.layers.vine.opacity=0;f.configure(opacity);A.equal(f.allocated,14);
   f.destroy();f.destroy();A.deepEqual(s.host.children,[foreign]);A.equal(foreign.destroyed,false);A.throws(()=>f.seek(0));
  }finally{f.destroy();s.camera.destroy({children:true});}
 });
 test('backend selection rejects silent mismatches and explicit fallback reports actual renderer',async()=>{
  const apps=[];class GL2{}class App{constructor(){apps.push(this);}async init(o){this.options=o;this.renderer=o.preference==='webgpu'?{gl:new GL2()}:{gl:o.preferWebGLVersion===2?new GL2():{}};}destroy(){this.dead=true;}}
  const opts={PIXI:{Application:App},backend:'webgpu',GL2};const f=await R.initApplication(opts);A.equal(f.requested,'webgpu');A.equal(f.actual,'webgl2');A.equal(f.fallback,true);A.ok(apps[0].dead);A.equal(apps.length,2);
  await A.rejects(()=>R.initApplication({...opts,allowFallback:false}),/requested webgpu/);A.ok(apps.at(-1).dead);
  const webgl=await R.initApplication({...opts,backend:'webgl1'});A.equal(webgl.actual,'webgl1');A.equal(webgl.fallback,false);A.equal(R.actualBackend({gpu:{device:{}}},GL2),'webgpu');A.equal(R.actualBackend({},GL2),'unsupported');
 });
}
module.exports={run};
if(require.main===module){const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..');run(p=>fs.readFileSync(path.join(root,p),'utf8'),require('node:assert/strict'),require('node:test').test);}
