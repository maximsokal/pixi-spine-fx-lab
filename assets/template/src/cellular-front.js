(function(root,factory){const api=Object.freeze(factory());if(typeof module==='object'&&module.exports)module.exports=api;else root.FxCellularFront=api;})(globalThis,function(){
 'use strict';
 const fail=label=>{throw RangeError('CELLULAR invalid '+label);};
 function integer(value,min,max,label){if(!Number.isInteger(value)||value<min||value>max)fail(label);return value;}
 function compile(input){
  const keys=['width','height','cells','neighborhood','boundary','maxSteps'];
  if(!input||typeof input!=='object'||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))fail('configuration');
  const width=integer(input.width,1,1024,'width'),height=integer(input.height,1,1024,'height'),size=width*height;
  const {cells,neighborhood,boundary}=input,maxSteps=integer(input.maxSteps,0,3600,'steps');
  if(!(cells instanceof Uint8Array)||cells.length!==size)fail('cell raster');
  if(![4,8].includes(neighborhood)||!['closed','wrap'].includes(boundary))fail('topology');
  const grid=new Uint8Array(cells),arrivals=new Int32Array(size).fill(-1),queue=new Uint32Array(size);
  let head=0,tail=0;
  for(let i=0;i<size;i++){if(grid[i]>2)fail('cell value');if(grid[i]===1){arrivals[i]=0;queue[tail++]=i;}}
  const offsets=neighborhood===4?[[-1,0],[1,0],[0,-1],[0,1]]:[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
  while(head<tail){
   const i=queue[head++],next=arrivals[i]+1;if(next>maxSteps)continue;
   const x=i%width,y=Math.floor(i/width);
   for(const [dx,dy] of offsets){
    let xx=x+dx,yy=y+dy;
    if(boundary==='wrap'){xx=(xx+width)%width;yy=(yy+height)%height;}
    else if(xx<0||xx>=width||yy<0||yy>=height)continue;
    const j=yy*width+xx;if(grid[j]===2||arrivals[j]>=0)continue;
    arrivals[j]=next;queue[tail++]=j;
   }
  }
  function raster(step,frontier){integer(step,0,maxSteps,'sample step');const out=new Uint8Array(size);for(let i=0;i<size;i++){const t=arrivals[i];if(frontier?t===step:t>=0&&t<=step)out[i]=255;}return out;}
  return Object.freeze({width,height,maxSteps,neighborhood,boundary,arrivalAt(x,y){integer(x,0,width-1,'x');integer(y,0,height-1,'y');return arrivals[y*width+x];},maskAt(step){return raster(step,false);},frontierAt(step){return raster(step,true);}});
 }
 function compileWeighted(input){
  const keys=['width','height','cells','costs','neighborhood','boundary','maxSteps'];
  if(!input||typeof input!=='object'||Object.keys(input).length!==keys.length||keys.some(k=>!Object.hasOwn(input,k)))fail('configuration');
  const width=integer(input.width,1,1024,'width'),height=integer(input.height,1,1024,'height'),size=width*height,maxSteps=integer(input.maxSteps,0,3600,'steps');
  const {cells,costs,neighborhood,boundary}=input;
  if(!(cells instanceof Uint8Array)||cells.length!==size||!(costs instanceof Uint8Array)||costs.length!==size)fail('weighted raster');
  if(![4,8].includes(neighborhood)||!['closed','wrap'].includes(boundary))fail('topology');
  const grid=new Uint8Array(cells),weights=new Uint8Array(costs),arrivals=new Int32Array(size).fill(-1),links=new Int32Array(size),buckets=new Int32Array(maxSteps+1).fill(-1);
  function enqueue(i,t){arrivals[i]=t;links[i]=buckets[t];buckets[t]=i;}
  for(let i=0;i<size;i++){if(grid[i]>2||weights[i]<1||weights[i]>16)fail('cell value or cost');if(grid[i]===1)enqueue(i,0);}
  const offsets=neighborhood===4?[[-1,0],[1,0],[0,-1],[0,1]]:[[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]];
  for(let t=0;t<=maxSteps;t++)while(buckets[t]>=0){
   const i=buckets[t];buckets[t]=links[i];const x=i%width,y=Math.floor(i/width);
   for(const [dx,dy] of offsets){let xx=x+dx,yy=y+dy;
    if(boundary==='wrap'){xx=(xx+width)%width;yy=(yy+height)%height;}else if(xx<0||xx>=width||yy<0||yy>=height)continue;
    const j=yy*width+xx,next=t+weights[j];if(grid[j]===2||arrivals[j]>=0||next>maxSteps)continue;enqueue(j,next);
   }
  }
  function raster(step,frontier){integer(step,0,maxSteps,'sample step');const out=new Uint8Array(size);for(let i=0;i<size;i++){const t=arrivals[i];if(frontier?t===step:t>=0&&t<=step)out[i]=255;}return out;}
  return Object.freeze({width,height,maxSteps,neighborhood,boundary,arrivalAt(x,y){integer(x,0,width-1,'x');integer(y,0,height-1,'y');return arrivals[y*width+x];},maskAt(step){return raster(step,false);},frontierAt(step){return raster(step,true);}});
 }
 return {compile,compileWeighted};
});
