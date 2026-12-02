'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const get = () => require('../assets/rolling-fog/src/fog-field.js');
const points = [[0,0],[13,12],[-53,-18],[89,31],[176,0]];
const values = (field,time) => points.map(([x,y]) => field.sample(x,y,time));
test('seeded field is independent of sample order and immutable input', () => {
 const {defaults,createField} = get(), settings = defaults(), field = createField(settings);
 const expected = values(field,.75);
 values(field,1.9); values(field,-.3); settings.seed++;
 assert.deepEqual(values(field,.75),expected);
 assert.deepEqual(values(createField(defaults()),.75),expected);
 assert.notDeepEqual(values(createField(settings),.75),expected);
 assert.ok(Object.isFrozen(field.settings));
});
test('exact loop seam and near-seam continuity for arbitrary authored periods', () => {
 const {defaults,createField} = get();
 for (const durationFrames of [40,120,137]) {
  const field = createField({...defaults(),durationFrames}), period = durationFrames/60;
  assert.deepEqual(values(field,0),values(field,period));
  assert.deepEqual(values(field,1/60),values(field,period+1/60));
  assert.deepEqual(values(field,0),values(field,-period));
  for (const [x,y] of points) {
   const at = field.sample(x,y,0), before = field.sample(x,y,period-1e-5), after = field.sample(x,y,1e-5);
   assert.ok(Math.abs(before-at)<1e-4 && Math.abs(after-at)<1e-4);
   assert.ok(Math.abs((at-before)/1e-5-(after-at)/1e-5)<.01);
  }
 }
});
test('frame rate does not change common sample times', () => {
 const {defaults,createField} = get(), field = createField(defaults());
 for (let frame=0;frame<120;frame+=2) {
  assert.deepEqual(values(field,(frame/2)/30),values(field,frame/60));
  assert.deepEqual(values(field,frame/60),values(field,(frame*2)/120));
 }
});
test('alpha stays bounded and fades to transparent at vertical edges', () => {
 const {defaults,createField} = get();
 for (const softness of [0,.85,1]) for (const noiseScale of [.002,.08]) {
  const field = createField({...defaults(),softness,noiseScale,maximumAlpha:.9,height:15});
  let visible = false;
  for(let x=-100;x<=100;x+=5) for(let y=-10;y<=10;y+=.5) {
   const alpha = field.sample(x,y,.37);
   assert.ok(Number.isFinite(alpha) && alpha>=0 && alpha<=.9);
   if(Math.abs(y)>=7.5) assert.equal(alpha,0);
   else if(alpha>0) visible=true;
  }
  assert.ok(visible);
 }
});
test('zero flow is stationary and zero alpha is transparent', () => {
 const {defaults,createField} = get(), stationary = createField({...defaults(),flowSpeed:0});
 assert.deepEqual(values(stationary,0),values(stationary,.77));
 const moving = createField(defaults());
 assert.notDeepEqual(values(moving,0),values(moving,.77));
 assert.deepEqual(values(createField({...defaults(),maximumAlpha:0}),.77),[0,0,0,0,0]);
});
test('invalid settings and sample inputs fail closed', () => {
 const {defaults,createField} = get();
 for(const override of [{seed:1.5},{seed:2147483648},{height:0},{flowSpeed:-1},{noiseScale:NaN},{maximumAlpha:1},{softness:Infinity},{durationFrames:0},{durationFrames:60.5},{unknown:true}]) {
  assert.throws(()=>createField({...defaults(),...override}),/AIR-04/);
 }
 const field=createField(defaults());
 for(const args of [[NaN,0,0],[0,Infinity,0],[0,0,Infinity],[1e7,0,0],[0,0,'1']]) assert.throws(()=>field.sample(...args),/AIR-04/);
});
