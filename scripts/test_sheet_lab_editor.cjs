'use strict';
// #72 Sheet Lab acceptance: DOM editor mount, sheet load, grid detection, clips,
// recolor rules, turntable, undo/redo and export wiring.
const {test}=require('node:test'),A=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const H=require('../assets/sheet-lab/src/sheet-lab-core.js');
const Ed=require('../assets/sheet-lab/src/sheet-lab-editor.js');
const ids=[...fs.readFileSync(path.join(__dirname,'../assets/sheet-lab/src/ui.html'),'utf8').matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
const fixtureBytes=new Uint8Array(fs.readFileSync(path.join(__dirname,'fixtures','sheet-intake','png_rgba_2x2.png')));
const fixtureBase64=Buffer.from(fixtureBytes).toString('base64');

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
 Object.assign(nodes.preview,{width:64,height:64});
 Object.assign(nodes.sheetPreview,{width:64,height:64});
 Object.assign(nodes.exportWidth,{value:'128'});Object.assign(nodes.exportHeight,{value:'128'});
 Object.assign(nodes.clipId,{value:'flame'});
 Object.assign(nodes.clipFrames,{value:'0-3'});
 Object.assign(nodes.clipFps,{value:'12'});
 Object.assign(nodes.clipLoop,{checked:true});
 Object.assign(nodes.clipDirection,{value:'forward'});
 Object.assign(nodes.recolorTarget,{value:'#00ff00'});
 Object.assign(nodes.yaw,{value:'0'});Object.assign(nodes.pitch,{value:'0'});
 nodes.fixtureData.textContent=JSON.stringify({'png_rgba_2x2.png':fixtureBase64});
 nodes.developerData.textContent=JSON.stringify({sources:{'sheet-core.js':'// sheet-core.js'},licenses:'notices'});
 const walk=(node,out=[])=>{out.push(node);for(const child of node.children??[])if(child&&Array.isArray(child.children))walk(child,out);return out;};
 const all=()=>Object.values(nodes).flatMap(node=>walk(node));
 const getElementById=id=>{if(nodes[id])return nodes[id];const found=all().find(node=>node.id===id);if(!found)throw Error('Missing '+id);return found;};
 const document={body:new Element(),getElementById,createElement:()=>new Element(),addEventListener(){},removeEventListener(){}};
 const downloads=[],exportArgs=[];
 const env={document,Blob:class{constructor(parts){this.parts=parts;}},URL:{createObjectURL:()=>'blob:x',revokeObjectURL(){}},
  addEventListener(){},setTimeout:f=>{f();return 0;},
  FxShieldExport:{encodePng:async()=>Uint8Array.of(1,2,3),makeZip:()=>Uint8Array.of(4,5,6)},
  sheetLabDeflate:async b=>b,
  FxSheetLabDeveloper:{developer:async a=>{exportArgs.push(a);return {zip:Uint8Array.of(7,8,9)};}}};
 const editor=Ed.mount(env,{download:(bytes,name)=>downloads.push([name,[...bytes]])});
 const byId=id=>all().find(node=>node.id===id);
 const rule=index=>all().find(node=>node.dataset&&node.dataset.ruleIndex===String(index));
 const clip=id=>all().find(node=>node.dataset&&node.dataset.clipId===id);
 const swatch=index=>nodes.palette.children[index];
 return {nodes,editor,env,downloads,exportArgs,byId,rule,clip,swatch};
}

test('mount renders the demo sheet, palette and empty panels',async()=>{
 const f=fixture();A.equal(await f.editor.ready,true);
 A.equal(f.nodes.status.textContent,'Ready');
 A.ok(f.nodes.sheetMeta.textContent.includes('demo-sheet'));
 A.ok(f.nodes.digestLabel.textContent.includes('doc '));
 A.ok(f.nodes.gridInfo.textContent.startsWith('No grid detected'));
 A.ok(f.nodes.palette.children.length>0,'palette swatches for the demo sheet');
 A.equal(f.nodes.clipList.children.length,1,'empty-state hint');
 A.equal(f.nodes.historyInfo.textContent,'undo 0 · redo 0');
 A.ok(f.nodes.sheetPreview.getContext().last,'sheet canvas painted');
 A.ok(f.nodes.preview.getContext().last,'frame canvas painted');
 f.editor.destroy();A.equal(f.editor.destroy(),undefined);
});

test('load a fixture sheet, detect the grid and expose band cells',async()=>{
 const f=fixture();await f.editor.ready;
 await f.editor.loadSheet(fixtureBytes,'png_rgba_2x2.png');
 A.ok(f.nodes.sheetMeta.textContent.includes('png_rgba_2x2.png'));
 A.equal(f.nodes.sheetPreview.width,64);
 A.equal(f.nodes.preview.width,64);
 f.nodes.detectGrid.onclick();
 A.ok(f.nodes.gridInfo.textContent.includes('2 × 2'));
 A.ok(f.nodes.gridInfo.textContent.includes('confidence'));
 A.equal(f.editor.document.cells.length,4);
 A.deepEqual({...f.editor.document.cells[0]},{x:1,y:1,width:30,height:30});
 A.equal(f.nodes.status.dataset.error,'false');
 f.editor.destroy();
});

test('apply grid metadata and create a clip through the DOM',async()=>{
 const f=fixture();await f.editor.ready;
 await f.editor.loadSheet(fixtureBytes,'png_rgba_2x2.png');
 f.nodes.detectGrid.onclick();
 f.nodes.fps.value='12';f.nodes.loop.checked=true;f.nodes.applyGrid.onclick();
 A.equal(f.editor.document.metadata.fps,12);A.equal(f.editor.document.metadata.loop,true);
 f.nodes.addClip.onclick();
 A.ok(f.clip('flame'),'clip row rendered');
 A.equal(f.editor.document.clips.length,1);
 A.equal(f.editor.document.clips[0].frameCount,4);
 A.ok(f.nodes.status.textContent.includes('add-clip'));
 f.nodes.addClip.onclick();
 A.equal(f.nodes.status.dataset.error,'true','duplicate clip reported');
 f.nodes.undo.onclick();
 A.equal(f.editor.document.clips.length,0);
 f.nodes.redo.onclick();
 A.equal(f.editor.document.clips.length,1);
 f.editor.destroy();
});

test('palette selection, recolor rule add/remove and clear stay undoable',async()=>{
 const f=fixture();await f.editor.ready;
 await f.editor.loadSheet(fixtureBytes,'png_rgba_2x2.png');
 f.nodes.detectGrid.onclick();
 const first=f.swatch(0);A.ok(first,'palette swatch');
 first.onclick();
 A.ok(f.swatch(0).className.includes('selected'));
 f.nodes.addRule.onclick();
 A.ok(f.rule(0),'rule row rendered');
 A.equal(f.editor.document.recolor.rules.length,1);
 A.ok(f.nodes.recolorStats.textContent.includes('matched'));
 f.nodes.undo.onclick();
 A.equal(f.editor.document.recolor,null);
 f.nodes.redo.onclick();
 A.equal(f.editor.document.recolor.rules.length,1);
 f.rule(0).children[1].onclick();
 A.equal(f.editor.document.recolor,null);
 f.nodes.addRule.onclick();
 f.nodes.clearRules.onclick();
 A.equal(f.editor.document.recolor,null);
 f.editor.destroy();
});

test('turntable sliders update the document and merge into one undo step',async()=>{
 const f=fixture();await f.editor.ready;
 await f.editor.loadSheet(fixtureBytes,'png_rgba_2x2.png');
 f.nodes.detectGrid.onclick();
 f.nodes.yaw.value='20';f.nodes.yaw.oninput();
 const baseline=f.editor.session.history().undo.length;
 f.nodes.yaw.value='30';f.nodes.yaw.oninput();
 A.equal(f.editor.document.turntable.yaw,30);
 A.equal(f.nodes.yawValue.textContent,'30°');
 f.nodes.turntableOn.checked=true;f.nodes.turntableOn.onchange();
 A.ok(f.nodes.turntableInfo.textContent.includes('yaw 30'));
 A.equal(f.editor.session.history().undo.length,baseline,'slider drag is one undo entry');
 f.nodes.undo.onclick();
 A.equal(f.editor.document.turntable.yaw,0);
 f.nodes.pitch.value='-10';f.nodes.pitch.oninput();
 A.equal(f.editor.document.turntable.pitch,-10);
 f.editor.destroy();
});

test('JSON, PNG and developer exports use the live document and sheet',async()=>{
 const f=fixture();await f.editor.ready;
 await f.editor.loadSheet(fixtureBytes,'png_rgba_2x2.png');
 f.nodes.detectGrid.onclick();
 f.nodes.exportJson.onclick();
 A.equal(f.downloads[0][0],'sheet-lab.json');
 const payload=JSON.parse(Buffer.from(f.downloads[0][1]).toString('utf8'));
 A.equal(payload.digest,H.digest(f.editor.document));
 A.deepEqual(payload.document,H.documentParts(f.editor.document));
 A.equal(await f.nodes.exportPng.onclick(),true);
 A.equal(f.downloads[1][0],'sheet-lab-frames.png');A.deepEqual(f.downloads[1][1],[1,2,3]);
 A.equal(await f.nodes.exportFramePng.onclick(),true);
 A.equal(f.downloads[2][0],'sheet-lab-frame.png');
 A.equal(await f.nodes.exportDeveloper.onclick(),true);
 A.equal(f.downloads[3][0],'sheet-lab-developer.zip');A.deepEqual(f.downloads[3][1],[7,8,9]);
 A.equal(f.exportArgs[0].document.metadata.columns,2);
 A.deepEqual([...f.exportArgs[0].sheet.bytes],[...fixtureBytes]);
 f.nodes.exportWidth.value='0';
 A.equal(await f.nodes.exportDeveloper.onclick(),false);
 A.equal(f.nodes.status.dataset.error,'true');
 f.editor.destroy();
});

test('exportDeveloper reports a missing handoff instead of throwing',async()=>{
 const f=fixture();await f.editor.ready;
 f.env.FxSheetLabDeveloper=undefined;
 A.equal(await f.editor.exportDeveloper(),false);
 A.ok(f.nodes.status.textContent.includes('unavailable'));
 f.editor.destroy();
});
