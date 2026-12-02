'use strict';
async function run(read,A,test,platform=globalThis){
 const fx='assets/ice-shatter/src/',shared='assets/template/src/',ground='assets/ground-impact/src/',vendor='assets/template/vendor/';
 const doc={createElement:()=>({style:{},getContext:()=>null}),createElementNS:()=>({style:{}})},win={};
 const P=new Function('navigator','document','window','self',read(vendor+'pixi-8.22.0.min.js')+'\nreturn PIXI;')({userAgent:'Chromium',platform:'Linux'},doc,win,win);win.PIXI=P;
 const Sp=new Function('PIXI','window','self','require',read(vendor+'spine-pixi-v8-4.2.120.min.js')+'\nreturn spine;')(P,win,win,n=>{if(n==='pixi.js')return P;throw Error(n);});
 const mods={};for(const path of [...['curve','spacing','color'].map(n=>shared+n+'-core.js'),...['core','anchors','authoring','pose','loader','runtime'].map(n=>ground+'ground-impact-'+n+'.js'),'assets/magic-shield/src/shield-export.js',...['core','authoring','layers','runtime','scene','export'].map(n=>fx+'shatter-'+n+'.js')]){
  const m={exports:{}};new Function('module','require','TextEncoder',read(path))(m,n=>{const k=n.split('/').at(-1);if(!Object.hasOwn(mods,k))throw Error(n);return mods[k];},platform.TextEncoder);mods[path.split('/').at(-1)]=m.exports;
 }
 const S=mods['shatter-scene.js'],X=mods['shatter-export.js'],env={...platform,PIXI:P,spine:Sp,FxIceShatter:mods['shatter-core.js'],FxIceShatterAuthoring:mods['shatter-authoring.js'],FxIceShatterLayers:mods['shatter-layers.js'],FxIceShatterRuntime:mods['shatter-runtime.js'],FxIceShatterScene:S,FxShieldExport:mods['shield-export.js'],FxGroundImpactPose:mods['ground-impact-pose.js'],FxGroundImpactLoader:mods['ground-impact-loader.js'],FxGroundImpactRuntime:mods['ground-impact-runtime.js'],Blob:platform.Blob,btoa:platform.btoa,atob:platform.atob};
 const source=()=>({name:'model.skel',atlasName:'model.atlas',skeleton:new platform.Blob([Uint8Array.of(0,1,255)]),atlas:new platform.Blob(['page.png']),images:new Map([['page.png',new platform.Blob([Uint8Array.of(4,5,6)])]])});
 const pose={animation:'',skin:'',speed:1,visible:true};
 function unzip(bytes){const entries=new Map(),v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);let at=0;while(v.getUint32(at,true)===0x04034b50){const size=v.getUint32(at+18,true),n=v.getUint16(at+26,true),e=v.getUint16(at+28,true),start=at+30+n+e,key=String.fromCharCode(...bytes.subarray(at+30,at+30+n));A.ok(!entries.has(key));entries.set(key,bytes.slice(start,start+size));at=start+size;}return entries;}
 function parse(bytes){return JSON.parse(platform.decode(bytes));}
 function deflate(raw){const n=raw.length;if(n>65535)throw Error('test deflate cap');let a=1,b=0;for(const x of raw){a=(a+x)%65521;b=(b+a)%65521;}return Uint8Array.of(0x78,1,1,n&255,n>>8,~n&255,(~n>>8)&255,...raw,b>>8,b&255,a>>8,a&255);}
 await test('strict preset roundtrip and real Pixi/Spine session staging, seek, source replacement and rollback',async()=>{
  const c=S.defaults(env),normalized=S.normalize(c,env);A.deepEqual(S.normalize(JSON.parse(JSON.stringify(normalized)),env),normalized);A.ok(Object.isFrozen(normalized));const bad={...c,wrong:c.layerSettings};delete bad.layerSettings;A.throws(()=>S.normalize(bad,env));
  const world=new P.Container(),behindHost=new P.Container(),models=new P.Container(),host=new P.Container();world.addChild(behindHost,models,host);let calls=0,destroyed=0,failLoad=false;
  const loader={async create(){calls++;if(failLoad)throw Error('load failed');const data={skeleton:{spine:'4.2.43'},bones:[{name:'root'}],slots:[],skins:[],animations:{idle:{}}};const model=new Sp.Spine({skeletonData:new Sp.SkeletonJson({}).readSkeletonData(data),autoUpdate:false});return {model,animations:['idle'],skins:[],defaultAnimation:'idle',defaultSkin:'',destroy(){destroyed++;model.removeFromParent();model.destroy();}};}};
  const s=S.createSession({env,world,host,behindHost,models,loader,initial:c});try{A.equal(s.seconds,0);s.seek(.2);A.ok(s.frame.counts.large>0);await s.replaceSource(source());A.equal(calls,1);A.equal(s.options.animation,'idle');A.equal(s.seconds,.2);A.equal(models.children.length,1);const old=s.asset;failLoad=true;await A.rejects(()=>s.replaceSource(source()));A.equal(s.asset,old);A.equal(models.children.length,1);failLoad=false;await A.rejects(()=>s.replaceSource(source(),{...pose,animation:'missing'}));A.equal(s.asset,old);A.equal(destroyed,1);A.equal(models.children.length,1);const cfg=s.config;A.throws(()=>s.configure({...cfg,quality:'bad'}));A.equal(s.config,cfg);s.setOptions({...pose,animation:'idle',speed:0});s.seek(39/60);A.equal(s.frame.counts.large,0);await s.replaceSource(null);A.equal(s.asset,null);A.equal(models.children.length,0);A.equal(destroyed,2);}
  finally{s.destroy();world.destroy({children:true});}
 });
 await test('actual ZIP/PNG codec: 40 exact frames for both backends, manifests and PMA once',async()=>{
  for(const backend of ['webgl2','webgpu']){let reads=[],destroyed=0;const config=S.defaults(env),result=await X.bake({env,config,backend,crop:{x:-2,y:3,width:1,height:1},options:pose,deflate,createScene:async({settings})=>({backend,settings,maxTextureSize:512,async readFrame(t){reads.push(t);return {width:1,height:1,alpha:backend==='webgpu'?'straight':'premultiplied',pixels:Uint8Array.of(...(backend==='webgpu'?[128,64,32,128]:[64,32,16,128]))};},destroy(){destroyed++;}})});
   A.equal(destroyed,1);A.deepEqual(reads,Array.from({length:40},(_,i)=>i/60));const e=unzip(result.zip);A.equal(e.size,41);const manifest=parse(e.get('sequence.json'));A.equal(manifest.effectId,'fx.ice.ice-shatter');A.equal(manifest.count,40);A.deepEqual(manifest.settings,S.normalize(config,env));A.equal(manifest.frames[39].timeSeconds,39/60);const png=e.get('frames/frame_00000.png');A.deepEqual([...png.slice(0,8)],[137,80,78,71,13,10,26,10]);A.deepEqual([...png.slice(48,53)],[0,128,64,32,128]);
  }
 });
 await test('cancel, backend mismatch and read failure always dispose isolated scene',async()=>{
  let destroyed=0;const signal={aborted:false},config=S.defaults(env),args={env,config,backend:'webgl2',crop:{x:0,y:0,width:1,height:1},options:pose,deflate};
  await A.rejects(()=>X.bake({...args,signal,createScene:async({settings})=>({settings,backend:'webgl2',maxTextureSize:512,async readFrame(){signal.aborted=true;return {width:1,height:1,alpha:'premultiplied',pixels:Uint8Array.of(0,0,0,0)};},destroy(){destroyed++;}})}));A.equal(destroyed,1);
  await A.rejects(()=>X.bake({...args,createScene:async({settings})=>({settings,backend:'webgpu',maxTextureSize:512,destroy(){destroyed++;}})}));A.equal(destroyed,2);
  await A.rejects(()=>X.bake({...args,createScene:async({settings})=>({settings,backend:'webgl2',maxTextureSize:512,readFrame(){throw Error('read fail');},destroy(){destroyed++;}})}));A.equal(destroyed,3);
 });
 await test('both developer packages contain matching real config and preserve original source bytes without fetch',async()=>{
  const assets={sources:Object.fromEntries([...X.FILES,'shatter-export.js'].map(n=>[n,'/* '+n+' */'])),vendors:Object.fromEntries(X.VENDORS.map(n=>[n,'/* '+n+' */'])),licenses:'notices'},config=S.defaults(env);
  for(const target of ['webgl','webgpu']){const original=source(),r=await X.developer({env,target,config,seconds:.2,source:original,options:pose,assets}),e=unzip(r.zip),p=parse(e.get('public/preset.json'));A.equal(p.target,target);A.deepEqual(p.config,S.normalize(config,env));A.equal(p.seconds,.2);A.ok(e.has('public/shatter-runtime.js')&&e.has('public/example.js')&&e.has('public/vendor/pixi-8.22.0.min.js'));const html=platform.decode(e.get('public/index.html'));const embedded=JSON.parse(html.split('<script type="application/json" id="preset">')[1].split('</script>')[0]);A.deepEqual(embedded,p);const recovered=S.sourceFromData(p.asset,env);A.deepEqual([...new Uint8Array(await recovered.skeleton.arrayBuffer())],[0,1,255]);A.deepEqual([...new Uint8Array(await recovered.images.get('page.png').arrayBuffer())],[4,5,6]);}
  await A.rejects(()=>X.developer({env,target:'webgl',config,seconds:.2,options:pose,assets:{...assets,sources:{}}}));
 });
 await test('isolated bake adapter never enumerates browser globals and forwards the Spine namespace',()=>{
  const isolated=Object.create(env),settings=S.normalize(S.defaults(env),env),calls=[];
  Object.defineProperty(isolated,'unrelatedGlobal',{enumerable:true,get(){throw Error('unrelated browser getter accessed');}});
  isolated.FxIceShatterRuntime={createRenderer(input){calls.push(input);return {seek(){},destroy(){}};}};
  isolated.FxGroundImpactBake={sceneFactory({env:adapted}){A.equal(adapted.spine,Sp);return ({settings})=>adapted.FxGroundImpactRuntime.createRenderer({settings,Spine:Sp,PIXI:P});}};
  const scene=X.sceneFactory({source:null,options:pose,env:isolated})({settings});A.equal(scene.settings,settings);A.equal(calls.length,1);A.equal(calls[0].Spine,Sp);A.equal(calls[0].PIXI,P);A.equal(calls[0].bindings,settings.bindings);
 });

}
if(typeof module==='object'&&module.exports){module.exports=run;if(require.main===module){const fs=require('node:fs'),path=require('node:path');run(p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8'),require('node:assert/strict'),require('node:test').test,{TextEncoder,Blob,btoa,atob,decode:b=>new TextDecoder().decode(b)});}}
