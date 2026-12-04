// ICE-03 F01 - deterministic Frost Aura, no renderer or browser ownership.
(function(root,make){
 'use strict';
 const load=(name,path)=>root[name]||(typeof require==='function'?require(path):null);
 const api=Object.freeze(make(load('FxCurves','../../template/src/curve-core.js'),load('FxSpacing','../../template/src/spacing-core.js'),load('FxPath','../../template/src/path-core.js'),load('FxColors','../../template/src/color-core.js'),load('FxMotion','../../template/src/motion-core.js')));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFrostAura=api;
})(globalThis,function(C,S,P,K,M){
 'use strict';
 if(!C||!S||!P||!K||!M)throw Error('Frost Aura dependencies');
 const FPS=60,RAD=Math.PI/180,EPS=1e-8,MAX_EVENTS=4096,MAX_VERTICES=8192,LAYERS=Object.freeze(['halo','flecks','vapor']),BUDGETS=Object.freeze({low:96,balanced:240,high:480});
 const FLECK_LIFE=45/60,VAPOR_LIFE=60/60,VAPOR_RATE=.5,VAPOR_DRIFT=10;
 const fail=m=>{throw RangeError('Frost Aura: '+m);},clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mod=(v,n)=>((v%n)+n)%n;
 function loopSeconds(seconds,frames,delayFrames=0){
  const nearest=Math.round(seconds*FPS);
  if(Math.abs(seconds-nearest/FPS)<=1e-9)return mod(nearest-delayFrames,frames)/FPS;
  const duration=frames/FPS,rest=(seconds-delayFrames/FPS)%duration;
  return rest<0?rest+duration:rest||0;
 }
 function exact(o,keys,k){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(x=>!Object.hasOwn(o,x)))fail(k);}
 function dense(v){if(Array.isArray(v)){for(let i=0;i<v.length;i++){if(!Object.hasOwn(v,i))fail('sparse array');dense(v[i]);}}else if(v&&typeof v==='object')Object.values(v).forEach(dense);}
 function num(v,k,a,b,i=false){if(!Number.isFinite(v)||v<a||v>b||i&&!Number.isInteger(v))fail(k);return v;}
 function choice(v,k,values){if(!values.includes(v))fail(k);return v;}
 function bool(v,k){if(typeof v!=='boolean')fail(k);return v;}
 function freeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
 function rand(seed,i,salt){let n=seed^Math.imul(i+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b);n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967296;}
 // The document seed joins the per-layer seed in one deterministic stream
 // seed, so both Blueprint knobs reseed the same sampled streams.
 function seedOf(documentSeed,layerSeed){return (documentSeed^Math.imul(layerSeed,0x9e3779b1))|0;}
 const specs={
  auraGlow:['auraGlow','effectTime','normalized-duration','multiplier',[0,2],[[0,.65],[.5,1],[1,.65]]],
  ringThickness:['ringThickness','effectTime','normalized-duration','multiplier',[0,4],[[0,.75],[.5,1.1],[1,.75]]],
  fleckAlpha:['fleckAlpha','particleAge','normalized-lifetime','multiplier',[0,1],[[0,0],[.15,1],[1,0]]]
 };
 function curve(k){const [parameterKey,domain,inputUnit,valueUnit,valueRange,keys]=specs[k];return C.normalize({schemaVersion:1,parameterKey,domain,inputUnit,valueUnit,valueRange,inputRange:[0,1],defaultValue:keys[0][1],clamp:'hold',monotonic:false,keys:keys.map(([x,y],i)=>({id:'k'+i,x,y,mode:'linear'}))});}
 // Blueprint default stops #E6FCFF -> #7FCAEE for every layer.
 function palette(k){const halo=k==='halo';return K.normalize({schemaVersion:1,parameterKey:k+'Palette',domain:halo?'effectTime':'particleAge',inputUnit:halo?'normalized-duration':'normalized-lifetime',space:'srgb',clamp:'hold',stops:[{id:'head',position:0,rgba:[230,252,255,1]},{id:'end',position:1,rgba:[127,202,238,1]}]});}
 function anchor(type='world'){return {type,space:'world',name:'',slot:'',x:type==='world'?256:0,y:type==='world'?256:0,rotation:0};}
 function newEmitter(id='emitter-1',seed=5527){return {id,enabled:true,anchor:anchor(),layers:Object.fromEntries(LAYERS.map((k,i)=>[k,{enabled:true,visible:true,x:0,y:0,rotation:0,delayFrames:0,seed:seed+i,opacity:1,blend:'add',order:k==='flecks'?'front':'behind',anchor:anchor('inherit')}]))};}
 const ranges={durationFrames:[6,3600,true],auraRadius:[10,280],glowStrength:[0,2],flecks:[0,100],pulseRate:[0,8],haloSoftness:[0,1],particleSize:[1,16],fleckGap:[2,90],spatialJitter:[0,.45],timeJitter:[0,.45]};
 function defaults(){return {schemaVersion:1,mode:'loop',quality:'balanced',durationFrames:60,auraRadius:85,glowStrength:.6,flecks:15,pulseRate:1.2,haloSoftness:.8,particleSize:4,fleckGap:16,spatialJitter:.2,timeJitter:0,seed:5527,distribution:'even',curves:Object.fromEntries(Object.keys(specs).map(k=>[k,curve(k)])),palettes:Object.fromEntries(LAYERS.map(k=>[k,palette(k)])),emitters:[newEmitter()]};}
 function normalizeAnchor(a,layer){exact(a,['type','space','name','slot','x','y','rotation'],'anchor');choice(a.type,'anchor type',[...(layer?['inherit']:[]),'world','skeleton','bone','slot','attachment']);choice(a.space,'anchor space',['world','local']);if(['world','inherit'].includes(a.type)&&a.space!=='world')fail('anchor space');for(const k of ['name','slot'])if(typeof a[k]!=='string'||a[k].length>256)fail('anchor name');if(['bone','slot','attachment'].includes(a.type)&&!a.name.trim()||a.type==='attachment'&&!a.slot.trim())fail('anchor identity');return {...a,x:num(a.x,'anchor x',-10000,10000),y:num(a.y,'anchor y',-10000,10000),rotation:num(a.rotation,'anchor rotation',-360,360)};}
 function normalize(input){
  exact(input,Object.keys(defaults()),'preset shape');dense(input);if(input.schemaVersion!==1)fail('version');
  const o={schemaVersion:1};for(const [k,r] of Object.entries(ranges))o[k]=num(input[k],k,...r);
  o.mode=choice(input.mode,'mode',['loop','oneShot']);o.quality=choice(input.quality,'quality',Object.keys(BUDGETS));o.distribution=choice(input.distribution,'distribution',['even','random','stratified','clustered']);o.seed=num(input.seed,'seed',-2147483648,2147483647,true);
  if(o.mode==='oneShot'&&8>=o.durationFrames-1)fail('fade/duration bounds');
  exact(input.curves,Object.keys(specs),'curves');o.curves={};for(const k of Object.keys(specs)){const c=C.normalize(input.curves[k]),d=curve(k);for(const f of ['parameterKey','domain','inputUnit','valueUnit','clamp','monotonic'])if(c[f]!==d[f])fail('curve binding '+k);if(c.inputRange[0]!==0||c.inputRange[1]!==1||c.valueRange.some((v,i)=>v!==d.valueRange[i]))fail('curve range');o.curves[k]=c;}
  exact(input.palettes,LAYERS,'palettes');o.palettes=Object.fromEntries(LAYERS.map(k=>{const p=K.normalize(input.palettes[k]),d=palette(k);if(p.parameterKey!==d.parameterKey||p.domain!==d.domain)fail('palette binding');return [k,p];}));
  // Loop time curves must join exactly. The halo palette is sampled on a
  // periodic triangle of effect time, so any authored gradient loops seamlessly.
  if(o.mode==='loop'){for(const k of ['auraGlow','ringThickness']){const c=o.curves[k],last=c.keys.at(-1),prev=c.keys.at(-2),start=C.evaluate(c,0);if(Math.abs(start-C.evaluate(c,1))>EPS||prev&&prev.mode==='stepped'&&last.x===1&&Math.abs(prev.y-start)>EPS)fail('curve seam '+k);}}
  if(!Array.isArray(input.emitters)||input.emitters.length<1||input.emitters.length>4)fail('emitters');const ids=new Set();
  o.emitters=input.emitters.map(e=>{exact(e,['id','enabled','anchor','layers'],'emitter');if(typeof e.id!=='string'||!/^[A-Za-z0-9_-]{1,40}$/.test(e.id)||ids.has(e.id))fail('emitter id');ids.add(e.id);exact(e.layers,LAYERS,'layers');return {id:e.id,enabled:bool(e.enabled,'emitter enabled'),anchor:normalizeAnchor(e.anchor,false),layers:Object.fromEntries(LAYERS.map(k=>{const l=e.layers[k];exact(l,['enabled','visible','x','y','rotation','delayFrames','seed','opacity','blend','order','anchor'],'layer');return [k,{enabled:bool(l.enabled,k),visible:bool(l.visible,k),x:num(l.x,k,-10000,10000),y:num(l.y,k,-10000,10000),rotation:num(l.rotation,k,-360,360),delayFrames:num(l.delayFrames,k,0,120,true),seed:num(l.seed,k,-2147483648,2147483647,true),opacity:num(l.opacity,k,0,1),blend:choice(l.blend,k,['normal','add']),order:choice(l.order,k,['behind','front']),anchor:normalizeAnchor(l.anchor,true)}];}))};});return freeze(o);
 }
 function perimeter(r){const k=.5522847498307936;return {schemaVersion:1,closed:true,segments:[{p0:[r,0],p1:[r,k*r],p2:[k*r,r],p3:[0,r]},{p0:[0,r],p1:[-k*r,r],p2:[-r,k*r],p3:[-r,0]},{p0:[-r,0],p1:[-r,-k*r],p2:[-k*r,-r],p3:[0,-r]},{p0:[0,-r],p1:[k*r,-r],p2:[r,-k*r],p3:[r,0]}]};}
 // Midpoint integration of the pulsed fleck density. No speed is used as spacing.
 function timetable(c,d,seed,kind){
  const base=kind==='flecks'?c.flecks:c.flecks*VAPOR_RATE;
  if(!base)return [];
  const N=2048,dt=d/N,integral=new Float64Array(N+1);
  // Shared motion primitive instead of a local cosine: 1 + .5 cos is
  // breathing center 1, amplitude .5. pulseRate 0 is the constant average.
  // The 3600 s contract cap is only reachable below 1/3600 Hz; the bounded
  // drift is recorded in docs/research/motion-principles-audit.md.
  const breath=c.pulseRate?M.breathing({periodSeconds:Math.min(3600,1/c.pulseRate),center:1,amplitude:.5,phaseCycles:0}):null;
  for(let i=1;i<=N;i++){const t=(i-.5)*dt,rate=base*(breath?breath.sample(t).value:1.5);integral[i]=integral[i-1]+rate*dt;}
  const count=Math.floor(integral[N]+EPS);if(count>MAX_EVENTS)fail('event budget');const slots=[];
  for(let k=0;k<count;k++){const target=k+.5;let lo=0,hi=N;while(hi-lo>1){const m=(lo+hi)>>1;if(integral[m]<target)lo=m;else hi=m;}slots.push((lo+(target-integral[lo])/Math.max(EPS,integral[hi]-integral[lo]))*dt);}
  const out=[];
  for(let i=0;i<slots.length;i++){const t=slots[i],prev=slots[i-1]??(c.mode==='loop'?slots.at(-1)-d:0),next=slots[i+1]??(c.mode==='loop'?slots[0]+d:d),span=Math.max(0,Math.min(t-prev,next-t));out.push({id:i,time:clamp(t+(rand(seed,i,1)*2-1)*c.timeJitter*span,0,d-EPS)});}
  return out;
 }
 // The spacing window must stay open: spacing-core clamps every distribution
 // and jitter multiplier into [minSpacing,maxSpacing], so a pinned gap erases
 // both Blueprint parameters. The widest allowed jitter sets the window.
 function placement(c,path,seed){const spread=ranges.spatialJitter[1],r=S.createSpatialPlacement({path,baseSpacingPx:c.fleckGap,minSpacing:Math.max(.25,c.fleckGap*(1-spread)),maxSpacing:c.fleckGap*(1+spread),mode:c.distribution,jitter:c.spatialJitter,seed,maxPoints:4096,tolerancePx:.0625});const points=r.points.slice();if(!points.length){const p=S.pointAtDistance(r.table,0);points.push({...p,index:0,normalizedDistance:0});}return {length:r.table.length,errorBound:r.table.errorBound,points};}
 function mesh(path,width,spacing){const r=P.buildRibbon({path,width:{start:width,middle:width,end:width,curve:null,minVisiblePx:0},quality:'high',sampleSpacingPx:spacing,tolerancePx:.0625,miterLimit:1.5});return {positions:Array.from(r.positions),uvs:Array.from(r.uvs),indices:Array.from(r.indices),sections:r.samples.map(s=>({x:s.x,y:s.y,distance:s.distance,width:s.width})),length:r.table.length};}
 const active=l=>l.enabled&&l.visible&&l.opacity>0;
 function peak(events,life,d,loop){if(loop&&life>=d)return events.length;const edges=[];for(const e of events){const end=e.time+life;edges.push([e.time,1],[Math.min(d,end),-1]);if(loop&&end>d)edges.push([0,1],[end-d,-1]);}edges.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let n=0,max=0;for(const [,delta] of edges){n+=delta;max=Math.max(max,n);}return max;}
 function liveAge(t,birth,life,d,loop){const end=birth+life;if(t>=birth){if(!(loop&&life>=d)&&t>=end)return null;return t-birth;}if(!loop||life<d&&t>=end-d)return null;return Math.max(0,t-(birth-d));}
 function compile(input){
  const c=normalize(input),loop=c.mode==='loop',duration=c.durationFrames/FPS,path=perimeter(c.auraRadius),table=S.buildArcTable(path,{tolerancePx:.0625}),plans=[];let events=0,primitiveBound=0,vertexBound=0;
  for(const e of c.emitters){const plan={id:e.id,layers:{}};for(const k of LAYERS){const l=e.layers[k];if(!e.enabled||!active(l)){plan.layers[k]={events:[],points:[],primitiveBound:0,vertexBound:0};continue;}
   if(k==='halo'){const spacing=Math.max(6,table.length/128),ring=mesh(path,1+4*c.haloSoftness,spacing),glow=c.glowStrength?mesh(path,1+4*c.haloSoftness+16*c.glowStrength,spacing):null;const rows=[ring,glow].filter(Boolean);plan.layers[k]={halo:ring,glow,events:[],points:[],primitiveBound:rows.length,vertexBound:rows.reduce((n,m)=>n+m.positions.length/2,0)};}
   else{const spark=k==='flecks',life=spark?FLECK_LIFE:VAPOR_LIFE,seed=seedOf(c.seed,l.seed),list=timetable(c,duration,seed,k),p=placement(c,path,seed);events+=list.length;if(events>MAX_EVENTS)fail('whole effect event budget');
    const rows=list.map(ev=>{const q=p.points[(Math.floor(rand(seed,0,17)*p.points.length)+ev.id)%p.points.length];return {...ev,distance:q.distance,x:q.x,y:q.y,angle:q.angle};});
    const concurrency=peak(rows,life,duration,loop);
    // Plan points are the ring anchors in the emitter's world frame whenever
    // the anchor resolves without a pose; sample events stay emitter-local
    // because sample() applies the pose transform itself.
    const w=pose(e,l,k,undefined),points=w?p.points.map(q=>({...q,x:q.x+w.x,y:q.y+w.y})):p.points;
    plan.layers[k]={events:rows,points,length:p.length,errorBound:p.errorBound,life,primitiveBound:concurrency,vertexBound:0};
   }
   primitiveBound+=plan.layers[k].primitiveBound;vertexBound+=plan.layers[k].vertexBound;if(primitiveBound>BUDGETS[c.quality]||vertexBound>MAX_VERTICES)fail('whole effect live budget');
  }plans.push(plan);}
  const meta=freeze({frames:c.durationFrames,duration,loop,perimeterLength:table.length,errorBound:table.errorBound,nominalFleckRate:c.flecks,eventCount:events,primitiveBound,vertexBound,plans});
  function pose(e,l,k,poses){const a=l.anchor.type==='inherit'?e.anchor:l.anchor,id=l.anchor.type==='inherit'?e.id:e.id+':'+k,b=a.type==='world'?{x:a.x,y:a.y,rotation:a.rotation,scale:1}:poses?.[id];if(!b||![b.x,b.y,b.rotation,b.scale].every(Number.isFinite)||b.scale<=0||b.scale>100)return null;const r=b.rotation*RAD;return {x:b.x+b.scale*(l.x*Math.cos(r)-l.y*Math.sin(r)),y:b.y+b.scale*(l.x*Math.sin(r)+l.y*Math.cos(r)),rotation:b.rotation+l.rotation,scale:b.scale};}
  function sample(seconds,poses){num(seconds,'sample time',0,3600);const out={emitters:[],halo:[],flecks:[],vapor:[]};let vertices=0;
   for(let i=0;i<c.emitters.length;i++){const e=c.emitters[i],summary={id:e.id,layers:{}};out.emitters.push(summary);for(const k of LAYERS){const l=e.layers[k],p=meta.plans[i].layers[k],b=pose(e,l,k,poses);summary.layers[k]={origin:b?{x:b.x,y:b.y}:null};if(!e.enabled||!active(l)||!b)continue;
    const raw=seconds-l.delayFrames/FPS,t=loop?loopSeconds(seconds,c.durationFrames,l.delayFrames):raw,end=(c.durationFrames-1)/FPS;if(!loop&&(t<0||t>=end||seconds>=end))continue;const u=t/duration,env=loop?1:Math.min(clamp(t*FPS/2,0,1),clamp((end-seconds)*FPS/8,0,1)),theta=b.rotation*RAD,co=Math.cos(theta),si=Math.sin(theta),xy=(x,y)=>[b.x+b.scale*(x*co-y*si),b.y+b.scale*(x*si+y*co)];
    const emitMesh=(m,color,id,scale=1)=>{if(!m||color[3]<=0)return;const positions=[];for(let j=0;j<m.positions.length;j+=2)positions.push(...xy(m.positions[j]*scale,m.positions[j+1]*scale));vertices+=positions.length/2;out[k].push({kind:'ribbon',id,emitterId:e.id,blend:l.blend,order:l.order,positions,uvs:m.uvs,indices:m.indices,rgba:color});};
    if(k==='halo'){const tri=1-Math.abs(2*u-1),color=K.sample(c.palettes.halo,tri),thickness=C.evaluate(c.curves.ringThickness,u),factor=C.evaluate(c.curves.auraGlow,u)*c.glowStrength*env*l.opacity;emitMesh(p.glow,[...color.slice(0,3),clamp(color[3]*factor*.25,0,1)],'glow',thickness);emitMesh(p.halo,[...color.slice(0,3),clamp(color[3]*factor,0,1)],'halo',thickness);continue;}
    for(const ev of p.events){const age=liveAge(t,ev.time,p.life,duration,loop);if(age===null)continue;const f=clamp(age/p.life,0,1),color=K.sample(c.palettes[k],f);color[3]*=C.evaluate(c.curves.fleckAlpha,f)*env*l.opacity;if(color[3]<=0)continue;
     if(k==='flecks'){const [x,y]=xy(ev.x,ev.y);out.flecks.push({kind:'disc',id:ev.id,emitterId:e.id,blend:l.blend,order:l.order,x,y,radius:c.particleSize*b.scale*(1-.5*f),rgba:color});}
     else{const d=Math.hypot(ev.x,ev.y)||1,[x,y]=xy(ev.x+ev.x/d*age*VAPOR_DRIFT,ev.y+ev.y/d*age*VAPOR_DRIFT);out.vapor.push({kind:'disc',id:ev.id,emitterId:e.id,blend:l.blend,order:l.order,x,y,radius:c.particleSize*1.8*b.scale*(1+.8*f),rgba:color});}
    }
   }}
   if(out.halo.length+out.flecks.length+out.vapor.length>primitiveBound||vertices>vertexBound)fail('sample exceeded compiled budget');return out;
  }
  return Object.freeze({settings:c,meta,sample});
 }
 return {VERSION:1,FPS,LAYERS,BUDGETS,MAX_EVENTS,MAX_VERTICES,FLECK_LIFE,VAPOR_LIFE,defaults,newEmitter,normalize,compile,loopSeconds};
});
