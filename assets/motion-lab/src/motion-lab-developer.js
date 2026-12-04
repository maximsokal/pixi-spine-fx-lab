// MOTION-M09: offline developer handoff; both ZIP targets are Vite projects pinned to the repo runtime.
(function(root,factory){
 const api=Object.freeze(factory(root.FxMotionLabCook||(typeof require==='function'?require('./motion-lab-cook.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxMotionLabDeveloper=api;
})(globalThis,function(K){
 'use strict';
 if(!K||K.VERSION!==1)throw Error('Motion Lab developer requires FxMotionLabCook v1');
 const VERSION=1;
 const FILES=Object.freeze(['motion-core.js','motion-lab-core.js','motion-lab-cook.js','motion-lab-session.js']);
 const PINS=Object.freeze({pixi:'8.22.0',spine:'4.2.120',vite:'7.1.12'});
 const MiB=1048576,ZIP_CAP=256*MiB;
 const fail=m=>{throw Error('Motion Lab developer: '+m);};
 const enc=s=>new TextEncoder().encode(s),copy=v=>JSON.parse(JSON.stringify(v));
 function snapshot(v){const o=copy(v);function freeze(x){if(x&&typeof x==='object'){Object.values(x).forEach(freeze);Object.freeze(x);}return x;}return freeze(o);}
 const DEMO=[
  "import { Application, Graphics } from 'pixi.js';",
  "",
  "const preset = await (await fetch('./preset.json')).json();",
  "const plan = FxMotionLab.compile(preset.settings);",
  "const session = FxMotionLabSession.createSession({ plan });",
  "const app = new Application();",
  "await app.init({ width: preset.width, height: preset.height, backgroundAlpha: 0, preference: preset.rendererPreference, antialias: true });",
  "document.getElementById('preview').appendChild(app.canvas);",
  "const g = new Graphics();",
  "app.stage.addChild(g);",
  "const palette = FxMotionLabCook.PALETTE;",
  "const n = plan.meta.elementCount, span = plan.meta.span;",
  "const waves = Array.from({ length: n }, (_, i) => {",
  "  const width = Math.max(2, Math.floor(preset.width));",
  "  const ys = new Float64Array(width); let min = Infinity, max = -Infinity;",
  "  for (let x = 0; x < width; x++) { const y = plan.sample((x / (width - 1)) * span).elements[i].value; ys[x] = y; min = Math.min(min, y); max = Math.max(max, y); }",
  "  return { ys, min, max };",
  "});",
  "function draw() {",
  "  const sample = session.sample();",
  "  g.clear();",
  "  const rowHeight = preset.height / (n + 1);",
  "  for (let i = 0; i < n; i++) {",
  "    const color = palette[i % palette.length];",
  "    const rgb = (color[0] << 16) | (color[1] << 8) | color[2];",
  "    const w = waves[i], mid = (w.min + w.max) / 2, scale = (rowHeight * 0.36) / Math.max(w.max - w.min, 1e-9);",
  "    const center = (i + 1) * rowHeight, map = (v) => center - (v - mid) * scale;",
  "    for (let x = 0; x < w.ys.length - 1; x++) { g.moveTo(x, map(w.ys[x])); g.lineTo(x + 1, map(w.ys[x + 1])); }",
  "    g.stroke({ width: 1, color: rgb, alpha: 0.35 });",
  "    const px = sample.phase * (preset.width - 1), py = map(sample.elements[i].value);",
  "    g.circle(px, py, 4); g.fill({ color: rgb });",
  "  }",
  "}",
  "let paused = false;",
  "app.ticker.add((ticker) => { if (!paused) session.advance(Math.min(ticker.deltaMS / 1000, 0.1)); draw(); });",
  "document.getElementById('play').onclick = () => { paused = !paused; document.getElementById('play').textContent = paused ? 'Play' : 'Pause'; };",
  "document.getElementById('reset').onclick = () => { session.reset(); draw(); };",
  "draw();"
 ].join('\n');
 const INDEX=['<!doctype html>','<html lang="en">','<meta charset="utf-8">','<meta name="viewport" content="width=device-width,initial-scale=1">','<title>Motion Lab developer example</title>','<style>body{margin:0;background:#141820;color:#e7eaf0;font:14px/1.45 system-ui,sans-serif}#preview{max-width:100%;overflow:auto}button{font:inherit;margin:8px;padding:6px 10px;background:#242d3a;color:inherit;border:1px solid #526071;border-radius:4px}</style>','<button id="play">Pause</button><button id="reset">Reset</button>','<div id="preview"></div>','<script src="/motion-core.js"></script>','<script src="/motion-lab-core.js"></script>','<script src="/motion-lab-cook.js"></script>','<script src="/motion-lab-session.js"></script>','<script type="module" src="/src/main.js"></script>','</html>'].join('\n');
 const VITE=["import { defineConfig } from 'vite';","export default defineConfig({ server: { host: true, port: 5173 } });"].join('\n');
 async function developer({target,settings,sources,licenses,compile,codec,frameCount,width=K.DEFAULT_SIZE,height=K.DEFAULT_SIZE,previewSeconds=0,signal,zipLimit=ZIP_CAP}){
  const check=()=>{if(signal?.aborted)fail('cancelled');};check();
  if(!['webgl','webgpu'].includes(target)||typeof compile!=='function'||typeof codec?.makeZip!=='function')fail('target/dependencies');
  const plan=compile(settings),normalized=snapshot(plan.settings),meta=snapshot(plan.meta);
  if(!Number.isSafeInteger(frameCount)||frameCount<1||frameCount>3600)fail('frame count');
  if(!Number.isSafeInteger(width)||width<1||width>4096||!Number.isSafeInteger(height)||height<1||height>4096)fail('size');
  if(!Number.isFinite(previewSeconds)||previewSeconds<0||previewSeconds>meta.durationSeconds)fail('preview seconds');
  const digest=K.cookDigest(plan,{count:frameCount,fps:meta.fps});
  const preset={schemaVersion:1,labId:'fx.motion.motion-lab',rendererPreference:target,settings:normalized,plan:meta,digest,frameCount,width,height,fps:meta.fps,previewSeconds};
  const entries=[],add=(name,data)=>entries.push({name,data:typeof data==='string'?enc(data):data});
  for(const name of FILES){if(typeof sources?.[name]!=='string'||!sources[name].trim())fail('missing source '+name);add('public/'+name,sources[name]);}
  if(typeof licenses!=='string'||!licenses.trim())fail('missing notices');add('public/LICENSES.txt',licenses);
  add('public/preset.json',JSON.stringify(preset,null,2));
  add('public/index.html',INDEX);
  add('src/main.js',DEMO);
  add('vite.config.js',VITE);
  add('package.json',JSON.stringify({name:'motion-lab-'+target,private:true,type:'module',scripts:{dev:'vite',build:'vite build',preview:'vite preview'},dependencies:{'pixi.js':PINS.pixi,'@esotericsoftware/spine-pixi-v8':PINS.spine},devDependencies:{vite:PINS.vite}},null,2));
  add('README.md','# Motion Lab developer example ('+target+')\n\nVite project pinned to pixi.js '+PINS.pixi+', @esotericsoftware/spine-pixi-v8 '+PINS.spine+' and vite '+PINS.vite+'.\n\n```\nnpm install\nnpm run dev\n```\n\nOpen the printed URL. The demo compiles preset.json with the same FxMotionLab core used by the editor and samples absolute time through FxMotionLabSession. Renderer preference is '+target+'; Pixi falls back to WebGL when WebGPU is unavailable. The plan digest is '+digest+'; the same digest is embedded in the PNG bake manifest. All motion is normalized time from one compiled plan; random channels are seeded from the preset seed. The standalone editor is offline; this developer project installs its pinned dependencies once.');
  check();const zip=codec.makeZip(entries,check,zipLimit);check();return {zip,preset,digest};
 }
 return {VERSION,FILES,PINS,DEMO,INDEX,developer};
});
