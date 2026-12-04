// FX-SCENE-LAB: offline developer handoff. The generated Vite project is renderer-agnostic:
// it loads the same UMD scene modules as the editor and draws the QA raster on a 2D canvas,
// so it runs without Pixi, Spine or any network access.
(function(root,factory){
 'use strict';
 const api=Object.freeze(factory(root.FxSceneLab||(typeof require==='function'?require('./scene-lab-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSceneLabDeveloper=api;
})(globalThis,function(H){
 'use strict';
 if(!H||H.VERSION!==1)throw Error('Scene Lab developer requires FxSceneLab v1');
 const VERSION=1;
 const FILES=Object.freeze(['clip-core.js','scene-core.js','scene-timeline.js','scene-preview.js','scene-events.js','scene-controls.js','scene-flow.js','scene-lab-core.js']);
 const PINS=Object.freeze({vite:'7.1.12'});
 const MiB=1048576,ZIP_CAP=256*MiB;
 const fail=m=>{throw Error('Scene Lab developer: '+m);};
 const enc=s=>new TextEncoder().encode(s);
 const sortValue=value=>{
  if(Array.isArray(value))return value.map(sortValue);
  if(value&&typeof value==='object'){
   const out={};
   for(const key of Object.keys(value).sort())out[key]=sortValue(value[key]);
   return out;
  }
  return value;
 };
 const DEMO=[
  "const preset = await (await fetch('./preset.json')).json();",
  "const labDocument = FxSceneLab.normalizeDocument(preset.document);",
  "const session = FxSceneLab.createSession({ document: labDocument });",
  "const canvas = document.getElementById('preview');",
  "const ctx = canvas.getContext('2d');",
  "function draw() {",
  "  const raster = session.raster({ width: preset.width, height: preset.height });",
  "  const image = ctx.createImageData(preset.width, preset.height);",
  "  image.data.set(raster.data);",
  "  ctx.putImageData(image, 0, 0);",
  "  document.getElementById('time').textContent = session.seconds.toFixed(3) + ' s / ' + session.duration.toFixed(3) + ' s';",
  "}",
  "let playing = true, last = null;",
  "function tick(now) {",
  "  if (playing) {",
  "    if (last !== null) session.advance(Math.min((now - last) / 1000, 0.1));",
  "    last = now;",
  "    draw();",
  "  } else last = null;",
  "  requestAnimationFrame(tick);",
  "}",
  "document.getElementById('play').onclick = () => {",
  "  playing = !playing;",
  "  document.getElementById('play').textContent = playing ? 'Pause' : 'Play';",
  "};",
  "document.getElementById('reset').onclick = () => { session.reset(); draw(); };",
  "draw();",
  "requestAnimationFrame(tick);"
 ].join('\n');
 const INDEX=['<!doctype html>','<html lang="en">','<meta charset="utf-8">','<meta name="viewport" content="width=device-width,initial-scale=1">','<title>Scene Lab developer example</title>','<style>body{margin:0;background:#141820;color:#e7eaf0;font:14px/1.45 system-ui,sans-serif}canvas{max-width:100%;height:auto;background:#0b0e13}button{font:inherit;margin:8px;padding:6px 10px;background:#242d3a;color:inherit;border:1px solid #526071;border-radius:4px}</style>','<button id="play">Pause</button><button id="reset">Reset</button> <output id="time"></output>','<div><canvas id="preview" width="480" height="270"></canvas></div>',
  ...FILES.map(name => '<script src="/' + name + '"></script>'),
  '<script type="module" src="/src/main.js"></script>','</html>'].join('\n');
 const VITE=["import { defineConfig } from 'vite';","export default defineConfig({ server: { host: true, port: 5173 } });"].join('\n');
 async function developer({document,sources,licenses,codec,frameCount=1,width=480,height=270,previewSeconds=0,signal,zipLimit=ZIP_CAP}){
  const check=()=>{if(signal?.aborted)fail('cancelled');};check();
  if(typeof codec?.makeZip!=='function')fail('ZIP codec required');
  if(!Number.isSafeInteger(frameCount)||frameCount<1||frameCount>3600)fail('frame count');
  if(!Number.isSafeInteger(width)||width<1||width>4096||!Number.isSafeInteger(height)||height<1||height>4096)fail('size');
  if(typeof previewSeconds!=='number'||!Number.isFinite(previewSeconds)||previewSeconds<0||previewSeconds>document.timeline.durationSeconds)fail('preview seconds');
  const digest=H.digest(document),parts=H.documentParts(document);
  const preset=sortValue({schemaVersion:1,labId:H.LAB_ID,digest,document:parts,width,height,frameCount,previewSeconds});
  const entries=[],add=(name,data)=>entries.push({name,data:typeof data==='string'?enc(data):data});
  for(const name of FILES){
   if(typeof sources?.[name]!=='string'||!sources[name].trim())fail('missing source '+name);
   add('public/'+name,sources[name]);
  }
  if(typeof licenses!=='string'||!licenses.trim())fail('missing notices');
  add('public/LICENSES.txt',licenses);
  add('public/preset.json',JSON.stringify(preset,null,2));
  add('public/index.html',INDEX);
  add('src/main.js',DEMO);
  add('vite.config.js',VITE);
  add('package.json',JSON.stringify({name:'scene-lab-developer',private:true,type:'module',scripts:{dev:'vite',build:'vite build',preview:'vite preview'},devDependencies:{vite:PINS.vite}},null,2));
  add('README.md','# Scene Lab developer example\n\nVite '+PINS.vite+' project over the renderer-agnostic scene composer. The demo loads preset.json, rebuilds the same scene-lab document with FxSceneLab and draws the QA raster on a 2D canvas.\n\n```\nnpm install\nnpm run dev\n```\n\nThe scene modules are UMD globals loaded from public/; no Pixi or Spine runtime is required for this preview. The document digest is '+digest+'; the same digest is embedded in the PNG sequence manifest. Editor-only QA overlays are never part of the export.');
  check();const zip=codec.makeZip(entries,check,zipLimit);check();
  return Object.freeze({zip,preset,digest});
 }
 return {VERSION,FILES,PINS,DEMO,INDEX,developer};
});
