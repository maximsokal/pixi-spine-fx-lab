// EARTH-03 G01: pure compiled ground cracks; 60 Hz authored one-shot.
(function(root,factory){
 const api=Object.freeze(factory(
  root.FxCurves||(typeof require==='function'?require('../../template/src/curve-core.js'):null),
  root.FxSpacing||(typeof require==='function'?require('../../template/src/spacing-core.js'):null),
  root.FxPath||(typeof require==='function'?require('../../template/src/path-core.js'):null),
  root.FxColors||(typeof require==='function'?require('../../template/src/color-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxGroundCracks=api;
})(globalThis,function(C,S,P,K){
 'use strict';
 if(!C||!S||!P||!K)throw Error('Ground Cracks requires curves, spacing, path and colors');
 const VERSION=1,FPS=60,FRAMES=40,END=39/FPS,TAU=2*Math.PI,RAD=Math.PI/180,MAX_EVENTS=4096,MAX_VERTICES=8192,MAX_BRANCHES=8;
 const LAYERS=Object.freeze(['primary','branches','dust']),BUDGETS=Object.freeze({low:120,balanced:300,high:600});
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),fail=m=>{throw RangeError('EARTH-03 '+m);};
 const finite=(v,k,a,b,i=false)=>{if(typeof v!=='number'||!Number.isFinite(v)||v<a||v>b||(i&&!Number.isInteger(v)))fail('invalid '+k);return v;};
 const choice=(v,k,a)=>{if(!a.includes(v))fail('invalid '+k);return v;},bool=(v,k)=>{if(typeof v!=='boolean')fail('invalid '+k);return v;};
 function shape(v,keys,k){if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==keys.length||keys.some(n=>!Object.hasOwn(v,n)))fail('invalid '+k+' fields');}
 function dense(v){if(Array.isArray(v)){for(let i=0;i<v.length;i++){if(!Object.hasOwn(v,i))fail('sparse array');dense(v[i]);}}else if(v&&typeof v==='object'){for(const x of Object.values(v))dense(x);}}
 function freeze(v){if(v&&typeof v==='object'&&!Object.isFrozen(v)){Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
 function rand(seed,index,salt){let x=seed^Math.imul(index+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b);x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296;}
 const ranges={mainBranches:[1,20,true],crackWidth:[.5,25],totalReach:[10,450],branchProbability:[0,1],angularSpread:[0,360],edgeIrregularity:[0,1],segmentGap:[1,60],branchMinGap:[1,120],spatialJitter:[0,.45],timeJitter:[0,.45],seed:[-2147483648,2147483647,true]};
 const layerRanges={x:[-10000,10000],y:[-10000,10000],rotation:[-360,360],opacity:[0,1],delayFrames:[0,120,true],seed:[-2147483648,2147483647,true]};
 const specs={
  crackGrowth:['crackGrowth','effectTime','normalized-duration','normalized',[0,1],[[0,0],[.4,.8],[1,1]]],
  widthTaper:['widthTaper','pathPosition','normalized-path','normalized',[0,1],[[0,1],[.55,.7],[1,.05]]],
  branchDensity:['branchDensity','pathPosition','normalized-path','normalized',[0,1],[[0,0],[.45,.7],[1,.2]]]
 };
 function curve(k){const [parameterKey,domain,inputUnit,valueUnit,valueRange,points]=specs[k];return C.normalize({schemaVersion:1,parameterKey,domain,inputUnit,valueUnit,inputRange:[0,1],valueRange:valueRange.slice(),defaultValue:points[0][1],clamp:'hold',monotonic:k==='crackGrowth',keys:points.map(([x,y],i)=>({id:'k'+i,x,y,mode:'linear'}))});}
 function palette(k){const domain=k==='dust'?'particleAge':'effectTime';return K.normalize({schemaVersion:1,parameterKey:k+'Color',domain,inputUnit:k==='dust'?'normalized-lifetime':'normalized-duration',space:'srgb',clamp:'hold',stops:[{id:'start',position:0,rgba:[88,75,66,1]},{id:'end',position:1,rgba:[207,154,99,1]}]});}
 const anchor=(type='world')=>({type,name:'',slot:''});
 function layer(k,order,seed){return {id:k,enabled:true,visible:true,x:0,y:0,rotation:0,opacity:1,delayFrames:0,seed,blend:'normal',order,anchor:anchor('inherit')};}
 function defaults(){return {schemaVersion:1,mode:'oneShot',durationFrames:FRAMES,quality:'balanced',seed:1187,mainBranches:5,crackWidth:4,totalReach:170,branchProbability:.35,angularSpread:140,edgeIrregularity:.45,segmentGap:12,branchMinGap:20,spatialJitter:.15,timeJitter:0,distribution:'even',
  impact:{id:'impact',x:256,y:256,rotation:0,anchor:anchor()},
  layers:{primary:layer('primary','front',41),branches:layer('branches','front',138),dust:layer('dust','behind',235)},
  curves:Object.fromEntries(Object.keys(specs).map(k=>[k,curve(k)])),palettes:Object.fromEntries(LAYERS.map(k=>[k,palette(k)]))};}
 function normAnchor(a,layer){shape(a,['type','name','slot'],'anchor');choice(a.type,'anchor type',['world','local','bone','slot','attachment',...(layer?['inherit']:[])]);if(typeof a.name!=='string'||typeof a.slot!=='string'||a.name.length>256||a.slot.length>256)fail('anchor name');if(['bone','slot','attachment'].includes(a.type)?!a.name.trim():a.name!=='' )fail('anchor name');if(a.type==='attachment'?!a.slot.trim():a.slot!=='')fail('anchor slot');return {...a};}
 function transform(v){return {x:finite(v.x,'x',-10000,10000),y:finite(v.y,'y',-10000,10000),rotation:finite(v.rotation,'rotation',-360,360)};}
 function normalize(input){
  const d=defaults();shape(input,Object.keys(d),'preset');dense(input);
  if(input.schemaVersion!==VERSION||input.mode!=='oneShot'||input.durationFrames!==FRAMES)fail('version/mode/duration');
  const c={...d};for(const [k,v] of Object.entries(ranges))c[k]=finite(input[k],k,...v);
  c.quality=choice(input.quality,'quality',Object.keys(BUDGETS));c.distribution=choice(input.distribution,'distribution',['even','random','clustered']);
  shape(input.impact,Object.keys(d.impact),'impact');if(input.impact.id!=='impact')fail('impact id');c.impact={id:'impact',...transform(input.impact),anchor:normAnchor(input.impact.anchor,false)};
  shape(input.layers,LAYERS,'layers');c.layers={};
  for(const k of LAYERS){const l=input.layers[k];shape(l,Object.keys(d.layers[k]),k);if(l.id!==k)fail('layer id');const t={};for(const [n,r] of Object.entries(layerRanges))t[n]=finite(l[n],n,...r);c.layers[k]={id:k,enabled:bool(l.enabled,k),visible:bool(l.visible,k),...transform(l),opacity:t.opacity,delayFrames:t.delayFrames,seed:t.seed,blend:choice(l.blend,'blend',['normal','add']),order:choice(l.order,'order',['behind','front']),anchor:normAnchor(l.anchor,true)};}
  shape(input.curves,Object.keys(specs),'curves');c.curves={};
  for(const k of Object.keys(specs)){const x=C.normalize(input.curves[k]),b=d.curves[k];for(const p of ['parameterKey','domain','inputUnit','valueUnit','clamp','monotonic'])if(x[p]!==b[p])fail('curve binding '+k);if(x.valueRange.some((v,i)=>v!==b.valueRange[i]))fail('curve range '+k);if(k==='crackGrowth'&&(x.keys[0].y!==0||x.keys.at(-1).y!==1))fail('growth endpoints');c.curves[k]=x;}
  shape(input.palettes,LAYERS,'palettes');c.palettes={};
  for(const k of LAYERS){const p=K.normalize(input.palettes[k]),b=d.palettes[k];if(p.parameterKey!==b.parameterKey||p.domain!==b.domain||p.inputUnit!==b.inputUnit)fail('palette binding '+k);c.palettes[k]=p;}
  return freeze(c);
 }
 const active=l=>l.enabled&&l.visible&&l.opacity>0;
 const rotation=(x,y,a)=>[Math.cos(a)*x-Math.sin(a)*y,Math.sin(a)*x+Math.cos(a)*y];
 const deg=a=>a*Math.PI/180;
 function invertGrowth(c,y){if(y<=0)return 0;if(y>=1)return 1;let lo=0,hi=1;for(let i=0;i<40;i++){const mid=(lo+hi)/2;if(C.evaluate(c.curves.crackGrowth,mid)<y)lo=mid;else hi=mid;}return (lo+hi)/2;}
 function front(c,path,t){return path.length*C.evaluate(c.curves.crackGrowth,clamp((t-path.growthStart)/END,0,1));}
 function polyline(points){return {schemaVersion:1,closed:false,segments:points.slice(1).map((b,i)=>{const a=points[i];return {p0:[a[0],a[1]],p1:[a[0]+(b[0]-a[0])/3,a[1]+(b[1]-a[1])/3],p2:[a[0]+(b[0]-a[0])*2/3,a[1]+(b[1]-a[1])*2/3],p3:[b[0],b[1]]};})};}
 function crackPath({seed,salt,x,y,angle,length,bend,step}){const points=[[x,y]];let a=angle,d=0,i=0;
  while(d<length-1e-9){const s=Math.min(step,length-d);a+=(rand(seed,salt*7919+i,11)-.5)*bend;const px=x+Math.cos(a)*s,py=y+Math.sin(a)*s;
   const nx=-Math.sin(a),ny=Math.cos(a),off=(rand(seed,salt*7919+i,12)-.5)*s*.5;
   x=px+nx*off;y=py+ny*off;d+=s;i++;points.push([x,y]);}
  return polyline(points);}
 function sampleGap(c){return c.segmentGap*(c.quality==='low'?2:c.quality==='high'?.5:1);}
 function pathStep(c){return clamp(sampleGap(c)*1.25,5,40);}
 function ribbon(c,path,width,seed,quality){return P.buildRibbon({path,width:{start:width,middle:width,end:width,minVisiblePx:0},quality,sampleSpacingPx:sampleGap(c),edgeIrregularity:c.edgeIrregularity,seed,curvatureSmoothing:.25});}
 function compile(input){
  const c=normalize(input),pSeed=c.seed,segGap=sampleGap(c),step=pathStep(c);
  const paths=[],segments={primary:[],branches:[],dust:[]},omitted={primary:0,branches:0,dust:0};
  const layerSeed=k=>(c.seed^c.layers[k].seed^({primary:0x51a3,branches:0x3c07,dust:0x7e2d}[k]))|0;
  const baseAngle=rand(pSeed,0,1)*360,spread=c.angularSpread;
  function direction(i,n){let f;
   if(n===1)f=0;
   else if(c.distribution==='even')f=i/(n-1);
   else if(c.distribution==='random')f=rand(pSeed,i,2);
   else f=clamp((i%3)/3+(rand(pSeed,i,2)-.5)*.15,0,1);
   return baseAngle+(f-.5)*spread;}
  function pushSegment(k,seg){if(!active(c.layers[k]))return;const e={...seg,born:seg.growthStart+invertGrowth(c,seg.d1/seg.length)*END};
   if(e.born>=END-1e-12){omitted[k]++;return;}segments[k].push(e);}
  function addRibbon(k,path,growthStart,parent,attachDistance,widthScale,seed,id){const r=ribbon(c,path,c.crackWidth*widthScale,seed,c.quality);
   const p={id,length:r.table.length,growthStart,layer:k};paths.push(p);
   for(let i=0;i<r.samples.length-1;i++){const a=r.samples[i],b=r.samples[i+1],u0=a.distance/p.length,u1=b.distance/p.length;
    pushSegment(k,{id:id+'-'+i,pathId:id,parent,attachDistance,d0:a.distance,d1:b.distance,u0,u1,length:p.length,growthStart,
     x0:a.x,y0:a.y,x1:b.x,y1:b.y,w0:a.width*C.evaluate(c.curves.widthTaper,u0),w1:b.width*C.evaluate(c.curves.widthTaper,u1)});}
   return {p,r};}
  for(let i=0;i<c.mainBranches;i++){
   const angle=direction(i,c.mainBranches),length=Math.max(segGap*2,c.totalReach*(.75+.5*rand(pSeed,i,3)));
   const path=crackPath({seed:layerSeed('primary'),salt:i+1,x:0,y:0,angle:angle*RAD,length,bend:(c.edgeIrregularity*14+c.spatialJitter*34)*RAD,step});
   const growthStart=c.timeJitter*rand(pSeed,i,7)*END*.5+c.layers.primary.delayFrames/FPS;
   const {r}=addRibbon('primary',path,growthStart,null,0,1,layerSeed('primary')^Math.imul(i+1,0x27d4eb2d),'primary-'+i);
   // Secondary branches attach in arc length with a minimum gap and density curve.
   let made=0;
   for(let k=1;made<MAX_BRANCHES;k++){const d=k*c.branchMinGap;if(d>=r.table.length)break;
    const u=d/r.table.length,prob=c.branchProbability*C.evaluate(c.curves.branchDensity,u);
    if(rand(layerSeed('branches'),i*4096+k,5)>=prob)continue;
    const at=S.pointAtDistance(r.table,d),tangent=at.tangent,blen=Math.min(c.totalReach*.55,r.table.length-d)*(.35+.5*rand(layerSeed('branches'),i*4096+k,6));
    if(blen<segGap*1.5)continue;
    const sign=rand(layerSeed('branches'),i*4096+k,7)<.5?1:-1,spreadB=(20+50*rand(layerSeed('branches'),i*4096+k,8))*RAD;
    const bpath=crackPath({seed:layerSeed('branches'),salt:1000+i*16+k,x:at.x,y:at.y,angle:Math.atan2(tangent.y,tangent.x)+sign*spreadB,length:blen,bend:(c.edgeIrregularity*18+c.spatialJitter*40)*RAD,step:Math.max(4,step*.7)});
    const parentTime=invertGrowth(c,d/r.table.length)*END+c.timeJitter*rand(layerSeed('branches'),i*4096+k,9)*END*.3+c.layers.branches.delayFrames/FPS;
    addRibbon('branches',bpath,parentTime,'primary-'+i,d,.35+.3*rand(layerSeed('branches'),i*4096+k,10),layerSeed('branches')^Math.imul(i*16+k+1,0x165667b1),'branches-'+i+'-'+made);
    made++;}}
  // Independent dust: ambient grit around the impact, decoupled from crack layers.
  const dustSeed=layerSeed('dust'),dustCount=c.quality==='low'?8:c.quality==='high'?24:16;
  for(let i=0;i<dustCount;i++){if(!active(c.layers.dust))break;
   const angle=(baseAngle+(rand(dustSeed,i,1)-.5)*spread)*RAD,dist=c.totalReach*(.12+.5*rand(dustSeed,i,2));
   const born=rand(dustSeed,i,3)*END*.75+c.layers.dust.delayFrames/FPS+c.timeJitter*(rand(dustSeed,i,4)-.5)*2/FPS;
   if(born>=END-1e-12){omitted.dust++;continue;}
   const x=Math.cos(angle)*dist,y=Math.sin(angle)*dist,vx=Math.cos(angle)*(8+18*rand(dustSeed,i,6)),vy=Math.sin(angle)*(8+18*rand(dustSeed,i,6));
   segments.dust.push({id:'dust-'+segments.dust.length,born,life:Math.min(.3+.25*rand(dustSeed,i,5),END-born),x,y,vx,vy,radius:4+7*rand(dustSeed,i,7)});}
  const counts=Object.fromEntries(LAYERS.map(k=>[k,segments[k].length])),count=Object.values(counts).reduce((a,b)=>a+b,0);
  if(count>MAX_EVENTS||count*4>MAX_VERTICES)fail('vertex/event budget exceeded');
  if(count>BUDGETS[c.quality])fail('quality primitive budget exceeded');
  const schedule=Object.fromEntries(LAYERS.map(k=>[k,segments[k].map(e=>freeze(k==='dust'?{id:e.id,born:e.born,life:e.life,radius:e.radius}:{id:e.id,born:e.born,pathId:e.pathId,parent:e.parent,attachDistance:e.attachDistance,d0:e.d0,d1:e.d1,u0:e.u0,u1:e.u1,width0:e.w0,width1:e.w1}))]));
  const meta=freeze({frames:FRAMES,fps:FPS,mode:c.mode,authoredDuration:FRAMES/FPS,terminalSeconds:END,schedule,counts,omitted,primitiveBound:count,vertexBound:count*4,limit:BUDGETS[c.quality],maxEvents:MAX_EVENTS,maxVertices:MAX_VERTICES,maxBranches:MAX_BRANCHES});
  const identity={x:0,y:0,rotation:0,scale:1};
  function supplied(poses,key){const p=poses[key];if(p==null)return null;
   return {x:finite(p.x,'resolved x',-1e7,1e7),y:finite(p.y,'resolved y',-1e7,1e7),rotation:finite(p.rotation,'resolved rotation',-1e7,1e7),scale:finite(p.scale,'resolved scale',1e-6,1e4)};}
  function compose(p,v){if(!p)return null;const [x,y]=rotation(v.x*p.scale,v.y*p.scale,deg(p.rotation));return {x:p.x+x,y:p.y+y,rotation:p.rotation+v.rotation,scale:p.scale};}
  function origin(c,k,poses){const l=c.layers[k];
   const suppliedPose=x=>{const p=supplied(poses,x);return p?{x:p.x,y:p.y,rotation:p.rotation,scale:p.scale}:null;};
   const impAnchor=c.impact.anchor.type==='world'?{x:c.impact.x,y:c.impact.y,rotation:c.impact.rotation,scale:1}:suppliedPose('impact');
   if(l.anchor.type==='inherit')return impAnchor?compose(impAnchor,l):null;
   const lay=l.anchor.type==='world'?{x:l.x,y:l.y,rotation:l.rotation,scale:1}:suppliedPose(k);
   return lay?compose(lay,{...l,x:0,y:0}):null;}
  function sample(seconds,poses={}){
   finite(seconds,'time',0,1e8);if(!poses||typeof poses!=='object'||Array.isArray(poses))fail('resolved origins');
   const t=clamp(seconds,0,END),layers={primary:[],branches:[],dust:[]},missing=[];
   for(const k of LAYERS){if(!segments[k].length)continue;const p=origin(c,k,poses);if(!p){missing.push(k);continue;}
    const l=c.layers[k],a=deg(p.rotation);
    function pos(x,y){const [rx,ry]=rotation(x*p.scale,y*p.scale,a);return {x:p.x+rx,y:p.y+ry};}
    if(k==='dust'){
     for(const e of segments[k]){const age=t-e.born;if(age<0||age>=e.life)continue;const u=clamp(age/e.life,0,1),v=K.sample(c.palettes.dust,u);v[3]*=l.opacity*(1-u);if(v[3]<=0)continue;const q=pos(e.x+e.vx*age,e.y+e.vy*age);layers.dust.push({id:e.id,kind:'soft-dust',...q,radius:e.radius*(.6+1.8*u)*p.scale,age:u,rgba:v,blend:l.blend,order:l.order});}
     continue;}
    for(const e of segments[k]){const path=paths.find(x=>x.id===e.pathId),f=front(c,path,t),reveal=clamp(f-e.d0,0,e.d1-e.d0);
     if(reveal<=1e-9)continue;const frac=reveal/(e.d1-e.d0),x1=e.x0+(e.x1-e.x0)*frac,y1=e.y0+(e.y1-e.y0)*frac;
     const u=(e.d0+reveal)/e.length,v=K.sample(c.palettes[k],clamp(u,0,1));v[3]*=l.opacity;if(v[3]<=0)continue;
     const w0=e.w0*p.scale,w1=(e.w0+(e.w1-e.w0)*frac)*p.scale*(frac<.999?.25:1),q=pos((e.x0+x1)/2,(e.y0+y1)/2);
     layers[k].push({id:e.id,kind:'crack-segment',...q,rotation:Math.atan2(y1-e.y0,x1-e.x0)+a,length:Math.hypot(x1-e.x0,y1-e.y0)*p.scale,width0:w0,width1:w1,u,parent:e.parent,tip:frac<.999,rgba:v,blend:l.blend,order:l.order});}}
   return {seconds:t,layers,missing,primitives:LAYERS.reduce((n,k)=>n+layers[k].length,0)};
  }
  return Object.freeze({settings:c,meta,sample});
 }
 return {VERSION,FPS,FRAMES,LAYERS,BUDGETS,defaults,normalize,compile};
});
