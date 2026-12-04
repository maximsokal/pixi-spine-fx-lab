'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const P=()=>require('../assets/sandstorm/src/sandstorm-pose.js');
const E=require('../assets/sandstorm/src/sandstorm-export.js');
const loop={mode:'loop',durationFrames:120},one={mode:'oneShot',durationFrames:40},selection={skin:'red',animation:'walk'};
function model(){
 let track=null,value=0,resets=0,steps=[],fail=false;
 const sk={time:0,data:{skins:[{name:'red'}],animations:[{name:'walk'}]},physicsConstraints:[{reset(){resets++;value=0;}}],setSkin(v){this.skin=v;},setSkinByName(v){this.skin=v;},setToSetupPose(){value=0;}};
 const m={autoUpdate:false,skeleton:sk,state:{clearTracks(){track=null;},setAnimation(i,name,loop){track={name,loop};}},update(dt){if(fail){fail=false;throw Error('update fault');}steps.push(dt);sk.time+=dt;value+=dt*(1+value);},updateLocalTransform(){},get value(){return value;},get resets(){return resets;},get track(){return track;},get steps(){return steps;},fail(){fail=true;}};return m;
}
test('authored boundaries, long durations and invalid fractional times',()=>{
 assert.equal(P().frameAt(loop,2),0);assert.equal(P().frameAt(loop,119/60),119);
 assert.equal(P().frameAt(one,3),39);assert.equal(P().frameAt({mode:'loop',durationFrames:3600},3599/60),3599);
 for(const t of [-1,NaN,Infinity,.001])assert.throws(()=>P().frameAt(loop,t));
});
test('fixed steps replay identically on rewind and loop seam',()=>{
 const m=model(),p=P();p.seek(m,loop,30/60,selection);const v=m.value;
 assert.equal(m.steps.length,31);
 p.seek(m,loop,10/60,selection);p.seek(m,loop,30/60,selection);
 assert.equal(m.value,v);assert.equal(m.resets,2);
 p.seek(m,loop,2,selection);assert.equal(m.value,0);assert.equal(m.resets,3);
});
test('seek does not double-step; asset selection and mode reset state',()=>{
 const m=model(),p=P();p.seek(m,loop,10/60,selection);const n=m.steps.length;
 p.seek(m,loop,10/60,selection);assert.equal(m.steps.length,n);
 p.seek(m,one,10/60,selection);assert.equal(m.track.loop,false);assert.equal(m.resets,2);
 p.seek(m,one,10/60,{skin:'',animation:''});assert.equal(m.track,null);assert.equal(m.skeleton.skin,null);assert.equal(m.resets,3);
});
test('reject unknown selection and auto-update; recover after pose fault',()=>{
 const m=model(),p=P();
 assert.throws(()=>p.seek(m,loop,0,{skin:'missing',animation:''}),/missing skin/);
 assert.throws(()=>p.seek(m,loop,0,{skin:'',animation:'missing'}),/missing animation/);
 m.autoUpdate=true;assert.throws(()=>p.seek(m,loop,0),/manual/);m.autoUpdate=false;
 p.seek(m,loop,0,selection);m.fail();
 assert.throws(()=>p.seek(m,loop,1/60,selection),/fault/);
 p.seek(m,loop,1/60,selection);assert.equal(m.resets,2);assert.equal(m.value,1/60);
});
test('PNG bake captures animated anchors per frame without modifying the live pose',async()=>{
 const m=model(),live=model(),a={type:'bone',name:'head'},settings={mode:'oneShot',durationFrames:3,layers:[{id:'grains',kind:'grains',enabled:true,visible:true,anchor:a}]};
 const observed=[];P().seek(live,one,5/60,selection);const original=live.value;
 const plan={settings,frameAt(t,resolve){observed.push(resolve(a).x);return {rasterize:(w,h)=>new Uint8Array(w*h*4)};}};
 const result=await E.bake({plan,quality:'low',poseAt:t=>{P().seek(m,settings,t,selection);return ()=>({x:m.value,y:0,rotation:0});},poseSelection:selection,encodePng:async()=>Uint8Array.of(1),makeZip:async()=>new Blob()});
 assert.equal(live.value,original);
 assert.deepEqual(observed,[0,1/60,1/60+(1/60)*(1+1/60)]);
 assert.equal(result.manifest.anchorPolicy,'per-frame-pose');
 assert.deepEqual(result.manifest.poseSelection,selection);
 assert.deepEqual(result.manifest.frames.map(f=>f.anchors[0].pose.x),observed);
});
