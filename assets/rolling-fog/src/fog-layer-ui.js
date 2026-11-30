(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxFogLayerUi=api;})(globalThis,function(){
 'use strict';
 const kinds=['near','far','tendril'],types=['world','skeleton','bone','slot','attachment'],spaces=['world','local'];
 const fail=key=>{throw Error('AIR-04 invalid layer '+key);};
 function pick(value,choices,key){if(!choices.includes(value))fail(key);return value;}
 function number(value,key,min,max,integer=false){if(typeof value!=='string'||!value.trim())fail(key);const n=Number(value);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))fail(key);return n;}
 function name(value,key){if(typeof value!=='string'||!value.trim()||value.length>128)fail(key);return value;}
 function toFields(l){const a=l.anchor;return {kind:l.kind,seed:String(l.seed),width:String(l.width),heightScale:String(l.heightScale),color:'#'+l.color.map(n=>n.toString(16).padStart(2,'0')).join(''),anchorType:a.type,anchorSpace:a.space,anchorName:a.name,anchorSlot:a.slot,anchorX:String(a.x),anchorY:String(a.y),anchorRotation:String(a.rotation)};}
 function parseDetails(v){
  const type=pick(v.anchorType,types,'anchor type'),space=pick(v.anchorSpace,spaces,'anchor space');
  if(typeof v.color!=='string'||!/^#[0-9a-f]{6}$/i.test(v.color))fail('RGB');
  return {kind:pick(v.kind,kinds,'kind'),seed:number(v.seed,'seed',-2147483648,2147483647,true),width:number(v.width,'width',15,1024),heightScale:number(v.heightScale,'height scale',.1,1),color:[1,3,5].map(i=>parseInt(v.color.slice(i,i+2),16)),anchor:{type,space:type==='world'?'world':space,name:['bone','slot','attachment'].includes(type)?name(v.anchorName,'anchor name'):'',slot:type==='attachment'?name(v.anchorSlot,'attachment slot'):'',x:number(v.anchorX,'anchor X',-10000,10000),y:number(v.anchorY,'anchor Y',-10000,10000),rotation:number(v.anchorRotation,'anchor rotation',-360,360)}};
 }
 function suggestions(skeleton,type,slot=''){
  let names=[];
  if(type==='bone')names=(skeleton?.bones??[]).map(b=>b.data?.name);
  if(type==='slot')names=(skeleton?.slots??[]).map(s=>s.data?.name);
  if(type==='attachment')names=(skeleton?.slots??[]).filter(s=>s.data?.name===slot).map(s=>s.getAttachment?.()?.name);
  return [...new Set(names.filter(n=>typeof n==='string'&&n.trim()&&n.length<=128))];
 }
 function applyDetails(settings,id,patch){const layer=settings.layers.find(l=>l.id===id);if(!layer)fail('ID');for(const k of ['kind','seed','width','heightScale','color','anchor'])layer[k]=patch[k];}
 function mount(host,{layer,getSkeleton=()=>null,onApply}){
  const doc=host.ownerDocument,details=doc.createElement('details'),summary=doc.createElement('summary'),body=doc.createElement('div'),fields={},values=toFields(layer);summary.textContent='Layer geometry, seed and anchor';details.append(summary,body);host.append(details);
  function field(key,label,config){const row=doc.createElement('label'),el=doc.createElement(Array.isArray(config)?'select':'input');row.textContent=label+' ';
   if(Array.isArray(config)){for(const value of config){const option=doc.createElement('option');option.value=value;option.textContent=value;el.append(option);}}else{Object.assign(el,config);}
   el.value=values[key];fields[key]=el;row.append(el);body.append(row);return el;
  }
  field('kind','Layer kind',kinds);field('seed','Independent seed',{type:'number',min:-2147483648,max:2147483647,step:1});field('width','Width (px)',{type:'number',min:15,max:1024,step:1});field('heightScale','Height multiplier',{type:'number',min:.1,max:1,step:.01});field('color','Layer RGB',{type:'color'});
  const type=field('anchorType','Anchor type',types),space=field('anchorSpace','Offset space',spaces),target=field('anchorName','Target name',{type:'text',maxLength:128}),slot=field('anchorSlot','Attachment slot',{type:'text',maxLength:128});
  field('anchorX','Anchor X',{type:'number',min:-10000,max:10000,step:'any'});field('anchorY','Anchor Y',{type:'number',min:-10000,max:10000,step:'any'});field('anchorRotation','Anchor rotation (°)',{type:'number',min:-360,max:360,step:'any'});
  const targetList=doc.createElement('datalist'),slotList=doc.createElement('datalist');targetList.id='fog-target-'+layer.id;slotList.id='fog-slot-'+layer.id;target.setAttribute('list',targetList.id);slot.setAttribute('list',slotList.id);body.append(targetList,slotList);
  function fill(list,names){list.replaceChildren();for(const n of names){const o=doc.createElement('option');o.value=n;list.append(o);}}
  function refresh(){const t=type.value,sk=getSkeleton();target.disabled=!['bone','slot','attachment'].includes(t);slot.disabled=t!=='attachment';space.disabled=t==='world';if(space.disabled)space.value='world';fill(targetList,suggestions(sk,t,slot.value));fill(slotList,suggestions(sk,'slot'));}
  type.onchange=refresh;slot.oninput=refresh;details.ontoggle=()=>{if(details.open)refresh();};refresh();
  const note=doc.createElement('p');note.className='muted';note.textContent='Anchor offsets are retained when changing type. Missing targets hide only this layer. Names can be typed for inactive attachments. Layer RGB is overridden by a bank palette.';body.append(note);
  const apply=doc.createElement('button'),status=doc.createElement('output');apply.type='button';apply.textContent='Apply layer details';status.setAttribute('role','status');apply.onclick=()=>{try{const patch=parseDetails(Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,el.value])));onApply(layer.id,patch);status.textContent='Layer accepted';}catch(error){status.textContent=error.message;}};body.append(apply,status);
 }
 return {toFields,parseDetails,suggestions,applyDetails,mount};
});
