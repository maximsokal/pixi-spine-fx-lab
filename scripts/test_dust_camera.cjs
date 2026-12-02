'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {mount}=require('../assets/dust-devil/src/dust-editor.js');
const copy=x=>JSON.parse(JSON.stringify(x));
const ids=['spiral','pickup','debris'];
function fixture(){
 const nodes=new Map(),calls=[],scenes=[];
 class E{constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.value='';this.checked=false;this.disabled=false;this.textContent='';}append(...x){this.children.push(...x);}replaceChildren(...x){this.children=x;}getBoundingClientRect(){return {left:10,top:20,width:256,height:256};}}
 const $=id=>{if(!nodes.has(id))nodes.set(id,new E());return nodes.get(id);};
 $('backend').value='webgl2';for(const k of ['cropX','cropY'])$(k).value='0';for(const k of ['cropW','cropH'])$(k).value='512';
 const initial={schemaVersion:1,settings:{mode:'loop',quality:'balanced',radius:65,rotation:180,height:170,pickupRate:35,debrisRate:0,spiralTurns:2.5,turbulence:.4,gapPx:12,minGapPx:2,spatialJitter:0,temporalJitter:0,layers:Object.fromEntries(ids.map(id=>[id,{enabled:true,x:256,y:400}])),curves:{},spacingCurve:null,palette:{}},bindings:Object.fromEntries(ids.map(id=>[id,{type:'world',name:'',space:'world',rotation:0,placement:'front'}]))};
 const env={document:{getElementById:$,createElement:t=>new E(t),createTextNode:t=>({textContent:t})},Option:class{constructor(t,v){this.value=v;}},FxDustDevilScene:{IDS:ids,count:c=>c.settings.mode==='loop'?80:40,defaults:()=>copy(initial)},FxDustDevil:{defaults:()=>copy(initial.settings)},FxCurveEditor:{mount(){}},FxColorUi:{mount(){}},FxDustDevilExport:{async bake(x){calls.push(x);return {zip:Uint8Array.of(1)};}},AbortController,requestAnimationFrame:()=>1,cancelAnimationFrame(){},addEventListener(){}};
 function point(x,y){return {x,y,set(a,b=a){this.x=a;this.y=b;}};}
 let fail=false;
 async function createScene(backend,c){if(fail)throw Error('backend failed');const session={config:copy(c),seconds:0,options:{animation:'',skin:'',speed:1,visible:true},source:null,asset:null,frame:{counts:{},missing:[]},allocated:0,configure(v){this.config=copy(v);},seek(t){this.seconds=t;},async replaceSource(s,o){this.source=s;this.options=o;}};const scene={actual:backend,world:{position:point(0,0),scale:point(1,1)},canvas:new E('canvas'),session,renders:0,render(){this.renders++;},destroy(){this.destroyed=true;}};scenes.push(scene);return scene;}
 const controller=mount(env,{createScene,download(){}});
 const find=(root,label)=>{for(const e of root.children){if(e.tagName==='LABEL'&&e.children[0]?.textContent===label)return e.children[1];if(e.children){const v=find(e,label);if(v)return v;}}};
 return {controller,$,calls,scenes,find,fail:()=>fail=true};
}
const near=(a,b)=>A.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
test('zoom controls preserve center, clamp and reset without changing authoring config',async()=>{
 const f=fixture();await f.controller.ready;try{const s=f.controller.scene,old=copy(s.session.config),time=s.session.seconds;A.equal(f.$('zoomLabel').textContent,'100%');f.$('zoomIn').onclick();A.ok(s.world.scale.x>1);near((256-s.world.position.x)/s.world.scale.x,256);near((256-s.world.position.y)/s.world.scale.y,256);for(let i=0;i<100;i++)f.$('zoomIn').onclick();A.equal(s.world.scale.x,4);for(let i=0;i<100;i++)f.$('zoomOut').onclick();A.equal(s.world.scale.x,.25);f.$('zoomReset').onclick();A.equal(s.world.scale.x,1);A.equal(s.world.position.x,0);A.equal(s.world.position.y,0);A.deepEqual(s.session.config,old);A.equal(s.session.seconds,time);}finally{f.controller.destroy();}
});
test('wheel zoom keeps CSS pointer stationary in logical pixels and ignores invalid wheel values',async()=>{
 const f=fixture();await f.controller.ready;try{const s=f.controller.scene;let prevented=0;f.$('preview').onwheel({clientX:74,clientY:116,deltaY:-1,preventDefault(){prevented++;}});A.equal(prevented,1);A.ok(s.world.scale.x>1);near((128-s.world.position.x)/s.world.scale.x,128);near((192-s.world.position.y)/s.world.scale.y,192);const scale=s.world.scale.x;f.$('preview').onwheel({clientX:74,clientY:116,deltaY:NaN,preventDefault(){prevented++;}});A.equal(s.world.scale.x,scale);}finally{f.controller.destroy();}
});
test('backend replacement preserves camera and failed replacement leaves existing camera',async()=>{
 const f=fixture();await f.controller.ready;try{f.$('zoomIn').onclick();const first=f.controller.scene,x=first.world.position.x,k=first.world.scale.x;f.$('backend').value='webgpu';await f.$('backend').onchange();const second=f.controller.scene;A.notEqual(second,first);A.equal(second.world.position.x,x);A.equal(second.world.scale.x,k);f.fail();f.$('backend').value='webgl1';await f.$('backend').onchange();A.equal(f.controller.scene,second);A.equal(second.world.scale.x,k);}finally{f.controller.destroy();}
});
test('export uses same crop, source, preset and pose at different camera scales',async()=>{
 const f=fixture();await f.controller.ready;try{await f.$('png').onclick();f.$('zoomIn').onclick();await f.$('png').onclick();A.equal(f.calls.length,2);for(const key of ['config','source','options','crop','backend'])A.deepEqual(f.calls[0][key],f.calls[1][key]);A.ok(!Object.hasOwn(f.calls[1],'camera'));}finally{f.controller.destroy();}
});
test('changing anchor type retains latest placement and rotation rather than captured form state',async()=>{
 const f=fixture();await f.controller.ready;try{const g=f.$('fields').children.find(x=>x.tagName==='FIELDSET');const placement=f.find(g,'Placement'),rotation=f.find(g,'Anchor rotation'),type=f.find(g,'Anchor type');placement.value='behind';placement.onchange();rotation.value='45';rotation.onchange();type.value='bone';type.onchange();A.equal(f.controller.scene.session.config.bindings.spiral.placement,'behind');A.equal(f.controller.scene.session.config.bindings.spiral.rotation,45);}finally{f.controller.destroy();}
});
