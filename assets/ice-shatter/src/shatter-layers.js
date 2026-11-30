(function(root,factory){
 const api=Object.freeze(factory(
  root.FxIceShatter||(typeof require==='function'?require('./shatter-core.js'):null),
  root.FxIceShatterAuthoring||(typeof require==='function'?require('./shatter-authoring.js'):null),
  root.FxCurves||(typeof require==='function'?require('../../template/src/curve-core.js'):null),
  root.FxSpacing||(typeof require==='function'?require('../../template/src/spacing-core.js'):null),
  root.FxColors||(typeof require==='function'?require('../../template/src/color-core.js'):null)));
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxIceShatterLayers=api;
})(globalThis,function(Core,Authoring,Curves,Spacing,Colors){
 'use strict';
 if(!Core||!Authoring||!Curves||!Spacing||!Colors)throw Error('ICE-02 layer dependencies missing');
 const IDS=Object.freeze(['cracks','large','fine','flash','mist']),FPS=Core.FPS,END=Core.END,TAU=2*Math.PI;
 const fail=key=>{throw RangeError('ICE-02 layers invalid '+key);};
 const clamp=v=>Math.max(0,Math.min(1,v));
 function shape(o,keys){if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('fields');}
 function num(v,min,max,key,integer=false){if(typeof v!=='number'||!Number.isFinite(v)||v<min||v>max||(integer&&!Number.isInteger(v)))fail(key);return v;}
 function dense(a){if(!Array.isArray(a))fail('array');for(let i=0;i<a.length;i++)if(!Object.hasOwn(a,i))fail('sparse array');}
 function freeze(o){if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.values(o).forEach(freeze);Object.freeze(o);}return o;}
 function rand(seed,i,salt){let x=seed^Math.imul(i+1,0x9e3779b1)^Math.imul(salt+1,0x85ebca6b);x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);return ((x^(x>>>16))>>>0)/4294967296;}
 function palette(id){const domain=['large','fine','mist'].includes(id)?'particleAge':'effectTime';return Colors.normalize({schemaVersion:1,parameterKey:id+'Palette',domain,inputUnit:domain==='particleAge'?'normalized-lifetime':'normalized-duration',space:'srgb',clamp:'hold',stops:[{id:'cold',position:0,rgba:[228,250,255,1]},{id:'blue',position:1,rgba:[114,200,234,1]}]});}
 function frequencyCurve(key){const rate=key==='emissionRate';return Curves.normalize({schemaVersion:1,parameterKey:key,domain:'emitterTime',inputUnit:'normalized-duration',valueUnit:'multiplier',inputRange:[0,1],valueRange:rate?[0,4]:[.05,4],defaultValue:1,clamp:'hold',monotonic:false,keys:[{id:'start',x:0,y:1,mode:'linear'},{id:'end',x:1,y:rate?0:2,mode:'linear'}]});}
 function defaults(){return {schemaVersion:1,layers:Object.fromEntries(IDS.map((id,i)=>[id,{id,enabled:id!=='mist',visible:true,x:0,y:0,seed:id==='large'?0:17+i*109,delayFrames:0,opacity:id==='mist'?.35:id==='flash'?.8:1,palette:palette(id)}])),crackWidthPx:2,branchCount:5,branchLengthPx:18,fine:{frequencySource:'rate',rate:30,interval:1/30,jitter:0,rateCurve:frequencyCurve('emissionRate'),intervalCurve:frequencyCurve('emissionInterval'),sizePx:4,speedPxPerSec:140,gravityPxPerSec2:180},flashRadiusPx:48,mistCount:12,mistRadiusPx:14};}
 function normalizeCurve(c,key){if(!c||typeof c!=='object')fail(key);dense(c.keys);dense(c.inputRange);dense(c.valueRange);for(const k of c.keys){if(!k||typeof k!=='object')fail(key);if(k.in!=null)dense(k.in);if(k.out!=null)dense(k.out);}
  const out=Curves.normalize(c),ref=frequencyCurve(key);for(const k of ['parameterKey','domain','inputUnit','valueUnit','clamp','monotonic'])if(out[k]!==ref[k])fail(key+' binding');
  if(out.valueRange.some((v,i)=>v!==ref.valueRange[i]))fail(key+' range');return out;
 }
 function normalize(input){const d=defaults();shape(input,Object.keys(d));if(input.schemaVersion!==1)fail('version');shape(input.layers,IDS);const layers={};
  for(const id of IDS){const v=input.layers[id];shape(v,Object.keys(d.layers[id]));if(v.id!==id||typeof v.enabled!=='boolean'||typeof v.visible!=='boolean')fail('layer '+id);
   if(!v.palette||typeof v.palette!=='object')fail('palette');dense(v.palette.stops);for(const stop of v.palette.stops){if(!stop||typeof stop!=='object')fail('palette stop');dense(stop.rgba);}
   const p=Colors.normalize(v.palette),ref=d.layers[id].palette;if(p.parameterKey!==ref.parameterKey||p.domain!==ref.domain||p.inputUnit!==ref.inputUnit)fail('palette binding');
   layers[id]={id,enabled:v.enabled,visible:v.visible,x:num(v.x,-1024,1024,'x'),y:num(v.y,-1024,1024,'y'),seed:num(v.seed,-2147483648,2147483647,'seed',true),delayFrames:num(v.delayFrames,0,39,'delay',true),opacity:num(v.opacity,0,1,'opacity'),palette:p};
  }
  const f=input.fine;shape(f,Object.keys(d.fine));if(!['rate','interval'].includes(f.frequencySource))fail('frequency source');
  return freeze({schemaVersion:1,layers,crackWidthPx:num(input.crackWidthPx,.5,12,'crack width'),branchCount:num(input.branchCount,0,16,'branch count',true),branchLengthPx:num(input.branchLengthPx,2,80,'branch length'),fine:{frequencySource:f.frequencySource,rate:num(f.rate,0,100,'fine rate'),interval:num(f.interval,.01,1,'fine interval'),jitter:num(f.jitter,0,.45,'fine jitter'),rateCurve:normalizeCurve(f.rateCurve,'emissionRate'),intervalCurve:normalizeCurve(f.intervalCurve,'emissionInterval'),sizePx:num(f.sizePx,1,8,'fine size'),speedPxPerSec:num(f.speedPxPerSec,0,400,'fine speed'),gravityPxPerSec2:num(f.gravityPxPerSec2,0,1000,'fine gravity')},flashRadiusPx:num(input.flashRadiusPx,1,160,'flash radius'),mistCount:num(input.mistCount,0,48,'mist count',true),mistRadiusPx:num(input.mistRadiusPx,1,60,'mist radius')});
 }
 function compile(settings,authoring,layerSettings=defaults()){
  const base=Core.compile(settings),auth=Authoring.normalize(authoring),c=normalize(layerSettings),s=base.settings,table=Spacing.buildArcTable(auth.path,{tolerancePx:.25}),active=id=>{const l=c.layers[id];return l.enabled&&l.visible&&l.opacity>0&&l.delayFrames<39;};
  const seed=id=>(s.seed^c.layers[id].seed)|0,large=active('large')?Authoring.compile({...s,seed:seed('large')},auth):null;
  const start=3/FPS,duration=18/FPS,f=c.fine;
  const timetable=active('fine')?Spacing.createTemporalSchedule({mode:'custom',frequencySource:f.frequencySource,baseRate:f.rate,interval:f.interval,duration,minInterval:0,jitter:f.jitter,seed:seed('fine'),rateCurve:f.rateCurve,intervalCurve:f.intervalCurve,maxEvents:128}):{events:[],capped:false};
  if(timetable.capped)fail('fine emission budget');
  const template=Core.compile({...s,seed:seed('fine'),count:Math.max(3,timetable.events.length),sizePx:Math.max(3,f.sizePx),speedPxPerSec:f.speedPxPerSec,gravityPxPerSec2:f.gravityPxPerSec2});
  const fine=freeze(timetable.events.map((event,i)=>{const p=Spacing.pointAtDistance(table,table.length*rand(seed('fine'),i,21)),q=template.shards[i],ratio=f.sizePx/Math.max(3,f.sizePx);return {id:i,born:start+event.time,x:p.x,y:p.y,vx:q.vx,vy:q.vy,rotation:q.rotation,omega:q.omega,vertices:q.vertices.map(v=>v*ratio)};}));
  const branches=freeze(active('cracks')&&table.length>0?Array.from({length:c.branchCount},(_,i)=>{const u=(i+1)/(c.branchCount+1),p=Spacing.pointAtDistance(table,u*table.length),sign=rand(seed('cracks'),i,1)<.5?-1:1,length=c.branchLengthPx*(.65+.35*rand(seed('cracks'),i,2));return {id:i,u,x:p.x,y:p.y,dx:(p.tangent.x*.35-p.tangent.y*sign)*length,dy:(p.tangent.y*.35+p.tangent.x*sign)*length};}):[]);
  const mist=freeze(active('mist')?Array.from({length:c.mistCount},(_,i)=>{const a=TAU*rand(seed('mist'),i,1),v=12+32*rand(seed('mist'),i,2);return {id:i,born:(3+Math.floor(6*rand(seed('mist'),i,3)))/FPS,vx:Math.cos(a)*v,vy:Math.sin(a)*v-20,radius:c.mistRadiusPx*(.6+.4*rand(seed('mist'),i,4))};}):[]);
  function paint(id,t,alpha){const rgba=Colors.sample(c.layers[id].palette,clamp(t));return [rgba[0],rgba[1],rgba[2],clamp(rgba[3]*alpha*c.layers[id].opacity)];}
  function sample(seconds){
   num(seconds,0,END,'time');const frame=Math.round(seconds*FPS);if(Math.abs(seconds-frame/FPS)<=1e-9)seconds=frame/FPS;
   const out=Object.fromEntries(IDS.map(id=>[id,[]]));if(seconds===END)return out;
   for(const id of IDS){if(!active(id))continue;const l=c.layers[id];let t=seconds-l.delayFrames/FPS;if(t< -1e-9)continue;const localFrame=Math.round(t*FPS);if(Math.abs(t-localFrame/FPS)<=1e-9)t=localFrame/FPS;
    const x=s.originX+l.x,y=s.originY+l.y;
    if(id==='cracks'&&t<9/FPS&&table.length>0){const reveal=clamp(t/start),alpha=1-clamp((t-start)/(6/FPS));if(reveal===0)continue;
     const limit=table.length*reveal,n=Math.max(1,Math.ceil(64*reveal)),distances=[...Array.from({length:n+1},(_,i)=>limit*i/n),...branches.filter(b=>reveal>b.u).map(b=>table.length*b.u)].sort((a,b)=>a-b),points=distances.filter((d,i)=>!i||d!==distances[i-1]).map(d=>{const p=Spacing.pointAtDistance(table,d);return [x+p.x,y+p.y];});
     const rgba=paint(id,t/END,alpha);if(rgba[3]>0){out[id].push({id:'trunk',points,width:c.crackWidthPx,rgba});for(const b of branches){if(reveal<=b.u)continue;const f=clamp((reveal-b.u)*4);out[id].push({id:'branch-'+b.id,points:[[x+b.x,y+b.y],[x+b.x+b.dx*f,y+b.y+b.dy*f]],width:c.crackWidthPx*.6,rgba:rgba.slice()});}}
    }else if(id==='large'){for(const p of large.sample(t)){const q=large.shards[p.id],age=(t-q.birthFrame/FPS)/(END-q.birthFrame/FPS),rgba=paint(id,age,p.alpha);if(rgba[3]>0&&p.scale>0){const {alpha,...geometry}=p;out[id].push({...geometry,x:p.x+l.x,y:p.y+l.y,rgba});}}
    }else if(id==='fine'){for(const q of fine){if(t<q.born)continue;const dt=t-q.born,age=dt/(END-q.born),rgba=paint(id,age,1-age);if(rgba[3]>0)out[id].push({id:q.id,x:x+q.x+q.vx*dt,y:y+q.y+q.vy*dt+.5*f.gravityPxPerSec2*dt*dt,rotation:q.rotation+q.omega*dt,scale:1-.7*age,vertices:q.vertices.slice(),rgba});}
    }else if(id==='flash'&&t>=start&&t<8/FPS){const age=(t-start)/(5/FPS),rgba=paint(id,t/END,1-age);if(rgba[3]>0)out[id].push({id:0,x,y,radius:c.flashRadiusPx*(.3+.7*age),rgba});
    }else if(id==='mist'){for(const q of mist){if(t<q.born)continue;const dt=t-q.born,age=dt/(END-q.born),rgba=paint(id,age,Math.sin(Math.PI*age));if(rgba[3]>0)out[id].push({id:q.id,x:x+q.vx*dt,y:y+q.vy*dt,radius:q.radius*(1+age),rgba});}}
   }return out;
  }
  return Object.freeze({settings:s,authoring:auth,layerSettings:c,layerIds:IDS,fineSchedule:Object.freeze(fine.map(q=>q.born)),sample});
 }
 return {IDS,defaults,normalize,compile};
});
