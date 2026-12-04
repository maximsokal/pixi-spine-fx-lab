// ICE-03/ELEC-01 L01 - deterministic Lightning Strike, no renderer or browser ownership.
(function(root,make){
 'use strict';
 const load=(name,path)=>root[name]||(typeof require==='function'?require(path):null);
 const api=Object.freeze(make(load('FxCurves','../../template/src/curve-core.js'),load('FxSpacing','../../template/src/spacing-core.js'),load('FxPath','../../template/src/path-core.js'),load('FxColors','../../template/src/color-core.js')));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxLightningStrike=api;
})(globalThis,function(C,S,P,K){
 'use strict';
 if(!C||!S||!P||!K)throw Error('Lightning Strike dependencies');
 const FPS=60,TAU=2*Math.PI,RAD=Math.PI/180,EPS=1e-8,MAX_EVENTS=4096,MAX_VERTICES=8192,MAX_LINK=1024,MAX_SEGMENTS=64,LAYERS=Object.freeze(['bolt','branches','impact']),BUDGETS=Object.freeze({low:120,balanced:300,high:600});
 const SMOOTHNESS=.2,BRANCH_LENGTH=36,BRANCH_WIDTH_RATIO=.45,CONTACT_FRAME=2,FADE_FRAMES=8;
 const LIFE=Object.freeze({bolt:8/60,branches:10/60,impact:14/60});
 const fail=m=>{throw RangeError('Lightning Strike: '+m);},clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),mod=(v,n)=>((v%n)+n)%n;
 function exact(o,keys,k){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(x=>!Object.hasOwn(o,x)))fail(k);}
 function dense(v){if(Array.isArray(v)){for(let i=0;i<v.length;i++){if(!Object.hasOwn(v,i))fail('sparse array');dense(v[i]);}}else if(v&&typeof v==='object')Object.values(v).forEach(dense);}
 function num(v,k,a,b,i=false){if(!Number.isFinite(v)||v<a||v>b||i&&!Number.isInteger(v))fail(k);return v;}
 function choice(v,k,values){if(!values.includes(v))fail(k);return v;}
 function bool(v,k){if(typeof v!=='boolean')fail(k);return v;}
 function freeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
 function rand(seed,i,salt){let n=seed^Math.imul(i+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b);n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967296;}
 const specs={
  boltBrightness:['boltBrightness','effectTime','normalized-duration','multiplier',[0,1],[[0,0],[.1,1],[.45,.7],[1,0]]],
  mainWidthTaper:['widthMultiplier','pathPosition','normalized-path','normalized',[0,1],[[0,.7],[.25,1],[.75,.75],[1,.1]]],
  branchDensity:['branchDensity','pathPosition','normalized-path','normalized',[0,1],[[0,.1],[.4,1],[1,.3]]]
 };
 function curve(k){const [parameterKey,domain,inputUnit,valueUnit,valueRange,keys]=specs[k];return C.normalize({schemaVersion:1,parameterKey,domain,inputUnit,valueUnit,valueRange,inputRange:[0,1],defaultValue:keys[0][1],clamp:'hold',monotonic:false,keys:keys.map(([x,y],i)=>({id:'k'+i,x,y,mode:'linear'}))});}
 // Blueprint default stops #FFFFFF -> #A8E9FF -> #4669FF. The pinned color
 // core exposes particleAge/effectTime only, so path-domain stops are sampled
 // by primitive lifetime like the model chain-lightning implementation.
 function palette(k){return K.normalize({schemaVersion:1,parameterKey:k+'Palette',domain:'particleAge',inputUnit:'normalized-lifetime',space:'srgb',clamp:'hold',stops:[{id:'head',position:0,rgba:[255,255,255,1]},{id:'mid',position:.5,rgba:[168,233,255,.9]},{id:'end',position:1,rgba:[70,105,255,.8]}]});}
 function anchor(x=156,y=256){return {type:'world',space:'world',name:'',slot:'',x,y,rotation:0};}
 function newTarget(id='end',x=356,y=256,seed=9173){return {id,enabled:true,anchor:anchor(x,y),x:0,y:0,delayFrames:0,seed,layers:Object.fromEntries(LAYERS.map((k,i)=>[k,{enabled:true,visible:true,x:0,y:0,delayFrames:0,seed:seed+i,opacity:1,blend:'add',order:'front'}]))};}
 const ranges={durationFrames:[12,40,true],boltLength:[20,600],branchCount:[0,35,true],baseWidth:[1,24],segmentGap:[2,60],branchSpread:[0,170],jitter:[0,1],flickerFrequency:[0,60],branchMinGap:[1,120],timeJitter:[0,.45]};
 function defaults(){return {schemaVersion:1,mode:'oneShot',quality:'balanced',durationFrames:40,boltLength:200,branchCount:7,baseWidth:5,segmentGap:10,branchSpread:55,jitter:.5,flickerFrequency:14,branchMinGap:20,timeJitter:0,seed:9173,distribution:'even',curves:Object.fromEntries(Object.keys(specs).map(k=>[k,curve(k)])),palettes:Object.fromEntries(LAYERS.map(k=>[k,palette(k)])),source:anchor(),target:newTarget()};}
 function normalizeAnchor(a){exact(a,['type','space','name','slot','x','y','rotation'],'anchor');choice(a.type,'anchor type',['world','skeleton','bone','slot','attachment']);choice(a.space,'anchor space',['world','local']);if(a.type==='world'&&a.space!=='world')fail('anchor space');for(const k of ['name','slot'])if(typeof a[k]!=='string'||a[k].length>256)fail('anchor name');if(['bone','slot','attachment'].includes(a.type)&&!a.name.trim()||a.type==='attachment'&&!a.slot.trim())fail('anchor identity');return {...a,x:num(a.x,'anchor x',-10000,10000),y:num(a.y,'anchor y',-10000,10000),rotation:num(a.rotation,'anchor rotation',-360,360)};}
 function normalize(input){
  exact(input,Object.keys(defaults()),'preset shape');dense(input);if(input.schemaVersion!==1||input.mode!=='oneShot')fail('version/mode');
  const o={schemaVersion:1,mode:'oneShot'};for(const [k,r] of Object.entries(ranges))o[k]=num(input[k],k,...r);
  o.quality=choice(input.quality,'quality',Object.keys(BUDGETS));o.distribution=choice(input.distribution,'distribution',['even','random','stratified','clustered']);o.seed=num(input.seed,'seed',-2147483648,2147483647,true);
  exact(input.curves,Object.keys(specs),'curves');o.curves={};for(const k of Object.keys(specs)){const c=C.normalize(input.curves[k]),d=curve(k);for(const f of ['parameterKey','domain','inputUnit','valueUnit','clamp','monotonic'])if(c[f]!==d[f])fail('curve binding '+k);if(c.valueRange.some((v,i)=>v!==d.valueRange[i]))fail('curve range');o.curves[k]=c;}
  exact(input.palettes,LAYERS,'palettes');o.palettes=Object.fromEntries(LAYERS.map(k=>{const p=K.normalize(input.palettes[k]),d=palette(k);if(p.parameterKey!==d.parameterKey||p.domain!==d.domain||p.inputUnit!==d.inputUnit)fail('palette binding');return [k,p];}));
  o.source=normalizeAnchor(input.source);const t=input.target;exact(t,['id','enabled','anchor','x','y','delayFrames','seed','layers'],'target');if(t.id!=='end')fail('target id');exact(t.layers,LAYERS,'layers');
  o.target={id:'end',enabled:bool(t.enabled,'target enabled'),anchor:normalizeAnchor(t.anchor),x:num(t.x,'offset x',-10000,10000),y:num(t.y,'offset y',-10000,10000),delayFrames:num(t.delayFrames,'target delay',0,120,true),seed:num(t.seed,'target seed',-2147483648,2147483647,true),layers:Object.fromEntries(LAYERS.map(k=>{const l=t.layers[k];exact(l,['enabled','visible','x','y','delayFrames','seed','opacity','blend','order'],'layer');return [k,{enabled:bool(l.enabled,k),visible:bool(l.visible,k),x:num(l.x,k,-10000,10000),y:num(l.y,k,-10000,10000),delayFrames:num(l.delayFrames,k,0,120,true),seed:num(l.seed,k,-2147483648,2147483647,true),opacity:num(l.opacity,k,0,1),blend:choice(l.blend,k,['normal','add']),order:choice(l.order,k,['behind','front'])}];}))};return freeze(o);
 }
 const active=l=>l.enabled&&l.visible&&l.opacity>0;
 // Jagged polyline between the anchors. boltLength caps the sampled span (so it
 // drives segment density) and segmentGap is the nominal segment length.
 function linkPath(a,b,c,seed,ordinal){
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);if(d<EPS||d>MAX_LINK)return null;
  const span=Math.min(d,c.boltLength),n=Math.min(MAX_SEGMENTS,Math.max(1,Math.ceil(span/c.segmentGap))),points=[[a.x,a.y]];
  for(let i=1;i<n;i++){const u=i/n,off=(rand(seed,ordinal,i)*2-1)*c.jitter*Math.min(c.segmentGap,d/n)*.45;points.push([a.x+dx*u-dy/d*off,a.y+dy*u+dx/d*off]);}
  points.push([b.x,b.y]);
  const path={schemaVersion:1,closed:false,segments:points.slice(1).map((b,i)=>{const a=points[i];return {p0:a,p1:a.map((v,j)=>v+(b[j]-v)/3),p2:a.map((v,j)=>v+(b[j]-v)*2/3),p3:b};})};
  return P.smoothPath(path,SMOOTHNESS);
 }
 const width=c=>({start:c.baseWidth,middle:c.baseWidth,end:c.baseWidth,curve:c.curves.mainWidthTaper,minVisiblePx:0});
 function mesh(r){return {positions:Array.from(r.positions),uvs:Array.from(r.uvs),indices:Array.from(r.indices),sections:r.samples.map(s=>({x:s.x,y:s.y,distance:s.distance,width:s.width})),length:r.table.length,errorBound:r.table.errorBound};}
 function pose(a,id,poses,x=0,y=0){const b=a.type==='world'?{x:a.x,y:a.y,rotation:a.rotation,scale:1}:poses?.[id];if(!b||![b.x,b.y,b.rotation,b.scale].every(Number.isFinite)||b.scale<=0||b.scale>100)return null;const r=b.rotation*RAD,p={x:b.x+b.scale*(x*Math.cos(r)-y*Math.sin(r)),y:b.y+b.scale*(x*Math.sin(r)+y*Math.cos(r)),rotation:b.rotation,scale:b.scale};return Math.abs(p.x)<=1e6&&Math.abs(p.y)<=1e6?p:null;}
 function offset(b,l){return pose({type:'bone'},'layer',{layer:b},l.x,l.y);}
 function events(c,end){
  const list=[{id:0,time:CONTACT_FRAME/60}];
  if(c.flickerFrequency>0&&end-CONTACT_FRAME/60>0){
   const schedule=S.createTemporalSchedule({schemaVersion:1,mode:'custom',frequencySource:'rate',baseRate:c.flickerFrequency,interval:1/c.flickerFrequency,duration:end-CONTACT_FRAME/60,minInterval:1/FPS,jitter:c.timeJitter,seed:c.seed,maxEvents:MAX_EVENTS,rateCurve:null,intervalCurve:null});
   if(schedule.capped)fail('event budget');
   for(const ev of schedule.events)if(ev.time>EPS&&CONTACT_FRAME/60+ev.time<end)list.push({id:ev.index+1,time:CONTACT_FRAME/60+ev.time});
  }
  return list;
 }
 function compile(input){
  const c=normalize(input),end=(c.durationFrames-1)/FPS,duration=c.durationFrames/FPS,all=events(c,end),plans=[],sweep=[];
  if(all.length>MAX_EVENTS)fail('whole effect event budget');
  const span=Math.min(MAX_LINK,c.boltLength),boltVertices=2*(Math.ceil(span/c.segmentGap)+MAX_SEGMENTS+3),branchVertices=2*(Math.ceil(BRANCH_LENGTH/c.segmentGap)+5);
  const cap={bolt:{primitives:1,vertices:boltVertices},branches:{primitives:Math.max(0,c.branchCount),vertices:Math.max(0,c.branchCount)*branchVertices},impact:{primitives:1,vertices:4}};
  const layers={};
  for(const k of LAYERS){const l=c.target.layers[k],list=c.target.enabled&&active(l)?all.map(e=>({...e,time:e.time+l.delayFrames/FPS})).filter(e=>e.time<end):[],life=LIFE[k];layers[k]={events:list,life,...cap[k]};for(const e of list){const stop=Math.min(end,e.time+life);sweep.push([e.time,cap[k].primitives,cap[k].vertices],[stop,-cap[k].primitives,-cap[k].vertices]);}}
  sweep.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);let pc=0,vc=0,primitiveBound=0,vertexBound=0;for(const [,p,v] of sweep){pc+=p;vc+=v;primitiveBound=Math.max(primitiveBound,pc);vertexBound=Math.max(vertexBound,vc);}
  if(primitiveBound>BUDGETS[c.quality]||vertexBound>MAX_VERTICES)fail('whole effect live budget');
  plans.push({id:'end',from:'start',edge:'start>end',contactFrame:CONTACT_FRAME+c.target.delayFrames,contact:(CONTACT_FRAME+c.target.delayFrames)/60,events:all});
  const meta=freeze({frames:c.durationFrames,duration,loop:false,eventCount:all.length,primitiveBound,vertexBound,plans,layers,capacity:cap,maxLink:MAX_LINK});
  function sample(seconds,poses){
   num(seconds,'sample time',0,3600);const start=pose(c.source,'start',poses),endPose=c.target.enabled?pose(c.target.anchor,'end',poses,c.target.x,c.target.y):null,out={start,end:endPose,bolt:[],branches:[],impact:[],missing:[],capacityExceeded:[]};let vertices=0;
   if(!start)out.missing.push('start');if(c.target.enabled&&!endPose)out.missing.push('end');
   if(seconds<0||seconds>=end)return out;
   const fade=clamp((end-seconds)*FPS/FADE_FRAMES,0,1),u=clamp(seconds/duration,0,1),brightness=C.evaluate(c.curves.boltBrightness,u);
   if(!endPose)return out;
   const cache=new Map();
   function geometry(ev){if(cache.has(ev.id))return cache.get(ev.id);let result=null;
    if(start){const dist=Math.hypot(endPose.x-start.x,endPose.y-start.y);if(dist>MAX_LINK){if(!out.capacityExceeded.includes('start>end'))out.capacityExceeded.push('start>end');}else if(dist>EPS){const path=linkPath(start,endPose,c,c.target.seed^c.seed^c.target.layers.bolt.seed,ev.id),table=S.buildArcTable(path,{tolerancePx:.0625});if(table.length<=MAX_LINK)result={path,table};else if(!out.capacityExceeded.includes('start>end'))out.capacityExceeded.push('start>end');}}
    cache.set(ev.id,result);return result;
   }
   for(const k of LAYERS){const l=c.target.layers[k],p=meta.layers[k],origin=offset(endPose,l);if(!origin)continue;const seed=l.seed^c.target.seed^c.seed;
    for(const ev of p.events){const age=seconds-ev.time;if(age<0||age>=p.life)continue;const f=age/p.life,rgba=K.sample(c.palettes[k],f);rgba[3]=clamp(rgba[3]*(1-f)*fade*l.opacity*brightness,0,1);if(rgba[3]<=0)continue;
     const id='end:'+ev.id,common={emitterId:'end',blend:l.blend,order:l.order,rgba};
     if(k==='impact'){vertices+=4;out.impact.push({...common,kind:'disc',id:id+':impact',x:origin.x,y:origin.y,radius:c.baseWidth*2.5*(1+.35*f)});continue;}
     const g=geometry(ev);if(!g)continue;
     if(k==='bolt'){const m=mesh(P.buildRibbon({path:g.path,width:width(c),quality:'high',sampleSpacingPx:c.segmentGap,tolerancePx:.0625}));if(m.positions.length){vertices+=m.positions.length/2;out.bolt.push({...common,kind:'ribbon',id:id+':bolt',...m});}continue;}
     if(!c.branchCount)continue;
     // Branch starts sit on the bolt arc length. branchMinGap is the floor
     // (the Blueprint's "min gap") and the window opens up to the parameter's
     // declared 120 px ceiling, so the distribution mode can never be clamped
     // to one spacing. The Blueprint's normalized jitter is clamped into the
     // spacing contract's [0,.45] jitter bound and varies that window.
     const branchJitter=Math.min(c.jitter,.45),branchMaxGap=Math.max(ranges.branchMinGap[1],c.branchMinGap*(1+branchJitter));
     const placement=S.createSpatialPlacement({path:g.path,baseSpacingPx:c.branchMinGap,minSpacing:c.branchMinGap,maxSpacing:branchMaxGap,mode:c.distribution,jitter:branchJitter,seed,maxPoints:4096,tolerancePx:.0625});
     const candidates=placement.points.filter(q=>q.distance>EPS&&q.distance<g.table.length-EPS&&rand(seed,ev.id,200+q.index)<C.evaluate(c.curves.branchDensity,q.distance/g.table.length)).slice(-c.branchCount);
     for(let j=0;j<candidates.length;j++){const q=candidates[j],angle=(rand(seed,ev.id,20+j)*2-1)*c.branchSpread*RAD,tip=[BRANCH_LENGTH*Math.cos(angle),BRANCH_LENGTH*Math.sin(angle)],path={schemaVersion:1,closed:false,segments:[{p0:[q.x,q.y],p1:[q.x+tip[0]/3,q.y+tip[1]/3],p2:[q.x+tip[0]*2/3,q.y+tip[1]*2/3],p3:[q.x+tip[0],q.y+tip[1]]}]},m=mesh(P.buildRibbon({path,width:{start:c.baseWidth*BRANCH_WIDTH_RATIO,middle:c.baseWidth*BRANCH_WIDTH_RATIO,end:c.baseWidth*BRANCH_WIDTH_RATIO,curve:c.curves.mainWidthTaper,minVisiblePx:0},quality:'high',sampleSpacingPx:Math.max(2,BRANCH_LENGTH/8),tolerancePx:.0625}));
      if(m.positions.length){vertices+=m.positions.length/2;out.branches.push({...common,kind:'ribbon',id:id+':branch-'+j,...m});}}
    }
   }
   if(out.bolt.length+out.branches.length+out.impact.length>primitiveBound||vertices>vertexBound)fail('sample exceeded compiled budget');return out;
  }
  return Object.freeze({settings:c,meta,sample});
 }
 return {VERSION:1,FPS,LAYERS,BUDGETS,MAX_EVENTS,MAX_VERTICES,MAX_LINK,LIFE,defaults,newTarget,normalize,compile};
});
