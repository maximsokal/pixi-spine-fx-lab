'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
require('../assets/smoke-plume/src/zip-core.js');
const {makeZip}=globalThis.FxSmokeZip;
const entry=name=>({name,data:'x'});
for(const name of ['a\\b','a\0b','a:b','NUL.txt','a.','a ','\ud800','a'.repeat(65536)]){
 test('reject unsafe name '+JSON.stringify(name.slice(0,20)),async()=>{
  await assert.rejects(makeZip([entry(name)]),/ZIP entry/i);
 });
}
for(const names of [['A.txt','a.txt'],['a','a/b'],['a/b','a']]){
 test('reject conflicting names '+names.join(', '),async()=>{
  await assert.rejects(makeZip(names.map(entry)),/ZIP entry/i);
 });
}
test('abort during final Blob read',async()=>{
 let cancelled=false;
 class DelayedBlob extends Blob{
  async arrayBuffer(){cancelled=true;return super.arrayBuffer();}
 }
 await assert.rejects(makeZip([{name:'a',data:new DelayedBlob(['x'])}],()=>{
  if(cancelled)throw Error('cancelled');
 }),/cancelled/);
});
test('valid ZIP headers and UTF-8 name',async()=>{
 const zip=await makeZip([entry('assets/туман.png'),{name:'preset.json',data:new Blob(['{}'])}]);
 const bytes=Buffer.from(await zip.arrayBuffer());
 assert.equal(bytes.readUInt32LE(0),0x04034b50);
 assert.equal(bytes.readUInt32LE(bytes.length-22),0x06054b50);
 assert.equal(bytes.readUInt16LE(bytes.length-12),2);
 const central=bytes.readUInt32LE(bytes.length-6);
 assert.equal(bytes.readUInt32LE(central),0x02014b50);
 assert.equal(bytes.subarray(30,30+bytes.readUInt16LE(26)).toString(),'assets/туман.png');
 assert.equal(zip.type,'application/zip');
});
