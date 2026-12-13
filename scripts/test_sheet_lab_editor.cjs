'use strict';
// #72 Sheet Lab acceptance: DOM editor mount, sheet load, grid detection, clips,
// recolor rules, turntable, undo/redo and export wiring.
const {test}=require('node:test'),A=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const H=require('../assets/sheet-lab/src/sheet-lab-core.js');
const Shield=require('../assets/magic-shield/src/shield-export.js');
const Z=require('node:zlib'),crypto=require('node:crypto');
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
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
function fixture(overrides={}){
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
  FxShieldExport:Shield,
  sheetLabDeflate:async b=>Z.deflateSync(b),
  FxSheetLabDeveloper:{developer:async a=>{exportArgs.push(a);return {zip:Uint8Array.of(7,8,9)};}},...overrides};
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
 A.equal(f.downloads[1][0],'sheet-lab-frames.png');
 const contact=await H.ingestSheet({bytes:new Uint8Array(f.downloads[1][1]),name:'contact.png'});
 A.equal(contact.file.format,'png','the exported contact sheet is a real decodable PNG');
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


// ---- BUG-004: the demo sheet is materialised as a real encoded PNG at the editor boundary ----
const deferredCodec=()=>{
 const waiting=[];
 const codec={...Shield,encodePng:(image,deflate)=>new Promise((resolve,reject)=>waiting.push({release:()=>{const done=Shield.encodePng(image,deflate);done.then(resolve,reject);return done.catch(()=>{});},fail:error=>reject(error)}))};
 return {codec,waiting,releaseAll:async()=>{while(waiting.length)waiting.shift().release();await new Promise(resolve=>setImmediate(resolve));}};
};
const pixelsOf=(document,sheet)=>H.variantFrames(document,sheet.pixels).frames.map(frame=>sha256(frame.pixels));

test('first open materialises the demo: real PNG bytes, digest, manifest and all eight frames agree',async()=>{
 const f=fixture();A.equal(await f.editor.ready,true);
 const {sheet,document}=f.editor.session;
 A.ok(sheet.bytes instanceof Uint8Array&&sheet.bytes.length>0,'encoded demo bytes exist');
 A.equal(sheet.digest,sha256(sheet.bytes),'sheet digest is the SHA-256 of the encoded PNG');
 A.equal(document.source.digest,sha256(sheet.bytes),'document.source.digest is the SHA-256 of the encoded PNG');
 A.equal(document.source.fileSize,sheet.bytes.length);
 A.equal(sheet.file.format,'png');
 const synthetic=H.demo();
 A.deepEqual([...sheet.pixels],[...synthetic.sheet.pixels],'decoded pixels equal the synthetic demo pixels');
 A.equal(document.metadata.frameCount,8);
 A.deepEqual(pixelsOf(document,sheet),pixelsOf(synthetic.document,synthetic.sheet),'all eight frames are pixel-identical to the synchronous demo');
 A.deepEqual(H.documentParts(document).metadata,H.documentParts(synthetic.document).metadata);
 A.equal(H.manifest(document,sheet).sourceFileDigest,sha256(sheet.bytes),'manifest digest is the encoded-file digest');
 A.equal(H.manifest(synthetic.document,synthetic.sheet).sourceFileDigest,synthetic.sheet.digest,'the synchronous demo still declares its pixel digest');
 A.notEqual(synthetic.sheet.digest,sha256(sheet.bytes),'the two identities are deliberately different');
 f.editor.destroy();
});

test('manifest and recolor recipe carry the encoded-file digest of the materialised demo',async()=>{
 const f=fixture();await f.editor.ready;
 f.swatch(0).onclick();f.nodes.addRule.onclick();
 const {sheet,document}=f.editor.session;
 A.ok(document.recolor,'recolor recipe created');
 A.equal(document.recolor.source.sourceFileDigest,sha256(sheet.bytes));
 const manifest=H.manifest(document,sheet);
 A.equal(manifest.sourceFileDigest,sha256(sheet.bytes),'manifest names the encoded-file digest');
 A.equal(JSON.stringify(manifest).includes('DIGEST_DECLARED_NOT_REHASHED'),false,'digest is re-hashed from real bytes, not merely declared');
 f.editor.destroy();
});

test('Developer ZIP from the first screen receives the encoded demo bytes (real button path)',async()=>{
 const f=fixture();await f.editor.ready;
 A.equal(await f.nodes.exportDeveloper.onclick(),true);
 const args=f.exportArgs[0];
 A.ok(args.sheet.bytes&&args.sheet.bytes.length>0);
 A.equal(sha256(args.sheet.bytes),args.document.source.digest);
 f.editor.destroy();
});

test('Load Demo again returns to an identical materialised demo and drops edits',async()=>{
 const f=fixture();await f.editor.ready;
 const first=H.digest(f.editor.document),bytes=sha256(f.editor.session.sheet.bytes);
 f.nodes.clipId.value='walk';f.nodes.clipFrames.value='0-3';f.nodes.addClip.onclick();
 A.equal(f.editor.document.clips.length,1);
 A.equal(await f.editor.loadDemo(),true);
 A.equal(f.editor.document.clips.length,0);
 A.equal(H.digest(f.editor.document),first,'deterministic document digest');
 A.equal(sha256(f.editor.session.sheet.bytes),bytes,'deterministic PNG bytes');
 A.equal(f.nodes.status.textContent,'Loaded demo sheet');
 A.equal(await f.nodes.exportDeveloper.onclick(),true);
 A.ok(f.exportArgs[0].sheet.bytes);
 f.editor.destroy();
});

test('a user PNG loaded while the demo is materialising wins; the late demo result is discarded',async()=>{
 const d=deferredCodec(),f=fixture({FxShieldExport:d.codec});
 A.equal(d.waiting.length,1,'startup encode in flight');
 await f.editor.loadSheet(fixtureBytes,'png_rgba_2x2.png');
 const after=f.editor.session;
 A.equal(after.sheet.name,'png_rgba_2x2.png');
 await d.releaseAll();
 A.equal(await f.editor.ready,true,'startup demo superseded, editor usable');
 A.equal(f.editor.session,after,'late demo result did not replace the newer user sheet');
 A.equal(f.editor.document.source.name,'png_rgba_2x2.png');
 A.equal(f.nodes.status.textContent,'Loaded png_rgba_2x2.png');
 f.editor.destroy();
});

test('two quick Load Demo calls: only the newest result applies, once',async()=>{
 const d=deferredCodec(),f=fixture({FxShieldExport:d.codec});
 d.waiting.shift().release();await new Promise(r=>setImmediate(r));await f.editor.ready;
 const before=f.editor.session;
 const a=f.editor.loadDemo(),b=f.editor.loadDemo();
 A.equal(d.waiting.length,2);
 d.waiting[1].release();const second=await b;            // the newer call finishes first
 const applied=f.editor.session;
 A.notEqual(applied,before);
 d.waiting[0].release();const first=await a;               // the older call finishes late
 A.equal(second,true);A.equal(first,'superseded');
 A.equal(f.editor.session,applied,'late older result did not overwrite the newer state');
 f.editor.destroy();
});

test('edits and exports are refused (not lost) until the demo is ready',async()=>{
 const d=deferredCodec(),f=fixture({FxShieldExport:d.codec});
 const document=f.editor.document;
 f.nodes.clipId.value='walk';f.nodes.clipFrames.value='0-3';f.nodes.addClip.onclick();
 A.equal(f.editor.document,document,'no edit applied while loading');
 A.equal(f.nodes.status.dataset.error,'true');A.ok(f.nodes.status.textContent.includes('loading'));
 A.equal(f.editor.exportJson(),null);
 A.equal(await f.nodes.exportDeveloper.onclick(),false);
 A.equal(f.exportArgs.length,0,'developer export did not run with a bytes-less sheet');
 A.equal(f.downloads.length,0);
 await d.releaseAll();A.equal(await f.editor.ready,true);
 f.nodes.addClip.onclick();
 A.equal(f.editor.document.clips.length,1,'edit works once ready');
 f.editor.destroy();
});

test('an encoding failure leaves a usable synthetic demo and reports the error',async()=>{
 const f=fixture({FxShieldExport:{...Shield,encodePng:async()=>{throw Error('encoder exploded');}}});
 A.equal(await f.editor.ready,false);
 A.equal(f.nodes.status.dataset.error,'true');
 A.ok(f.nodes.status.textContent.includes('Demo sheet could not be prepared')&&f.nodes.status.textContent.includes('encoder exploded'));
 A.equal(f.editor.session.sheet.bytes,null,'still the synchronous demo');
 f.nodes.clipId.value='walk';f.nodes.clipFrames.value='0-3';f.nodes.addClip.onclick();
 A.equal(f.editor.document.clips.length,1,'editing is not blocked forever');
 f.editor.destroy();
});

test('a decoding failure is reported the same way',async()=>{
 const f=fixture({FxShieldExport:{...Shield,encodePng:async()=>Uint8Array.of(1,2,3)}});
 A.equal(await f.editor.ready,false);
 A.ok(f.nodes.status.textContent.includes('Demo sheet could not be prepared'));
 A.equal(f.editor.session.sheet.bytes,null);
 f.editor.destroy();
});

test('destroy() before the async result: nothing is applied, rendered or reported',async()=>{
 const d=deferredCodec(),f=fixture({FxShieldExport:d.codec});
 const session=f.editor.session,status=f.nodes.status.textContent;
 f.editor.destroy();
 await d.releaseAll();
 A.equal(await f.editor.ready,false);
 A.equal(f.editor.session,session);A.equal(f.nodes.status.textContent,status);
});

// ---- BUG-004 follow-up: tickets follow action order (taken before the first await) and stale outcomes are inert ----
const pngFile=(name,bytes=fixtureBytes)=>{
 let resolve,reject;
 const read=new Promise((res,rej)=>{resolve=res;reject=rej;});
 return {file:{name,arrayBuffer:()=>read},finish:()=>resolve(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)),fail:error=>reject(error)};
};
const pick=(f,picked)=>{f.nodes.sheetFile.files=[picked.file];return f.nodes.sheetFile.onchange();};
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('RED 1: an older user PNG whose read finishes after a later Load Demo does not overwrite it',async()=>{
 const f=fixture();A.equal(await f.editor.ready,true);
 const old=pngFile('older-selection.png');
 const picking=pick(f,old);                              // read of the older PNG is still pending
 A.equal(await f.editor.loadDemo('Loaded demo sheet'),true);
 const afterNew=f.editor.document.source.name,applied=f.editor.session;
 A.equal(afterNew,'demo-sheet');
 old.finish();await picking;await flush();
 A.equal(f.editor.document.source.name,'demo-sheet','late older read did not replace the newer demo');
 A.equal(f.editor.session,applied);
 A.equal(f.nodes.status.textContent,'Loaded demo sheet');A.equal(f.nodes.status.dataset.error,'false');
 f.editor.destroy();
});

test('RED 2: a stale encoding error neither marks ready=false, blocks export nor overwrites the new status',async()=>{
 const d=deferredCodec(),f=fixture({FxShieldExport:d.codec});
 const ok=pngFile('user.png');
 const picking=pick(f,ok);ok.finish();await picking;
 A.equal(f.editor.document.source.name,'user.png');
 A.equal(f.nodes.status.textContent,'Loaded user.png');
 A.ok(f.editor.exportJson(),'export of the new PNG is available while the old demo encode is still running');
 const status=f.nodes.status.textContent;
 d.waiting[0].fail(Error('old encoder exploded'));
 await flush();                                         // the stale rejection is fully processed (catch/finally) before anything is checked
 A.equal(await f.editor.ready,true,'a superseded startup demo does not report failure');
 A.equal(f.nodes.status.textContent,status,'stale error left the status alone');A.equal(f.nodes.status.dataset.error,'false');
 A.ok(f.editor.exportJson(),'export still available after the stale error');
 A.equal(f.editor.document.source.name,'user.png');
 f.editor.destroy();
});

test('reverse completion: of two file reads the newer one wins whichever finishes last',async()=>{
 for(const newerFirst of [true,false]){
  const f=fixture();await f.editor.ready;
  const a=pngFile('first.png'),b=pngFile('second.png');
  const pa=pick(f,a),pb=pick(f,b);
  if(newerFirst){b.finish();await pb;a.finish();await pa;}else{a.finish();await pa;b.finish();await pb;}
  await flush();
  A.equal(f.editor.document.source.name,'second.png',newerFirst?'newer finished first':'older finished first');
  A.equal(f.nodes.status.textContent,'Loaded second.png');
  f.editor.destroy();
 }
});

test('an older operation finishing does not unblock the newest one (editing follows the current load only)',async()=>{
 const d=deferredCodec(),f=fixture({FxShieldExport:d.codec});
 const read=pngFile('later.png');const picking=pick(f,read);       // newest ticket: file read
 d.waiting[0].release();await flush();                              // the older demo encode finishes
 f.nodes.clipId.value='walk';f.nodes.clipFrames.value='0-0';
 const before=f.editor.document;f.nodes.addClip.onclick();
 A.equal(f.editor.document,before,'still waiting for the newest load');
 A.ok(f.nodes.status.textContent.includes('loading'));
 A.equal(f.editor.exportJson(),null);
 read.finish();await picking;
 A.equal(f.editor.document.source.name,'later.png');
 A.ok(f.editor.exportJson(),'export available once the newest load is done');
 f.editor.destroy();
});

test('the current load failing is reported, unblocks the editor and keeps the previous sheet; an older success cannot replace it',async()=>{
 const d=deferredCodec(),f=fixture({FxShieldExport:d.codec});
 const bad=pngFile('broken.png');const picking=pick(f,bad);
 bad.fail(Error('read failed'));await picking;
 A.equal(f.nodes.status.dataset.error,'true');A.equal(f.nodes.status.textContent,'read failed');
 f.nodes.clipId.value='walk';f.nodes.clipFrames.value='0-3';f.nodes.addClip.onclick();
 A.ok(f.nodes.status.textContent!=='Sheet is still loading; try again in a moment','not blocked after the current load failed');
 const status=f.nodes.status.textContent,session=f.editor.session;
 d.waiting[0].release();await flush();
 A.equal(await f.editor.ready,false,'ready follows the newest operation, which failed');
 A.equal(f.editor.session,session,'the older demo did not slip in');
 A.equal(f.editor.session.sheet.bytes,null,'previous synchronous demo kept');
 A.equal(f.nodes.status.textContent,status);
 f.editor.destroy();
});

test('destroy() during a file read: a late result or error changes nothing',async()=>{
 for(const outcome of ['finish','fail']){
  const f=fixture();await f.editor.ready;
  const late=pngFile('late.png');const picking=pick(f,late);
  const session=f.editor.session,status=f.nodes.status.textContent;
  f.editor.destroy();
  if(outcome==='finish')late.finish();else late.fail(Error('after destroy'));
  await picking;await flush();
  A.equal(f.editor.session,session,outcome);A.equal(f.nodes.status.textContent,status,outcome);
 }
});

// ---- BUG-004 follow-up: `ready` follows the newest operation, not the initial demo materialisation ----
const track=promise=>{const state={settled:false,value:undefined};promise.then(value=>{state.settled=true;state.value=value;});return state;};

test('ready 1: a stale initial demo finishing does not settle ready while the newest PNG read is still running',async()=>{
 const d=deferredCodec(),f=fixture({FxShieldExport:d.codec});
 const ready=track(f.editor.ready);
 const read=pngFile('newest.png');const picking=pick(f,read);       // newest operation, still reading
 await d.waiting[0].release();for(let i=0;i<10;i++)await flush();   // the stale startup encode has completed and been consumed
 A.equal(ready.settled,false,'ready must wait for the newest operation');
 A.equal(f.editor.session.sheet.bytes,null,'no encoded sheet yet');
 A.equal(f.editor.exportJson(),null,'export still refused');
 read.finish();await picking;await flush();
 A.equal(ready.settled,true);A.equal(ready.value,true);
 A.ok(f.editor.session.sheet.bytes,'encoded bytes present when ready settled');
 A.equal(f.editor.document.source.name,'newest.png');
 A.ok(f.editor.exportJson(),'export works once ready settled');
 f.editor.destroy();
});

test('ready 2: the newest operation finishing settles ready even though the initial encode is still running',async()=>{
 const d=deferredCodec(),f=fixture({FxShieldExport:d.codec});
 const ready=track(f.editor.ready);
 const read=pngFile('newest.png');const picking=pick(f,read);read.finish();await picking;await flush();
 A.equal(ready.settled,true,'ready settled by the newest operation');A.equal(ready.value,true);
 A.ok(f.editor.session.sheet.bytes);A.ok(f.editor.exportJson());
 const session=f.editor.session;
 await d.waiting[0].release();for(let i=0;i<10;i++)await flush();
 A.equal(f.editor.session,session,'the late initial result changed nothing');A.equal(ready.value,true);
 f.editor.destroy();
});

test('ready: the newest operation failing settles it false; destroy() settles it false',async()=>{
 const f=fixture();await f.editor.ready;
 const bad=pngFile('bad.png');const late=pick(f,bad);bad.fail(Error('nope'));await late;
 const f2=fixture({FxShieldExport:deferredCodec().codec});const ready=track(f2.editor.ready);
 f2.editor.destroy();await flush();
 A.equal(ready.settled,true);A.equal(ready.value,false);
 f.editor.destroy();
});
