'use strict';
const assert=require('node:assert/strict');const {test}=require('node:test');
const C=()=>require('../assets/sandstorm/src/sandstorm-controls.js');
const curve=(key,ys=[.3,1,.7,.3])=>({parameterKey:key,keys:ys.map((y,i)=>({id:String(i),x:i/(ys.length-1),y,mode:'linear'}))});
const palette=key=>({parameterKey:key,stops:[]});
function fixture(){
 let state={mode:'loop',durationFrames:120,curves:{windIntensity:curve('windIntensity'),fogAlpha:curve('fogAlpha',[0,.5,0]),grainSpeed:curve('grainSpeed',[1.1,.75])},palettes:{grainsColor:palette('grainsColor'),hazeColor:palette('hazeColor'),streaksColor:palette('streaksColor')}};
 let locked=false,reject=false,commits=0;const widgets=new Map(),colors=new Map(),scrubs=[];
 function node(){return {children:[],append(...a){this.children.push(...a);},replaceChildren(){this.children=[];}};}const host={...node(),ownerDocument:{createElement:node}};
 const session={get settings(){return state;},edit(fn){const next=structuredClone(state);fn(next);if(reject)throw Error('rejected');state=next;}};
 const options={session,curveEditor:{mount(el,o){const w={...o,restored:null,setCurve(c){this.restored=c;}};widgets.set(o.idPrefix,w);return w;}},colorUi:{mount(el,o){colors.set(o.idPrefix,o);}},paletteDefaults:()=>({grainsColor:palette('grainsColor'),hazeColor:palette('hazeColor'),streaksColor:palette('streaksColor')}),isLocked:()=>locked,onCommit:()=>commits++,onScrub:x=>scrubs.push(x)};
 return {host,session,widgets,colors,scrubs,options,lock(){locked=true;},reject(){reject=true;},get commits(){return commits;}};
}
test('spacing curve uses explicit normalized path and the AIR-06 grain gap budget',()=>{
 const c=C().spacingCurve(6);
 assert.deepEqual(c.inputRange,[0,1]);assert.deepEqual(c.valueRange,[1,45]);assert.equal(c.valueUnit,'px');assert.equal(c.domain,'pathPosition');assert.equal(c.parameterKey,'spacingPx');assert.ok(c.keys.every(k=>k.y===6));
});
test('loop wind edits either endpoint without changing unrelated keys or the original object',()=>{
 const previous=curve('windIntensity');
 for(const [ys,y] of [[[.7,1,.7,.35],.7],[[.3,1,.7,.2],.2],[[.1,.5,.9,.1],.1]]){
  const input=curve('windIntensity',ys),r=C().coupleWind(previous,input);
  assert.equal(r.keys[0].y,y);assert.equal(r.keys.at(-1).y,y);assert.equal(r.keys[1].y,ys[1]);assert.deepEqual(input.keys.map(k=>k.y),ys);
 }
});
test('mount binds three independent curve domains and three palette editors',()=>{
 const f=fixture();C().mount(f.host,f.options);
 assert.equal(f.widgets.size,3);assert.equal(f.colors.size,3);
 assert.equal(f.widgets.get('sand-windIntensity').getFrameCount(),120);
 assert.equal(f.widgets.get('sand-fogAlpha').getFrameCount(),100);
 assert.equal(f.widgets.get('sand-grainSpeed').getFrameCount(),100);
 f.widgets.get('sand-windIntensity').onScrub(.5);f.widgets.get('sand-fogAlpha').onScrub(.5);
 assert.deepEqual(f.scrubs,[.5]);
});
test('curve callbacks preserve sibling state and restore a rejected candidate',()=>{
 const f=fixture();C().mount(f.host,f.options);const w=f.widgets.get('sand-windIntensity'),before=f.session.settings.palettes;
 w.onChange(curve('windIntensity',[.5,.6,.7,.5]));
 assert.equal(f.session.settings.curves.windIntensity.keys.at(-1).y,.5);
 assert.deepEqual(f.session.settings.palettes,before);assert.equal(f.commits,1);
 const accepted=f.session.settings.curves.windIntensity;f.reject();
 assert.throws(()=>w.onChange(curve('windIntensity',[.1,.8,.1,.1])),/rejected/);
 assert.deepEqual(w.restored,accepted);assert.equal(f.commits,1);
});
test('palette preset rebinding preserves the parameter key and lock stops writes',()=>{
 const f=fixture();C().mount(f.host,f.options);const p=f.colors.get('sand-grainsColor');
 p.onChange({parameterKey:'generic',stops:[1]});
 assert.equal(f.session.settings.palettes.grainsColor.parameterKey,'grainsColor');
 assert.deepEqual(f.session.settings.palettes.grainsColor.stops,[1]);
 f.lock();assert.throws(()=>p.onChange({stops:[]}),/Finish/);assert.equal(f.commits,1);
});
test('disabled curves and palettes do not mount hidden controls',()=>{
 const f=fixture();f.session.edit(c=>{c.curves=null;c.palettes=null;});
 C().mount(f.host,f.options);
 assert.equal(f.widgets.size,0);assert.equal(f.colors.size,0);assert.equal(f.host.children.length,0);
});
