'use strict';
// #73 Scene Lab acceptance: DOM editor mount, clip editing, undo/redo, scrub,
// dispatch, flow transitions, QA overlays and export wiring.
const {test}=require('node:test'),A=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const H=require('../assets/scene-lab/src/scene-lab-core.js');
const C=require('../assets/template/src/scene-controls.js');
const Ed=require('../assets/scene-lab/src/scene-lab-editor.js');
const ids=[...fs.readFileSync(path.join(__dirname,'../assets/scene-lab/src/ui.html'),'utf8').matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);

class Element{
 constructor(id=''){
  this.id=id;this.children=[];this.style={};this.dataset={};this.validity={valid:true};this._value='';
  this.checked=false;this.hidden=false;this.disabled=false;this.textContent='';this.className='';this.title='';
  this.type='text';this.min='';this.max='';this.step='';this.width=0;this.height=0;this.href='';this.download='';
 }
 set value(v){this._value=String(v);}get value(){return this._value;}
 append(...v){this.children.push(...v.filter(Boolean));}
 prepend(...v){this.children.unshift(...v.filter(Boolean));}
 replaceChildren(...v){this.children=v.filter(Boolean);}
 setAttribute(){}addEventListener(){}remove(){}click(){if(this.onclick)return this.onclick();}
 getContext(){
  if(!this._ctx)this._ctx={last:null,globalAlpha:1,fillStyle:'',strokeStyle:'',
   createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
   putImageData(img){this.last=img;},fillRect(){},strokeRect(){},fillText(){}};
  return this._ctx;
 }
}
function fixture(){
 const nodes=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
 Object.assign(nodes.preview,{width:480,height:270});
 Object.assign(nodes.exportWidth,{value:'64'});Object.assign(nodes.exportHeight,{value:'48'});Object.assign(nodes.exportFrames,{value:'2'});
 nodes.flowState.value='{"mode":"battle"}';nodes.flowTrigger.value='interaction';
 nodes.developerData.textContent=JSON.stringify({sources:Object.fromEntries(['scene-core.js','scene-lab-core.js'].map(k=>[k,'// '+k])),licenses:'notices'});
 const walk=(node,out=[])=>{out.push(node);for(const child of node.children??[])if(child&&Array.isArray(child.children))walk(child,out);return out;};
 const all=()=>Object.values(nodes).flatMap(node=>walk(node));
 const getElementById=id=>{if(nodes[id])return nodes[id];const found=all().find(node=>node.id===id);if(!found)throw Error('Missing '+id);return found;};
 const document={body:new Element(),getElementById,createElement:()=>new Element(),addEventListener(){},removeEventListener(){}};
 let raf=null;const downloads=[],exportArgs=[];
 const env={document,Blob:class{constructor(parts){this.parts=parts;}},URL:{createObjectURL:()=>'blob:x',revokeObjectURL(){}},
  AbortController:class{constructor(){this.signal={aborted:false};}abort(){this.signal.aborted=true;}},
  addEventListener(){},requestAnimationFrame:f=>{raf=f;return 1;},cancelAnimationFrame(){},setTimeout:f=>{f();return 0;},
  FxSceneLab:H,FxSceneControls:C,
  FxShieldExport:{encodePng:async()=>Uint8Array.of(1,2,3),makeZip:()=>Uint8Array.of(4,5,6)},
  sceneLabDeflate:async b=>b,
  FxSceneLabDeveloper:{developer:async a=>{exportArgs.push(a);return {zip:Uint8Array.of(7,8,9)};}}};
 const editor=Ed.mount(env,{download:(bytes,name)=>downloads.push([name,[...bytes]])});
 const byId=id=>all().find(node=>node.id===id);
 const clip=id=>all().find(node=>node.dataset&&node.dataset.clipId===id);
 const sceneCard=id=>all().find(node=>node.dataset&&node.dataset.sceneId===id);
 const overlayBox=name=>all().find(node=>node.dataset&&node.dataset.overlay===name);
 return {nodes,editor,env,downloads,exportArgs,byId,clip,sceneCard,overlayBox,get raf(){return raf;}};
}

test('mount renders the timeline, event markers and inspector hint',async()=>{
 const f=fixture();A.equal(await f.editor.ready,true);
 A.equal(f.nodes.status.textContent,'Ready');
 A.ok(f.nodes.digestLabel.textContent.startsWith('digest '));
 A.equal(f.nodes.timeline.children.length,4,'one row per track');
 A.equal(f.nodes.timeline.children.flatMap(row=>walkClips(row)).length,8);
 A.equal(f.nodes.timeline.children.flatMap(row=>walkClips(row)).filter(node=>node.dataset.kind==='event').length,4);
 A.ok(f.byId('inspector').children.some(node=>node.className==='hint'));
 A.equal(f.nodes.timeline.children[0].dataset.trackId,'bg');
 f.editor.destroy();A.equal(f.editor.destroy(),undefined);
});
function walkClips(node,out=[]){if(node.dataset&&node.dataset.clipId)out.push(node);for(const child of node.children??[])walkClips(child,out);return out;}

test('clip edit applies through the timeline history and undo/redo round-trips',async()=>{
 const f=fixture();await f.editor.ready;
 f.clip('fire').onclick();
 A.equal(f.byId('inspector-start').value,'0');
 f.byId('inspector-start').value='2';
 f.byId('inspector-apply').onclick();
 A.equal(H.locateClip(f.editor.document,'fire').clip.start,2);
 A.equal(f.nodes.status.textContent,'Applied update-clip');
 f.nodes.undo.onclick();
 A.equal(H.locateClip(f.editor.document,'fire').clip.start,0);
 f.nodes.redo.onclick();
 A.equal(H.locateClip(f.editor.document,'fire').clip.start,2);
 f.nodes.undo.onclick();
 A.equal(H.locateClip(f.editor.document,'fire').clip.start,0);
 A.equal(f.nodes.status.dataset.error,'false');
 f.editor.destroy();
});

test('duplicate and delete edit the timeline and stay undoable',async()=>{
 const f=fixture();await f.editor.ready;
 f.clip('fire').onclick();
 f.byId('duplicateClip').onclick();
 A.ok(H.locateClip(f.editor.document,'fire-copy'));
 f.nodes.undo.onclick();
 A.throws(()=>H.locateClip(f.editor.document,'fire-copy'));
 f.clip('spark').onclick();
 f.byId('deleteClip').onclick();
 A.throws(()=>H.locateClip(f.editor.document,'spark'));
 f.nodes.undo.onclick();
 A.ok(H.locateClip(f.editor.document,'spark'));
 f.editor.destroy();
});

test('scrub, frame step and playback drive the session transport',async()=>{
 const f=fixture();await f.editor.ready;
 f.nodes.scrub.value='120';f.nodes.scrub.oninput();
 A.equal(f.editor.session.seconds,2);
 A.equal(f.nodes.timeLabel.textContent,'2.000 / 10.000 s');
 f.nodes.stepForward.onclick();A.equal(f.editor.session.seconds,2+1/60);
 f.nodes.stepBack.onclick();A.equal(f.editor.session.seconds,2);
 f.nodes.play.onclick();A.equal(f.nodes.play.textContent,'Pause');
 f.raf(0);f.raf(1000);A.ok(Math.abs(f.editor.session.seconds-3)<1e-9);
 f.nodes.play.onclick();A.equal(f.nodes.play.textContent,'Play');
 f.nodes.reset.onclick();A.equal(f.editor.session.seconds,0);
 f.editor.destroy();
});

test('dispatch renders receipts for the crossed event markers',async()=>{
 const f=fixture();await f.editor.ready;
 f.nodes.dispatch.onclick();
 const receipts=f.nodes.receipts.children.filter(node=>node.className==='receipt');
 A.equal(receipts.length,1);A.ok(receipts[0].textContent.startsWith('#0 start'));
 f.nodes.scrub.value='120';f.nodes.scrub.oninput();
 f.nodes.dispatch.onclick();
 A.equal(f.nodes.receipts.children.filter(node=>node.className==='receipt').length,1);
 A.ok(f.nodes.receipts.children[0].textContent.includes('hit'));
 f.editor.destroy();
});

test('flow board transitions by guard and follows the next scene',async()=>{
 const f=fixture();await f.editor.ready;
 A.equal(f.nodes.flowScene.textContent,'current scene: intro');
 f.nodes.transition.onclick();
 A.ok(f.nodes.flowResult.textContent.startsWith('transitioned · intro → battle'));
 A.equal(f.nodes.flowScene.textContent,'current scene: battle');
 f.sceneCard('intro').onclick();
 f.nodes.flowState.value='{"mode":"skip"}';
 f.nodes.transition.onclick();
 A.ok(f.nodes.flowResult.textContent.startsWith('transitioned · intro → victory'));
 f.nodes.flowState.value='{broken';
 f.nodes.transition.onclick();
 A.equal(f.nodes.status.dataset.error,'true');
 f.nodes.flowState.value='{}';
 f.nodes.transition.onclick();
 A.ok(f.nodes.flowResult.textContent.startsWith('no-transition'));
 f.editor.destroy();
});

test('QA overlays toggle editor state and never reach export data',async()=>{
 const f=fixture();await f.editor.ready;
 const box=f.overlayBox('clipSeamWarnings');
 box.checked=true;box.onchange();
 A.deepEqual([...f.editor.activeOverlays()],['clipSeamWarnings']);
 A.ok(f.nodes.diagnostics.textContent.includes('seams:'));
 A.deepEqual([...C.overlaysForMode(f.editor.overlays,'export')],[]);
 f.editor.setOverlay('layerBounds',true);
 A.deepEqual([...f.editor.activeOverlays()],['layerBounds','clipSeamWarnings']);
 f.editor.setOverlay('clipSeamWarnings',false);
 A.deepEqual([...f.editor.activeOverlays()],['layerBounds']);
 f.editor.destroy();
});

test('JSON, PNG and developer exports use the live document',async()=>{
 const f=fixture();await f.editor.ready;
 f.nodes.exportJson.onclick();
 A.equal(f.downloads[0][0],'scene-lab.json');
 const payload=JSON.parse(Buffer.from(f.downloads[0][1]).toString('utf8'));
 A.equal(payload.digest,H.digest(f.editor.document));
 A.equal(payload.summary.layers,5);
 A.deepEqual(payload.document,H.documentParts(f.editor.document));
 A.equal(await f.nodes.exportPng.onclick(),true);
 A.equal(f.downloads[1][0],'scene-lab-png.zip');A.deepEqual(f.downloads[1][1],[4,5,6]);
 A.equal(await f.nodes.exportDeveloper.onclick(),true);
 A.equal(f.downloads[2][0],'scene-lab-developer.zip');A.deepEqual(f.downloads[2][1],[7,8,9]);
 A.equal(f.exportArgs[0].document.timeline.tracks.length,4);
 A.equal(f.exportArgs[0].sources['scene-core.js'],'// scene-core.js');
 f.nodes.exportWidth.value='0';
 A.equal(await f.nodes.exportPng.onclick(),false);
 A.equal(f.nodes.status.dataset.error,'true');
 f.editor.destroy();
});
