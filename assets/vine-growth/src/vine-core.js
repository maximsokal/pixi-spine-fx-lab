// EARTH-05 L01: deterministic Vine Growth, no renderer or browser ownership.
// Route ribbons adapt ELEC-02 path geometry; branch/leaf spacing adapts EARTH-04.
(function(root,make){
 'use strict';
 const load=(name,path)=>root[name]||(typeof require==='function'?require(path):null);
 const api=Object.freeze(make(load('FxCurves','../../template/src/curve-core.js'),load('FxSpacing','../../template/src/spacing-core.js'),load('FxPath','../../template/src/path-core.js'),load('FxColors','../../template/src/color-core.js')));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxVineGrowth=api;
})(globalThis,function(C,S,P,K){
 'use strict';
 if(!C||!S||!P||!K)throw Error('Vine Growth dependencies');
 const FPS=60,RAD=Math.PI/180,DEG=180/Math.PI,EPS=1e-9,TAU=2*Math.PI;
 const LAYERS=Object.freeze(['vine','branches','leaves']),PHASES=Object.freeze(['extend','branch','hold']);
 const BUDGETS=Object.freeze({low:100,balanced:260,high:520});
 const SPACING=Object.freeze({low:9,balanced:6,high:4});
 const MAX_VERTICES=8192;
 const fail=m=>{throw RangeError('Vine Growth: '+m);},clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 function exact(o,keys,k){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(x=>!Object.hasOwn(o,x)))fail(k);}
 function dense(v){if(Array.isArray(v)){for(let i=0;i<v.length;i++){if(!Object.hasOwn(v,i))fail('sparse array');dense(v[i]);}}else if(v&&typeof v==='object')Object.values(v).forEach(dense);}
 function num(v,k,a,b,i=false){if(!Number.isFinite(v)||v<a||v>b||i&&!Number.isInteger(v))fail(k);return v;}
 function choice(v,k,values){if(!values.includes(v))fail(k);return v;}
 function bool(v,k){if(typeof v!=='boolean')fail(k);return v;}
 function freeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
 function rand(seed,i,salt){let n=seed^Math.imul(i+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b);n=Math.imul(n^(n>>>16),0x7feb352d);n=Math.imul(n^(n>>>15),0x846ca68b);return ((n^(n>>>16))>>>0)/4294967296;}
 const hex=v=>{const m=/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v);if(!m)fail('palette hex');return [parseInt(m[1],16),parseInt(m[2],16),parseInt(m[3],16)];};
 const VINE=['#B5D887','#4E8D42','#2E6736'];
 // Blueprint styles: same three-stop structure, different garden moods.
 const STYLES=Object.freeze({
  natural:{label:'Natural',palettes:{vine:VINE,branches:VINE,leaves:VINE}},
  stylized:{label:'Stylized',palettes:{vine:['#D8EE9B','#7CB84E','#2F6B2C'],branches:['#CBEA8C','#6DAF45','#2A5F28'],leaves:['#E4F5A8','#8BC25A','#356E30']}},
  magical:{label:'Magical',palettes:{vine:['#D6F5C8','#63C08A','#256E5B'],branches:['#C9F0C0','#54B27E','#1F6252'],leaves:['#E3FFD6','#77D09A','#2A7A64']}}
 });
 function curve(key,domain,valueUnit,range,points,monotonic=false){
  return C.normalize({schemaVersion:1,parameterKey:key,domain,
   inputUnit:domain==='effectTime'?'normalized-duration':'normalized-path',
   valueUnit,inputRange:[0,1],valueRange:range,defaultValue:points[0][1],clamp:'hold',monotonic,
   keys:points.map(([x,y],i)=>({id:'k'+i,x,y,mode:'linear'}))});
 }
 // FX color-core has no pathPosition domain; the vine/branch gradients are
 // authored over normalized duration and sampled by normalized path position.
 function palette(key,domain,colors=VINE){
  return K.normalize({schemaVersion:1,parameterKey:key,domain,
   inputUnit:domain==='particleAge'?'normalized-lifetime':'normalized-duration',
   space:'srgb',clamp:'hold',
   stops:colors.map((v,i)=>({id:['start','middle','end'][i],position:i/(colors.length-1),rgba:[...hex(v),1]}))});
 }
 const CURVES=Object.freeze({
  growth:['growth','effectTime','normalized',[0,1],[[0,0],[.65,.8],[1,1]],true],
  widthTaper:['widthMultiplier','pathPosition','normalized',[0,1],[[0,.65],[.25,1],[.75,.8],[1,.05]],false],
  leafDensity:['leafDensity','pathPosition','normalized',[0,1],[[0,0],[.3,.9],[.9,1],[1,.4]],false]
 });
 function defaultCurves(){return Object.fromEntries(Object.entries(CURVES).map(([k,v])=>[k,curve(...v)]));}
 function defaultPalettes(){return {vine:palette('vineColor','effectTime'),branches:palette('branchesColor','effectTime'),leaves:palette('leavesColor','particleAge')};}
 function stylePalettes(name){const s=STYLES[name];if(!s)fail('style');return {vine:palette('vineColor','effectTime',s.palettes.vine),branches:palette('branchesColor','effectTime',s.palettes.branches),leaves:palette('leavesColor','particleAge',s.palettes.leaves)};}
 function anchor(x=166,y=256,rotation=0){return {type:'world',space:'world',name:'',slot:'',x,y,rotation};}
 function newLayer(seed){return {enabled:true,visible:true,x:0,y:0,delayFrames:0,seed,opacity:1,blend:'normal',order:'front'};}
 function defaults(){
  return {schemaVersion:1,mode:'oneShot',quality:'balanced',durationFrames:40,
   vineLength:180,baseWidth:9,startTaper:.3,endTaper:.95,branchGap:30,branchCountLimit:8,
   leafSpacing:18,curvatureRandomness:.3,spatialJitter:.1,timeJitter:0,seed:8812,distribution:'even',
   root:anchor(),layers:{vine:newLayer(11),branches:newLayer(23),leaves:newLayer(37)},
   curves:defaultCurves(),palettes:defaultPalettes()};
 }
 const ranges={durationFrames:[6,3600,true],vineLength:[20,600],baseWidth:[1,35],startTaper:[0,1],endTaper:[0,1],
  branchGap:[5,140],branchCountLimit:[0,40,true],leafSpacing:[3,100],curvatureRandomness:[0,1],
  spatialJitter:[0,.45],timeJitter:[0,.45],seed:[-2147483648,2147483647,true]};
 function normalizeAnchor(a){
  exact(a,['type','space','name','slot','x','y','rotation'],'anchor');
  choice(a.type,'anchor type',['world','skeleton','bone','slot','attachment']);
  choice(a.space,'anchor space',['world','local']);
  if(a.type==='world'&&a.space!=='world')fail('anchor space');
  for(const k of ['name','slot'])if(typeof a[k]!=='string'||a[k].length>256)fail('anchor name');
  if(['bone','slot','attachment'].includes(a.type)&&!a.name.trim()||a.type==='attachment'&&!a.slot.trim())fail('anchor identity');
  return {...a,x:num(a.x,'anchor x',-10000,10000),y:num(a.y,'anchor y',-10000,10000),rotation:num(a.rotation,'anchor rotation',-360,360)};
 }
 const LAYER_KEYS=Object.keys(newLayer(0));
 function normalize(input){
  exact(input,Object.keys(defaults()),'preset shape');dense(input);
  if(input.schemaVersion!==1||input.mode!=='oneShot')fail('version/mode');
  const o={schemaVersion:1,mode:'oneShot'};
  for(const [k,r] of Object.entries(ranges))o[k]=num(input[k],k,...r);
  o.quality=choice(input.quality,'quality',Object.keys(BUDGETS));
  o.distribution=choice(input.distribution,'distribution',['even','random','clustered']);
  o.root=normalizeAnchor(input.root);
  exact(input.layers,LAYERS,'layers');o.layers={};
  for(const k of LAYERS){const l=input.layers[k];exact(l,LAYER_KEYS,'layer');
   o.layers[k]={enabled:bool(l.enabled,k),visible:bool(l.visible,k),x:num(l.x,k,-10000,10000),y:num(l.y,k,-10000,10000),
    delayFrames:num(l.delayFrames,k,0,120,true),seed:num(l.seed,k,-2147483648,2147483647,true),
    opacity:num(l.opacity,k,0,1),blend:choice(l.blend,k,['normal','add']),order:choice(l.order,k,['behind','front'])};
  }
  exact(input.curves,Object.keys(CURVES),'curves');o.curves={};
  for(const [k,spec] of Object.entries(CURVES)){
   const [key,domain,valueUnit,range]=spec,c=C.normalize(input.curves[k]),d=curve(...spec);
   if(c.parameterKey!==key||c.domain!==domain||c.inputUnit!==d.inputUnit||c.valueUnit!==valueUnit)fail('curve binding '+k);
   if(c.valueRange.some((v,i)=>v!==range[i]))fail('curve range '+k);
   if(k==='growth'&&(c.keys[0].y!==0||c.keys.at(-1).y!==1))fail('growth endpoints');
   o.curves[k]=c;
  }
  exact(input.palettes,LAYERS,'palettes');o.palettes={};
  for(const k of LAYERS){
   const p=K.normalize(input.palettes[k]),d=palette(k==='vine'?'vineColor':k==='branches'?'branchesColor':'leavesColor',k==='leaves'?'particleAge':'effectTime');
   if(p.parameterKey!==d.parameterKey||p.domain!==d.domain||p.inputUnit!==d.inputUnit)fail('palette binding '+k);
   o.palettes[k]=p;
  }
  return freeze(o);
 }
 function route(c){
  const bend=salt=>(rand(c.seed,0,salt)*2-1)*c.curvatureRandomness*c.vineLength*.35;
  return {schemaVersion:1,closed:false,segments:[{p0:[0,0],p1:[c.vineLength/3,bend(11)],p2:[c.vineLength*2/3,bend(23)],p3:[c.vineLength,0]}]};
 }
 function pose(a,poses){
  const b=a.type==='world'?{x:a.x,y:a.y,rotation:a.rotation,scale:1}:poses?.root;
  if(!b||![b.x,b.y,b.rotation,b.scale].every(Number.isFinite)||b.scale<=0||b.scale>100)return null;
  return {x:b.x,y:b.y,rotation:b.rotation,scale:b.scale};
 }
 function transformPath(path,p){
  const r=p.rotation*RAD,co=Math.cos(r),si=Math.sin(r),s=p.scale,q=([x,y])=>[p.x+s*(x*co-y*si),p.y+s*(x*si+y*co)];
  return {...path,segments:path.segments.map(g=>({p0:q(g.p0),p1:q(g.p1),p2:q(g.p2),p3:q(g.p3)}))};
 }
 function grownPath(table,len,step){
  const n=Math.max(1,Math.min(256,Math.ceil(len/step))),pts=[];
  for(let i=0;i<=n;i++)pts.push(S.pointAtDistance(table,len*i/n));
  const segments=[];
  for(let i=0;i<n;i++){
   const a=pts[i],b=pts[i+1],d=Math.hypot(b.x-a.x,b.y-a.y);
   if(d<1e-9)continue;
   segments.push({p0:[a.x,a.y],p1:[a.x+a.tangent.x*d/3,a.y+a.tangent.y*d/3],p2:[b.x-b.tangent.x*d/3,b.y-b.tangent.y*d/3],p3:[b.x,b.y]});
  }
  return {schemaVersion:1,closed:false,segments};
 }
 function appearAt(c,u,end){
  let lo=0,hi=1;
  for(let i=0;i<48;i++){const m=(lo+hi)/2;if(C.evaluate(c.curves.growth,m)<u)lo=m;else hi=m;}
  return hi*end;
 }
 function mesh(r){return {positions:Array.from(r.positions),uvs:Array.from(r.uvs),indices:Array.from(r.indices),sections:r.samples.map(s=>({x:s.x,y:s.y,distance:s.distance,width:s.width,u:s.u})),length:r.table.length,errorBound:r.table.errorBound};}
 function compile(input){
  const c=normalize(input),end=(c.durationFrames-1)/FPS,duration=c.durationFrames/FPS,spacing=SPACING[c.quality];
  const local=route(c),table=S.buildArcTable(local,{tolerancePx:.0625}),L=table.length;
  const bseed=c.seed^c.layers.branches.seed;
  const branchPlacement=S.createSpatialPlacement({path:local,baseSpacingPx:c.branchGap,
   minSpacing:Math.max(.25,c.branchGap*(1-c.spatialJitter)),maxSpacing:c.branchGap*(1+c.spatialJitter),
   mode:c.distribution,jitter:c.spatialJitter,seed:bseed,maxPoints:4096,tolerancePx:.0625});
  const branchPoints=branchPlacement.points.filter(p=>p.distance>1e-6&&p.distance<L-1e-6).slice(0,c.branchCountLimit);
  const branches=branchPoints.map((p,i)=>{
   const r=salt=>rand(bseed,i,salt),u=p.distance/L;
   const angle=(i%2?1:-1)*(50+20*r(2))+(r(1)*2-1)*c.curvatureRandomness*40;
   const length=c.branchGap*(.9+.7*r(3));
   const delayFrames=2+(branchPoints.length>1?i/(branchPoints.length-1):0)*10+(r(4)*2-1)*c.timeJitter*4;
   return {u,angle,length,bend:(r(5)*2-1)*.35,widthRatio:.55+.25*r(6),time:end*.5+delayFrames/FPS};
  }).filter(b=>b.time<end);
  const lseed=c.seed^c.layers.leaves.seed,leaves=[];
  const leafPlacement=S.createSpatialPlacement({path:local,baseSpacingPx:c.leafSpacing,
   minSpacing:Math.max(.25,c.leafSpacing*(1-c.spatialJitter)),maxSpacing:c.leafSpacing*(1+c.spatialJitter),
   mode:c.distribution,jitter:c.spatialJitter,seed:lseed,maxPoints:4096,tolerancePx:.0625});
  leafPlacement.points.forEach((p,i)=>{
   if(p.distance<=1e-6||p.distance>=L-1e-6)return;
   const u=p.distance/L;
   if(rand(lseed,i,53)>=C.evaluate(c.curves.leafDensity,u))return;
   const appear=appearAt(c,u,end);
   if(appear>=end)return;
   leaves.push({u,angle:(rand(lseed,i,61)*2-1)*50,size:c.baseWidth*(1.4+.8*rand(lseed,i,67)),
    side:i%2?-1:1,appear,life:Math.min(12/60,end)});
  });
  const primitiveBound=1+branches.length+leaves.length;
  if(primitiveBound>BUDGETS[c.quality])fail('whole effect primitive budget');
  const vineVertices=2*(Math.ceil(L/spacing)+Math.ceil(L/spacing)+4);
  const branchVertices=branches.reduce((n,b)=>n+2*(Math.ceil(b.length*1.2/spacing)+8),0);
  const vertexBound=vineVertices+branchVertices+leaves.length*4;
  if(vertexBound>MAX_VERTICES)fail('whole effect vertex budget');
  const meta=freeze({frames:c.durationFrames,duration,loop:false,phases:PHASES.map((id,i)=>({id,at:i/2})),
   routeLength:L,spacing,branchCount:branches.length,leafCount:leaves.length,
   branchContacts:branches.map(b=>({u:b.u,time:b.time})),leafContacts:leaves.map(l=>({u:l.u,time:l.appear})),
   primitiveBound,vertexBound,maxPrimitives:BUDGETS[c.quality],
   budgets:{vineVertices,branchVertices,leafPrimitives:leaves.length}});
  function sample(seconds,poses){
   num(seconds,'sample time',0,3600);
   const out={vine:[],branches:[],leaves:[],missing:[],source:null};
   const active=k=>c.layers[k].enabled&&c.layers[k].visible&&c.layers[k].opacity>0;
   if(!LAYERS.some(active))return out;
   const root=pose(c.root,poses);
   if(!root){out.missing.push('root');return out;}
   out.source=root;
   if(seconds>=end)return out;
   const u=clamp(seconds/end,0,1),growth=clamp(C.evaluate(c.curves.growth,u),0,1);
   const world=transformPath(local,root),worldTable=S.buildArcTable(world,{tolerancePx:.0625});
   const widthInput={start:c.baseWidth*root.scale,middle:c.baseWidth*root.scale,end:c.baseWidth*root.scale,startTaper:c.startTaper,endTaper:c.endTaper,curve:c.curves.widthTaper};
   if(active('vine')){
    const l=c.layers.vine,t=seconds-l.delayFrames/FPS;
    if(t>=0){
     const g=clamp(C.evaluate(c.curves.growth,clamp(t/end,0,1)),0,1),grown=g*worldTable.length;
     if(grown>EPS){
      const path=grownPath(worldTable,grown,spacing);
      if(path.segments.length){
       const ribbon=P.buildRibbon({path,width:widthInput,quality:'high',sampleSpacingPx:spacing,tolerancePx:.0625,edgeIrregularity:.35*c.curvatureRandomness,seed:c.seed^l.seed});
       const rgba=K.sample(c.palettes.vine,g);rgba[3]=clamp(rgba[3]*l.opacity,0,1);
       const m=mesh(ribbon);
       out.vine.push({kind:'ribbon',emitterId:'root',layer:'vine',blend:l.blend,order:l.order,rgba,
        ...m,positions:m.positions.map((v,j)=>v+(j%2?l.y:l.x)),sections:m.sections.map(q=>({...q,x:q.x+l.x,y:q.y+l.y}))});
      }
     }
    }
   }
   if(active('branches')){
    const l=c.layers.branches,t=seconds-l.delayFrames/FPS;
    if(t>=0)for(const b of branches){
     if(b.u>growth+1e-9||t<b.time)continue;
     const frac=clamp((t-b.time)/(6/60),0,1),ease=frac*frac*(3-2*frac);
     if(ease<=EPS)continue;
     const at=S.pointAtDistance(worldTable,b.u*worldTable.length),angle=Math.atan2(at.tangent.y,at.tangent.x)+b.angle*RAD;
     const len=b.length*root.scale*ease,dir=[Math.cos(angle),Math.sin(angle)],nrm=[-dir[1],dir[0]],bend=b.bend*len;
     const path={schemaVersion:1,closed:false,segments:[{p0:[at.x,at.y],
      p1:[at.x+dir[0]*len/3+nrm[0]*bend/3,at.y+dir[1]*len/3+nrm[1]*bend/3],
      p2:[at.x+dir[0]*len*2/3+nrm[0]*bend*2/3,at.y+dir[1]*len*2/3+nrm[1]*bend*2/3],
      p3:[at.x+dir[0]*len+nrm[0]*bend,at.y+dir[1]*len+nrm[1]*bend]}]};
     const joinU=clamp(b.u/Math.max(growth,EPS),0,1),start=P.widthAt(widthInput,joinU)*b.widthRatio;
     const ribbon=P.buildRibbon({path,width:{start,middle:start*.9,end:start*.35,startTaper:.15,endTaper:.85,curve:null},
      quality:'high',sampleSpacingPx:spacing,tolerancePx:.0625,seed:bseed^Math.imul(b.u*1e6|0,0x9e3779b1)});
     const rgba=K.sample(c.palettes.branches,b.u);rgba[3]=clamp(rgba[3]*l.opacity,0,1);
     const m=mesh(ribbon);
     out.branches.push({kind:'ribbon',emitterId:'root',layer:'branches',blend:l.blend,order:l.order,rgba,
      ...m,positions:m.positions.map((v,j)=>v+(j%2?l.y:l.x)),sections:m.sections.map(q=>({...q,x:q.x+l.x,y:q.y+l.y}))});
    }
   }
   if(active('leaves')){
    const l=c.layers.leaves,t=seconds-l.delayFrames/FPS;
    if(t>=0)for(const leaf of leaves){
     const age=t-leaf.appear;
     if(age<0||age>=leaf.life||leaf.u>growth+1e-9)continue;
     const at=S.pointAtDistance(worldTable,leaf.u*worldTable.length);
     const angle=Math.atan2(at.tangent.y,at.tangent.x)+leaf.angle*RAD+leaf.side*35*RAD;
     const fadeIn=clamp(age/(2/60),0,1),fadeOut=clamp((leaf.life-age)/(3/60),0,1);
     const rgba=K.sample(c.palettes.leaves,age/leaf.life);rgba[3]=clamp(rgba[3]*fadeIn*fadeOut*l.opacity,0,1);
     if(rgba[3]<=0)continue;
     const offset=leaf.side*(c.baseWidth*.9+leaf.size*.4)*root.scale;
     out.leaves.push({kind:'leaf',emitterId:'root',layer:'leaves',blend:l.blend,order:l.order,rgba,
      x:at.x-at.tangent.y*offset+l.x,y:at.y+at.tangent.x*offset+l.y,rotation:angle*DEG,
      width:leaf.size*root.scale,height:leaf.size*.55*root.scale,age:age/leaf.life,u:leaf.u});
    }
   }
   return out;
  }
  return Object.freeze({settings:c,meta,sample});
 }
 return {VERSION:1,FPS,LAYERS,PHASES,BUDGETS,SPACING,STYLES,MAX_VERTICES,defaults,newLayer,stylePalettes,normalize,compile};
});
