'use strict';
// #72 Sheet Lab acceptance: document/session model over sheet intake, clips, recolor and turntable.
const {test}=require('node:test'),A=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const S=require('../assets/template/src/sheet-core.js');
const H=require('../assets/sheet-lab/src/sheet-lab-core.js');

const FIX=path.join(__dirname,'fixtures','sheet-intake');
const read=name=>new Uint8Array(fs.readFileSync(path.join(FIX,name)));

test('ingestSheet parses and decodes the real fixture PNG with a raw-byte digest',async()=>{
 const bytes=read('png_rgba_2x2.png');
 const sheet=await H.ingestSheet({bytes,name:'png_rgba_2x2.png'});
 A.equal(sheet.file.format,'png');A.equal(sheet.file.width,64);A.equal(sheet.file.height,64);
 A.equal(sheet.pixels.length,64*64*4);
 A.equal(sheet.digest,createHash('sha256').update(bytes).digest('hex'));
 A.notEqual(sheet.bytes,bytes,'encoded bytes are copied, not aliased');
 A.deepEqual([...sheet.bytes],[...bytes]);
 const webp=await H.ingestSheet({bytes:read('webp_rgba_lossless.webp'),name:'webp_rgba_lossless.webp'});
 A.equal(webp.file.format,'webp');A.equal(webp.pixels,null,'WebP pixel decode is not implemented');
 await A.rejects(()=>H.ingestSheet({bytes:new Uint8Array([1,2,3]),name:'bad'}),/FX-SHEET-INTAKE/);
});

test('demo sheet detects a clean 4x2 grid with band cells and explicit metadata',()=>{
 const {sheet,document}=H.demo();
 A.equal(sheet.file.width,84);A.equal(sheet.file.height,44);
 A.deepEqual({...H.summary(document)},{columns:4,rows:2,frames:8,clips:0,rules:0,fps:12,loop:true,kind:'animation',yaw:0,pitch:0});
 const detected=H.detectGrid(document,sheet.pixels);
 A.equal(detected.grid.columns,4);A.equal(detected.grid.rows,2);
 A.ok(detected.grid.confidence>=0.8&&detected.grid.confidence<1);
 A.equal(detected.metadata.frameCount,8);
 A.equal(detected.cells.length,8);
 A.deepEqual({...detected.cells[0]},{x:4,y:4,width:16,height:16});
 A.deepEqual({...detected.cells[7]},{x:64,y:24,width:16,height:16});
 A.equal(detected.alphaMode.mode,'opaque');
});

test('createDocument defaults are explicit and setMetadata re-derives frame size',()=>{
 const {sheet}=H.demo();
 const bare=H.createDocument({sheet});
 A.equal(bare.metadata.columns,1);A.equal(bare.metadata.frameCount,1);
 A.equal(bare.metadata.kind,'still');
 A.ok(bare.metadata.warnings.some(w=>w.code==='GRID_DEFAULTED'));
 const explicit=H.createDocument({sheet,columns:4,rows:2,frameWidth:16,frameHeight:16,fps:12,loop:true});
 A.deepEqual(explicit.metadata.sources,{columns:'manual',rows:'manual',frameWidth:'manual',frameHeight:'manual',frameCount:'derived',fps:'manual',loop:'manual'});
 const widened=H.setMetadata(explicit,{columns:2});
 A.equal(widened.metadata.columns,2);A.equal(widened.metadata.frameWidth,42,'frame width re-derived from width/columns');
 A.equal(widened.metadata.frameCount,4);
 A.equal(widened.cells.length,4);
 A.throws(()=>H.setMetadata(explicit,{columns:0}),/columns/);
 A.throws(()=>H.setMetadata(explicit,{mystery:1}),/unexpected field/);
});

test('clips add, update, sample and remove against the source frame count',()=>{
 let document=H.createDocument({sheet:H.demo().sheet,columns:4,rows:2,frameWidth:16,frameHeight:16,fps:12,loop:true});
 document=H.addClip(document,{id:'flame',frames:[0,{start:2,end:3}],fps:12,loop:true,direction:'pingpong',tags:['fire']});
 A.equal(document.clips.length,1);A.equal(document.clips[0].frameCount,3);
 A.deepEqual([...document.clips[0].frames],[0,2,3]);
 A.equal(H.sampleClip(document,'flame',0).frame,0);
 A.equal(H.sampleClip(document,'flame',0.25).frame,2);
 A.equal(H.sampleClip(document,'flame',2/12).frame,3);
 const player=H.clipPlayer(document,'flame',{playing:true});
 player.advance(1/12);
 A.equal(player.sample().frame,2);
 A.throws(()=>H.addClip(document,{id:'flame',frames:[0],fps:12,loop:true}),/duplicate clip/);
 A.throws(()=>H.addClip(document,{id:'bad',frames:[9],fps:12,loop:true}),/frame index|out of range/);
 document=H.updateClip(document,'flame',{fps:24});
 A.equal(document.clips[0].fps,24);
 document=H.removeClip(document,'flame');
 A.equal(document.clips.length,0);
 A.throws(()=>H.removeClip(document,'flame'),/unknown clip/);
});

test('palette analysis, recolor rules and variant frames stay non-destructive',()=>{
 const {sheet,document}=H.demo();
 const detected=H.detectGrid(document,sheet.pixels);
 const palette=H.paletteEntries(detected,sheet.pixels);
 A.ok(palette.entries.length>0);
 const first=Array.from(palette.entries[0].rgb),target=[0,255,0];
 const recolored=H.setRecolor(detected,{variantId:'variant-1',rules:[{from:first,to:target}]});
 A.equal(recolored.recolor.rules.length,1);
 const variant=H.variantFrames(recolored,sheet.pixels);
 A.ok(variant.stats.changedPixels>0);
 const plain=H.variantFrames(detected,sheet.pixels);
 A.notDeepEqual(variant.frames.flatMap(frame=>[...frame.pixels]),plain.frames.flatMap(frame=>[...frame.pixels]));
 A.deepEqual([...plain.frames[0].pixels],[...H.normalizeFrames(detected,sheet.pixels).result.frames[0].pixels]);
 const cleared=H.clearRecolor(recolored);
 A.equal(cleared.recolor,null);
 A.throws(()=>H.setRecolor(detected,{variantId:'v',rules:[{from:first,to:first}]}),/maps a color to itself/);
});

test('turntable is byte-identical at zero rotation and foreshortens when rotated',()=>{
 const {sheet,document}=H.demo();
 const detected=H.detectGrid(document,sheet.pixels);
 const flat=H.turntableFrame(detected,sheet.pixels,0);
 const frame=H.variantFrames(detected,sheet.pixels).frames[0];
 A.equal(flat.view.width,frame.width+16,'padding 8 on each side');
 A.equal(flat.view.height,frame.height+16);
 for(let y=0;y<frame.height;y++)
  A.deepEqual([...flat.view.pixels.subarray(((y+8)*flat.view.width+8)*4,((y+8)*flat.view.width+8+frame.width)*4)],[...frame.pixels.subarray(y*frame.width*4,(y+1)*frame.width*4)]);
 const yawed=H.turntableFrame(H.setTurntable(detected,{yaw:30}),sheet.pixels,0);
 A.equal(yawed.plan.yaw,30);
 A.notEqual(yawed.view.width,flat.view.width);
 A.ok(yawed.view.coverage>0&&yawed.view.coverage<1);
 A.throws(()=>H.setTurntable(detected,{yaw:80}),/yaw/);
});

test('manifest carries provenance, validated cells and the raw-bytes digest',async()=>{
 const sheet=await H.ingestSheet({bytes:read('png_rgba_2x2.png'),name:'png_rgba_2x2.png'});
 const document=H.detectGrid(H.createDocument({sheet}),sheet.pixels);
 const manifest=H.manifest(document,sheet);
 A.equal(manifest.schemaVersion,1);
 A.equal(manifest.sourceFileDigest,createHash('sha256').update(sheet.bytes).digest('hex'));
 A.equal(manifest.frameCount,4);A.equal(manifest.gridColumns,2);
 A.equal(manifest.normalizedFrameWidth,32);A.equal(manifest.normalizedFrameHeight,32);
 A.equal(manifest.fps,30);A.equal(manifest.loop,false);
 A.deepEqual({...manifest.sourceCells[0]},{x:1,y:1,width:30,height:30});
 const identified=H.setIdentity(document,{assetId:'flame',clipId:'loop',rights:'licensed'});
 A.equal(H.manifest(identified,sheet).assetId,'flame');
 A.throws(()=>H.setIdentity(document,{assetId:'../bad'}),/ID/);
 A.throws(()=>H.setIdentity(document,{rights:'maybe'}),/rights/);
});

test('documents round-trip through canonical JSON and reject malformed input',()=>{
 const {sheet,document}=H.demo();
 const detected=H.detectGrid(document,sheet.pixels);
 const withClip=H.addClip(detected,{id:'loop',frames:[0,1,2],fps:12,loop:true});
 const withRule=H.setRecolor(withClip,{variantId:'v1',rules:[{from:[255,0,0],to:[0,0,255]}]});
 const turntabled=H.setTurntable(withRule,{yaw:12,pitch:-8});
 const text=H.serializeDocument(turntabled);
 const again=H.deserializeDocument(text);
 A.equal(H.digest(again),H.digest(turntabled));
 A.deepEqual(H.documentParts(again),H.documentParts(turntabled));
 A.throws(()=>H.deserializeDocument('not json'),/invalid JSON/);
 A.throws(()=>H.deserializeDocument(JSON.stringify({...H.documentParts(turntabled),schemaVersion:2})),/schema version/);
 const extra=H.documentParts(turntabled);extra.mystery=1;
 A.throws(()=>H.deserializeDocument(JSON.stringify(extra)),/unexpected field/);
 const badDigest=H.documentParts(turntabled);badDigest.source.digest='x';
 A.throws(()=>H.deserializeDocument(JSON.stringify(badDigest)),/source digest/);
});

test('session history is explicit, ordered and can merge a slider drag',()=>{
 const session=H.createSession(H.demo());
 A.equal(session.canUndo,false);A.equal(session.canRedo,false);
 session.apply('turntable',H.setTurntable(session.document,{yaw:10}),{merge:true});
 session.apply('turntable',H.setTurntable(session.document,{yaw:20}),{merge:true});
 A.equal(session.history().undo.length,1,'consecutive merged edits are one undo entry');
 A.equal(session.document.turntable.yaw,20);
 session.undo();
 A.equal(session.document.turntable.yaw,0);
 A.equal(session.canRedo,true);
 session.redo();
 A.equal(session.document.turntable.yaw,20);
 session.apply('yaw',H.setTurntable(session.document,{yaw:30}));
 A.equal(session.history().redo.length,0,'a new edit clears redo');
 A.equal(session.history().undo.length,2);
 A.equal(session.undo().turntable.yaw,20);
 A.equal(session.history().undo.length,1);
});

test('standalone browser global matches CommonJS without DOM dependencies',()=>{
 const vm=require('node:vm'),context=vm.createContext({});
 for(const name of ['sheet-core.js','sheet-normalize.js','clip-core.js','sheet-recolor.js','sheet-turntable.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/template/src',name),'utf8'),context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/sheet-lab/src/sheet-lab-core.js'),'utf8'),context);
 const actual=JSON.parse(vm.runInContext('JSON.stringify({digest:FxSheetLab.digest(FxSheetLab.demo().document),summary:FxSheetLab.summary(FxSheetLab.demo().document),cells:FxSheetLab.demo().document.cells})',context));
 const demo=H.demo();
 A.deepEqual(actual,JSON.parse(JSON.stringify({digest:H.digest(demo.document),summary:H.summary(demo.document),cells:demo.document.cells})));
});


// ---- BUG-004: demoFor(sheet) = the demo parameters bound to any sheet; demo() stays synchronous and unchanged ----
test('demoFor(syntheticSheet) equals demo() and keeps the synchronous contract',()=>{
 const demo=H.demo(),again=H.demoFor(H.syntheticSheet());
 A.equal(H.digest(again.document),H.digest(demo.document));
 A.equal(demo.sheet.bytes,null);A.equal(typeof demo.sheet.then,'undefined');
 A.deepEqual(H.documentParts(again.document),H.documentParts(demo.document));
});
test('demoFor binds the demo parameters to an encoded sheet and changes only the source identity',async()=>{
  const encoded=await H.ingestSheet({bytes:new Uint8Array(require('node:fs').readFileSync(require('node:path').join(__dirname,'fixtures','sheet-intake','png_rgba_2x2.png'))),name:'x'});
 const bound=H.demoFor(encoded);
 A.equal(bound.document.source.digest,encoded.digest);
 A.equal(bound.document.metadata.fps,12);A.equal(bound.document.metadata.loop,true);
 A.throws(()=>H.demoFor(null));
});
