// FX-SHEET-LAB: offline developer handoff. The generated Vite project is renderer-agnostic:
// it loads the same UMD sheet modules as the editor, decodes the shipped sheet PNG and
// draws the normalized frame on a 2D canvas, so it runs without Pixi, Spine or network.
(function(root,factory){
 'use strict';
 const api=Object.freeze(factory(root.FxSheetLab||(typeof require==='function'?require('./sheet-lab-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSheetLabDeveloper=api;
})(globalThis,function(H){
 'use strict';
 if(!H||H.VERSION!==1)throw Error('Sheet Lab developer requires FxSheetLab v1');
 const VERSION=1;
 const FILES=Object.freeze(['sheet-core.js','sheet-normalize.js','clip-core.js','sheet-recolor.js','sheet-turntable.js','sheet-lab-core.js']);
 const PINS=Object.freeze({vite:'7.1.12'});
 const MiB=1048576,ZIP_CAP=256*MiB;
 const fail=m=>{throw Error('Sheet Lab developer: '+m);};
 const enc=s=>new TextEncoder().encode(s);
 const sortValue=value=>{
  if(Array.isArray(value))return value.map(sortValue);
  if(value&&typeof value==='object'&&!(value instanceof Uint8Array)){
   const out={};
   for(const key of Object.keys(value).sort())out[key]=sortValue(value[key]);
   return out;
  }
  return value;
 };
 const DEMO=[
  "const preset = await (await fetch('./preset.json')).json();",
  "const bytes = new Uint8Array(await (await fetch('./sheet.png')).arrayBuffer());",
  "const sheet = await FxSheetLab.ingestSheet({ bytes, name: preset.sheet.name });",
  "const labDocument = FxSheetLab.normalizeDocument(preset.document);",
  "const canvas = document.getElementById('preview');",
  "const ctx = canvas.getContext('2d');",
  "function draw() {",
  "  const variant = FxSheetLab.variantFrames(labDocument, sheet.pixels);",
  "  const frame = variant.frames[Math.min(preset.frameIndex, variant.frames.length - 1)];",
  "  canvas.width = frame.width; canvas.height = frame.height;",
  "  const image = ctx.createImageData(frame.width, frame.height);",
  "  image.data.set(frame.pixels);",
  "  ctx.putImageData(image, 0, 0);",
  "  document.getElementById('info').textContent = frame.width + ' x ' + frame.height + ' frame ' + preset.frameIndex + ' / ' + variant.frames.length;",
  "}",
  "draw();"
 ].join('\n');
 const INDEX=['<!doctype html>','<html lang="en">','<meta charset="utf-8">','<meta name="viewport" content="width=device-width,initial-scale=1">','<title>Sheet Lab developer example</title>','<style>body{margin:0;background:#141820;color:#e7eaf0;font:14px/1.45 system-ui,sans-serif}canvas{max-width:100%;height:auto;background:#0b0e13;image-rendering:pixelated}output{display:block;margin:8px}</style>','<output id="info"></output>','<div><canvas id="preview" width="64" height="64"></canvas></div>',
  ...FILES.map(name => '<script src="/' + name + '"></script>'),
  '<script type="module" src="/src/main.js"></script>','</html>'].join('\n');
 const VITE=["import { defineConfig } from 'vite';","export default defineConfig({ server: { host: true, port: 5173 } });"].join('\n');
 async function developer({document,sheet,sources,licenses,codec,width=512,height=512,frameIndex=0,signal,zipLimit=ZIP_CAP}){
  const check=()=>{if(signal?.aborted)fail('cancelled');};check();
  if(typeof codec?.makeZip!=='function')fail('ZIP codec required');
  if(!Number.isSafeInteger(width)||width<1||width>4096||!Number.isSafeInteger(height)||height<1||height>4096)fail('size');
  if(!Number.isSafeInteger(frameIndex)||frameIndex<0||frameIndex>H.LIMITS.frames)fail('frame index');
  if(!sheet||!(sheet.bytes instanceof Uint8Array)||!sheet.bytes.length)fail('encoded sheet bytes required');
  if(sheet.file.width>width||sheet.file.height>height)fail('preview size smaller than the sheet');
  const digest=H.digest(document),parts=H.documentParts(document);
  const preset=sortValue({schemaVersion:1,labId:H.LAB_ID,digest,document:parts,width,height,frameIndex,
   sheet:{name:sheet.name,format:sheet.file.format,width:sheet.file.width,height:sheet.file.height}});
  const entries=[],add=(name,data)=>entries.push({name,data:typeof data==='string'?enc(data):data});
  for(const name of FILES){
   if(typeof sources?.[name]!=='string'||!sources[name].trim())fail('missing source '+name);
   add('public/'+name,sources[name]);
  }
  if(typeof licenses!=='string'||!licenses.trim())fail('missing notices');
  add('public/LICENSES.txt',licenses);
  add('public/sheet.png',new Uint8Array(sheet.bytes));
  add('public/preset.json',JSON.stringify(preset,null,2));
  add('public/index.html',INDEX);
  add('src/main.js',DEMO);
  add('vite.config.js',VITE);
  add('package.json',JSON.stringify({name:'sheet-lab-developer',private:true,type:'module',scripts:{dev:'vite',build:'vite build',preview:'vite preview'},devDependencies:{vite:PINS.vite}},null,2));
  add('README.md','# Sheet Lab developer example\n\nVite '+PINS.vite+' project over the sheet intake/normalize/clip/recolor/turntable modules. The demo loads sheet.png and preset.json, rebuilds the same sheet-lab document with FxSheetLab and draws the normalized frame on a 2D canvas.\n\n```\nnpm install\nnpm run dev\n```\n\nThe sheet modules are UMD globals loaded from public/; no Pixi or Spine runtime is required for this preview. The document digest is '+digest+'. Editor-only state (selection, sliders, history) is never part of the export.');
  check();const zip=codec.makeZip(entries,check,zipLimit);check();
  return Object.freeze({zip,preset,digest});
 }
 return {VERSION,FILES,PINS,DEMO,INDEX,developer};
});
