'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const S=require('../assets/sandstorm/src/sandstorm-scene.js');
const E=()=>require('../assets/sandstorm/src/sandstorm-editor.js');
test('strict preset roundtrip retains quality, curves, palettes and independent layers',()=>{
 const s=E().createSession();
 s.edit(c=>{c.layers[0].x=35;c.curves.windIntensity.keys[1].y=.9;c.palettes.hazeColor.stops[0].rgba=[1,2,3,1];});
 s.setQuality('high');
 const p=E().createSession();p.importPreset(s.serialize());
 assert.deepEqual(p.settings,s.settings);assert.equal(p.quality,'high');
 for(const raw of ['{}','{"schemaVersion":1,"effectId":"other","quality":"low","settings":{}}',s.serialize().replace('"high"','"bad"'),s.serialize().replace('"quality": "high"','"quality": "low"')])assert.throws(()=>p.importPreset(raw));
});
test('invalid configuration and a failed adapter do not commit session state',()=>{
 let fail=false;const calls=[];
 const s=E().createSession(S.defaults(),{configure(c,q,t){calls.push([c,q,t]);if(fail)throw Error('adapter fault');},seek(t){if(fail)throw Error('adapter fault');}});
 const before=s.settings;
 assert.throws(()=>s.edit(c=>c.grainRadius=0));assert.equal(s.settings,before);assert.equal(calls.length,0);
 fail=true;assert.throws(()=>s.edit(c=>c.grainRadius=4),/adapter fault/);assert.equal(s.settings,before);
 assert.throws(()=>s.setQuality('high'));assert.equal(s.quality,'balanced');
 assert.throws(()=>s.seek(10));assert.equal(s.frame,0);
});
test('authored 60 fps playback, loop boundary, seek and one-shot terminal',()=>{
 const calls=[];const s=E().createSession(S.defaults(),{seek(t){calls.push(t);}});
 s.seek(119);s.play();s.tick(1/60);assert.equal(s.frame,0);
 s.tick(10/60);assert.equal(s.frame,10);assert.equal(calls.at(-1),10/60);
 s.edit(c=>{c.mode='oneShot';c.durationFrames=40;});s.seek(38);s.play();s.tick(1);
 assert.equal(s.frame,39);assert.equal(s.playing,false);
 s.play();assert.equal(s.frame,0);s.pause();s.tick(1);assert.equal(s.frame,0);
 assert.throws(()=>s.seek(40));assert.throws(()=>s.seek(1.5));
});
test('stable layer IDs, duplication, ordering and hard limits',()=>{
 const s=E().createSession();const id=s.duplicate('grains');
 assert.notEqual(id,'grains');assert.equal(s.settings.layers.at(-1).id,id);assert.notEqual(s.settings.layers.at(-1).seed,s.settings.layers[0].seed);
 s.move(id,-1);assert.equal(s.settings.layers.at(-2).id,id);s.remove(id);assert.equal(s.settings.layers.length,3);
 for(let i=0;i<5;i++)s.duplicate('grains');assert.throws(()=>s.duplicate('grains'));
 while(s.settings.layers.length>1)s.remove(s.settings.layers.at(-1).id);
 assert.throws(()=>s.remove(s.settings.layers[0].id));
});
test('offline atlas binding rejects ambiguous, traversal, duplicate and missing pages',()=>{
 const bind=E().pageBindings;const files=new Map([['a.png',{}],['b.png',{}]]);
 assert.deepEqual(bind([{name:'folder/a.png'},{name:'b.png'}],files),[{name:'folder/a.png',key:'a.png'},{name:'b.png',key:'b.png'}]);
 for(const pages of [[{name:'../a.png'}],[{name:'missing.png'}],[{name:'a.png'},{name:'a.png'}],[{name:'folder/a.png'},{name:'a.png'}]])assert.throws(()=>bind(pages,files));
 assert.throws(()=>bind([{name:'a.png'}],new Map([['one/a.png',{}],['two/a.png',{}]])));
});
test('Spine version and input size validation fail closed',()=>{
 const Edi=E();assert.equal(Edi.spineVersion({skeleton:{spine:'4.2.43'}}),'4.2.43');
 for(const v of ['4.3.0','4.1.2','4.2',null])assert.throws(()=>Edi.spineVersion({skeleton:{spine:v}}));
 const f=(name,size=1)=>({name,size});
 assert.equal(Edi.selectFiles([f('a.json'),f('a.atlas'),f('a.png')]).images.size,1);
 assert.throws(()=>Edi.selectFiles([f('a.json'),f('a.atlas'),f('a.png'),f('a.png')]));
 assert.throws(()=>Edi.selectFiles([f('a.json'),f('a.atlas'),f('a.png',200*1024*1024)]));
});
