'use strict';
// BUG-019: a Developer ZIP that advertises `vite build` must carry a Vite entry at the project root.
// Executable contract over real generator output (no source-text matching). Fast, offline.
// Run: node --test scripts/test_developer_zip_vite_contract.cjs
// Proof that `npm run build` and the browser preview really work: scripts/test_lab_developer_release.py (opt-in, network).
const {test}=require('node:test'),A=require('node:assert/strict'),Z=require('node:zlib'),fs=require('node:fs'),path=require('node:path');
const codec=require('../assets/magic-shield/src/shield-export.js');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const clone=v=>JSON.parse(JSON.stringify(v));

function unzip(bytes){
 const b=Buffer.from(bytes),out=new Map();let i=0;
 while(b.readUInt32LE(i)===0x04034b50){
  const n=b.readUInt16LE(i+26),size=b.readUInt32LE(i+18),start=i+30+n,name=b.toString('utf8',i+30,start),data=b.subarray(start,start+size);
  A.equal(Z.crc32(data),b.readUInt32LE(i+14));A.ok(!out.has(name),'duplicate entry '+name);out.set(name,data);i=start+size;
 }
 A.equal(b.readUInt32LE(i),0x02014b50);return out;
}

const LABS=[
 {name:'motion-lab',async make(){
  const H=require('../assets/motion-lab/src/motion-lab-core.js'),D=require('../assets/motion-lab/src/motion-lab-developer.js');
  const settings=clone(H.DEFAULTS);settings.durationFrames=8;settings.elements=3;
  const sources=Object.fromEntries(D.FILES.map(k=>[k,'// '+k]));
  const args={target:'webgl',settings,sources,licenses:'notices',compile:H.compile,codec,frameCount:8,width:64,height:48,previewSeconds:.1};
  return {D,make:async extra=>D.developer({...args,...extra}),variants:[{target:'webgl'},{target:'webgpu'}]};
 }},
 {name:'scene-lab',async make(){
  const H=require('../assets/scene-lab/src/scene-lab-core.js'),D=require('../assets/scene-lab/src/scene-lab-developer.js');
  const sources=Object.fromEntries(D.FILES.map(n=>[n,n.startsWith('scene-lab-')?read('assets/scene-lab/src/'+n):read('assets/template/src/'+n)]));
  const args={document:H.demoDocument(),sources,licenses:'notices',codec,frameCount:4,width:48,height:32,previewSeconds:1.5};
  return {D,make:async extra=>D.developer({...args,...extra}),variants:[{}]};
 }},
 {name:'sheet-lab',async make(){
  const H=require('../assets/sheet-lab/src/sheet-lab-core.js'),D=require('../assets/sheet-lab/src/sheet-lab-developer.js');
  const sheet=await H.ingestSheet({bytes:new Uint8Array(fs.readFileSync(path.join(__dirname,'fixtures','sheet-intake','png_rgba_2x2.png'))),name:'png_rgba_2x2.png'});
  const document=H.detectGrid(H.createDocument({sheet}),sheet.pixels);
  const sources=Object.fromEntries(D.FILES.map(n=>[n,n.startsWith('sheet-lab-')?read('assets/sheet-lab/src/'+n):read('assets/template/src/'+n)]));
  const args={document,sheet,sources,licenses:'notices',codec,width:128,height:128,frameIndex:1};
  return {D,make:async extra=>D.developer({...args,...extra}),variants:[{}]};
 }},
];

// Vite resolves `<root>/index.html` by default; a custom entry is legal only through rollupOptions.input.
function viteEntry(z){
 const cfg=z.get('vite.config.js').toString();
 const m=/rollupOptions\s*:\s*\{\s*input\s*:\s*['"]([^'"]+)['"]/.exec(cfg);
 return m?m[1]:'index.html';
}
function rootUrls(html){
 const urls=[],re=/<(?:script|link)\b[^>]*?\b(?:src|href)=["'](\/[^"'#?]*)["']/gi;let m;
 while((m=re.exec(html)))urls.push(m[1]);
 return urls;
}

for(const lab of LABS){
 test(lab.name+': Developer ZIP is a buildable Vite project (root entry, resolvable references)',async()=>{
  const {D,make,variants}=await lab.make();
  for(const variant of variants){
   const label=lab.name+' '+JSON.stringify(variant);
   const z=unzip((await make(variant)).zip);
   const pkg=JSON.parse(z.get('package.json'));
   A.equal(pkg.scripts.build,'vite build',label);
   A.equal(pkg.scripts.dev,'vite',label);
   const cfg=z.get('vite.config.js').toString();
   A.ok(!/\b(root|publicDir|base)\s*:/.test(cfg),label+': no root/publicDir/base override');
   const entry=viteEntry(z);
   A.ok(z.has(entry),label+': Vite entry '+entry+' must exist at the project root');
   A.ok(!z.has('public/index.html'),label+': index.html must not live only in public/');
   const html=z.get(entry).toString();
   A.ok(/<script\s+type="module"\s+src="\/src\/main\.js"><\/script>/.test(html),label+': module entry');
   A.ok(z.has('src/main.js'),label);
   for(const url of rootUrls(html)){
    const rel=url.slice(1);
    A.ok(z.has(rel)||z.has('public/'+rel),label+': '+url+' must resolve inside the ZIP');
   }
   for(const name of D.FILES){
    A.ok(z.has('public/'+name),label+': public/'+name);
    A.ok(html.includes('src="/'+name+'"'),label+': index.html references '+name);
   }
   A.ok(!html.includes('https://'),label+': no remote URLs');
  }
 });
 test(lab.name+': Developer ZIP generation stays deterministic',async()=>{
  const {make,variants}=await lab.make();
  for(const variant of variants)A.deepEqual((await make(variant)).zip,(await make(variant)).zip);
 });
}

// The editors embed the developer generator inside a <script> block, so the builders must escape `</script`
// exactly once. A double escape turns the generated index.html into `<\/script>` text and the page never starts.
const cp=require('node:child_process'),os=require('node:os'),vm=require('node:vm');
for(const [kind,global] of [['motion','FxMotionLabDeveloper'],['scene','FxSceneLabDeveloper'],['sheet','FxSheetLabDeveloper']]){
 test(kind+'-lab: editor build embeds a generator whose index.html has intact script tags',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fxlab-escape-')),out=path.join(dir,kind+'.html');
  try{
   const py=process.platform==='win32'?'python':'python3';
   const r=cp.spawnSync(py,[path.join(__dirname,'build_'+kind+'_lab.py'),'--output',out],{encoding:'utf8'});
   A.equal(r.status,0,r.stderr);
   const html=fs.readFileSync(out,'utf8'),ctx=vm.createContext({});ctx.globalThis=ctx;
   // Run the embedded library scripts in page order, as the browser does (editor mount scripts excluded).
   for(const m of html.matchAll(/<script id="[^"]+\.js">([\s\S]*?)<\/script>/g)){
    if(/editor\.js$/.test(m[0].slice(0,m[0].indexOf('>')))) continue;
    vm.runInContext(m[1],ctx);
   }
   const index=ctx[global]&&ctx[global].INDEX;
   A.equal(typeof index,'string',global+' must be defined by the embedded scripts');
   A.ok(index.includes('</script>'),'index.html template keeps real closing script tags');
   A.ok(!index.includes(String.fromCharCode(92)+'/script'),'index.html template has no backslash-escaped script tags');
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
 });
}
