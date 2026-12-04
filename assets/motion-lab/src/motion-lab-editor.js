// MOTION-M09: standalone preview, artist controls and export for the compiled motion plan.
(function(root,factory){
 'use strict';const api=Object.freeze(factory());
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionLabEditor=api;
})(globalThis,function(){
 'use strict';
 const SIZE=512;
 const clone=v=>JSON.parse(JSON.stringify(v));
 function mount(env,{download}={}){
  const doc=env.document,$=id=>doc.getElementById(id),H=env.FxMotionLab,S=env.FxMotionLabSession,K=env.FxMotionLabCook,A=env.FxMotionA11y;
  if(!doc||!H||!S||!K||!A)throw Error('Motion Lab editor: missing dependencies');
  const canvas=$('canvas'),ctx=canvas.getContext('2d');
  let preset=clone(H.DEFAULTS),plan=H.compile(preset),session=S.createSession({plan});
  let playing=false,last=null,raf=0,busy=false,dead=false,presetDirty=false,serialized=null;
  // MOTION-M12: honour the caller's reduced-motion preference, then let the toggle drive the preview policy.
  const prefersReduced=typeof env.matchMedia==='function'&&A.prefersReducedMotion(env.matchMedia('(prefers-reduced-motion: reduce)').matches)===true;
  let policy=A.normalizePolicy(prefersReduced?'reduced':'full');
  const locked=()=>busy||dead;
  const status=(m,error=false)=>{$('status').textContent=String(m);$('status').dataset.error=String(error);};
  function digest(){return K.cookDigest(plan,{count:plan.meta.frames});}
  function sync(){
   const n=plan.meta.frames;
   $('frame').max=String(Math.max(0,n-1));$('frame').value=String(Math.min(session.frame(),n-1));
   $('frameLabel').textContent=Math.min(session.frame(),n-1)+' / '+(n-1)+' · '+session.seconds.toFixed(3)+' s';
   $('digest').textContent='digest '+digest();
   $('diagnostics').textContent=plan.meta.type+' · '+plan.meta.elementCount+' elements · span '+plan.meta.span.toFixed(3)+' s · '+plan.meta.mode+(plan.meta.mode==='loop'?' @ phase '+plan.meta.loopPhase:'');
   if(!presetDirty&&serialized!==preset){$('preset').value=JSON.stringify(preset,null,2);serialized=preset;}
  }
  function paint(){
   const sample=previewSample(),pixels=K.rasterize(plan,sample,{width:SIZE,height:SIZE}),image=ctx.createImageData(SIZE,SIZE);
   image.data.set(pixels);ctx.putImageData(image,0,0);sync();
  }
  // Preview-only policy: bake and export keep the unmodified preset and compiled plan.
  function previewSample(){
   const raw=session.sample();
   if(policy.mode==='full')return raw;
   if(policy.mode==='minimal'){
    const first=plan.sample(0);
    return {seconds:raw.seconds,phase:first.phase,elements:raw.elements.map((e,i)=>({...e,value:first.elements[i].value,velocity:0}))};
   }
   const fps=plan.meta.fps,t=session.seconds,start=Math.max(0,t-1),span=t-start;
   const count=Math.max(2,Math.min(61,Math.floor(span*fps)+1)),series=raw.elements.map(()=>[]);
   for(let k=0;k<count;k++)plan.sample(start+span*k/(count-1)).elements.forEach((e,i)=>series[i].push(e.value));
   const elements=raw.elements.map((e,i)=>{
    const r=A.applyPolicy({values:series[i],sampleRate:fps},policy);
    return {...e,value:r.values[r.values.length-1],velocity:e.velocity*r.adjustments.amplitude.scale};
   });
   return {seconds:raw.seconds,phase:raw.phase,elements};
  }
  function setPolicy(value){
   policy=A.normalizePolicy(value);$('reducedMotion').checked=policy.mode!=='full';paint();
   return policy.mode;
  }
  function play(v){playing=v;last=null;$('play').textContent=v?'Pause':'Play';}
  function setPreset(next){
   const normalized=H.normalize(next),seconds=session.seconds;
   preset=normalized;plan=H.compile(preset);session=S.createSession({plan});
   session.seek(seconds);play(false);fields();paint();
  }
  function field(parent,f){
   const label=doc.createElement('label');label.textContent=f.label;
   const el=doc.createElement(f.kind==='choice'?'select':'input');el.dataset.field=f.path;el.setAttribute('aria-label',f.label);
   if(f.kind==='choice'){el.dataset.kind='select';el.replaceChildren(...f.values.map(v=>new env.Option(v,v)));el.value=H.get(preset,f.path);}
   else{
    el.type='number';el.value=String(H.get(preset,f.path));el.min=String(f.min);el.max=String(f.max);el.step=String(f.step??'any');
    if(f.unit)label.textContent=f.label+' ('+f.unit+')';
   }
   el.onchange=()=>{
    if(locked())return;
    try{
     const raw=el.dataset.kind==='select'?el.value:el.value.trim()===''?NaN:Number(el.value);
     if(el.dataset.kind!=='select'&&(!Number.isFinite(raw)||el.validity?.valid===false))throw Error('Invalid '+f.label);
     setPreset(H.edit(preset,f.path,raw));status('');
    }catch(e){status(e.message,true);fields();}
   };
   label.append(el);parent.append(label);
  }
  function fields(){
   const host=$('params');host.replaceChildren();
   for(const group of H.controlsFor(preset)){
    const box=doc.createElement('fieldset'),legend=doc.createElement('legend');legend.textContent=group.name;box.append(legend);
    for(const f of group.fields)field(box,f);
    host.append(box);
   }
  }
  function tick(now){
   if(dead)return;
   if(playing&&!locked()){
    if(last!==null){session.advance(Math.max(0,(now-last)/1000));paint();if(!session.loop&&session.seconds>=plan.meta.durationSeconds)play(false);}
    if(playing)last=now;
   }
   raf=env.requestAnimationFrame(tick);
  }
  function save(bytes,name){
   if(download)return download(bytes,name);
   const url=env.URL.createObjectURL(new env.Blob([bytes],{type:'application/zip'})),a=doc.createElement('a');
   a.href=url;a.download=name;try{doc.body.append(a);a.click();}finally{a.remove();env.setTimeout(()=>env.URL.revokeObjectURL(url),1000);}
  }
  async function run(target){
   if(locked())return false;
   let frameCount,width,height;
   try{
    frameCount=Number($('exportFrames').value);width=Number($('exportWidth').value);height=Number($('exportHeight').value);
    if(!Number.isSafeInteger(frameCount)||frameCount<1||frameCount>3600)throw Error('Invalid frame count');
    if(!Number.isSafeInteger(width)||width<1||width>4096||!Number.isSafeInteger(height)||height<1||height>4096)throw Error('Invalid export size');
    if(!env.FxShieldExport)throw Error('Export codec unavailable');
   }catch(e){status(e.message,true);return false;}
   busy=true;play(false);$('controls').disabled=true;$('exportProgress').textContent='Preparing export…';
   const controller=new env.AbortController(),settings=clone(preset);
   try{
    const common={settings,compile:H.compile,codec:env.FxShieldExport,frameCount,width,height,signal:controller.signal,deflate:env.FxMotionLabDeflate};
    let result;
    if(target==='png')result=await env.FxMotionLabExport.bakeSequence({...common,progress:(n,total)=>{$('exportProgress').textContent=n+' / '+total+' frames';},yieldFrame:()=>new Promise(resolve=>env.setTimeout(resolve,0))});
    else{
     const data=JSON.parse($('developerData').textContent);
     result=await env.FxMotionLabDeveloper.developer({...common,target,sources:data.sources,licenses:data.licenses,previewSeconds:session.seconds});
    }
    if(dead||controller.signal.aborted){if(!dead)status('Export cancelled');return false;}
    save(result.zip,'motion-lab-'+target+'.zip');status('Export completed');$('exportProgress').textContent='';return true;
   }catch(e){if(!dead)status(controller.signal.aborted?'Export cancelled':e.message,!controller.signal.aborted);return false;}
   finally{busy=false;$('exportProgress').textContent='';if(!dead){$('controls').disabled=false;fields();sync();}}
  }
  $('play').onclick=()=>{if(!locked())play(!playing);};
  $('reset').onclick=()=>{if(locked())return;play(false);session.reset();paint();};
  $('replay').onclick=()=>{if(locked())return;session.replay();paint();play(true);};
  $('frame').oninput=()=>{if(locked())return;play(false);session.seekFrame(Number($('frame').value));paint();};
  $('reducedMotion').onchange=()=>{if(!locked())setPolicy($('reducedMotion').checked?'reduced':'full');};
  $('preset').oninput=()=>{presetDirty=true;};
  $('apply').onclick=()=>{
   if(locked())return;
   try{if($('preset').value.length>524288)throw Error('Preset too large');setPreset(JSON.parse($('preset').value));presetDirty=false;serialized=null;paint();status('Preset applied');}
   catch(e){status(e.message,true);}
  };
  $('defaults').onclick=()=>{if(locked())return;setPreset(clone(H.DEFAULTS));presetDirty=false;serialized=null;paint();status('Defaults restored');};
  for(const [id,target] of [['exportPng','png'],['exportWebGL','webgl'],['exportWebGPU','webgpu']])$(id).onclick=()=>run(target);
  function destroy(){if(dead)return;dead=true;play(false);env.cancelAnimationFrame(raf);}
  env.addEventListener('pagehide',destroy,{once:true});
  $('reducedMotion').checked=policy.mode!=='full';
  fields();paint();status('Ready');raf=env.requestAnimationFrame(tick);
  return Object.freeze({ready:Promise.resolve(true),destroy,setPolicy,previewSample,get session(){return session;},get plan(){return plan;},get policy(){return policy.mode;},get policyConfig(){return policy;}});
 }
 return {mount};
});
