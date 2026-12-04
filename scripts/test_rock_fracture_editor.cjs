'use strict';
// EARTH-02 editor DOM wiring through a deterministic fake document.
const {test}=require('node:test'),A=require('node:assert/strict');
const F=require('../assets/rock-fracture/src/fracture-core.js'),Au=require('../assets/rock-fracture/src/fracture-authoring.js'),L=require('../assets/rock-fracture/src/fracture-layers.js'),R=require('../assets/rock-fracture/src/fracture-runtime.js'),S=require('../assets/rock-fracture/src/fracture-scene.js'),X=require('../assets/magic-shield/src/shield-export.js'),Ed=require('../assets/rock-fracture/src/fracture-editor.js');
const tick=()=>new Promise(r=>setTimeout(r,0));
class El{constructor(tag){this.tagName=String(tag).toUpperCase();this.children=[];this.textContent='';this.value='';this.checked=false;this.disabled=false;this.dataset={};this.style={};this.files=[];this.download='';this.clicked=0;}
 append(...n){this.children.push(...n);}replaceChildren(...n){this.children=n;}querySelectorAll(){return [];}click(){this.clicked++;}
}
class Option{constructor(text,value){this.text=text;this.value=value;}}
function dom(){
 const ids=new Map(),created=[],anchors=[],pagehide=[];
 const doc={getElementById(id){if(!ids.has(id))ids.set(id,new El('div'));return ids.get(id);},createElement(tag){const e=new El(tag);created.push(e);if(tag==='a')anchors.push(e);return e;},createTextNode(text){return {text};}};
 return {doc,ids,created,anchors,pagehide};
}
function findField(container,label){const row=container.children.find(c=>c.children?.[0]?.text===label);A.ok(row,'field '+label);return row.children[1];}
function harness(extra={}){
 const d=dom(),scenes=[],calls={bake:[],developer:[],palette:[],curve:[]},urls=[];
 const mkScene=backend=>{const scene={actual:backend,fallback:false,canvas:{backend},rendered:0,destroyed:0,render(){this.rendered++;},destroy(){this.destroyed++;},session:{config:S.defaults({FxRockFracture:F,FxRockFractureAuthoring:Au,FxRockFractureLayers:L,FxRockFractureRuntime:R}),asset:null,options:{animation:'',skin:'',speed:1,visible:true},source:null,seconds:0,frame:{counts:{chunks:0,chips:0,dust:0},dropped:{chunks:0,chips:0,dust:0},missing:[]},broken:false,allocated:0,
  seek(t){this.seconds=t;this.frame={counts:{chunks:1,chips:2,dust:3},dropped:{chunks:0,chips:0,dust:0},missing:[]};return this.frame;},configure(c){this.config=c;},setOptions(o){this.options=o;},
  async replaceSource(src,o){this.source=src;if(o)this.options=o;this.asset={animations:['idle','hit'],skins:['default'],model:{skeleton:{bones:[{data:{name:'root'}}],slots:[]}}};}}};
  scenes.push(scene);return scene;};
 const env={document:d.doc,Option,FxRockFracture:F,FxRockFractureAuthoring:Au,FxRockFractureScene:S,FxRockFractureLayers:L,FxRockFractureRuntime:R,FxRockFractureExport:{async bake(o){calls.bake.push(o);o.progress?.(50);return {zip:Uint8Array.of(9,8)};},async developer(o){calls.developer.push(o);return {zip:Uint8Array.of(7,6)};}},FxShieldExport:X,
  FxCurveEditor:{mount(host,o){calls.curve.push(o);host.textContent='curve';}},FxColorUi:{mount(host,o){calls.palette.push(o);host.textContent='palette';}},
  AbortController,Blob,URL:{createObjectURL:b=>{urls.push(b);return 'blob:'+urls.length;},revokeObjectURL(){}},setTimeout,clearTimeout,requestAnimationFrame(fn){env.lastRaf=fn;return 1;},cancelAnimationFrame(){env.cancelled=(env.cancelled||0)+1;},addEventListener(type,fn){if(type==='pagehide')d.pagehide.push(fn);},...extra};
 env.createScene=(b,c)=>{env.requested=[...(env.requested||[]),{b,c}];if(env.failNext)throw Error('no context');return mkScene(b);};
 d.doc.getElementById('developerData').textContent=JSON.stringify({sources:{},vendors:{},licenses:'x'});
 d.doc.getElementById('sampleData').textContent=JSON.stringify({skeletonName:'rig.json',atlasName:'rig.atlas',atlas:'',skeleton:{skeleton:{spine:'4.2.43'}},images:{}});
 d.doc.getElementById('layer').value='chunks';
 return {env,d,scenes,calls,urls,async mount(){const m=Ed.mount(env,{createScene:env.createScene});await m.ready;return m;}};
}
test('mount builds the editor, frame controls drive the scene and playback stops at the end',async()=>{
 const h=harness(),m=await h.mount(),s=h.scenes[0].session,$=id=>h.d.doc.getElementById(id);
 A.equal(h.scenes.length,1);A.equal(h.env.requested[0].b,'webgl2');A.equal($('backend').value,'webgl2');A.equal($('actual').textContent,'webgl2');A.deepEqual($('surface').children,[h.scenes[0].canvas]);
 $('frame').value='20';$('frame').oninput();A.equal(s.seconds,20/60);A.equal($('frameLabel').textContent,'20 / 39');A.ok(h.scenes[0].rendered>0);A.ok($('diagnostics').textContent.includes('allocated'));
 $('play').onclick();A.equal($('play').textContent,'Pause');const raf=h.env.lastRaf;raf(1000);raf(1016);A.ok(Math.abs(s.seconds-(20/60+16/1000))<1e-9);$('play').onclick();A.equal($('play').textContent,'Play');
 s.seconds=S.END;$('play').onclick();A.equal(s.seconds,0);$('restart').onclick();
 m.destroy();m.destroy();A.equal(h.scenes[0].destroyed,1);A.equal(h.d.pagehide.length,1);$('play').onclick();A.ok(true);
});
test('fields, layers, palette and curves edit the accepted config',async()=>{
 const h=harness(),m=await h.mount(),s=h.scenes[0].session,$=id=>h.d.doc.getElementById(id);
 const pieces=findField($('fields'),'pieces');pieces.value='20';pieces.onchange();A.equal(s.config.settings.pieces,20);
 const quality=findField($('fields'),'Quality');quality.value='high';quality.onchange();A.equal(s.config.settings.quality,'high');
 $('layer').value='dust';$('layer').onchange();A.equal(h.calls.palette.at(-1).value.parameterKey,'dustColor');
 const enabled=findField($('layerFields'),'enabled');enabled.checked=false;enabled.onchange();A.equal(s.config.layerSettings.layers.dust.enabled,false);
 const x=findField($('layerFields'),'x');x.value='12';x.onchange();A.equal(s.config.layerSettings.layers.dust.x,12);
 const anchor=findField($('layerFields'),'Anchor');anchor.value='bone';anchor.onchange();A.equal(s.config.bindings.dust.type,'bone');
 const count=findField($('layerFields'),'dustCount');count.value='7';count.onchange();A.equal(s.config.layerSettings.dustCount,7);
 h.calls.palette.at(-1).onChange({...h.calls.palette.at(-1).value,light:'#ffffff'});A.equal(s.config.layerSettings.layers.dust.palette.light,'#ffffff');
 $('curveKey').value='expansion';$('curveKey').onchange();A.ok(h.calls.curve.length);const curve=h.calls.curve.at(-1);A.deepEqual(curve.curve,s.config.authoring.expansion);A.equal(typeof curve.onChange,'function');curve.onChange(curve.curve);A.deepEqual(s.config.authoring.expansion,curve.curve);
 $('preset').value='{"dirty":true}';$('preset').oninput();const seed=findField($('fields'),'seed');seed.value='42';seed.onchange();A.equal($('preset').value,'{"dirty":true}');
 $('preset').value=JSON.stringify(s.config);$('apply').onclick();A.equal(s.config.settings.seed,42);$('defaults').onclick();A.equal(s.config.settings.seed,F.defaults().seed);
});
test('sample load, pose controls, file validation and clear',async()=>{
 const h=harness(),m=await h.mount(),s=h.scenes[0].session,$=id=>h.d.doc.getElementById(id);
 $('sample').onclick();await tick();A.ok(s.source);A.equal(s.asset.animations[0],'idle');
 const anim=findField($('pose'),'animation');anim.value='hit';anim.onchange();A.equal(s.options.animation,'hit');
 const speed=findField($('pose'),'speed');speed.value='2';speed.onchange();A.equal(s.options.speed,2);
 $('files').files=[{name:'a.png'}];$('files').onchange();A.match($('status').textContent,/Select one skeleton/);
 $('files').files=[{name:'rig.skel'},{name:'rig.atlas'},{name:'p.png'}];$('files').onchange();await tick();A.equal(s.source.name,'rig.skel');
 $('clear').onclick();await tick();A.equal(s.source,null);
});
test('PNG and both developer exports use the live config; cancel aborts and reports',async()=>{
 const h=harness(),m=await h.mount(),s=h.scenes[0].session,$=id=>h.d.doc.getElementById(id);
 s.seek(.25);$('png').onclick();await tick();const b=h.calls.bake[0];A.equal(b.backend,'webgl2');A.deepEqual(b.config,s.config);A.equal(b.crop.width,512);A.equal($('progress').value,50);A.equal(h.d.anchors.at(-1).download,'Rock_Fracture_png.zip');A.equal(h.d.anchors.at(-1).clicked,1);
 for(const id of ['zipGL','zipGPU']){$(id).onclick();await tick();}A.deepEqual(h.calls.developer.map(c=>c.target),['webgl','webgpu']);A.deepEqual(h.calls.developer[0].assets,{sources:{},vendors:{},licenses:'x'});A.equal(h.calls.developer[0].seconds,.25);A.deepEqual(h.d.anchors.slice(-2).map(a=>a.download),['Rock_Fracture_webgl.zip','Rock_Fracture_webgpu.zip']);
 h.env.FxRockFractureExport.bake=o=>new Promise((res,rej)=>o.signal.addEventListener('abort',()=>rej(Error('cancelled'))));
 $('png').onclick();await tick();A.equal($('cancel').disabled,false);$('cancel').onclick();await tick();A.equal($('status').textContent,'cancelled');A.equal($('cancel').disabled,true);
});
test('backend rebuild carries source/pose/time, destroys the old scene and reports failure',async()=>{
 const h=harness(),m=await h.mount(),$=id=>h.d.doc.getElementById(id),old=h.scenes[0],s=old.session;
 await s.replaceSource({name:'rig.skel',images:new Map()},{animation:'hit',skin:'default',speed:2,visible:true});s.seek(.4);
 $('backend').value='webgl1';$('backend').onchange();await tick();A.equal(h.scenes.length,2);const next=h.scenes[1];
 A.equal(next.session.source,s.source);A.deepEqual(next.session.options,s.options);A.equal(next.session.seconds,.4);A.equal(old.destroyed,1);A.deepEqual($('surface').children,[next.canvas]);A.equal($('actual').textContent,'webgl1');
 h.env.failNext=true;$('backend').value='webgpu';$('backend').onchange();await tick();A.equal($('status').textContent,'no context');A.equal($('status').dataset.error,'true');A.equal($('backend').value,'webgl1');
});
