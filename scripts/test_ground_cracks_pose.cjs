'use strict';
// Real authoring/pose numerics against a logical world plane; no browser or GPU.
function run(H,An,A,U,Pn,test){
 const near=(a,b,e=1e-7)=>A.ok(Math.abs(a-b)<=e,a+' != '+b),anchor=(type,name='',slot='')=>({type,name,slot});
 // toLocal inverts a world pose of (100,200), 90 degrees, scale 2 around the logical plane.
 const toLocal=p=>{const a=-Math.PI/2,s=.5,dx=(p.x-100)*s,dy=(p.y-200)*s;return {x:dx*Math.cos(a)-dy*Math.sin(a),y:dx*Math.sin(a)+dy*Math.cos(a)};};
 const ctx={world:{destroyed:false,toLocal},model:{destroyed:false,skeleton:{findBone:()=>null,findSlot:()=>null}},Spine:null},positions=c=>U.positions(c,ctx);
 test('fixed one-shot transport, exact frame boundaries and reverse',()=>{
  A.equal(U.seek(-10),0);A.equal(U.seek(1),39/60);A.equal(U.advance(.6,.1),39/60);A.equal(U.advance(.05,.2,-1),0);A.equal(U.advance(.25,.125,-1),.125);
  for(let i=0;i<40;i++){A.equal(U.frame(i/60),i);if(i>0)A.equal(U.frame(i/60-1e-12),i-1);if(i<39)A.equal(U.frame(i/60+1e-12),i);}
  for(const t of [NaN,Infinity,-Infinity,'0'])A.throws(()=>U.seek(t));
  for(const dt of [-1,NaN,Infinity])A.throws(()=>U.advance(0,dt));A.throws(()=>U.advance(0,1,0));
 });
 test('logical viewport inverse at 50/100/200%, translated and rectangular',()=>{
  for(const z of [.5,1,2])for(const [x,y] of [[0,0],[256,320],[512,512],[-10,530]]){const rect={left:41,top:-32,width:512*z,height:512*z};const p=U.pointer(rect.left+x*z,rect.top+y*z,rect);near(p.x,x);near(p.y,y);}
  A.deepEqual(U.pointer(110,220,{left:10,top:20,width:200,height:400}),{x:256,y:256});
  for(const rect of [null,{left:0,top:0,width:0,height:512},{left:0,top:0,width:512,height:-1},{left:NaN,top:0,width:512,height:512}])A.throws(()=>U.pointer(1,2,rect));
  A.throws(()=>U.pointer(Infinity,2,{left:0,top:0,width:512,height:512}));
 });
 test('compose inverse matches degree rotation and positive uniform scale',()=>{
  const b={x:100,y:200,rotation:90,scale:2},v={x:4,y:7,rotation:12},p=U.compose(b,v);near(p.x,86);near(p.y,208);near(p.rotation,102);near(p.scale,2);const q=U.inverse(b,p.x,p.y);near(q.x,4);near(q.y,7);
  for(const base of [null,{...b,scale:0},{...b,scale:-1},{...b,rotation:NaN}]){A.throws(()=>U.compose(base,v));A.throws(()=>U.inverse(base,1,2));}
  A.throws(()=>U.inverse(b,1e8,0));A.throws(()=>U.inverse(b,NaN,0));
 });
 test('default markers, immutable impact move, sibling isolation and sampled offsets',()=>{
  const c=H.defaults(),before=JSON.stringify(c),p=positions(c);for(const k of ['impact','primary','branches','dust']){near(p[k].x,256);near(p[k].y,256);}
  const n=U.move(c,'impact',280,335,ctx),q=positions(n),a=H.compile(c).sample(.2),b=H.compile(n).sample(.2);
  A.equal(JSON.stringify(c),before);A.ok(Object.isFrozen(n)&&Object.isFrozen(n.layers));A.deepEqual(n,H.normalize(JSON.parse(JSON.stringify(n))));A.deepEqual(n.layers,H.normalize(c).layers);A.deepEqual(n.curves,H.normalize(c).curves);A.deepEqual(n.palettes,H.normalize(c).palettes);
  for(const k of ['impact','primary','branches','dust']){near(q[k].x,280);near(q[k].y,335);}
  for(const k of H.LAYERS)for(let i=0;i<a.layers[k].length;i++){near(b.layers[k][i].x-a.layers[k][i].x,24);near(b.layers[k][i].y-a.layers[k][i].y,79);}
  for(const k of H.LAYERS){const v=U.move(n,k,q[k].x+10,q[k].y-5,ctx),z=H.compile(v).sample(.2),y=H.compile(n).sample(.2);
   for(const other of H.LAYERS.filter(x=>x!==k))A.deepEqual(z.layers[other],y.layers[other]);
   for(let i=0;i<Math.min(z.layers[k].length,y.layers[k].length);i++){near(z.layers[k][i].x-y.layers[k][i].x,10);near(z.layers[k][i].y-y.layers[k][i].y,-5);}
   A.deepEqual(v.impact,n.impact);}
 });
 test('world/local anchors, layer override and missing-anchor isolation',()=>{
  for(const a of [anchor('world'),anchor('local')]){const c=H.defaults();c.impact.anchor=a;c.impact.x=4;c.impact.y=7;c.impact.rotation=31;c.layers.primary.anchor=anchor('world');c.layers.primary.x=12;c.layers.primary.y=8;
   const base=An.resolve(a,ctx),p=positions(c);near(p.impact.x,base.x+base.scale*(4*Math.cos(base.rotation*Math.PI/180)-7*Math.sin(base.rotation*Math.PI/180)));near(p.primary.x,12);near(p.primary.y,8);
   const n=U.move(c,'primary',p.primary.x+20,p.primary.y-10,ctx),q=positions(n);near(q.primary.x,p.primary.x+20);near(q.primary.y,p.primary.y-10);A.deepEqual(q.impact,p.impact);}
  const c=H.defaults();c.impact.anchor=anchor('bone','missing');c.layers.primary.visible=false;const p=positions(c);A.equal(p.impact,null);A.equal(p.primary,null);A.equal(p.branches,null);A.equal(p.dust,null);
  A.throws(()=>U.move(c,'primary',100,100,ctx));A.throws(()=>U.move(c,'impact',100,100,ctx));A.throws(()=>U.move(c,'unknown',100,100,ctx));
  c.layers.dust.anchor=anchor('world');A.throws(()=>U.move(c,'dust',10001,0,ctx));const d=U.move(c,'dust',100,100,ctx);near(d.layers.dust.x,100);near(d.layers.dust.y,100);
  const off=H.defaults();off.layers.branches.enabled=false;near(positions(off).branches.x,256);
 });
 test('pose options, absolute seek bounds and cache invalidation',()=>{
  A.deepEqual(Pn.options({animation:'',skin:'',speed:1,visible:true},null),{animation:'',skin:'',speed:1,visible:true});
  for(const o of [null,{animation:'',skin:'',speed:-1,visible:true},{animation:'',skin:'',speed:5,visible:true},{animation:'',skin:'',speed:NaN,visible:true},{animation:'',skin:'',speed:1,visible:1}])A.throws(()=>Pn.options(o,null));
  A.equal(Pn.seek(null,.4,{animation:'',skin:'',speed:1,visible:true}),.4);A.throws(()=>Pn.seek(null,NaN,{animation:'',skin:'',speed:1,visible:true}));
  A.equal(Pn.seekAbsolute(null,2,{animation:'',skin:'',speed:1,visible:true}),2);A.throws(()=>Pn.seekAbsolute(null,3600/60,{animation:'',skin:'',speed:1,visible:true}));A.throws(()=>Pn.seekAbsolute(null,-1,{animation:'',skin:'',speed:1,visible:true}));
  const model={skeleton:{physicsConstraints:[],setSkin(){},setSkinByName(){},setToSetupPose(){},state:{clearTracks(){},getCurrent(){return null;},setAnimation(){}},update(){},updateLocalTransform(){}},state:{clearTracks(){},getCurrent(){return null;},setAnimation(){}},update(){},updateLocalTransform(){},visible:true};
  const asset={model,animations:['idle'],skins:['default']};
  A.equal(Pn.seek(asset,.25,{animation:'idle',skin:'default',speed:1,visible:true}),.25);A.equal(Pn.seek(asset,.1,{animation:'idle',skin:'default',speed:1,visible:true}),.1);Pn.invalidate(asset);A.equal(Pn.seek(asset,.1,{animation:'idle',skin:'default',speed:1,visible:true}),.1);
  A.throws(()=>Pn.seek(asset,.1,{animation:'missing',skin:'',speed:1,visible:true}));
 });
}
module.exports=run;
if(require.main===module){run(require('../assets/ground-cracks/src/ground-cracks-core.js'),require('../assets/ground-cracks/src/ground-cracks-anchors.js'),require('node:assert/strict'),require('../assets/ground-cracks/src/ground-cracks-authoring.js'),require('../assets/ground-cracks/src/ground-cracks-pose.js'),require('node:test').test);}
