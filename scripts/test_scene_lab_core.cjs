'use strict';
// #73 Scene Lab acceptance: documents, digest, transport, dispatch and clip mapping.
const {test}=require('node:test'),A=require('node:assert/strict');
const P=require('../assets/template/src/scene-preview.js');
const E=require('../assets/template/src/scene-events.js');
const H=require('../assets/scene-lab/src/scene-lab-core.js');

test('default document is a valid, frozen four-part scene document',()=>{
 const d=H.createDocument();
 A.equal(H.VERSION,1);A.equal(H.LAB_ID,'fx.scene.scene-lab');
 A.deepEqual(H.summary(d),{layers:0,tracks:0,clips:0,events:0,scenes:0,edges:0,durationSeconds:10,fps:60});
 A.ok(Object.isFrozen(d)&&Object.isFrozen(d.context)&&Object.isFrozen(d.timeline)&&Object.isFrozen(d.registry)&&Object.isFrozen(d.flow));
 A.equal(H.digest(d),H.digest(H.normalizeDocument(H.documentParts(d))));
 A.equal(H.serializeDocument(d),H.serializeDocument(H.deserializeDocument(H.serializeDocument(d))));
 A.throws(()=>H.createDocument({width:0}));
 A.throws(()=>H.createDocument({extra:1}));
 A.throws(()=>H.deserializeDocument('{"schemaVersion":2}'));
 A.throws(()=>H.deserializeDocument('not json'));
 A.throws(()=>H.normalizeDocument({...H.documentParts(d),timeline:{}}));
});

test('demo document covers every scene document with cross-referenced data',()=>{
 const d=H.demoDocument();
 A.deepEqual(H.summary(d),{layers:5,tracks:4,clips:8,events:4,scenes:3,edges:3,durationSeconds:10,fps:60});
 A.equal(H.digest(d),H.digest(H.demoDocument()));
 const layerRefs=new Set(d.context.layers.map(layer=>layer.fxPresetRef||layer.spineRef||layer.assetRef));
 for(const track of d.timeline.tracks)for(const clip of track.clips){
  const ref=clip.fxRef||clip.spineRef||clip.assetRef;
  if(ref)A.ok(layerRefs.has(ref),'timeline source '+ref+' has a layer');
 }
 const eventNames=new Set(d.registry.events.map(event=>event.name));
 for(const track of d.timeline.tracks)for(const clip of track.clips)if(clip.kind==='event')A.ok(eventNames.has(clip.name),'handler for '+clip.name);
 A.equal(d.flow.scenes.length,3);A.equal(d.flow.edges.length,3);
 A.ok(Object.isFrozen(d.flow.scenes)&&Object.isFrozen(d.registry.events)&&Object.isFrozen(d.timeline.tracks));
});

test('session transport seeks, steps, resets and samples the composed frame',()=>{
 const d=H.demoDocument(),s=H.createSession({document:d});
 A.equal(s.seconds,0);A.equal(s.frame(),0);
 const frame=s.sample();
 A.deepEqual(frame,P.composeFrame({context:d.context,timeline:d.timeline,tSeconds:0,anchors:[]}));
 s.seek(2.5);A.equal(s.seconds,2.5);A.equal(s.frame(),150);
 s.step(-30);A.equal(s.seconds,2);s.step(60);A.equal(s.seconds,3);
 A.deepEqual(s.raster({width:32,height:24}).data,P.rasterFrame(s.sample(),{width:32,height:24}).data);
 s.seek(999);A.equal(s.seconds,10);
 s.reset();A.equal(s.seconds,0);
 A.throws(()=>s.seek(-1));A.throws(()=>s.seek(NaN));A.throws(()=>s.step(1.5));A.throws(()=>s.raster({width:0,height:10}));
 s.destroy();A.throws(()=>s.sample());
});

test('loop session wraps the playhead while the dispatcher keeps epoch time',()=>{
 const d=H.demoDocument(),s=H.createSession({document:d,loop:true});
 A.equal(s.loop,true);
 s.advance(10);A.equal(s.seconds,0);A.equal(s.cursor,10);
 s.advance(2.5);A.equal(s.seconds,2.5);A.equal(s.cursor,12.5);
 s.seek(3);A.equal(s.seconds,3);A.equal(s.cursor,3);
 A.equal(H.wrap(-1,10),9);A.equal(H.wrap(10,10),0);
});

test('dispatch fires crossing events once per epoch and annotations stay explicit',()=>{
 const d=H.demoDocument(),s=H.createSession({document:d});
 const first=s.dispatch();
 A.deepEqual(first.receipts.map(r=>[r.eventName,r.status,r.triggerTime]),[['start','executed',0]]);
 s.seek(2);
 const second=s.dispatch();
 A.deepEqual(second.receipts.map(r=>[r.eventName,r.status]),[['hit','executed']]);
 s.seek(2);
 const repeat=s.dispatch();
 A.deepEqual(repeat.receipts.map(r=>[r.eventName,r.status,r.reason]),[['hit','suppressed','already-fired']],'one-shot memory suppresses a repeat dispatch');
 s.reset();
 A.equal(s.dispatch().receipts[0].eventName,'start');
 const annotated=Object.freeze({...d,registry:E.removeEvent(d.registry,'hit')});
 const a=H.createSession({document:annotated});
 a.seek(2);
 const result=a.dispatch();
 A.deepEqual(result.annotations.map(r=>[r.eventName,r.status,r.reason]),[['hit','annotation-only','unregistered-event']]);
 A.equal(result.receipts.length,0);
});

test('clip mapping and location follow the scene timeline rules',()=>{
 const d=H.demoDocument();
 const fire=H.locateClip(d,'fire');
 A.equal(fire.track.id,'fx');A.equal(fire.clip.id,'fire');
 A.equal(H.mapClip(d,'fire',0).tSource,0);
 A.equal(H.mapClip(d,'fire',2).tSource,2);
 const held=H.mapClip(d,'fire',9);
 A.equal(held.active,false);A.equal(held.tSource,4);A.equal(held.endBehavior,'hold');
 A.throws(()=>H.locateClip(d,'missing'));
});

test('standalone browser global matches CommonJS without DOM dependencies',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ctx=vm.createContext({});
 for(const n of ['scene-core.js','scene-timeline.js','clip-core.js','scene-preview.js','scene-events.js','scene-flow.js'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/template/src',n),'utf8'),ctx);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../assets/scene-lab/src/scene-lab-core.js'),'utf8'),ctx);
 const actual=JSON.parse(vm.runInContext('JSON.stringify({digest:FxSceneLab.digest(FxSceneLab.demoDocument()),summary:FxSceneLab.summary(FxSceneLab.demoDocument()),frame:FxSceneLab.createSession({document:FxSceneLab.demoDocument()}).sample()})',ctx));
 const expected={digest:H.digest(H.demoDocument()),summary:H.summary(H.demoDocument()),frame:H.createSession({document:H.demoDocument()}).sample()};
 A.deepEqual(actual,JSON.parse(JSON.stringify(expected)));
});
