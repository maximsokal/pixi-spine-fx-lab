'use strict';
// MOTION-M09 acceptance: artist controls, transport and export wiring around the real editor.
const {test}=require('node:test'),A=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const H=require('../assets/motion-lab/src/motion-lab-core.js');
const S=require('../assets/motion-lab/src/motion-lab-session.js');
const K=require('../assets/motion-lab/src/motion-lab-cook.js');
const Ed=require('../assets/motion-lab/src/motion-lab-editor.js');
const A11y=require('../assets/template/src/motion-a11y.js');
const ids=[...fs.readFileSync(path.join(__dirname,'../assets/motion-lab/src/ui.html'),'utf8').matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
class Element{
 constructor(id=''){this.id=id;this.children=[];this.style={};this.dataset={};this.validity={valid:true};this._value='';this.checked=false;this.hidden=false;this.disabled=false;this.textContent='';this.className='';this.type='text';this.listeners={};this.min='';this.max='';this.step='';}
 set value(v){this._value=String(v);}get value(){return this._value;}
 append(...v){this.children.push(...v);}prepend(...v){this.children.unshift(...v);}replaceChildren(...v){this.children=v;}
 setAttribute(){}addEventListener(n,f){(this.listeners[n]??=[]).push(f);}remove(){}
 getContext(){return {last:null,createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(img){this.last=img;}};}
 getBoundingClientRect(){return {left:0,top:0,width:512,height:512};}
}
function fixture({prefersReduced=false}={}){
 const nodes=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
 Object.assign(nodes.exportFrames,{value:'12'});Object.assign(nodes.exportWidth,{value:'64'});Object.assign(nodes.exportHeight,{value:'48'});
 nodes.developerData.textContent=JSON.stringify({sources:Object.fromEntries(['motion-core.js','motion-lab-core.js','motion-lab-cook.js','motion-lab-session.js'].map(k=>[k,'// '+k])),licenses:'notices'});
 const document={body:new Element(),getElementById:id=>{if(!nodes[id])throw Error('Missing '+id);return nodes[id];},createElement:()=>new Element()};
 let raf=null,downloads=[];const exportArgs=[];
 const env={document,Option:function(label,value){return {label,value};},Blob:class{constructor(parts){this.parts=parts;}},URL:{createObjectURL:()=>'blob:x',revokeObjectURL(){}},AbortController:class{constructor(){this.signal={aborted:false};}abort(){this.signal.aborted=true;}},addEventListener(){},requestAnimationFrame:f=>{raf=f;return 1;},cancelAnimationFrame(){},setTimeout:f=>{f();return 0;},
  matchMedia:q=>({matches:prefersReduced,media:q}),
  FxMotionLab:H,FxMotionLabSession:S,FxMotionLabCook:K,FxMotionA11y:A11y,FxShieldExport:{},
  FxMotionLabExport:{bakeSequence:async a=>{exportArgs.push(['png',a]);return {zip:Uint8Array.of(1,2,3)};}},
  FxMotionLabDeveloper:{developer:async a=>{exportArgs.push([a.target,a]);return {zip:Uint8Array.of(4,5,6)};}}};
 const editor=Ed.mount(env,{download:(bytes,name)=>downloads.push([name,[...bytes]])});
 const walk=(el,out=[])=>{out.push(el);for(const c of el.children??[])if(c&&Array.isArray(c.children))walk(c,out);return out;};
 const field=p=>walk(nodes.params).find(el=>el.dataset.field===p);
 const change=(p,v)=>{const el=field(p);A.ok(el,'missing field '+p);el.value=v;el.onchange();};
 const cfg=()=>JSON.parse(nodes.preset.value);
 return {nodes,editor,env,field,change,cfg,get raf(){return raf;},downloads,exportArgs};
}
test('mount renders every approved control group and edits the compiled plan',async()=>{
 const f=fixture();A.equal(await f.editor.ready,true);
 A.equal(f.editor.plan.settings.type,'spring');A.equal(f.nodes.frameLabel.textContent.split(' ')[0],'0');A.ok(f.nodes.digest.textContent.startsWith('digest '));
 for(const p of ['type','durationFrames','elements','seed','cascade.lagSeconds','cascade.jitterSeconds','spring.source','spring.frequencyHz','spring.initialDisplacement','mode','loop.phaseCycles'])A.ok(f.field(p),p);
 f.change('spring.frequencyHz','2');A.equal(f.editor.plan.settings.spring.frequencyHz,2);A.equal(f.cfg().spring.frequencyHz,2);
 f.change('elements','6');A.equal(f.editor.plan.meta.elementCount,6);
 f.change('spring.frequencyHz','21');A.equal(f.editor.plan.settings.spring.frequencyHz,2);A.equal(f.nodes.status.dataset.error,'true');
 f.change('spring.source','physics');A.ok(f.field('spring.stiffness'));A.ok(!f.field('spring.frequencyHz'));
 f.change('type','elastic');A.ok(f.field('elastic.restitution'));f.change('elastic.restitution','0.4');A.equal(f.editor.plan.settings.elastic.restitution,.4);
 f.change('mode','loop');A.ok(f.field('loop.periodSeconds'));
 f.editor.destroy();A.equal(f.editor.destroy(),undefined);
});
test('transport plays, scrubs, resets and replays deterministically',async()=>{
 const f=fixture();await f.editor.ready;
 f.nodes.play.onclick();f.raf(0);f.raf(1000);A.ok(Math.abs(f.editor.session.seconds-1)<1e-9);A.equal(f.nodes.play.textContent,'Pause');
 f.nodes.play.onclick();A.equal(f.nodes.play.textContent,'Play');
 f.nodes.frame.value='17';f.nodes.frame.oninput();A.ok(Math.abs(f.editor.session.seconds-17/60)<1e-12);
 f.nodes.reset.onclick();A.equal(f.editor.session.seconds,0);
 f.nodes.replay.onclick();A.equal(f.editor.session.seconds,0);A.equal(f.nodes.play.textContent,'Pause');
 f.editor.destroy();
});
test('preset draft survives scrub and playback; apply, reject and defaults',async()=>{
 const f=fixture();await f.editor.ready;
 f.nodes.frame.value='12';f.nodes.frame.oninput();
 const draft=JSON.stringify({...f.editor.plan.settings,elements:7});f.nodes.preset.value=draft;f.nodes.preset.oninput();
 f.nodes.frame.value='18';f.nodes.frame.oninput();A.equal(f.nodes.preset.value,draft);
 f.nodes.play.onclick();f.raf(0);f.raf(1000);A.equal(f.nodes.preset.value,draft);f.nodes.play.onclick();
 f.nodes.apply.onclick();A.equal(f.editor.plan.settings.elements,7);
 f.nodes.preset.value='{"elements":0}';f.nodes.preset.oninput();f.nodes.apply.onclick();A.equal(f.editor.plan.settings.elements,7);A.equal(f.nodes.status.dataset.error,'true');
 f.nodes.defaults.onclick();A.equal(f.editor.plan.settings.elements,H.DEFAULTS.elements);
 f.editor.destroy();
});
test('PNG and both developer exports receive the same compiled-plan settings',async()=>{
 const f=fixture();await f.editor.ready;f.change('elements','3');
 A.equal(await f.nodes.exportPng.onclick(),true);
 const [kind,png]=f.exportArgs[0];A.equal(kind,'png');A.deepEqual(png.settings,f.editor.plan.settings);A.equal(png.frameCount,12);A.equal(png.width,64);A.equal(png.height,48);A.equal(typeof png.compile,'function');
 A.deepEqual(f.downloads[0],['motion-lab-png.zip',[1,2,3]]);
 A.equal(await f.nodes.exportWebGL.onclick(),true);A.equal(f.exportArgs[1][0],'webgl');A.equal(f.exportArgs[1][1].sources['motion-core.js'],'// motion-core.js');
 A.equal(await f.nodes.exportWebGPU.onclick(),true);A.equal(f.exportArgs[2][0],'webgpu');
 A.equal(f.nodes.exportProgress.textContent,'');
 f.nodes.exportFrames.value='0';A.equal(await f.nodes.exportPng.onclick(),false);A.equal(f.nodes.status.dataset.error,'true');
 f.editor.destroy();
});
test('initial reduced-motion state follows the caller media query',async()=>{
 const quiet=fixture({prefersReduced:true});await quiet.editor.ready;
 A.equal(quiet.nodes.reducedMotion.checked,true);A.equal(quiet.editor.policy,'reduced');quiet.editor.destroy();
 const loud=fixture();await loud.editor.ready;
 A.equal(loud.nodes.reducedMotion.checked,false);A.equal(loud.editor.policy,'full');loud.editor.destroy();
});
test('reduced-motion toggle caps preview amplitude and leaves export data untouched',async()=>{
 const f=fixture();await f.editor.ready;
 A.equal(f.nodes.reducedMotion.checked,false);A.equal(f.editor.policy,'full');
 f.change('spring.initialDisplacement','10');
 f.nodes.frame.value='6';f.nodes.frame.oninput();
 const raw=f.editor.plan.sample(f.editor.session.seconds);
 A.ok(Math.max(...raw.elements.map(e=>Math.abs(e.value)))>1);
 A.deepEqual(f.editor.previewSample(),raw);
 f.nodes.reducedMotion.checked=true;f.nodes.reducedMotion.onchange();
 A.equal(f.editor.policy,'reduced');
 const preview=f.editor.previewSample();
 A.deepEqual(preview.elements.map(e=>e.id),raw.elements.map(e=>e.id));
 A.deepEqual(preview.elements.map(e=>e.phase),raw.elements.map(e=>e.phase));
 for(const e of preview.elements)A.ok(Math.abs(e.value)<=1+1e-12,'value '+e.value+' exceeds the cap');
 A.equal(f.editor.setPolicy({mode:'reduced',maxAmplitude:.5}),'reduced');
 A.equal(f.editor.policyConfig.maxAmplitude,.5);
 for(const e of f.editor.previewSample().elements)A.ok(Math.abs(e.value)<=.5+1e-12,'value '+e.value+' exceeds the custom cap');
 f.nodes.play.onclick();f.raf(0);f.raf(1000);A.equal(f.nodes.play.textContent,'Pause');f.nodes.play.onclick();
 A.equal(await f.nodes.exportPng.onclick(),true);
 A.deepEqual(f.exportArgs.at(-1)[1].settings,f.editor.plan.settings);
 A.equal(f.exportArgs.at(-1)[1].settings.spring.initialDisplacement,10);
 f.nodes.reducedMotion.checked=false;f.nodes.reducedMotion.onchange();
 A.equal(f.editor.policy,'full');
 A.deepEqual(f.editor.previewSample(),f.editor.plan.sample(f.editor.session.seconds));
 f.editor.destroy();
});
test('minimal policy freezes the preview to the first frame and keeps loop metadata',async()=>{
 const f=fixture();await f.editor.ready;
 f.change('mode','loop');
 f.nodes.frame.value='30';f.nodes.frame.oninput();
 A.equal(f.editor.setPolicy('minimal'),'minimal');
 A.equal(f.nodes.reducedMotion.checked,true);
 const preview=f.editor.previewSample(),first=f.editor.plan.sample(0);
 A.deepEqual(preview.elements.map(e=>e.value),first.elements.map(e=>e.value));
 A.equal(preview.phase,first.phase);
 A.equal(f.editor.plan.meta.mode,'loop');
 A.deepEqual(f.editor.plan.meta,H.compile(JSON.parse(JSON.stringify(f.editor.plan.settings))).meta);
 A.throws(()=>f.editor.setPolicy('sometimes'));
 A.equal(f.editor.policy,'minimal');
 A.equal(f.editor.setPolicy('full'),'full');A.equal(f.nodes.reducedMotion.checked,false);
 f.editor.destroy();
});
