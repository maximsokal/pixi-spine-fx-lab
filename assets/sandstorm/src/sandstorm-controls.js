(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSandstormControls=api;})(globalThis,function(){
 'use strict';
 const clone=v=>JSON.parse(JSON.stringify(v));
 function spacingCurve(px){return {schemaVersion:1,parameterKey:'spacingPx',domain:'pathPosition',inputUnit:'normalized-path',valueUnit:'px',inputRange:[0,1],valueRange:[1,45],defaultValue:px,clamp:'hold',monotonic:false,keys:[{id:'start',x:0,y:px,mode:'linear'},{id:'end',x:1,y:px,mode:'linear'}]};}
 function coupleWind(previous,candidate){
  const next=clone(candidate),first=next.keys[0],last=next.keys.at(-1),old=previous.keys[0].y;
  const y=first.y===old&&last.y!==old?last.y:first.y;
  first.y=last.y=y;return next;
 }
 function mount(host,{session,curveEditor,colorUi,defaults,paletteDefaults,isLocked=()=>false,onCommit=()=>{},onScrub=()=>{}}){
  const doc=host.ownerDocument;host.replaceChildren();
  function section(label){const el=doc.createElement('details'),title=doc.createElement('summary'),body=doc.createElement('div');title.textContent=label;el.append(title,body);host.append(el);return body;}
  function edit(group,key,value){if(isLocked())throw Error('Finish loading or exporting first');session.edit(c=>{if(!c[group])throw Error('Sandstorm controls disabled');c[group][key]=value;});onCommit();}
  function curve(group,key,label,frames,scrub=false){
   const value=session.settings[group][key];if(!value)return;
   const body=section(label);let widget;
   widget=curveEditor.mount(body,{curve:value,idPrefix:'sand-'+key,getFrameCount:frames,isLocked,onScrub:x=>{if(scrub&&!isLocked())onScrub(x);},onChange(next){
    const previous=session.settings[group][key],candidate=key==='windIntensity'&&session.settings.mode==='loop'?coupleWind(previous,next):next;
    try{edit(group,key,candidate);}catch(error){widget.setCurve(previous);throw error;}
    if(JSON.stringify(candidate)!==JSON.stringify(next))widget.setCurve(session.settings[group][key]);
   }});
  }
  function palette(group,key,label,defaultValue){const value=session.settings[group][key];if(!value)return;const body=section(label);
   colorUi.mount(body,{value,kind:'gradient',defaultValue,idPrefix:'sand-'+key,isLocked,onChange(next){edit(group,key,{...next,parameterKey:value.parameterKey});}});
  }
  if(session.settings.curves){curve('curves','windIntensity','Wind intensity over time',()=>session.settings.durationFrames,true);curve('curves','fogAlpha','Haze alpha over particle age',()=>100);curve('curves','grainSpeed','Grain speed over particle age',()=>100);}
  if(session.settings.palettes){palette('palettes','grainsColor','Grain palette',paletteDefaults().grainsColor);palette('palettes','hazeColor','Haze palette',paletteDefaults().hazeColor);palette('palettes','streaksColor','Streak palette',paletteDefaults().streaksColor);}
 }
 return {spacingCurve,coupleWind,mount};
});
