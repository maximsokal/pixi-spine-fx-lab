'use strict';
const A=require('node:assert/strict'),{test}=require('node:test');
const C=()=>require('../assets/template/src/cellular-front.js');
function oracle(w,h,grid,neighborhood,boundary,steps){
 let a=Uint8Array.from(grid,v=>v===1?255:0);
 for(let t=0;t<steps;t++){
  const b=a.slice();for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const i=y*w+x;if(grid[i]===2||a[i])continue;
   for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    if(!dx&&!dy||neighborhood===4&&dx&&dy)continue;
    let xx=x+dx,yy=y+dy;if(boundary==='wrap'){xx=(xx+w)%w;yy=(yy+h)%h;}
    if(xx>=0&&xx<w&&yy>=0&&yy<h&&a[yy*w+xx])b[i]=255;
   }
  }a=b;
 }return a;
}
const plan=(w,h,grid,neighborhood=4,boundary='closed',maxSteps=20)=>C().compile({width:w,height:h,cells:Uint8Array.from(grid),neighborhood,boundary,maxSteps});
test('exact Manhattan and Chebyshev arrivals from center',()=>{
 for(const n of [4,8]){const cells=new Uint8Array(25);cells[12]=1;const p=plan(5,5,cells,n);for(let y=0;y<5;y++)for(let x=0;x<5;x++){const dx=Math.abs(x-2),dy=Math.abs(y-2);A.equal(p.arrivalAt(x,y),n===4?dx+dy:Math.max(dx,dy));}}
});
test('all 729 ternary 3x2 grids, four topology modes and every step equal independent synchronous oracle',()=>{
 for(let code=0;code<729;code++){let z=code;const cells=Array.from({length:6},()=>{const v=z%3;z=Math.floor(z/3);return v;});for(const n of [4,8])for(const b of ['closed','wrap']){const p=plan(3,2,cells,n,b,6);for(let t=0;t<=6;t++)A.deepEqual(p.maskAt(t),oracle(3,2,cells,n,b,t));}}
});
test('walls, unreachable cells, wrap and cutoff semantics',()=>{
 const a=plan(5,1,[1,0,2,0,0],4,'closed',3),b=plan(5,1,[1,0,2,0,0],4,'wrap',3);A.equal(a.arrivalAt(2,0),-1);A.equal(a.arrivalAt(4,0),-1);A.equal(b.arrivalAt(4,0),1);A.equal(b.arrivalAt(3,0),2);A.equal(plan(5,1,[1,0,0,0,0],4,'closed',1).arrivalAt(2,0),-1);A.deepEqual(plan(1,1,[1],8,'wrap',0).maskAt(0),Uint8Array.of(255));
});
test('arbitrary seek, independent snapshots and exact newly reached frontier',()=>{
 const input=Uint8Array.of(1,0,0,0,0);const p=C().compile({width:5,height:1,cells:input,neighborhood:4,boundary:'closed',maxSteps:4});input.fill(2);const mask=p.maskAt(3);mask.fill(0);A.deepEqual(p.maskAt(3),Uint8Array.of(255,255,255,255,0));A.deepEqual(p.maskAt(0),Uint8Array.of(255,0,0,0,0));A.deepEqual(p.frontierAt(2),Uint8Array.of(0,0,255,0,0));A.deepEqual(p.frontierAt(0),p.maskAt(0));
});
test('invalid shape, values, budget, coordinates and time fail closed',()=>{
 const compile=C().compile,base={width:2,height:1,cells:Uint8Array.of(1,0),neighborhood:4,boundary:'closed',maxSteps:1};for(const v of [{width:0},{width:1025},{height:1.5},{cells:[1,0]},{cells:Uint8Array.of(1)},{cells:Uint8Array.of(1,3)},{neighborhood:6},{boundary:'mirror'},{maxSteps:3601},{maxSteps:NaN},{extra:true}])A.throws(()=>compile({...base,...v}),/CELLULAR/);const p=compile(base);for(const t of [-1,2,.5,NaN])A.throws(()=>p.maskAt(t),/CELLULAR/);A.throws(()=>p.arrivalAt(2,0),/CELLULAR/);A.throws(()=>p.arrivalAt(0,.5),/CELLULAR/);
});
test('maximum grid bounded and exact without per-step scanning',()=>{
 const cells=new Uint8Array(1024*1024);cells[0]=1;const p=plan(1024,1024,cells,4,'closed',3600);A.equal(p.arrivalAt(1023,1023),2046);A.equal(p.maskAt(2046).every(v=>v===255),true);A.equal(p.frontierAt(2046).reduce((s,v)=>s+v,0),255);
});
