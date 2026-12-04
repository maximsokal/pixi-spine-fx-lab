'use strict';
const A=require('node:assert/strict'),{test}=require('node:test'),S=require('../assets/freeze-spread/src/freeze-spread-core.js'),C=require('../assets/magic-shield/src/shield-export.js');
async function fixture(w=24,h=16){
 const pixels=new Uint8Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,inside=x>=3&&x<w-3&&y>=2&&y<h-2&&!(x>=10&&x<14&&y>=6&&y<10);pixels[i]=40;pixels[i+1]=80;pixels[i+2]=120;pixels[i+3]=inside?(x===5&&y===7?128:255):0;}
 return {w,h,pixels,png:await C.encodePng({pixels,width:w,height:h,alpha:'straight'})};
}
function config(){
 const c=S.defaults();
 Object.assign(c.layers.frost,{x:4,y:3});
 Object.assign(c.layers.branches,{x:12,y:8});
 Object.assign(c.layers.mist,{x:12,y:8});
 return c;
}
function layers(patch,base=config()){
 const c=JSON.parse(JSON.stringify(base));
 for(const [k,v] of Object.entries(patch))Object.assign(c.layers[k],v);
 return c;
}
const alpha=rgba=>rgba.filter((_,i)=>i%4===3);
test('blueprint parameters, curves, palettes and export mapping are mirrored exactly',()=>{
 const expected={growthRadius:[60,10,300,1],edgeWidth:[8,.5,45,.5],frostOpacity:[1,0,1,.01],edgeGlow:[.6,0,1,.01],nucleiCount:[1,0,64,1],branchDensity:[.3,0,1,.01],mistDensity:[.2,0,1,.01],spatialJitter:[.2,0,.45,.01],timeJitter:[0,0,.45,.01],seed:[4411,-2147483648,2147483647,1]};
 A.deepEqual(S.PARAMETERS.map(p=>p.key),[...Object.keys(expected),'neighborhood','quality']);
 for(const p of S.PARAMETERS){A.equal(p.exportPath,'settings.'+p.key);if(p.type==='enum')continue;const [d,min,max,step]=expected[p.key];A.deepEqual([p.default,p.min,p.max,p.step],[d,min,max,step],p.key);}
 A.deepEqual(S.PARAMETERS.find(p=>p.key==='neighborhood').choices,['4','8']);
 A.deepEqual(S.PARAMETERS.find(p=>p.key==='quality').choices,['low','balanced','high']);
 A.deepEqual(S.CURVES.map(c=>c.key),['coverage','edgeGlowCurve','branchAlpha','mistAlpha']);
 A.deepEqual(S.CURVES.map(c=>c.domain),['effectTime','effectTime','particleAge','particleAge']);
 A.deepEqual(S.PALETTES.map(p=>p.stops),[[ '#EAF6FF','#8FD3FF'],['#FFFFFF','#4FA8E8'],['#EAF6FF','#8FD3FF']]);
 const d=S.defaults(),p=S.preset(d);
 A.deepEqual(Object.keys(p.settings),S.PARAMETERS.map(v=>v.key));
 for(const param of S.PARAMETERS)A.equal(p.settings[param.key],param.default);
 for(const param of S.PARAMETERS)A.equal(p.parameterMap[param.key],'settings.'+param.key);
 A.equal(d.neighborhood,'8');A.equal(d.quality,'balanced');
 A.deepEqual(S.normalize(d).palettes.frostColor,['#eaf6ff','#8fd3ff']);
});
test('strict normalization rejects out-of-range, unknown and unbound fields; snapshots are frozen',()=>{
 for(const patch of [{growthRadius:9},{growthRadius:301},{growthRadius:60.5},{edgeWidth:.4},{edgeWidth:46},{frostOpacity:-.1},{edgeGlow:1.1},{nucleiCount:65},{branchDensity:2},{mistDensity:-1},{spatialJitter:.46},{timeJitter:.5},{seed:2147483648},{neighborhood:'6'},{quality:'ultra'},{schemaVersion:2},{effectId:'fx.ice.other'},{extra:1}])A.throws(()=>S.normalize({...S.defaults(),...patch}),/FREEZE SPREAD/,JSON.stringify(patch));
 const badCurve=S.defaults();badCurve.curves.coverage.keys[0].y=.1;A.throws(()=>S.normalize(badCurve),/coverage endpoints/);
 const badBinding=S.defaults();badBinding.curves.branchAlpha.domain='effectTime';badBinding.curves.branchAlpha.inputUnit='normalized-duration';A.throws(()=>S.normalize(badBinding),/FX curve|curve binding/);
 const badLayer=S.defaults();badLayer.layers.frost.extra=1;A.throws(()=>S.normalize(badLayer));
 const badPalette=S.defaults();badPalette.palettes.mistColor=['nope','#ffffff'];A.throws(()=>S.normalize(badPalette));
 const input=S.defaults(),snapshot=S.normalize(input);input.growthRadius=10;input.layers.frost.x=0;
 A.equal(snapshot.growthRadius,60);A.equal(snapshot.layers.frost.x,256);A.ok(Object.isFrozen(snapshot));A.ok(Object.isFrozen(snapshot.curves.coverage.keys[0]));
});
test('seeded nuclei are deterministic, visible, distinct, origin-free and count-bounded',async()=>{
 const f=await fixture(),a=await S.compile(f.png,config()),b=await S.compile(f.png,config());
 A.deepEqual(a.nuclei,b.nuclei);
 A.notDeepEqual(a.nuclei,(await S.compile(f.png,{...config(),seed:4412})).nuclei);
 const many=await S.compile(f.png,{...config(),nucleiCount:4});A.equal(many.nuclei.length,4);
 const seen=new Set();
 for(const [x,y] of many.nuclei){const i=y*f.w+x;A.ok(f.pixels[i*4+3]>0);A.ok(!(x===4&&y===3));A.ok(!seen.has(i));seen.add(i);}
 A.deepEqual((await S.compile(f.png,{...config(),nucleiCount:0})).nuclei,[]);
 A.deepEqual((await S.compile(f.png,{...config(),nucleiCount:64})).nuclei.map(p=>p.join(',')).filter((v,i,all)=>all.indexOf(v)===i).length,(await S.compile(f.png,{...config(),nucleiCount:64})).nuclei.length);
 A.equal(a.diagnostics.nuclei,1);A.equal(a.diagnostics.visiblePixels,200);
});
test('every frame preserves the original alpha bytes and canonical zero-alpha RGB',async()=>{
 const f=await fixture(),plan=await S.compile(f.png,config()),sourceAlpha=alpha(f.pixels);
 for(let frame=0;frame<40;frame++){const s=plan.sample(frame);A.deepEqual(alpha(s.rgba),sourceAlpha);A.equal(s.rgba.length,f.w*f.h*4);for(let i=0;i<f.w*f.h;i++)if(!f.pixels[i*4+3])A.deepEqual([...s.rgba.slice(i*4,i*4+3)],[0,0,0]);}
});
test('sampling is stateless, deterministic and snapshot-isolated from caller bytes',async()=>{
 const f=await fixture(),plan=await S.compile(f.png,config()),expected=plan.sample(7);
 plan.sample(39);A.deepEqual(plan.sample(7),expected);
 f.png.fill(0);f.pixels.fill(0);A.deepEqual(plan.sample(7),expected);
 const copy=plan.sample(7);copy.rgba.fill(0);copy.coverage.fill(0);A.deepEqual(plan.sample(7),expected);
 for(const bad of [-1,40,1.5,NaN,Infinity,'0'])A.throws(()=>plan.sample(bad),/FREEZE SPREAD/);
});
test('frost, branches and mist toggle independently and each keeps its own seed and timing',async()=>{
 const f=await fixture();
 const onlyFrost=await S.compile(f.png,layers({branches:{enabled:false},mist:{enabled:false}}));
 const onlyMist=await S.compile(f.png,layers({frost:{enabled:false},branches:{enabled:false}}));
 const noMist=await S.compile(f.png,layers({mist:{enabled:false}}));
 const noBranches=await S.compile(f.png,layers({branches:{enabled:false}}));
 const changed=(plan,frame,source)=>plan.sample(frame).rgba.some((v,i)=>i%4!==3&&v!==source[i]);
 A.ok(changed(onlyFrost,8,f.pixels));A.ok(changed(onlyMist,20,f.pixels));
 A.equal(onlyMist.sample(20).coverage.some(Boolean),false);
 A.ok(changed(noMist,8,f.pixels));
 const mistA=S.mistMap(config(),f.w,f.h,.5),mistB=S.mistMap(layers({mist:{seed:999}}),f.w,f.h,.5);
 A.notDeepEqual([...mistA.alpha],[...mistB.alpha]);A.equal(mistA.count,mistB.count);
 const edge=onlyFrost.sample(8).edge;
 const branchA=S.branchMap(config(),edge,f.w,f.h,12,8,.5),branchB=S.branchMap(layers({branches:{seed:999}}),edge,f.w,f.h,12,8,.5);
 A.notDeepEqual([...branchA.alpha],[...branchB.alpha]);
 const shifted=await S.compile(f.png,layers({frost:{timeOffset:5},branches:{enabled:false},mist:{enabled:false}}));
 const plain=await S.compile(f.png,layers({branches:{enabled:false},mist:{enabled:false}}));
 A.deepEqual(shifted.sample(15).coverage,plain.sample(10).coverage);A.deepEqual(shifted.sample(15).edge,plain.sample(10).edge);A.equal(shifted.sample(15).frostFrame,10);A.equal(plain.sample(10).frostFrame,10);
 for(const id of S.LAYERS)A.deepEqual((await S.compile(f.png,layers({[id]:{enabled:false}}))).sample(8).layers[id].enabled,false);
});
test('coverage curve drives the growth step; radius and edge width keep alpha intact',async()=>{
 const f=await fixture(),stepped=S.defaults();stepped.layers.frost.x=4;stepped.layers.frost.y=3;stepped.curves.coverage.keys[0].mode='stepped';
 const p=await S.compile(f.png,stepped);
 A.equal(p.sample(38).step,0);A.equal(p.sample(39).step,60);
 const small=await S.compile(f.png,{...config(),growthRadius:20}),big=await S.compile(f.png,{...config(),growthRadius:300});
 A.equal(small.sample(20).step,Math.floor(small.sample(20).coverageProgress*20));
 A.equal(big.sample(20).step,Math.floor(big.sample(20).coverageProgress*300));
 A.deepEqual(alpha(small.sample(39).rgba),alpha(f.pixels));
 A.deepEqual(alpha((await S.compile(f.png,{...config(),edgeWidth:45})).sample(20).rgba),alpha(f.pixels));
});
test('spatial jitter changes the weighted front without changing alpha; neighborhood stays explicit',async()=>{
 const f=await fixture(),a=await S.compile(f.png,{...config(),spatialJitter:0}),b=await S.compile(f.png,{...config(),spatialJitter:.45});
 A.notDeepEqual(a.sample(10).coverage,b.sample(10).coverage);A.deepEqual(alpha(b.sample(10).rgba),alpha(f.pixels));
 const four=await S.compile(f.png,{...config(),neighborhood:'4'}),eight=await S.compile(f.png,{...config(),neighborhood:'8'});
 A.notDeepEqual(four.sample(10).coverage,eight.sample(10).coverage);
});
test('branch and mist budgets follow density and quality without oversubscription',async()=>{
 const f=await fixture(),base=layers({frost:{enabled:false}});
 const branch=(d,q)=>{const c=layers({mist:{enabled:false}});c.branchDensity=d;c.quality=q;return S.compile(f.png,c);};
 A.equal((await branch(0,'balanced')).sample(8).layers.branches.count,0);
 const low=(await branch(1,'low')).sample(8).layers.branches.count,high=(await branch(1,'high')).sample(8).layers.branches.count;
 A.ok(low<=S.QUALITY.low.branches&&high<=S.QUALITY.high.branches&&low<high);
 const mist=(d,q)=>{const c=layers({frost:{enabled:false},branches:{enabled:false}});c.mistDensity=d;c.quality=q;return S.compile(f.png,c);};
 A.equal((await mist(0,'balanced')).sample(20).layers.mist.count,0);
 A.ok((await mist(1,'high')).sample(20).layers.mist.count<=S.QUALITY.high.mist);
 A.ok((await mist(1,'low')).sample(20).layers.mist.count<(await mist(1,'high')).sample(20).layers.mist.count);
});
test('transparent and out-of-raster origins are reported, never silently moved in the plan',async()=>{
 const f=await fixture(),c=config();c.nucleiCount=0;Object.assign(c.layers.frost,{x:0,y:0});
 const corner=await S.compile(f.png,c);
 A.equal(corner.diagnostics.transparentOrigin,true);
 A.equal(corner.sample(39).coverage.some(Boolean),false);
 const clamped=await S.compile(f.png,layers({frost:{x:999,y:999}}));
 A.equal(clamped.diagnostics.clampedOrigin,true);
});
