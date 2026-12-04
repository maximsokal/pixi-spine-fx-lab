(function(root,factory){
 const api=Object.freeze(factory(root,root.FxSandstormScene||(typeof require==='function'?require('./sandstorm-scene.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else{root.FxSandstormEditor=api;if(root.document?.getElementById('controls'))api.mount();}
})(globalThis,function(root,Scene){
 'use strict';
 const ID='fx.air.sandstorm',clone=v=>JSON.parse(JSON.stringify(v)),qualities=['low','balanced','high'];
 function createSession(initial=Scene.defaults(),adapter={}){
  let settings=Scene.createPlan(initial).settings,quality=settings.quality,frame=0,playing=false,remainder=0;
  function replace(next){
   const validated=Scene.createPlan(next).settings,nextFrame=Math.min(frame,validated.durationFrames-1);
   adapter.configure?.(validated,validated.quality,nextFrame/60);settings=validated;quality=validated.quality;frame=nextFrame;remainder=0;playing=false;return settings;
  }
  function edit(fn){const next=clone(settings);fn(next);return replace(next);}
  function seek(n){if(!Number.isInteger(n)||n<0||n>=settings.durationFrames)throw RangeError('Invalid sandstorm frame');adapter.seek?.(n/60);frame=n;return n;}
  function tick(seconds){
   if(!Number.isFinite(seconds)||seconds<0)throw Error('Invalid sandstorm elapsed time');if(!playing)return frame;
   const total=remainder+seconds*60,steps=Math.floor(total+1e-9);if(!steps){remainder=total;return frame;}
   const n=settings.mode==='loop'?(frame+steps)%settings.durationFrames:Math.min(frame+steps,settings.durationFrames-1);
   seek(n);remainder=Math.max(0,total-steps);if(settings.mode==='oneShot'&&n===settings.durationFrames-1)playing=false;return n;
  }
  function index(id){const i=settings.layers.findIndex(l=>l.id===id);if(i<0)throw Error('Missing sandstorm layer');return i;}
  function duplicate(id){const i=index(id);if(settings.layers.length>=8)throw Error('Maximum eight sandstorm layers');let n=1;while(settings.layers.some(l=>l.id==='layer-'+n))n++;const key='layer-'+n;edit(c=>c.layers.push({...clone(c.layers[i]),id:key,seed:(c.layers[i].seed+997)|0}));return key;}
  function move(id,delta){const i=index(id),j=i+delta;if(![-1,1].includes(delta)||j<0||j>=settings.layers.length)throw Error('Invalid layer move');edit(c=>{[c.layers[i],c.layers[j]]=[c.layers[j],c.layers[i]];});}
  function importPreset(raw){const p=JSON.parse(raw);if(!p||Object.keys(p).length!==4||p.schemaVersion!==1||p.effectId!==ID||!qualities.includes(p.quality)||!Object.hasOwn(p,'settings')||p.settings?.quality!==p.quality)throw Error('Invalid sandstorm preset');return replace(p.settings);}
  return Object.freeze({replace,edit,seek,tick,duplicate,move,remove(id){const i=index(id);edit(c=>c.layers.splice(i,1));},setQuality:q=>{if(!qualities.includes(q))throw Error('Invalid sandstorm quality');return replace({...settings,quality:q});},importPreset,
   play(){if(settings.mode==='oneShot'&&frame===settings.durationFrames-1)seek(0);remainder=0;playing=true;},pause(){playing=false;remainder=0;},
   serialize:()=>JSON.stringify({schemaVersion:1,effectId:ID,quality,settings},null,2),get settings(){return settings;},get quality(){return quality;},get frame(){return frame;},get playing(){return playing;}});
 }
 function pageBindings(pages,images){
  if(!Array.isArray(pages)||!pages.length||!(images instanceof Map))throw Error('Empty sandstorm atlas or invalid textures');
  const canonical=name=>{if(typeof name!=='string')throw Error('Invalid image name');const n=name.replaceAll('\\','/');if(!n||n.startsWith('/')||/^[A-Za-z]:/.test(n)||/[\x00-\x1f\x7f]/.test(n)||n.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('Unsafe image path '+name);return n;};
  const inputs=new Map(),used=new Set(),seen=new Set();
  for(const [key,blob] of images){const n=canonical(key);if(inputs.has(n)||!blob)throw Error('Ambiguous sandstorm texture '+key);inputs.set(n,key);}
  return pages.map(page=>{const name=page.name,n=canonical(name);if(seen.has(n))throw Error('Duplicate atlas page '+name);seen.add(n);let key=inputs.get(n);
   if(key===undefined){const matches=[...inputs].filter(([p])=>p.split('/').at(-1)===n.split('/').at(-1));if(matches.length!==1)throw Error('Missing or ambiguous atlas page '+name);key=matches[0][1];}
   if(used.has(key))throw Error('Reused atlas texture '+key);used.add(key);return {name,key};});
 }
 function spineVersion(raw,binary=false,Spine){let version=raw?.skeleton?.spine;
  if(binary){if(!(raw instanceof Uint8Array)||raw.length<10)throw Error('Invalid Spine binary header');const input=new Spine.BinaryInput(raw.subarray(0,64));input.readInt32();input.readInt32();version=input.readString();}
  if(typeof version!=='string'||!/^4\.2\.\d+$/.test(version))throw Error('Sandstorm requires Spine 4.2.x; received '+String(version));return version;
 }
 function selectFiles(files){const sk=files.filter(f=>/\.(json|skel)$/i.test(f.name)),at=files.filter(f=>/\.atlas$/i.test(f.name)),images=new Map();
  if(sk.length!==1||at.length!==1)throw Error('Choose one skeleton, atlas and all texture pages');
  for(const f of files.filter(f=>/\.(png|jpe?g|webp)$/i.test(f.name))){if(images.has(f.name))throw Error('Duplicate selected texture '+f.name);images.set(f.name,f);}
  if(!images.size)throw Error('Choose all texture pages');const bytes=[sk[0],at[0],...images.values()].reduce((n,f)=>n+f.size,0);
  if(!Number.isSafeInteger(bytes)||bytes<=0||bytes>192*1024*1024)throw Error('Sandstorm asset input budget exceeded');return {skeletonName:sk[0].name,skeleton:sk[0],atlas:at[0],images};
 }
 async function readSpine(source,PIXI,spine){
  const bytes=await source.skeleton.arrayBuffer(),binary=/\.skel$/i.test(source.skeletonName),decoder=new TextDecoder('utf-8',{fatal:true});
  const raw=binary?new Uint8Array(bytes):JSON.parse(decoder.decode(bytes));spineVersion(raw,binary,spine);
  const atlas=new spine.TextureAtlas(decoder.decode(await source.atlas.arrayBuffer()));let model=null;const imageSources=[];
  function dispose(){try{model?.destroy();}finally{try{atlas.dispose();}finally{for(const source of imageSources)if(!source.destroyed)source.destroy();}}}
  try{const bindings=pageBindings(atlas.pages,source.images);let decodedPixels=0;
   for(const [i,page] of atlas.pages.entries()){const url=URL.createObjectURL(source.images.get(bindings[i].key));let image;
    try{image=new Image();image.src=url;await image.decode();}finally{URL.revokeObjectURL(url);}
    const pixels=image.naturalWidth*image.naturalHeight;decodedPixels+=pixels;if(!Number.isSafeInteger(pixels)||pixels<=0||image.naturalWidth>8192||image.naturalHeight>8192||decodedPixels>48*1024*1024)throw Error('Sandstorm decoded texture budget exceeded');
    const imageSource=new PIXI.ImageSource({resource:image,alphaMode:page.pma?'premultiplied-alpha':'premultiply-alpha-on-upload',autoGenerateMipmaps:false});imageSources.push(imageSource);
    let texture;try{texture=spine.SpineTexture.from(imageSource);page.setTexture(texture);}catch(error){if(page.texture!==texture)texture?.dispose();throw error;}
   }
   const loader=new spine.AtlasAttachmentLoader(atlas),parser=binary?new spine.SkeletonBinary(loader):new spine.SkeletonJson(loader);model=new spine.Spine({skeletonData:parser.readSkeletonData(raw),autoUpdate:false});model.update(0);
   const b=model.getLocalBounds();if(![b.x,b.y,b.width,b.height].every(Number.isFinite)||b.width<=0||b.height<=0)throw Error('Empty Spine skeleton');
   const scale=Math.min(260/b.width,330/b.height,2);model.scale.set(scale);model.position.set(256-(b.x+b.width/2)*scale,260-(b.y+b.height/2)*scale);return {model,dispose};
  }catch(error){dispose();throw error;}
 }
 const GROUPS=Object.freeze({Emission:['particleRate'],Wind:['windSpeed','gustAngle'],Grains:['grainRadius','stormDensity'],Layers:['layerParallax'],Spacing:['grainGap','spatialJitter','distribution','spacingCurveEnabled'],Timing:['timeJitter'],Random:['seed','quality']});
 function mount(){
  const {PIXI,spine,FxSandstormRuntime,FxSandstormPose}=root,$=id=>document.getElementById(id);let scene=null,asset=null,busy=false,raf=0,last=null,bakeController=null,poseSelection={skin:'',animation:''},parameterFields={};
  function status(message,error=false){$('status').textContent=message;$('status').classList.toggle('error',error);}
  function render(t,c=session.settings){if(scene){root.FxSandstormPose.seek(scene.sp?.model,c,t,poseSelection);scene.fx.seek(t);scene.app.render();}}
  const session=createSession(Scene.defaults(),{configure(c,q,t){if(!scene)return;try{scene.fx.configure(c,q);render(t,c);}catch(error){scene.fx.configure(session.settings,session.quality);render(session.frame/60);throw error;}},seek:render});
  function backend(app){const gl=app.renderer.gl;return gl?(typeof WebGL2RenderingContext!=='undefined'&&gl instanceof WebGL2RenderingContext?'webgl2':'webgl1'):app.renderer.type===PIXI.RendererType.WEBGPU?'webgpu':app.renderer.name??'unknown';}
  async function switchScene(source,requested){if(busy)return;busy=true;session.pause();last=null;$('controls').disabled=true;status('Preparing offline scene');const app=new PIXI.Application();let host,fx,sp,initialized=false;
   try{await app.init({width:512,height:512,resolution:1,backgroundAlpha:0,preference:requested==='webgpu'?['webgpu','webgl']:['webgl'],preferWebGLVersion:requested==='webgl1'?1:2,autoStart:false,sharedTicker:false});initialized=true;
    host=new PIXI.Container();app.stage.addChild(host);const nextPose=source&&source===asset?poseSelection:{skin:'',animation:''};if(source){sp=await readSpine(source,PIXI,spine);host.addChild(sp.model);root.FxSandstormPose.seek(sp.model,session.settings,session.frame/60,nextPose);}
    fx=FxSandstormRuntime.createSandstorm({PIXI,app,host,model:sp?.model??null,settings:session.settings,quality:session.quality});fx.seek(session.frame/60);app.render();
    const next={app,fx,sp,dispose(){try{fx.destroy();}finally{try{sp?.dispose();}finally{app.destroy(true);}}}};const old=scene;$('preview').replaceChildren(app.canvas);scene=next;asset=source;poseSelection=nextPose;old?.dispose();populatePose();$('actual').textContent=backend(app)+' / cpu-rgba';status(source?'Spine model loaded':'Sandstorm-only preview ready');
   }catch(error){if(scene?.app!==app){try{fx?.destroy();}finally{try{sp?.dispose();}finally{if(initialized)app.destroy(true);}}}status(error.message,true);}
   finally{busy=false;$('controls').disabled=false;refresh();}
  }
  function populatePose(){for(const [key,items] of [['skin',scene?.sp?.model.skeleton.data.skins??[]],['animation',scene?.sp?.model.skeleton.data.animations??[]]]){const el=$(key);el.replaceChildren();const base=document.createElement('option');base.value='';base.textContent=key==='skin'?'Default skin':'Setup pose';el.append(base);for(const item of items){const o=document.createElement('option');o.value=item.name;o.textContent=item.name;el.append(o);}el.value=poseSelection[key];el.disabled=!scene?.sp;}}
  for(const key of ['skin','animation'])$(key).onchange=()=>{if(busy||!scene?.sp)return;const old=poseSelection;try{poseSelection=root.FxSandstormPose.options({...old,[key]:$(key).value});session.pause();render(session.frame/60);status('Spine pose accepted');}catch(error){poseSelection=old;render(session.frame/60);status(error.message,true);}finally{populatePose();refreshTime();}};
  function refreshTime(){$('frame').max=session.settings.durationFrames-1;$('frame').value=session.frame;$('time').textContent=session.frame+' / '+(session.settings.durationFrames-1)+' frames';$('play').textContent=session.playing?'Pause':'Play';$('diagnostics').textContent=scene?.fx.diagnostics.map(x=>x.code+': '+x.name).join('; ')||'';}
  function parameterControl(key,spec){
   const row=document.createElement('label'),el=document.createElement(spec.type==='enum'?'select':'input');row.textContent=key+' ';
   if(spec.type==='enum'){for(const choice of spec.choices){const option=document.createElement('option');option.value=choice;option.textContent=choice;el.append(option);}}
   else if(spec.type==='boolean'){el.type='checkbox';}
   else{el.type='number';el.min=spec.min;el.max=spec.max;el.step=spec.integer?1:'any';}
   el.id=key;el.onchange=()=>attempt(()=>session.edit(c=>{c[key]=spec.type==='boolean'?el.checked:spec.type==='enum'?el.value:el.valueAsNumber;}));
   row.append(el);parameterFields[key]=el;return row;
  }
  function refreshParameters(){const host=$('parameters');host.replaceChildren();const c=session.settings;
   for(const [group,keys] of Object.entries(GROUPS)){const details=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('div');details.open=group==='Emission'||group==='Wind';summary.textContent=group;details.append(summary,body);host.append(details);
    for(const key of keys){const spec=Scene.PARAMETERS[key],el=parameterFields[key]??parameterControl(key,spec);if(!el.isConnected)body.append(el.closest('label')??el);else{const row=document.createElement('label');row.textContent=key+' ';row.append(el);body.append(row);}el.value=spec.type==='boolean'?String(c[key]):String(c[key]);if(spec.type==='boolean')el.checked=c[key];}
   }
  }
  function refreshAuthoring(){
   root.FxSandstormControls.mount($('curveMounts'),{session,curveEditor:root.FxCurveEditor,colorUi:root.FxColorUi,paletteDefaults:()=>Scene.defaults().palettes,isLocked:()=>busy,
    onCommit(){status('Curve or palette accepted');$('preset').value=session.serialize();},
    onScrub(x){session.pause();session.seek(Math.max(0,Math.min(session.settings.durationFrames-1,Math.round(x*session.settings.durationFrames))));refreshTime();}});
  }
  function refresh(){const c=session.settings;refreshParameters();$('mode').value=c.mode;$('durationFrames').value=c.durationFrames;$('durationFrames').disabled=c.mode==='oneShot';$('textureQuality').value=session.quality;$('preset').value=session.serialize();
   const rows=$('layers');rows.replaceChildren();for(const l of c.layers){const row=document.createElement('div');row.className='layer';const name=document.createElement('strong');name.textContent=l.id+' / '+l.kind;row.append(name);
    for(const key of ['enabled','visible','x','y','alpha','rotation','timeOffsetFrames']){const label=document.createElement('label'),input=document.createElement('input');label.textContent=key+' ';input.type=typeof l[key]==='boolean'?'checkbox':'number';input.step=key==='alpha'?'.05':'1';if(input.type==='checkbox')input.checked=l[key];else input.value=l[key];input.onchange=()=>attempt(()=>session.edit(c=>{c.layers.find(v=>v.id===l.id)[key]=input.type==='checkbox'?input.checked:input.valueAsNumber;}));label.append(input);row.append(label);}
    for(const [label,action] of [['Copy',()=>session.duplicate(l.id)],['↑',()=>session.move(l.id,-1)],['↓',()=>session.move(l.id,1)],['Remove',()=>session.remove(l.id)]]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>attempt(action);row.append(b);}
    root.FxSandstormLayerUi.mount(row,{layer:l,getSkeleton:()=>scene?.sp?.model.skeleton,onApply(id,patch){if(busy)throw Error('Finish loading or exporting first');session.edit(c=>root.FxSandstormLayerUi.applyDetails(c,id,patch));status('Layer details accepted');refresh();}});
    rows.append(row);}refreshAuthoring();refreshTime();
  }
  function attempt(fn){if(busy)return;try{fn();status('Settings accepted');refresh();}catch(error){status(error.message,true);refresh();}}
  $('mode').onchange=()=>attempt(()=>session.edit(c=>{c.mode=$('mode').value;c.durationFrames=c.mode==='oneShot'?40:120;}));$('textureQuality').onchange=()=>attempt(()=>session.setQuality($('textureQuality').value));
  $('durationFrames').onchange=()=>attempt(()=>session.edit(c=>{c.durationFrames=$('durationFrames').valueAsNumber;}));
  $('frame').oninput=()=>attempt(()=>{session.pause();session.seek($('frame').valueAsNumber);});$('play').onclick=()=>attempt(()=>{last=null;if(session.playing)session.pause();else session.play();});
  $('reset').onclick=()=>attempt(()=>{session.replace(Scene.defaults());session.seek(0);});$('apply').onclick=()=>{const raw=$('preset').value;try{session.importPreset(raw);status('Preset accepted');refresh();}catch(e){status(e.message,true);}};
  $('save').onclick=()=>{const url=URL.createObjectURL(new Blob([session.serialize()],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Sandstorm_Preset.json';try{a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}};
  $('load').onchange=async()=>{const file=$('load').files?.[0];$('load').value='';if(!file||busy)return;try{if(file.size>1024*1024)throw Error('Preset too large');const raw=await file.text();attempt(()=>session.importPreset(raw));}catch(e){status(e.message,true);}};
  $('backend').onchange=()=>switchScene(asset,$('backend').value);$('background').onchange=()=>{$('preview').className=$('background').value;};$('zoom').onchange=()=>{$('preview').style.width=(512*Number($('zoom').value))+'px';};
  $('files').onchange=()=>{try{const source=selectFiles([...$('files').files]);$('files').value='';switchScene(source,$('backend').value);}catch(e){status(e.message,true);}};
  $('sample').onclick=()=>{try{const p=JSON.parse($('sampleData').textContent);switchScene({skeletonName:p.skeletonName,skeleton:new Blob([JSON.stringify(p.skeleton)]),atlas:new Blob([p.atlas]),images:new Map(Object.entries(p.images).map(([n,v])=>[n,new Blob([Uint8Array.from(atob(v),c=>c.charCodeAt(0))])]))},$('backend').value);}catch(e){status(e.message,true);}};
  $('clear').onclick=()=>switchScene(null,$('backend').value);
  async function developerZip(target){
   if(busy||!scene)return;busy=true;const resume=session.playing;session.pause();last=null;$('controls').disabled=true;
   try{
    const p=root.FxSandstormDeveloper.packageEntries({preset:JSON.parse(session.serialize()),target,asset,poseSelection,source:id=>$(id)?.textContent});
    const zip=await root.FxBlizzardZip.makeZip(p.entries);root.FxBlizzardZip.download(zip,'Sandstorm_'+target+'_Developer.zip');status('Developer ZIP ready');
   }catch(error){status(error.message,true);}
   finally{busy=false;$('controls').disabled=false;if(resume)session.play();last=null;refreshTime();}
  }
  $('developerWebgl').onclick=()=>developerZip('webgl');
  $('developerWebgpu').onclick=()=>developerZip('webgpu');
  $('cancelBake').onclick=()=>bakeController?.abort();
  $('bakePng').onclick=async()=>{
   if(busy||!scene)return;
   busy=true;const resume=session.playing;session.pause();last=null;
   const controller=new AbortController();let isolated=null,isolatedStage=null;bakeController=controller;$('controls').disabled=true;$('cancelBake').hidden=false;
   try{
    const settings=session.settings,selection=poseSelection;
    if(asset){isolatedStage=new PIXI.Container();isolated=await readSpine(asset,PIXI,spine);isolatedStage.addChild(isolated.model);}
    const poseAt=isolated?t=>{root.FxSandstormPose.seek(isolated.model,settings,t,selection);return a=>FxSandstormRuntime.resolveSpineAnchor(isolatedStage,isolated.model,a);}:undefined;
    const result=await root.FxSandstormExport.bake({plan:Scene.createPlan(settings),quality:session.quality,poseAt,poseSelection:selection,resolveAnchor:a=>scene.fx.resolveAnchor(a),encodePng:root.FxBlizzardPng.encodePng,makeZip:root.FxBlizzardZip.makeZip,signal:controller.signal,onProgress:(n,total)=>status('Baking PNG '+n+' / '+total),yieldFrame:()=>new Promise(resolve=>setTimeout(resolve,0))});
    if(!controller.signal.aborted){root.FxBlizzardZip.download(result.blob,'Sandstorm_PNG.zip');status('PNG sequence ready');}
   }catch(error){status(controller.signal.aborted?'PNG bake cancelled':error.message,!controller.signal.aborted);}
   finally{try{isolated?.dispose();}finally{try{isolatedStage?.destroy();}finally{bakeController=null;busy=false;$('cancelBake').hidden=true;$('controls').disabled=false;if(resume)session.play();last=null;refreshTime();}}}
  };
  function animate(now){if(session.playing&&!busy){try{if(last!==null)session.tick((now-last)/1000);last=now;refreshTime();}catch(e){session.pause();status(e.message,true);}}else last=null;raf=requestAnimationFrame(animate);}
  addEventListener('pagehide',()=>{cancelAnimationFrame(raf);bakeController?.abort();scene?.dispose();},{once:true});refresh();switchScene(null,$('backend').value);raf=requestAnimationFrame(animate);
 }
 return {GROUPS,createSession,pageBindings,spineVersion,selectFiles,readSpine,mount};
});
