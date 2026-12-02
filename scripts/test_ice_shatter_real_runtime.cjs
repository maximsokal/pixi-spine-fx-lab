'use strict';
function run(read,A,test){
 const fx='assets/ice-shatter/src/',shared='assets/template/src/',vendor='assets/template/vendor/';
 const doc={createElement:()=>({style:{},getContext:()=>null}),createElementNS:()=>({style:{}})},win={};
 const P=new Function('navigator','document','window','self',read(vendor+'pixi-8.22.0.min.js')+'\nreturn PIXI;')({userAgent:'Chromium',platform:'Linux'},doc,win,win);win.PIXI=P;
 const Sp=new Function('PIXI','window','self','require',read(vendor+'spine-pixi-v8-4.2.120.min.js')+'\nreturn spine;')(P,win,win,n=>{if(n==='pixi.js')return P;throw Error(n);});
 const mods={};for(const path of [...['curve','spacing','color'].map(n=>shared+n+'-core.js'),...['core','authoring','layers','runtime'].map(n=>fx+'shatter-'+n+'.js')]){const m={exports:{}};new Function('module','require',read(path))(m,n=>{const k=n.split('/').at(-1);if(!Object.hasOwn(mods,k))throw Error(n);return mods[k];});mods[path.split('/').at(-1)]=m.exports;}
 const C=mods['shatter-core.js'],Auth=mods['shatter-authoring.js'],L=mods['shatter-layers.js'],R=mods['shatter-runtime.js'],near=(a,b)=>A.ok(Math.abs(a-b)<1e-7,a+' != '+b);
 function scene(){const camera=new P.Container(),world=new P.Container(),behindHost=new P.Container(),host=new P.Container();camera.addChild(world);world.addChild(behindHost);
  const data={skeleton:{spine:'4.2.43'},bones:[{name:'root',x:8,y:12},{name:'hip',parent:'root',x:20,y:3,rotation:25,scaleX:1.5,scaleY:.7}],slots:[{name:'impact',bone:'hip'}],skins:[],animations:{idle:{}}};
  const model=new Sp.Spine({skeletonData:new Sp.SkeletonJson({}).readSkeletonData(data),autoUpdate:false});world.addChild(model);model.skeleton.setToSetupPose();model.update(0);model.position.set(15,30);model.rotation=.4;model.scale.set(1.2);world.addChild(host);return {camera,world,behindHost,host,model,Spine:Sp};}
 function cfg(){const layerSettings=L.defaults();layerSettings.layers.mist.enabled=true;return {settings:C.defaults(),authoring:Auth.defaults(),layerSettings,bindings:R.defaultBindings(),quality:'high'};}
 const layer=(r,id)=>[...r.owned.front.children,...r.owned.behind.children].find(x=>x.label===id);
 test('real pinned Pixi objects match all 40 CPU samples and release only owned resources',()=>{
  const s=scene(),c=cfg(),r=R.createRenderer({PIXI:P,...s,...c}),compiled=L.compile(c.settings,c.authoring,c.layerSettings);A.equal(P.VERSION,'8.22.0');
  try{for(let i=0;i<40;i++){const f=r.seek(i/60),sample=compiled.sample(i/60);for(const id of L.IDS){A.equal(f.counts[id],sample[id].length);A.equal(f.dropped[id],0);const g=layer(r,id);A.equal(g.children.filter(v=>v.visible).length,sample[id].length);for(let j=0;j<sample[id].length;j++){const v=g.children[j],p=sample[id][j];near(v.alpha,p.rgba[3]);const b=v.getLocalBounds();A.ok([b.minX,b.minY,b.maxX,b.maxY].every(Number.isFinite));if(id==='large'||id==='fine'){A.equal(v.position.x,p.x);A.equal(v.position.y,p.y);near(v.rotation,p.rotation);}if(id==='mist'||id==='flash')A.equal(v.texture.source.alphaMode,'premultiplied-alpha');}}}
   const old=r.owned.front,views=old.children.flatMap(g=>g.children.slice());r.seek(.3);r.configure({...c,quality:'low'});A.ok(old.destroyed);A.ok(views.every(v=>v.destroyed));const roots=r.owned;r.destroy();A.ok(roots.front.destroyed&&roots.behind.destroyed);A.equal(s.world.children.length,3);A.equal(s.host.children.length,0);A.equal(s.behindHost.children.length,0);A.ok(!s.model.destroyed);
  }finally{r.destroy();s.camera.destroy({children:true});}
 });
 test('real Spine bone and slot transforms, camera invariance and missing active anchors',()=>{
  const s=scene(),c=cfg();c.layerSettings.layers.large.x=3;c.layerSettings.layers.large.y=-4;c.bindings.large={type:'bone',name:'hip',space:'local',rotation:15,placement:'behind'};c.bindings.fine={type:'slot',name:'impact',space:'world',rotation:0,placement:'front'};
  const r=R.createRenderer({PIXI:P,...s,...c});try{const b=s.model.skeleton.findBone('hip'),o=s.world.toLocal({x:b.worldX,y:b.worldY},s.model),q=s.world.toLocal({x:b.worldX+b.a*3-b.b*4,y:b.worldY+b.c*3-b.d*4},s.model);r.seek(.3);const g=layer(r,'large'),f=layer(r,'fine');near(g.position.x,q.x);near(g.position.y,q.y);near(f.position.x,o.x);near(f.position.y,o.y);A.equal(g.parent,r.owned.behind);
   s.camera.position.set(180,90);s.camera.rotation=.6;s.camera.scale.set(2.5);r.seek(.3);near(g.position.x,q.x);near(g.position.y,q.y);near(f.position.x,o.x);near(f.position.y,o.y);
   b.active=false;const missing=r.seek(.3);A.deepEqual(missing.missing,['large','fine']);A.equal(g.visible,false);A.equal(f.visible,false);b.active=true;A.deepEqual(r.seek(.3).missing,[]);A.ok(g.visible&&f.visible);r.setModel(null);A.deepEqual(r.frame.missing,['large','fine']);r.setModel(s.model);A.deepEqual(r.frame.missing,[]);
  }finally{r.destroy();s.camera.destroy({children:true});}
 });
 test('real attachment point, region and weighted mesh anchors use current pose and hide stale names',()=>{
  const s=scene(),c=cfg(),slot=s.model.skeleton.findSlot('impact'),bone=slot.bone,point=new Sp.PointAttachment('tip');point.x=12;point.y=5;point.rotation=33;slot.setAttachment(point);
  c.bindings.large={type:'attachment',name:'tip',slot:'impact',space:'local',rotation:0,placement:'front'};c.layerSettings.layers.large.x=3;c.layerSettings.layers.large.y=4;
  const r=R.createRenderer({PIXI:P,...s,...c});try{
   function expectOrigin(x,y,a,b,d,e){const g=layer(r,'large'),p=s.world.toLocal({x:x+3*a+4*b,y:y+3*d+4*e},s.model);near(g.position.x,p.x);near(g.position.y,p.y);}
   const q=point.computeWorldPosition(bone,{x:0,y:0}),co=Math.cos(33*Math.PI/180),si=Math.sin(33*Math.PI/180);r.seek(.3);expectOrigin(q.x,q.y,bone.a*co+bone.b*si,-bone.a*si+bone.b*co,bone.c*co+bone.d*si,-bone.c*si+bone.d*co);
   const region=new Sp.RegionAttachment('region','region');region.offset.set([0,0,0,8,12,8,12,0]);region.rotation=0;slot.setAttachment(region);A.deepEqual(r.seek(.3).missing,['large']);
   const bounds=v=>{const xs=[],ys=[];for(let i=0;i<v.length;i+=2){xs.push(v[i]);ys.push(v[i+1]);}return [(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];};
   c.bindings.large.name='region';r.configure(c);let v=new Float32Array(8);region.computeWorldVertices(slot,v,0,2);let [x,y]=bounds(v);expectOrigin(x,y,bone.a,bone.b,bone.c,bone.d);
   const mesh=new Sp.MeshAttachment('weighted','weighted');mesh.worldVerticesLength=6;mesh.bones=[2,0,1,1,1,1,0];mesh.vertices=[0,0,.5,10,0,.5,30,0,1,0,20,1];slot.setAttachment(mesh);slot.deform=[1,2,3,4,5,6,7,8];c.bindings.large.name='weighted';r.configure(c);v=new Float32Array(6);mesh.computeWorldVertices(slot,0,6,v,0,2);[x,y]=bounds(v);expectOrigin(x,y,bone.a,bone.b,bone.c,bone.d);
   s.camera.position.set(90,140);s.camera.scale.set(2);r.seek(.3);expectOrigin(x,y,bone.a,bone.b,bone.c,bone.d);
   mesh.worldVerticesLength=65538;A.deepEqual(r.seek(.3).missing,['large']);mesh.worldVerticesLength=6;A.deepEqual(r.seek(.3).missing,[]);bone.active=false;A.deepEqual(r.seek(.3).missing,['large']);A.ok(r.frame.counts.fine>0);
   const bad=R.defaultBindings();bad.large={...c.bindings.large,slot:''};A.throws(()=>R.normalizeBindings(bad));A.throws(()=>R.normalizeBindings({...bad,large:{...R.defaultBindings().large,slot:'impact'}}));
  }finally{r.destroy();s.camera.destroy({children:true});}
 });

}
if(typeof module==='object'&&module.exports){module.exports=run;if(require.main===module){const fs=require('node:fs'),path=require('node:path');run(p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8'),require('node:assert/strict'),require('node:test').test);}}