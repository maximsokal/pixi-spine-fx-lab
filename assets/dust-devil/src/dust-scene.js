(function(root,make){const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxDustDevilScene=api;})(globalThis,function(){
 'use strict';
 const fail=m=>{throw Error('AIR-05 scene: '+m);},copy=v=>JSON.parse(JSON.stringify(v));
 const IDS=['spiral','pickup','debris'];const count=c=>c.settings.mode==='loop'?80:40;
 function frameAt(t,c){if(!Number.isFinite(t)||t<0||t>(count(c)-1)/60)fail('time');return Math.min(count(c)-1,Math.floor(t*60+1e-9));}
 function defaults(env=globalThis){const settings=env.FxDustDevil.defaults();for(const l of Object.values(settings.layers)){l.x=256;l.y=400;}return {schemaVersion:1,settings,bindings:env.FxDustDevilRuntime.defaultBindings()};}
 function normalize(c,env=globalThis){if(!c||Object.keys(c).length!==3||!['schemaVersion','settings','bindings'].every(k=>Object.hasOwn(c,k))||c.schemaVersion!==1)fail('preset');return Object.freeze({schemaVersion:1,settings:env.FxDustDevil.normalize(c.settings),bindings:env.FxDustDevilRuntime.normalizeBindings(c.bindings)});}
 function sourceCopy(s){return s===null?null:{name:s.name,atlasName:s.atlasName,skeleton:s.skeleton,atlas:s.atlas,images:new Map(s.images)};}
 function sourceFromData(data,env=globalThis){if(!data||typeof data.skeletonName!=='string'||typeof data.atlas!=='string'||!data.images)fail('embedded assets');const decode=v=>Uint8Array.from(env.atob(v),c=>c.charCodeAt(0));return {name:data.skeletonName,atlasName:data.atlasName,skeleton:new env.Blob([typeof data.skeletonBytes==='string'?decode(data.skeletonBytes):JSON.stringify(data.skeleton)]),atlas:new env.Blob([typeof data.atlasBytes==='string'?decode(data.atlasBytes):data.atlas]),images:new Map(Object.entries(data.images).map(([k,b])=>[k,new env.Blob([decode(b)])]))};}
 function createSession({env=globalThis,PIXI=env.PIXI,world,host,behindHost,models,loader,initial=defaults(env)}){
  const R=env.FxDustDevilRuntime,Q=env.FxGroundImpactPose;let config=normalize(initial,env),fx=null,asset=null,source=null,clock=0,busy=false,dead=false,broken=false,cleanupError=null,options=Q.options({animation:'',skin:'',speed:1,visible:true},null);const retired=[];
  function ready(){if(dead||busy||broken)fail('session unavailable');}
  function retire(x){if(!x)return;try{if(x.owned){for(const r of Object.values(x.owned))r.visible=false;}if(x.model)x.model.visible=false;x.destroy();}catch(e){retired.push(x);cleanupError=String(e.message);}}
  function stage(c,a,t){const r=R.createRenderer({PIXI,world,host,behindHost,model:a?.model??null,Spine:env.spine,...c});try{r.seek(frameAt(t,c));return r;}catch(e){retire(r);throw e;}}
  function recover(e){try{Q.invalidate(asset);Q.seekAbsolute(asset,clock,options);fx.seek(frameAt(clock,config));}catch(other){broken=true;if(asset)asset.model.visible=false;for(const r of Object.values(fx.owned))r.visible=false;throw new AggregateError([e,other],'AIR-05 session rollback failed');}throw e;}
  function configure(c){ready();const normalized=normalize(c,env),t=Math.min(clock,(count(normalized)-1)/60);let next=null;try{Q.seekAbsolute(asset,t,options);next=stage(normalized,asset,t);}catch(e){retire(next);recover(e);}const old=fx;fx=next;config=normalized;clock=t;retire(old);return config;}
  function seek(t){ready();const frame=frameAt(t,config),time=frame/60;try{Q.seekAbsolute(asset,time,options);fx.seek(frame);}catch(e){recover(e);}clock=time;return fx.frame;}
  function setOptions(v){ready();const next=Q.options(v,asset);try{Q.seekAbsolute(asset,clock,next);fx.seek(frameAt(clock,config));}catch(e){recover(e);}options=next;return options;}
  async function replaceSource(input,requestedOptions){ready();if(input!==null&&(!input||typeof input.name!=='string'||!(input.images instanceof Map)))fail('source');const snapshot=sourceCopy(input);busy=true;let a=null,r=null;
   try{if(snapshot){a=await loader.create(sourceCopy(snapshot));if(dead)fail('destroyed');models.addChild(a.model);}
    const next=Q.options(requestedOptions??{...options,animation:a?.defaultAnimation??'',skin:a?.defaultSkin??''},a);Q.seekAbsolute(a,clock,next);r=stage(config,a,clock);if(dead)fail('destroyed');
    const old=fx,previous=asset;fx=r;asset=a;source=snapshot;options=next;r=a=null;retire(old);retire(previous);return config;
   }finally{retire(r);retire(a);busy=false;}
  }
  function destroy(){if(dead)return;dead=true;retire(fx);retire(asset);fx=asset=source=null;for(const x of retired.splice(0))retire(x);if(retired.length)fail('cleanup failed: '+cleanupError);}
  fx=stage(config,null,0);
  return Object.freeze({configure,seek,setOptions,replaceSource,destroy,get config(){return config;},get options(){return options;},get source(){return sourceCopy(source);},get asset(){return asset;},get seconds(){return clock;},get frame(){return fx?.frame??null;},get allocated(){return fx?.allocated??0;},get busy(){return busy;},get broken(){return broken;},get cleanupError(){return cleanupError;}});
 }
 async function nativeScene(env,backend,config,{allowFallback=true}={}){
  const P=env.PIXI,G=env.FxGroundImpactRuntime,L=env.FxGroundImpactLoader,info=await G.initApplication({PIXI:P,backend,allowFallback,GL2:env.WebGL2RenderingContext});const app=info.app;let session;
  try{const world=app.stage,behindHost=new P.Container(),models=new P.Container(),host=new P.Container();world.addChild(behindHost,models,host);const r=app.renderer,maxTextureSize=r.gl?r.gl.getParameter(r.gl.MAX_TEXTURE_SIZE):r.gpu?.device?.limits?.maxTextureDimension2D;const loader=L.createLoader({PIXI:P,Spine:env.spine,limits:L.inputLimits(maxTextureSize)});session=createSession({env,world,host,behindHost,models,loader,initial:config});return {actual:info.actual,fallback:info.fallback,canvas:app.canvas,world,session,render:()=>app.render(),destroy(){try{session.destroy();}finally{app.destroy(true,{children:true});}}};
  }catch(e){try{session?.destroy();}finally{app.destroy(true,{children:true});}throw e;}
 }
 return {IDS:Object.freeze(IDS),count,frameAt,defaults,normalize,sourceCopy,sourceFromData,createSession,nativeScene};
});