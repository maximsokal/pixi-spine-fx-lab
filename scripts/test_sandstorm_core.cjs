'use strict';
// Pure AIR-06 Blueprint mirror; no GPU, DOM or wall-clock dependency.
const assert=require('node:assert/strict');
const {test}=require('node:test');
const fs=require('node:fs');
const path=require('node:path');
const Scene=require('../assets/sandstorm/src/sandstorm-scene.js');
function blueprint(){
 const text=fs.readFileSync(path.join(__dirname,'../references/fx/air/sandstorm.md'),'utf8');
 const blocks=[...text.matchAll(/^```json\s*\n([\s\S]*?)\n```[ \t]*$/gm)];
 assert.equal(blocks.length,1);
 return JSON.parse(blocks[0][1]);
}
test('AIR-06 Blueprint parameter keys, defaults, ranges and export paths mirror the editor preset exactly',()=>{
 const doc=blueprint(),c=Scene.defaults();
 assert.equal(doc.effectId,'fx.air.sandstorm');
 assert.equal(doc.blueprintSchemaVersion,1);
 assert.equal(doc.presetSchemaVersion,1);
 assert.deepEqual(doc.requiredContracts,['parameters','curves','spacing','pathGeometry','emitters','colors','timeline']);
 assert.equal(doc.parameters.length,13);
 assert.deepEqual(Object.keys(Scene.PARAMETERS),doc.parameters.map(p=>p.key));
 assert.deepEqual(Object.keys(doc.exportMapping.parameterMap),doc.parameters.map(p=>p.key));
 assert.equal(doc.exportMapping.settingsRoot,'settings');
 for(const p of doc.parameters){
  assert.ok(Object.hasOwn(c,p.key),'missing '+p.key);
  assert.deepEqual(c[p.key],p.default,'default '+p.key);
  assert.deepEqual(Scene.PARAMETERS[p.key].default,p.default,'spec default '+p.key);
  assert.equal(p.exportPath,'settings.'+p.key);
  assert.equal(doc.exportMapping.parameterMap[p.key],p.exportPath);
  if(p.type==='enum'){
   assert.deepEqual(Scene.PARAMETERS[p.key].choices,p.choices,p.key);
   assert.ok(p.choices.includes(p.default),p.key);
   assert.doesNotThrow(()=>Scene.normalize({...c,[p.key]:p.default}));
   assert.throws(()=>Scene.normalize({...c,[p.key]:'invalid'}),/AIR-06/,p.key);
  }else if(p.type==='boolean'){
   assert.equal(typeof p.default,'boolean',p.key);
   assert.throws(()=>Scene.normalize({...c,[p.key]:1}),/AIR-06/,p.key);
  }else{
   assert.equal(Scene.PARAMETERS[p.key].min,p.min,p.key+' min');
   assert.equal(Scene.PARAMETERS[p.key].max,p.max,p.key+' max');
   assert.doesNotThrow(()=>Scene.normalize({...c,[p.key]:p.min}),p.key+' min');
   assert.doesNotThrow(()=>Scene.normalize({...c,[p.key]:p.max}),p.key+' max');
   const delta=p.type==='integer'?1:p.step;
   assert.throws(()=>Scene.normalize({...c,[p.key]:p.min-delta}),/AIR-06/,p.key+' below min');
   assert.throws(()=>Scene.normalize({...c,[p.key]:p.max+delta}),/AIR-06/,p.key+' above max');
  }
 }
 assert.deepEqual(doc.controlGroups,['Emission','Wind','Grains','Layers','Spacing','Timing','Random']);
 assert.doesNotThrow(()=>Scene.normalize({...c,mode:'oneShot',durationFrames:40}));
 assert.throws(()=>Scene.normalize({...c,mode:'oneShot'}),/AIR-06/);
 assert.throws(()=>Scene.normalize({...c,mode:'oneShot',durationFrames:41}),/AIR-06/);
});
test('Blueprint curves, palettes, phases and layer metadata mirror the editor defaults',()=>{
 const doc=blueprint(),c=Scene.defaults();
 assert.deepEqual(doc.curves.map(x=>x.key),Object.keys(c.curves));
 for(const cv of doc.curves){
  assert.deepEqual(c.curves[cv.key].keys.map(k=>[k.x,k.y]),cv.keys,'curve '+cv.key);
  assert.deepEqual(c.curves[cv.key].keys.map(k=>k.x),cv.keys.map(k=>k[0]));
 }
 assert.deepEqual(doc.palettes.map(x=>x.key),['grainsColor','hazeColor','streaksColor']);
 for(const p of doc.palettes){
  assert.deepEqual(Scene.paletteHexes(c.palettes[p.key]),p.defaultStops.map(x=>x.toLowerCase()),'palette '+p.key);
  assert.equal(c.palettes[p.key].domain,'particleAge');
 }
 assert.deepEqual(doc.phases.map(p=>[p.id,p.at]),[['front',0],['dense',.4],['haze',1]]);
 assert.deepEqual(doc.layers.map(l=>l.id),c.layers.map(l=>l.id));
 assert.deepEqual(doc.layers.map(l=>l.position),['front','behind','front']);
 assert.ok(doc.layers.every(l=>l.kind==='particles'));
 for(const l of doc.layers)assert.ok(l.purpose.toLowerCase().includes(l.id==='grains'?'grain':l.id==='haze'?'haze':'streak'));
 assert.deepEqual(doc.emitterAnchors.map(a=>a.id),['origin']);
 assert.equal(doc.emitterAnchors[0].onMissing,'hide-only-this-emitter');
 assert.equal(new Set(c.layers.map(l=>l.seed)).size,3);
 assert.equal(new Set(c.layers.map(l=>l.timeOffsetFrames)).size,3);
 for(const l of c.layers)assert.equal(l.anchor.type,'world');
 assert.deepEqual(doc.rendering.runtimePins,{pixi:'8.22.0',spine:'4.2.120'});
 assert.deepEqual(Object.keys(doc.qualityBudgets),['low','balanced','high']);
});
