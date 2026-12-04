'use strict';
const A=require('node:assert/strict'),{test}=require('node:test'),fs=require('node:fs'),path=require('node:path');
const S=require('../assets/freeze-spread/src/freeze-spread-core.js'),D=require('../assets/freeze-spread/src/freeze-spread-developer.js'),C=require('../assets/magic-shield/src/shield-export.js');
const roots=['../assets/freeze-spread/src/','../assets/template/src/','../assets/magic-shield/src/'];
const sources=()=>Object.fromEntries(D.FILES.map(n=>[n,'// '+n]));
const spec={target:'webgl',settings:S.defaults(),previewSeconds:.25,crop:{x:0,y:0,width:16,height:12},frameCount:40,sources:sources(),licenses:'runtime notices',makeZip:C.makeZip};
function entries(zip){
 const d=new DataView(zip.buffer,zip.byteOffset,zip.byteLength),files=new Map();let pos=0;
 while(d.getUint32(pos,true)===0x04034b50){const size=d.getUint32(pos+18,true),length=d.getUint16(pos+26,true),extra=d.getUint16(pos+28,true),name=new TextDecoder().decode(zip.subarray(pos+30,pos+30+length)),start=pos+30+length+extra;A.ok(!files.has(name));files.set(name,zip.slice(start,start+size));pos=start+size;}
 return files;
}
const text=bytes=>new TextDecoder().decode(bytes);
test('developer ZIP ships every real module, the mirrored preset, pinned dependencies and the demo',async()=>{
 for(const n of D.FILES)A.ok(roots.some(r=>fs.existsSync(path.join(__dirname,r,n))),'missing real module '+n);
 const png=new Uint8Array([137,80,78,71,1,2,3]),{zip,preset}=await D.developer({...spec,sourcePng:png,sourceName:'silhouette.png'}),files=entries(zip);
 for(const n of D.FILES){A.equal(text(files.get(n)),'// '+n);}
 for(const n of ['preset.json','public/preset.json','package.json','freeze-demo.js','example.js','index.html','README.md','LICENSES.txt','assets/source.png'])A.ok(files.has(n),n);
 A.deepEqual(files.get('assets/source.png'),png);
 A.equal(preset.effectId,'fx.ice.freeze-spread');A.equal(preset.rendererPreference,'webgl');A.equal(preset.sourceKind,'png');A.deepEqual(preset.source,{name:'silhouette.png'});A.deepEqual(preset.crop,spec.crop);A.equal(preset.frameCount,40);A.equal(preset.previewSeconds,.25);
 A.deepEqual(preset.settings,Object.fromEntries(S.PARAMETERS.map(p=>[p.key,S.defaults()[p.key]])));
 A.deepEqual(Object.keys(preset.layers),['frost','branches','mist']);A.deepEqual(Object.keys(preset.curves),['coverage','edgeGlowCurve','branchAlpha','mistAlpha']);
 A.deepEqual(JSON.parse(text(files.get('public/preset.json'))),preset);
 const pkg=JSON.parse(text(files.get('package.json')));A.equal(pkg.dependencies['pixi.js'],'8.22.0');A.equal(pkg.dependencies['@esotericsoftware/spine-pixi-v8'],'4.2.120');A.equal(pkg.type,'module');
 A.match(text(files.get('freeze-demo.js')),/startFreezeSpreadDemo/);A.match(text(files.get('freeze-demo.js')),/FxFreezeSpread/);A.match(text(files.get('example.js')),/preset\.json/);
});
test('demo source needs no embedded asset; invalid inputs fail closed',async()=>{
 const {zip,preset}=await D.developer({...spec,target:'webgpu',previewSeconds:0}),files=entries(zip);
 A.equal(preset.sourceKind,'demo');A.equal(preset.source,null);A.ok(!files.has('assets/source.png'));
 for(const patch of [{target:'canvas2d'},{previewSeconds:.7},{frameCount:0},{crop:{x:0,y:0,width:1.5,height:2}},{sources:{}},{licenses:''},{sourcePng:new Uint8Array(),sourceName:'x.png'},{sourcePng:new Uint8Array([1]),sourceName:'bad name.png'}])await A.rejects(D.developer({...spec,...patch}),/Freeze developer/,JSON.stringify(Object.keys(patch)));
 const controller=new AbortController();controller.abort();
 await A.rejects(D.developer({...spec,signal:controller.signal}),/cancelled/);
});
