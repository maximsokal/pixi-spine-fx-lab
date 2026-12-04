'use strict';
// EARTH-05 L03: immutable authoring transforms and deterministic pose/ownership.
const H=require('../assets/vine-growth/src/vine-core.js'),U=require('../assets/vine-growth/src/vine-authoring.js'),S=require('../assets/vine-growth/src/vine-session.js'),A=require('node:assert/strict'),{test}=require('node:test');
const clone=v=>JSON.parse(JSON.stringify(v)),near=(a,b,label)=>A.ok(Math.abs(a-b)<1e-8,label+' '+a);
test('authoring: root and layer moves are inverse-exact and immutable',()=>{
 const base=H.normalize(H.defaults()),before=JSON.stringify(base),context={world:{toLocal:p=>p}};
 const moved=U.moveRoot(base,200,300,context);near(moved.root.x,200,'root x');near(moved.root.y,300,'root y');
 A.equal(JSON.stringify(base),before);
 const c=clone(base);c.root={type:'bone',space:'local',name:'bone',slot:'',x:0,y:0,rotation:0};
 const bone={active:true,worldX:100,worldY:150,a:0,b:-2,c:2,d:0},ctx={world:context.world,model:{skeleton:{findBone:n=>n==='bone'?bone:null}}};
 const m2=U.moveRoot(c,90,170,ctx);near(m2.root.x,10,'inverse rotated x');near(m2.root.y,5,'inverse rotated y');
 const layer=U.moveLayer(m2,'vine',82,176,ctx);near(layer.layers.vine.x,3,'layer inverse x');near(layer.layers.vine.y,4,'layer inverse y');
 A.deepEqual(layer.layers.branches,m2.layers.branches);
 const b=U.bases(layer,'vine',ctx),q=U.transform(b.base,layer.layers.vine.x,layer.layers.vine.y);near(q.x,82,'forward x');near(q.y,176,'forward y');near(b.target.x,82,'target x');near(b.target.y,176,'target y');
 A.deepEqual(H.compile(layer).sample(.1,{root:b.base}).source,b.base);
 const options=U.setLayer(base,'leaves',{enabled:false,opacity:.5});A.equal(options.layers.leaves.enabled,false);near(options.layers.leaves.opacity,.5);
 A.equal(options.layers.vine.enabled,true);A.equal(JSON.stringify(base),before);
 A.throws(()=>U.moveLayer(base,'invalid',1,2,context),/unknown layer/);
 A.throws(()=>U.setLayer(base,'vine',{bogus:1}),/unknown layer field/);
 A.throws(()=>U.moveRoot(c,1,2,context),/unresolved anchor/);
});
test('authoring: one-shot transport and viewport conversion',()=>{
 const m=H.compile(H.defaults()).meta;
 A.equal(U.frame(0,m),0);A.equal(U.frame(10,m),39);A.equal(U.seek(-1,m),0);near(U.advance(.5,1,m),39/60);
 for(let i=0;i<40;i++)A.equal(U.frame(i/60,m),i);
 A.throws(()=>U.advance(0,-1,m));A.throws(()=>U.seek(NaN,m));A.throws(()=>U.seek(0,{...m,loop:true}));
 A.deepEqual(U.pointer(138,84,{left:10,top:20,width:256,height:128}),{x:256,y:256});
 A.throws(()=>U.pointer(0,0,{left:0,top:0,width:0,height:10}));
});
async function run(){
 const cfg=H.defaults(),states=[],renderers=[];let failCreate=false,failAt=null,failAlways=false,failLoad=false,delay=null;
 const modelAsset=physics=>{let entry=null,clock=0,resetCount=0;const a={animations:['idle','walk'],skins:['default','alt'],defaultAnimation:'idle',defaultSkin:'default',destroyed:0};
  const m={visible:true,skeleton:{time:0,physicsConstraints:physics?[{reset(){clock=0;resetCount++;}}]:[],setSkin(v){this.skin=v;},setSkinByName(v){this.skin=v;},setToSetupPose(){}},state:{clearTracks(){entry=null;},setAnimation(i,name){entry={animation:{name},trackTime:0};},getCurrent(){return entry;}},update(dt){clock+=dt;if(entry)entry.trackTime+=dt;},updateLocalTransform(){},get clock(){return clock;},get resets(){return resetCount;}};
  a.model=m;a.destroy=()=>{a.destroyed++;};states.push(a);return a;};
 const loader={async create(src){if(failLoad)throw Error('loader failure');if(delay)await delay;return modelAsset(src.physics);}};
 const runtime={createRenderer({settings,model}){if(failCreate)throw Error('allocation failure');const plan=H.compile(settings);const r={settings:plan.settings,meta:plan.meta,model,dead:0,missing:[],capacityExceeded:[],sample:null,seek(t){if(failAlways||t===failAt)throw Error('paint failure');return this.sample={t,track:model?.state.getCurrent()?.trackTime??0,skin:model?.skeleton.skin??null};},destroy(){this.dead++;}};renderers.push(r);return r;}};
 const session=S.createSession({runtime,loader,models:{addChild(){}},initial:cfg});
 A.equal(session.seconds,0);A.equal(session.meta.frames,40);A.equal(session.asset,null);A.equal(session.seek(100).t,39/60);
 const input={physics:false};await session.replaceSource(input);const first=session.asset;A.equal(session.source,input);A.equal(session.options.animation,'idle');A.equal(session.options.skin,'default');A.equal(renderers[0].dead,1);
 session.seek(.25);A.equal(session.sample.track,.25);session.setOptions({...session.options,speed:2,skin:'alt',visible:false});A.equal(session.sample.track,.5);A.equal(first.model.visible,false);A.equal(session.sample.skin,'alt');session.seek(.1);A.equal(session.sample.track,.2);
 A.throws(()=>session.setOptions({...session.options,animation:'bad'}),/unknown/);A.equal(session.options.animation,'idle');
 failAt=.3;A.throws(()=>session.seek(.3),/paint failure/);A.equal(session.seconds,.1);A.equal(session.sample.track,.2);failAt=null;
 failCreate=true;A.throws(()=>session.configure({...cfg,baseWidth:5}),/allocation/);A.equal(session.settings.baseWidth,cfg.baseWidth);A.equal(session.seconds,.1);A.equal(session.sample.track,.2);await A.rejects(()=>session.replaceSource({physics:true}),/allocation/);A.equal(states.at(-1).destroyed,1);A.equal(first.destroyed,0);A.equal(session.asset,first);failCreate=false;
 failLoad=true;await A.rejects(()=>session.replaceSource({}),/loader/);A.equal(session.asset,first);A.equal(session.busy,false);failLoad=false;
 session.seek(.5);session.configure({...cfg,durationFrames:20});A.equal(session.seconds,19/60);A.equal(session.meta.frames,20);A.equal(session.sample.t,19/60);A.equal(session.asset,first);
 await session.replaceSource(null);A.equal(first.destroyed,1);A.equal(session.asset,null);A.equal(session.source,null);A.equal(session.options.animation,'');A.equal(session.options.skin,'');
 await session.replaceSource({physics:true});session.configure(cfg);const p=session.asset;session.setOptions({...session.options,speed:2.5});session.seek(30/60);const clock=p.model.clock;A.ok(Math.abs(clock-1.25)<1e-10);session.seek(6/60);A.ok(Math.abs(p.model.clock-.25)<1e-10);session.seek(30/60);A.ok(Math.abs(p.model.clock-clock)<1e-10);session.seek(30/60);A.equal(p.model.clock,clock);session.setOptions({...session.options,speed:0});A.equal(p.model.clock,0);A.equal(p.model.state.getCurrent().trackTime,0);
 let release;delay=new Promise(r=>{release=r;});const pending=session.replaceSource({physics:true});A.equal(session.busy,true);A.throws(()=>session.seek(0),/busy/);session.destroy();release();await A.rejects(()=>pending,/destroyed/);A.equal(p.destroyed,1);A.equal(states.at(-1).destroyed,1);A.equal(session.asset,null);A.equal(session.busy,false);session.destroy();A.ok(renderers.every(r=>r.dead===1));A.throws(()=>session.configure(cfg),/destroyed/);
 delay=null;const s2=S.createSession({runtime,loader,models:{addChild(){}},initial:cfg});failAlways=true;A.throws(()=>s2.seek(.1),/rollback failed/);A.equal(s2.broken,true);A.throws(()=>s2.seek(0),/recreate session/);failAlways=false;s2.destroy();A.ok(renderers.every(r=>r.dead===1));
}
if(require.main===module)run().then(()=>console.log('Vine Growth pose PASS'),e=>{console.error(e);process.exitCode=1;});
module.exports={run};
