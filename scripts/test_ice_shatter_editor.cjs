'use strict';
async function run(read,A,test){
 const paths=['assets/template/src/curve-core.js','assets/template/src/spacing-core.js','assets/template/src/color-core.js','assets/ice-shatter/src/shatter-core.js','assets/ice-shatter/src/shatter-authoring.js','assets/ice-shatter/src/shatter-layers.js','assets/ice-shatter/src/shatter-runtime.js','assets/ice-shatter/src/shatter-scene.js','assets/magic-shield/src/shield-export.js','assets/ice-shatter/src/shatter-path-edit.js','assets/ice-shatter/src/shatter-editor.js'],mods={};
 for(const path of paths){const m={exports:{}};new Function('module','require',read(path))(m,n=>{const k=n.split('/').at(-1);if(!Object.hasOwn(mods,k))throw Error(n);return mods[k];});mods[path.split('/').at(-1)]=m.exports;}
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.attrs={};this.events={};this._value='';this.textContent='';this.disabled=false;}
  set value(v){this._value=String(v);}get value(){return this._value;}
  append(...nodes){this.children.push(...nodes);}replaceChildren(...nodes){this.children=nodes;}
  setAttribute(k,v){this.attrs[k]=String(v);}getAttribute(k){return this.attrs[k]??null;}
  addEventListener(n,f){this.events[n]=f;}querySelectorAll(){return this.children.flatMap(c=>c instanceof Element?[...(['INPUT','SELECT'].includes(c.tagName)?[c]:[]),...c.querySelectorAll()]:[]);}
  setPointerCapture(id){this.capture=id;}getScreenCTM(){return {inverse:()=>({})};}createSVGPoint(){return {x:0,y:0,matrixTransform(){return this;}};}
 }
 function setup(){const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,new Element('div'));return nodes.get(id);};get('curveKey').value='expansion';get('layer').value='large';
  const document={getElementById:get,createElement:t=>new Element(t),createElementNS:(_,t)=>new Element(t),createTextNode:s=>s},S=mods['shatter-scene.js'],E=mods['shatter-editor.js'];
  const env={document,Option:class extends Element{constructor(t,v){super('option');this.textContent=t;this.value=v;}},FxIceShatter:mods['shatter-core.js'],FxIceShatterAuthoring:mods['shatter-authoring.js'],FxIceShatterLayers:mods['shatter-layers.js'],FxIceShatterRuntime:mods['shatter-runtime.js'],FxIceShatterScene:S,FxShieldExport:mods['shield-export.js'],FxIceShatterPathEdit:mods['shatter-path-edit.js'],FxCurveEditor:{mount(){}},FxColorUi:{mount(){}},cancelAnimationFrame(){},requestAnimationFrame(){return 1;},addEventListener(){}};
  let config=S.normalize(S.defaults(env),env),commits=0;const session={get config(){return config;},get frame(){return {counts:{},dropped:{},missing:[]};},get seconds(){return 0;},get allocated(){return 0;},get broken(){return false;},get asset(){return null;},get source(){return null;},configure(c){config=S.normalize(c,env);commits++;return config;},seek(){},destroy(){}};
  const editor=E.mount(env,{createScene:async()=>({actual:'webgl2',canvas:new Element('canvas'),session,render(){},destroy(){}})}),desc=e=>[e,...e.children.filter(c=>c instanceof Element).flatMap(desc)],find=p=>desc(get('fracture')).find(p),field=label=>find(e=>e.tagName==='LABEL'&&e.children[0]===label)?.children[1],button=label=>find(e=>e.tagName==='BUTTON'&&e.textContent===label);
  function change(label,v){const e=field(label);A.ok(e,'missing field '+label);e.value=v;e.onchange();}
  return {editor,get,find,field,button,change,session,get commits(){return commits;}};
 }
 await test('fracture draft changes count and gap atomically with real seeded capacity, and split/discard preserve saved config',async()=>{
  const t=setup();try{await t.editor.ready;A.equal(t.get('status').textContent,'Preview ready');A.equal(t.button('Apply fracture draft').disabled,false);t.change('Shards (draft)',140);A.equal(t.button('Apply fracture draft').disabled,true);A.equal(t.commits,0);A.equal(t.session.config.settings.count,25);
   t.change('fractureGapPx',2);A.equal(t.button('Apply fracture draft').disabled,false);t.button('Apply fracture draft').onclick();A.equal(t.commits,1);A.equal(t.session.config.settings.count,140);A.equal(t.session.config.authoring.fractureGapPx,2);
   t.button('Split selected cubic').onclick();A.equal(t.session.config.authoring.path.segments.length,1);t.button('Apply fracture draft').onclick();A.equal(t.session.config.authoring.path.segments.length,2);t.change('X',-130);A.equal(t.session.config.authoring.path.segments[0].p0[0],-150);t.button('Discard draft').onclick();A.equal(Number(t.field('X').value),-150);
  }finally{t.editor.destroy();}
 });
 await test('SVG drag updates draft only and pointer cancellation restores the original point',async()=>{
  const t=setup();try{await t.editor.ready;const svg=t.find(e=>e.tagName==='SVG'),target=t.find(e=>e.getAttribute('data-point')==='p0');const down={target,pointerId:1,button:0,preventDefault(){}},move={pointerId:1,clientX:-180,clientY:15};
   svg.events.pointerdown(down);A.equal(svg.capture,1);svg.events.pointermove(move);A.equal(t.commits,0);svg.events.pointercancel({pointerId:1});A.equal(Number(t.field('X').value),-150);
   svg.events.pointerdown({...down,target:t.find(e=>e.getAttribute('data-point')==='p0')});svg.events.pointermove(move);svg.events.pointerup({pointerId:1});A.equal(Number(t.field('X').value),-180);A.equal(Number(t.field('Y').value),15);A.equal(t.commits,0);t.button('Apply fracture draft').onclick();A.equal(t.commits,1);A.deepEqual(t.session.config.authoring.path.segments[0].p0,[-180,15]);
  }finally{t.editor.destroy();}
 });
}
if(typeof module==='object'&&module.exports){module.exports=run;if(require.main===module){const fs=require('node:fs'),path=require('node:path');run(p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8'),require('node:assert/strict'),require('node:test').test);}}
