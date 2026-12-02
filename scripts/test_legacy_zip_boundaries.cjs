'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const targets=[['embers-sparks','Embers'],['fire-explosion','Explosion'],['fireball-projectile','Projectile'],['heat-haze','Haze'],['rainfall','Rain'],['rising-bubbles','Bubbles'],['steam-jet','Steam'],['torch-flame','Torch'],['water-ripples','Ripples'],['water-splash','Splash'],['waterfall','Waterfall'],['wind-gust','Wind']];
const entry=name=>({name,data:'x'});
for(const [effect,api] of targets){
 require('../assets/'+effect+'/src/zip-core.js');
 const {makeZip}=globalThis['Fx'+api+'Zip'];
 for(const name of ['a\\b','a\0b','a:b','NUL.txt','a.','a ','\ud800','a'.repeat(65536)]){
  test(effect+' rejects unsafe name '+JSON.stringify(name.slice(0,20)),async()=>{
   await assert.rejects(makeZip([entry(name)]),/ZIP entry|ZIP filename/i);
  });
 }
 for(const names of [['A.txt','a.txt'],['a','a/b'],['a/b','a']]){
  test(effect+' rejects conflict '+names.join(', '),async()=>{
   await assert.rejects(makeZip(names.map(entry)),/ZIP entry/i);
  });
 }
 test(effect+' abort during final Blob read',async()=>{
  let cancelled=false;
  class DelayedBlob extends Blob{async arrayBuffer(){cancelled=true;return super.arrayBuffer();}}
  await assert.rejects(makeZip([{name:'a',data:new DelayedBlob(['x'])}],()=>{if(cancelled)throw Error('cancelled');}),/cancelled/);
 });
 test(effect+' oversized Blob rejected before reading',async()=>{
  let reads=0;
  class OversizedBlob extends Blob{get size(){return 128*1024*1024+1;}async arrayBuffer(){reads++;return super.arrayBuffer();}}
  await assert.rejects(makeZip([{name:'a',data:new OversizedBlob(['x'])}]),/budget/);
  assert.equal(reads,0);
 });
 test(effect+' valid stored archive and stable bytes',async()=>{
  const entries=[entry('assets/туман.png'),{name:'preset.json',data:new Blob(['{}'])},{name:'bin',data:Uint8Array.of(0,255,42)}];
  const zip=await makeZip(entries),bytes=Buffer.from(await zip.arrayBuffer());
  assert.equal(zip.type,'application/zip');
  assert.deepEqual(bytes,Buffer.from(await (await makeZip(entries)).arrayBuffer()));
  assert.equal(bytes.readUInt32LE(0),0x04034b50);
  assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
  assert.equal(bytes.readUInt16LE(bytes.length-12),3);
  const central=bytes.readUInt32LE(bytes.length-6);
  assert.equal(bytes.readUInt32LE(central),0x02014b50);
  assert.equal(bytes.subarray(30,30+bytes.readUInt16LE(26)).toString(),'assets/туман.png');
 });
}
