(function(root,make){const api=Object.freeze(make());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxIceShatterPathEdit=api;})(globalThis,function(){
'use strict';
const copy=v=>JSON.parse(JSON.stringify(v));
const point=p=>Array.isArray(p)&&p.length===2&&[p[0],p[1]].every(v=>Number.isFinite(v)&&Math.abs(v)<=1000000);
const fail=()=>{throw RangeError('ICE-02 invalid fracture edit');};
function segment(path,index){if(!Number.isInteger(index)||index<0||index>=path.segments.length)fail();return path.segments[index];}
function movePoint(path,index,key,target){
 if(!['p0','p1','p2','p3'].includes(key)||!point(target))fail();
 const next=copy(path),s=segment(next,index),n=next.segments.length;
 const set=(i,k,p)=>{if(!point(p))fail();next.segments[i][k]=p.slice();};
 if(key==='p1'||key==='p2'){set(index,key,target);return next;}
 const explicitSeam=next.closed&&Math.hypot(next.segments[0].p0[0]-next.segments[n-1].p3[0],next.segments[0].p0[1]-next.segments[n-1].p3[1])<=1e-6;
  const anchors=[[index,key]];
 if(key==='p0'&&(index>0||explicitSeam))anchors.push([(index+n-1)%n,'p3']);
 if(key==='p3'&&(index<n-1||explicitSeam))anchors.push([(index+1)%n,'p0']);
 for(const [i,k] of anchors){const h=k==='p0'?'p1':'p2',q=next.segments[i][k],v=next.segments[i][h];set(i,h,[v[0]+target[0]-q[0],v[1]+target[1]-q[1]]);set(i,k,target);}
 return next;
}
function splitSegment(path,index){
 if(path.segments.length>=256)fail();const next=copy(path),s=segment(next,index),mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
 const a=mid(s.p0,s.p1),b=mid(s.p1,s.p2),c=mid(s.p2,s.p3),d=mid(a,b),e=mid(b,c),m=mid(d,e);
 next.segments.splice(index,1,{p0:s.p0,p1:a,p2:d,p3:m.slice()},{p0:m.slice(),p1:e,p2:c,p3:s.p3});return next;
}
return {movePoint,splitSegment};
});
