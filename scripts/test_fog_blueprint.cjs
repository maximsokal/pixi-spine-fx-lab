'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Field = require('../assets/rolling-fog/src/fog-field.js');
const Scene = require('../assets/rolling-fog/src/fog-scene.js');
function blueprint() {
 const text = fs.readFileSync(path.join(__dirname,'../references/fx/air/rolling-fog.md'),'utf8');
 const blocks = [...text.matchAll(/^```json\s*\n([\s\S]*?)\n```[ \t]*$/gm)];
 assert.equal(blocks.length,1);
 return JSON.parse(blocks[0][1]);
}
test('AIR-04 local blueprint matches the actual CPU preset defaults and parameter paths',()=>{
 const doc=blueprint(), config=Scene.defaults();
 assert.equal(doc.effectId,'fx.air.rolling-fog');
 assert.equal(doc.blueprintSchemaVersion,1);
 assert.deepEqual(doc.requiredContracts,['parameters','curves','spacing','emitters','colors','timeline']);
 assert.deepEqual(doc.parameters.map(p=>p.key).sort(),[...Object.keys(Field.defaults()),'mode'].sort());
 for(const p of doc.parameters){
  assert.deepEqual(config[p.key],p.default);
  assert.equal(p.exportPath,'settings.'+p.key);
  assert.equal(doc.exportMapping.parameterMap[p.key],p.exportPath);
  if(p.type==='enum')assert.ok(p.choices.includes(p.default));
  else {
   for(const value of [p.min,p.max])assert.doesNotThrow(()=>Scene.createPlan({...config,[p.key]:value}));
   const delta=p.type==='integer'?1:p.step;
   for(const value of [p.min-delta,p.max+delta])assert.throws(()=>Scene.createPlan({...config,[p.key]:value}),/AIR-04/);
  }
 }
 assert.doesNotThrow(()=>Scene.createPlan({...config,mode:'oneShot',durationFrames:40}));
 assert.throws(()=>Scene.createPlan({...config,mode:'oneShot'}),/AIR-04/);
});
test('layer metadata follows actual default IDs, anchors and optional tendril',()=>{
 const doc=blueprint(),layers=Scene.defaults().layers;
 assert.deepEqual(doc.layers.map(l=>l.id),layers.map(l=>l.id));
 assert.deepEqual(doc.emitterAnchors.map(l=>l.id),layers.map(l=>l.id));
 assert.equal(layers.length,4);
 assert.equal(layers.find(l=>l.id==='tendril').enabled,false);
 for(const a of doc.emitterAnchors)assert.equal(a.onMissing,'hide-only-this-layer');
});
test('planned curves and budget metadata do not claim unimplemented rendering',()=>{
 const doc=blueprint();
 assert.deepEqual(doc.curves.map(c=>c.domain),['effectTime','pathPosition','particleAge']);
 for(const c of doc.curves){assert.equal(c.keys[0][0],0);assert.equal(c.keys.at(-1)[0],1);assert.ok(c.keys.every(([x,y])=>x>=0&&x<=1&&y>=0&&y<=1));}
 assert.deepEqual(Object.values(doc.qualityBudgets).map(b=>b.fieldSamplesPerAxis),[128,256,512]);
 assert.deepEqual(doc.rendering.runtimePins,{pixi:'8.22.0',spine:'4.2.120'});
 assert.equal(doc.implementation.status,'reference-implementation');
 assert.ok(doc.implementation.sourceFiles.includes('assets/rolling-fog/src/fog-field.js'));
 assert.equal(doc.tests.verified,true);
 assert.ok(doc.tests.evidence.includes('scripts/fog_witnesses.cjs'));
 for(const key of ['preview','pngBake','developerZip'])assert.notEqual(doc.exportMapping[key],'not-implemented');
});
