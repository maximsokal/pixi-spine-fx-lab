'use strict';
const {test}=require('node:test'),A=require('node:assert/strict');
const {mount}=require('../assets/dust-devil/src/dust-editor.js');
const copy=x=>JSON.parse(JSON.stringify(x));
const ids=['spiral','pickup','debris'];
function fixture(){
 const nodes=new Map(),calls=[],scenes=[];
 class E{constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.hidden=false;this.value='';this.checked=false;this.disabled=false;this.textContent='';}append(...x){this.children.push(...x);}replaceChildren(...x){this.children=x;}setPointerCapture(id){this.pointer=id;}hasPointerCapture(id){return this.pointer===id;}releasePointerCapture(){this.pointer=null;}getBoundingClientRect(){return {left:10,top:20,width:256,height:256};}}
 const $=id=>{if(!nodes.has(id))nodes.set(id,new E());return nodes.get(id);};
 $('backend').value='webgl2';$('guideLayer').value='spiral';$('showGuides').checked=true;for(const k of ['cropX','cropY'])$(k).value='0';for(const k of ['cropW','cropH'])$(k).value='512';
 const initial={schemaVersion:1,settings:{mode:'loop',quality:'balanced',radius:65,rotation:180,height:170,pickupRate:35,debrisRate:0,spiralTurns:2.5,turbulence:.4,gapPx:12,minGapPx:2,spatialJitter:0,temporalJitter:0,layers:Object.fromEntries(ids.map(id=>[id,{enabled:true,x:256,y:400}])),curves:{},spacingCurve:null,palette:{}},bindings:Object.fromEntries(ids.map(id=>[id,{type:'world',name:'',space:'world',rotation:0,placement:'front'}]))};
 const env={document:{getElementById:$,createElement:t=>new E(t),createTextNode:t=>({textContent:t})},Option:class{constructor(t,v){this.value=v;}},FxDustDevilScene:{IDS:ids,count:c=>c.settings.mode==='loop'?80:40,defaults:()=>copy(initial)},FxGroundImpactAnchors:{resolve(b){return b.type==='bone'?{x:100,y:50,rotation:90,scale:2}:null;}},FxDustDevil:{defaults:()=>copy(initial.settings)},FxCurveEditor:{mount(){}},FxColorUi:{mount(){}},FxDustDevilExport:{async bake(x){calls.push(x);return {zip:Uint8Array.of(1)};}},AbortController,requestAnimationFrame:()=>1,cancelAnimationFrame(){},addEventListener(){}};
 function point(x,y){return {x,y,set(a,b=a){this.x=a;this.y=b;}};}
 let fail=false;
 async function createScene(backend,c){if(fail)throw Error('backend failed');const session={config:copy(c),seconds:0,options:{animation:'',skin:'',speed:1,visible:true},source:null,asset:null,frame:{counts:{},missing:[]},allocated:0,configure(v){this.config=copy(v);},seek(t){this.seconds=t;},async replaceSource(s,o){this.source=s;this.options=o;}};const scene={actual:backend,world:{position:point(0,0),scale:point(1,1)},canvas:new E('canvas'),session,renders:0,render(){this.renders++;},destroy(){this.destroyed=true;}};scenes.push(scene);return scene;}
 const controller=mount(env,{createScene,download(){}});
 const find=(root,label)=>{for(const e of root.children){if(e.tagName==='LABEL'&&e.children[0]?.textContent===label)return e.children[1];if(e.children){const v=find(e,label);if(v)return v;}}};
 return {controller,$,calls,scenes,find,fail:()=>fail=true};
}
const near=(a,b)=>A.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
function pointer(x,y,id=1){return {clientX:x,clientY:y,pointerId:id,button:0,preventDefault(){}};}
function drag(node,x,y,xx,yy){node.onpointerdown(pointer(x,y));node.onpointermove(pointer(xx,yy));node.onpointerup(pointer(xx,yy));}
test('crop guide uses preview camera and CSS scaling; dragging changes only crop and exported coordinates',async()=>{
 const f=fixture();await f.controller.ready;try{const s=f.controller.scene,original=copy(s.session.config);f.$('zoomIn').onclick();const r=f.$('cropGuide');near(parseFloat(r.style.left),-12.5);near(parseFloat(r.style.width),125);A.equal(f.$('cropHandle').hidden,false);near(parseFloat(f.$('cropHandle').style.left),0);drag(f.$('cropHandle'),74,116,99,91);A.equal(Number(f.$('cropX').value),40);A.equal(Number(f.$('cropY').value),-40);A.deepEqual(s.session.config,original);await f.$('png').onclick();A.deepEqual(f.calls[0].crop,{x:40,y:-40,width:512,height:512});}finally{f.controller.destroy();}
});
test('selected world emitter drag changes only its offsets and retains zoom',async()=>{
 const f=fixture();await f.controller.ready;try{const s=f.controller.scene;f.$('zoomIn').onclick();const old=copy(s.session.config);drag(f.$('emitterHandle'),100,100,125,75);old.settings.layers.spiral.x+=40;old.settings.layers.spiral.y-=40;A.deepEqual(s.session.config,old);A.equal(s.world.scale.x,1.25);}finally{f.controller.destroy();}
});
test('local bone drag uses inverse anchor rotation and uniform scale; missing anchor hides handle',async()=>{
 const f=fixture();await f.controller.ready;try{const s=f.controller.scene,c=copy(s.session.config);Object.assign(c.bindings.spiral,{type:'bone',name:'root',space:'local',rotation:0});c.settings.layers.spiral.x=10;c.settings.layers.spiral.y=20;f.$('preset').value=JSON.stringify(c);f.$('apply').onclick();const h=f.$('emitterHandle');A.equal(h.hidden,false);drag(h,50,50,60,70);near(s.session.config.settings.layers.spiral.x,30);near(s.session.config.settings.layers.spiral.y,10);f.$('guideLayer').value='pickup';f.$('guideLayer').onchange();A.equal(h.hidden,false);const g=copy(s.session.config);Object.assign(g.bindings.pickup,{type:'slot',name:'absent',space:'local'});f.$('preset').value=JSON.stringify(g);f.$('apply').onclick();A.equal(h.hidden,true);}finally{f.controller.destroy();}
});
test('cancel, mismatched pointer and hidden guides do not mutate authoring state',async()=>{
 const f=fixture();await f.controller.ready;try{const s=f.controller.scene,old=copy(s.session.config),h=f.$('emitterHandle');h.onpointerdown(pointer(50,50));h.onpointermove(pointer(80,90,2));h.onpointerup(pointer(80,90,2));A.deepEqual(s.session.config,old);h.onpointermove(pointer(80,90));h.onpointercancel(pointer(80,90));A.deepEqual(s.session.config,old);f.$('showGuides').checked=false;f.$('showGuides').onchange();A.equal(f.$('cropGuide').hidden,true);A.equal(h.hidden,true);await f.$('png').onclick();A.deepEqual(f.calls[0].crop,{x:0,y:0,width:512,height:512});}finally{f.controller.destroy();}
});
test('invalid crop does not silently export zero or fractional dimensions',async()=>{
 const f=fixture();await f.controller.ready;try{f.$('cropX').value='';f.$('cropX').oninput();A.equal(f.$('cropGuide').hidden,true);await f.$('png').onclick();A.equal(f.calls.length,0);f.$('cropX').value='0';f.$('cropW').value='2.5';f.$('cropW').oninput();await f.$('png').onclick();A.equal(f.calls.length,0);f.$('cropW').value='256';f.$('cropW').oninput();A.equal(f.$('cropGuide').hidden,false);await f.$('png').onclick();A.equal(f.calls.length,1);}finally{f.controller.destroy();}
});
