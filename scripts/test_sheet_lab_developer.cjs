'use strict';
// #72 Sheet Lab acceptance: offline developer handoff carries the same document and sheet.
const {test}=require('node:test'),A=require('node:assert/strict'),Z=require('node:zlib'),fs=require('node:fs'),path=require('node:path');
const codec=require('../assets/magic-shield/src/shield-export.js');
const H=require('../assets/sheet-lab/src/sheet-lab-core.js');
const D=require('../assets/sheet-lab/src/sheet-lab-developer.js');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const FIX=path.join(__dirname,'fixtures','sheet-intake');
async function fixture(){
 const sheet=await H.ingestSheet({bytes:new Uint8Array(fs.readFileSync(path.join(FIX,'png_rgba_2x2.png'))),name:'png_rgba_2x2.png'});
 return {sheet,document:H.detectGrid(H.createDocument({sheet}),sheet.pixels)};
}
function sources(){return Object.fromEntries(D.FILES.map(name=>[name,name.startsWith('sheet-lab-')?read('assets/sheet-lab/src/'+name):read('assets/template/src/'+name)]));}
async function args(extra={}){
 const {sheet,document}=await fixture();
 return {document,sheet,sources:sources(),licenses:'Pixi and Spine notices',codec,width:128,height:128,frameIndex:1,...extra};
}
function unzip(bytes){
 const b=Buffer.from(bytes),out=new Map();let i=0;
 while(b.readUInt32LE(i)===0x04034b50){
  const n=b.readUInt16LE(i+26),size=b.readUInt32LE(i+18),start=i+30+n,name=b.toString('utf8',i+30,start),data=b.subarray(start,start+size);
  A.equal(Z.crc32(data),b.readUInt32LE(i+14));A.ok(!out.has(name));out.set(name,data);i=start+size;
 }
 A.equal(b.readUInt32LE(i),0x02014b50);return out;
}

test('developer ZIP is a complete offline Vite project over the same document and sheet',async()=>{
 const input=await args(),r=await D.developer(input),z=unzip(r.zip),preset=JSON.parse(z.get('public/preset.json'));
 A.deepEqual(preset,r.preset);A.equal(preset.digest,H.digest(input.document));
 A.deepEqual(preset.document,H.documentParts(input.document));
 A.equal(preset.width,128);A.equal(preset.height,128);A.equal(preset.frameIndex,1);
 A.deepEqual(preset.sheet,{name:'png_rgba_2x2.png',format:'png',width:64,height:64});
 for(const name of D.FILES)A.ok(z.has('public/'+name),name);
 A.equal(z.get('public/sheet-core.js').toString(),read('assets/template/src/sheet-core.js'));
 A.equal(z.get('public/sheet-lab-core.js').toString(),read('assets/sheet-lab/src/sheet-lab-core.js'));
 A.deepEqual([...z.get('public/sheet.png')],[...input.sheet.bytes]);
 A.ok(z.has('public/LICENSES.txt'));A.ok(z.has('vite.config.js'));A.ok(z.has('src/main.js'));A.ok(z.has('public/index.html'));
 const pkg=JSON.parse(z.get('package.json'));
 A.equal(pkg.devDependencies.vite,'7.1.12');A.equal(D.PINS.vite,'7.1.12');A.equal(pkg.dependencies,undefined);
 const index=z.get('public/index.html').toString();
 A.ok(!index.includes('https://'));A.ok(!index.includes('http://'));
 for(const name of D.FILES)A.ok(index.includes('/'+name),name);
 const demo=z.get('src/main.js').toString();
 for(const token of ['FxSheetLab.ingestSheet','FxSheetLab.normalizeDocument(preset.document)','FxSheetLab.variantFrames','ctx.putImageData'])A.ok(demo.includes(token),token);
 A.ok(z.get('README.md').toString().includes(r.digest));
 A.ok(z.get('README.md').toString().includes('npm run dev'));
});

test('developer ZIP is deterministic and independent of caller mutation',async()=>{
 const input=await args(),a=await D.developer(input),b=await D.developer(input);
 A.deepEqual(a.zip,b.zip);
 const changed=await args(),original=changed.sources;
 changed.sources={...original,'sheet-core.js':'changed'};
 const c=await D.developer(changed);
 A.notDeepEqual(c.zip,b.zip);
});

test('invalid target, dependencies, sizes, frame index and sources reject',async()=>{
 const base=await args();
 for(const extra of [{codec:{}},{width:0},{height:5000},{frameIndex:-1},{sources:{}},{licenses:''},{sources:{...base.sources,'sheet-lab-core.js':' '}}])
  await A.rejects(D.developer({...base,...extra}));
 await A.rejects(D.developer({...base,sheet:{...base.sheet,bytes:null}}),/encoded sheet bytes/);
});

test('cancellation before packaging and inside the ZIP writer rejects',async()=>{
 const base=await args(),c=new AbortController();c.abort();
 await A.rejects(D.developer({...base,signal:c.signal}),/cancelled/);
 const c2=new AbortController(),wrapped={makeZip:(entries,check,limit)=>{c2.abort();return codec.makeZip(entries,check,limit);}};
 await A.rejects(D.developer({...base,signal:c2.signal,codec:wrapped}),/cancelled/);
});
