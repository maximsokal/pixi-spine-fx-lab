// FX-SCENE-COMPOSER-01 slice D: opt-in scene transition/flow board.
// A data-only directed graph of scene cards: stable scene IDs, typed edge guards,
// cycle and dangling-edge rejection, deterministic BFS/DFS traversal and
// reference-counted resource cleanup. Guards are data descriptors evaluated by pure
// functions - nothing here evaluates a code string, reads a clock or invokes an FX engine.
// The board is a preview/storyboard tool: it never exports native Spine animation.
(function(root,make){
 'use strict';
 const api=Object.freeze(make());
 if(typeof module==='object'&&module.exports)module.exports=api;else root.FxSceneFlow=api;
})(globalThis,function(){
 'use strict';
 const LIMITS=Object.freeze({scenes:64,edges:256,resources:32,guardValues:32,stateKeys:64,priority:9999,layout:1e6,text:256});
 // Gorest-inspired but intentionally small: preview transitions only, no game rules.
 const EDGE_KINDS=Object.freeze(['scene-transition','ui-navigation','ui-overlay']);
 const TRIGGERS=Object.freeze(['auto','interaction','button','system']);
 const GUARD_KINDS=Object.freeze(['always','state-equals','state-not-equals','state-in',
  'state-truthy','state-falsy','state-gte','state-lte']);
 const TRAVERSAL_ORDERS=Object.freeze(['bfs','dfs']);
 const SCHEMA_VERSION=1;
 const GRAPH_KEYS=Object.freeze(['schemaVersion','flowId','revision','scenes','edges','provenance']);
 const SCENE_KEYS=Object.freeze(['id','label','contextRef','resources','layout']);
 const SCENE_PATCH_KEYS=Object.freeze(['label','contextRef','resources','layout']);
 const EDGE_KEYS=Object.freeze(['id','from','to','kind','trigger','guard','priority','resources']);
 const EDGE_PATCH_KEYS=Object.freeze(['from','to','kind','trigger','guard','priority','resources']);
 const PROVENANCE_KEYS=Object.freeze(['generator','format','source','label']);

 // Every failure is a typed error: the FX-SCENE-FLOW prefix stays stable for callers,
 // `code` names the failure class and detail fields (e.g. cycle.path) stay machine-readable.
 function fail(code,message,details){
  const error=Error('FX-SCENE-FLOW: '+message);
  error.code=code;
  if(details)for(const key of Object.keys(details))error[key]=details[key];
  throw error;
 }
 const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
 const object=(v,k)=>{if(!isObject(v))fail('invalid','invalid '+k);return v;};
 const allowed=(o,keys)=>{object(o,'object');for(const k of Object.keys(o))if(!keys.includes(k))fail('unexpected-field','unexpected field '+k);};
 const exact=(o,keys)=>{object(o,'object');if(Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)))fail('unexpected-field','unexpected fields');};
 const int=(v,min,max,k)=>{if(!Number.isSafeInteger(v)||v<min||v>max)fail('invalid','invalid '+k);return v;};
 const finite=(v,k)=>{if(typeof v!=='number'||!Number.isFinite(v))fail('invalid','invalid '+k);return v;};
 const num=(v,min,max,k)=>{finite(v,k);if(v<min||v>max)fail('invalid','invalid '+k);return v;};
 const oneOf=(v,list,k)=>{if(!list.includes(v))fail('invalid','invalid '+k);return v;};
 const id=(v,k)=>{if(typeof v!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/.test(v))fail('invalid','invalid '+k);return v;};
 const text=(v,k)=>{if(typeof v!=='string'||!v.trim()||v.length>LIMITS.text||/[\u0000-\u001f]/.test(v))fail('invalid','invalid '+k);return v;};
 const ref=(v,k)=>{if(typeof v!=='string'||!v.trim()||v.length>LIMITS.text||/[\u0000-\u001f]/.test(v))fail('invalid','invalid '+k);return v;};
 const hash32=s=>{let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193)>>>0;}return h>>>0;};

 // Deterministic adjacency/edge order everywhere: lower priority first, then edge ID.
 const compareEdges=(a,b)=>a.priority-b.priority||(a.id<b.id?-1:a.id>b.id?1:0);
 const compareIds=(a,b)=>(a.id<b.id?-1:a.id>b.id?1:0);
 const sortedStrings=values=>values.slice().sort();

 function primitive(value,label){
  if(value===null||typeof value==='boolean')return value;
  if(typeof value==='number')return finite(value,label);
  if(typeof value==='string'){
   if(value.length>LIMITS.text||/[\u0000-\u001f]/.test(value))fail('invalid','invalid '+label);
   return value;
  }
  return fail('invalid','invalid '+label);
 }
 const typeKey=value=>value===null?'null':typeof value+':'+String(value);

 function parseProvenance(input){
  if(input===undefined)return Object.freeze({generator:'FxSceneFlow',format:'scene-flow-graph'});
  allowed(input,PROVENANCE_KEYS);
  if(input.generator!==undefined&&input.generator!=='FxSceneFlow')fail('invalid','invalid provenance generator');
  if(input.format!==undefined&&input.format!=='scene-flow-graph')fail('invalid','invalid provenance format');
  const out={generator:'FxSceneFlow',format:'scene-flow-graph'};
  if(input.source!==undefined)out.source=text(input.source,'provenance source');
  if(input.label!==undefined)out.label=text(input.label,'provenance label');
  return Object.freeze(out);
 }
 function parseResources(input){
  if(input===undefined)return Object.freeze([]);
  if(!Array.isArray(input)||input.length>LIMITS.resources)fail('invalid','invalid resource references');
  const out=[];
  for(const entry of input){
   const value=ref(entry,'resource reference');
   if(out.includes(value))fail('invalid','duplicate resource reference '+value);
   out.push(value);
  }
  return Object.freeze(out);
 }
 function parseLayout(input){
  exact(input,['x','y']);
  return Object.freeze({x:num(input.x,-LIMITS.layout,LIMITS.layout,'layout x'),
   y:num(input.y,-LIMITS.layout,LIMITS.layout,'layout y')});
 }

 // --- typed guards ---------------------------------------------------------------------
 // A guard is data: {kind, params}. Each kind has an exact param schema, so a saved graph
 // can never smuggle a function, a code string or an unbounded value list into a guard.
 function normalizeGuard(input){
  if(input===undefined)input={kind:'always'};
  object(input,'guard');
  allowed(input,['kind','params']);
  const kind=oneOf(input.kind,GUARD_KINDS,'guard kind');
  const params=input.params===undefined?{}:object(input.params,'guard params');
  if(kind==='always'){
   exact(params,[]);
   return Object.freeze({kind});
  }
  if(kind==='state-truthy'||kind==='state-falsy'){
   exact(params,['key']);
   return Object.freeze({kind,params:Object.freeze({key:id(params.key,'guard key')})});
  }
  if(kind==='state-in'){
   exact(params,['key','values']);
   if(!Array.isArray(params.values)||params.values.length<1||params.values.length>LIMITS.guardValues)
    fail('invalid','invalid guard values');
   const values=params.values.map((value,index)=>primitive(value,'guard value '+index));
   if(new Set(values.map(typeKey)).size!==values.length)fail('invalid','duplicate guard value');
   return Object.freeze({kind,params:Object.freeze({key:id(params.key,'guard key'),values:Object.freeze(values)})});
  }
  if(kind==='state-gte'||kind==='state-lte'){
   exact(params,['key','value']);
   return Object.freeze({kind,params:Object.freeze({key:id(params.key,'guard key'),value:finite(params.value,'guard value')})});
  }
  exact(params,['key','value']);
  return Object.freeze({kind,params:Object.freeze({key:id(params.key,'guard key'),value:primitive(params.value,'guard value')})});
 }
 function verdict(passed){return Object.freeze({passed,reason:passed?'matched':'value-mismatch'});}
 // Missing-key policy: every state guard fails when the key is absent. A guard never
 // treats "undefined" as a value, so `state-not-equals` cannot pass by accident.
 function guardVerdict(guard,state){
  if(guard.kind==='always')return Object.freeze({passed:true,reason:'always'});
  const key=guard.params.key;
  if(!Object.hasOwn(state,key))return Object.freeze({passed:false,reason:'missing-key'});
  const actual=state[key];
  switch(guard.kind){
   case 'state-equals':return verdict(actual===guard.params.value);
   case 'state-not-equals':return verdict(actual!==guard.params.value);
   case 'state-in':return verdict(guard.params.values.some(value=>value===actual));
   case 'state-truthy':return verdict(Boolean(actual));
   case 'state-falsy':return verdict(!actual);
   case 'state-gte':return verdict(typeof actual==='number'&&actual>=guard.params.value);
   case 'state-lte':return verdict(typeof actual==='number'&&actual<=guard.params.value);
   default:return fail('invalid','invalid guard kind');
  }
 }
 function readState(input){
  if(input===undefined)return Object.freeze({});
  object(input,'state');
  const keys=Object.keys(input);
  if(keys.length>LIMITS.stateKeys)fail('invalid','state key budget');
  const out={};
  for(const key of keys){id(key,'state key');out[key]=primitive(input[key],'state value '+key);}
  return Object.freeze(out);
 }
 // Public pure guard oracle: raw descriptor + raw state in, frozen verdict out.
 function evaluateGuard(input,state){
  return guardVerdict(normalizeGuard(input),readState(state));
 }

 // --- scene nodes and typed edges ------------------------------------------------------
 function normalizeScene(input,mode){
  object(input,'scene');
  allowed(input,SCENE_KEYS);
  if(mode!=='add'){
   const missing=['id','resources'].filter(key=>!Object.hasOwn(input,key));
   if(missing.length)fail('invalid','missing '+missing.join(','));
  }
  const scene={id:id(input.id,'scene ID'),resources:parseResources(input.resources)};
  if(input.label!==undefined)scene.label=text(input.label,'scene label');
  if(input.contextRef!==undefined)scene.contextRef=ref(input.contextRef,'scene contextRef');
  if(input.layout!==undefined)scene.layout=parseLayout(input.layout);
  return Object.freeze(scene);
 }
 function normalizeEdge(input,mode){
  object(input,'edge');
  allowed(input,EDGE_KEYS);
  if(mode!=='add'){
   const missing=EDGE_KEYS.filter(key=>!Object.hasOwn(input,key));
   if(missing.length)fail('invalid','missing '+missing.join(','));
  }
  return Object.freeze({
   id:id(input.id,'edge ID'),
   from:id(input.from,'edge from'),
   to:id(input.to,'edge to'),
   kind:input.kind===undefined?'scene-transition':oneOf(input.kind,EDGE_KINDS,'edge kind'),
   trigger:input.trigger===undefined?'auto':oneOf(input.trigger,TRIGGERS,'edge trigger'),
   guard:normalizeGuard(input.guard),
   priority:input.priority===undefined?0:int(input.priority,0,LIMITS.priority,'edge priority'),
   resources:parseResources(input.resources)
  });
 }

 function freezeGraph(doc){
  return Object.freeze({schemaVersion:SCHEMA_VERSION,flowId:doc.flowId,revision:doc.revision,
   scenes:Object.freeze(doc.scenes.slice()),edges:Object.freeze(doc.edges.slice()),provenance:doc.provenance});
 }
 function useGraph(graph){
  object(graph,'graph');
  if(graph.schemaVersion!==SCHEMA_VERSION)fail('invalid','unsupported schema version');
  if(!Array.isArray(graph.scenes)||!Array.isArray(graph.edges))fail('invalid','invalid graph scenes or edges');
  return graph;
 }
 function createGraph(input){
  if(input===undefined)input={};
  allowed(input,['flowId','provenance']);
  const flowId=input.flowId===undefined
   ?'flow-'+hash32('FxSceneFlow|v1').toString(16).padStart(8,'0')
   :id(input.flowId,'flow ID');
  return freezeGraph({flowId,revision:0,scenes:[],edges:[],provenance:parseProvenance(input.provenance)});
 }
 function indexOfScene(graph,sceneId){
  const index=graph.scenes.findIndex(scene=>scene.id===sceneId);
  if(index<0)fail('unknown-scene','unknown scene ID '+sceneId);
  return index;
 }
 function indexOfEdge(graph,edgeId){
  const index=graph.edges.findIndex(edge=>edge.id===edgeId);
  if(index<0)fail('unknown-edge','unknown edge ID '+edgeId);
  return index;
 }
 function getScene(graph,sceneId){
  useGraph(graph);
  id(sceneId,'scene ID');
  return graph.scenes[indexOfScene(graph,sceneId)];
 }
 function getEdge(graph,edgeId){
  useGraph(graph);
  id(edgeId,'edge ID');
  return graph.edges[indexOfEdge(graph,edgeId)];
}
 // Sorted outgoing edges: the single documented order for traversal and guard evaluation.
 function outgoingEdges(graph,sceneId,trigger){
  useGraph(graph);
  id(sceneId,'scene ID');
  indexOfScene(graph,sceneId);
  const filter=trigger===undefined?null:oneOf(trigger,TRIGGERS,'trigger');
  return Object.freeze(graph.edges.filter(edge=>edge.from===sceneId&&(filter===null||edge.trigger===filter)).sort(compareEdges));
 }

 function addScene(graph,input){
  useGraph(graph);
  if(graph.scenes.length>=LIMITS.scenes)fail('budget','scene budget');
  const scene=normalizeScene(input,'add');
  if(graph.scenes.some(existing=>existing.id===scene.id))fail('duplicate','duplicate scene ID '+scene.id);
  const scenes=graph.scenes.concat([scene]).sort(compareIds);
  return freezeGraph({...graph,revision:graph.revision+1,scenes});
 }
 function updateScene(graph,sceneId,patch){
  useGraph(graph);
  id(sceneId,'scene ID');
  allowed(patch,SCENE_PATCH_KEYS);
  const index=indexOfScene(graph,sceneId),current=graph.scenes[index];
  const merged={...current};
  for(const [key,value] of Object.entries(patch)){
   if(value===null)delete merged[key];
   else merged[key]=value;
  }
  merged.id=current.id;
  // 'add' normalisation applies documented defaults, so `null` in a patch clears a field
  // back to its default (resources -> [], guard -> always, ...) instead of failing.
  const scene=normalizeScene(merged,'add');
  const scenes=graph.scenes.slice();
  scenes[index]=scene;
  return freezeGraph({...graph,revision:graph.revision+1,scenes});
 }

 function resourceRefs(graph){
  const out=new Set();
  for(const scene of graph.scenes)for(const value of scene.resources)out.add(value);
  for(const edge of graph.edges)for(const value of edge.resources)out.add(value);
  return out;
 }
 // Reference-counted cleanup: a resource is released only when no remaining scene or
 // edge still references it, so a texture shared by two shots survives one removal.
 function releasedResources(before,after){
  const remaining=resourceRefs(after),released=[];
  for(const value of resourceRefs(before))if(!remaining.has(value))released.push(value);
  return Object.freeze(sortedStrings(released));
 }
 // Removing a scene cascades its edges and reports every resource handle that is now
 // unreferenced. The returned graph is a new value; the input graph is never mutated.
 function removeScene(graph,sceneId){
  useGraph(graph);
  id(sceneId,'scene ID');
  const index=indexOfScene(graph,sceneId);
  const scenes=graph.scenes.filter((_,i)=>i!==index);
  const edges=graph.edges.filter(edge=>edge.from!==sceneId&&edge.to!==sceneId);
  const next=freezeGraph({...graph,revision:graph.revision+1,scenes,edges});
  return Object.freeze({graph:next,cleanup:releasedResources(graph,next)});
 }
 function removeEdge(graph,edgeId){
  useGraph(graph);
  id(edgeId,'edge ID');
  const index=indexOfEdge(graph,edgeId);
  const edges=graph.edges.filter((_,i)=>i!==index);
  const next=freezeGraph({...graph,revision:graph.revision+1,edges});
  return Object.freeze({graph:next,cleanup:releasedResources(graph,next)});
 }

 function adjacency(graph){
  const map=new Map(graph.scenes.map(scene=>[scene.id,[]]));
  for(const edge of graph.edges)map.get(edge.from).push(edge);
  for(const list of map.values())list.sort(compareEdges);
  return map;
 }
 // Deterministic shortest path via BFS over sorted adjacency; used to build cycle paths.
 function shortestPath(map,start,goal){
  if(start===goal)return [start];
  const queue=[start],previous=new Map([[start,null]]);
  while(queue.length){
   const current=queue.shift();
   for(const edge of map.get(current)||[]){
    const next=edge.to;
    if(previous.has(next))continue;
    previous.set(next,{from:current,edgeId:edge.id});
    if(next===goal){
     const path=[goal];
     for(let node=goal;node!==start;node=previous.get(node).from)path.push(previous.get(node).from);
     return path.reverse();
    }
    queue.push(next);
   }
  }
  return null;
 }
 function assertNoCycle(graph,edge){
  if(edge.from===edge.to){
   const path=Object.freeze([edge.from,edge.from]);
   fail('cycle','cycle detected: '+path.join(' -> '),{path});
  }
  const path=shortestPath(adjacency(graph),edge.to,edge.from);
  if(path){
   const cycle=Object.freeze([edge.from,...path]);
   fail('cycle','cycle detected: '+cycle.join(' -> '),{path:cycle});
  }
 }
 // Full-graph cycle scan (deserialization of a corrupted document): deterministic DFS
 // over sorted scenes/adjacency, returning the first grey-edge cycle path or null.
 function findCycle(graph){
  const map=adjacency(graph),color=new Map(graph.scenes.map(scene=>[scene.id,0])),stack=[];
  const visit=node=>{
   color.set(node,1);stack.push(node);
   for(const edge of map.get(node)||[]){
    const next=edge.to;
    if(color.get(next)===1){
     const cycle=stack.slice(stack.indexOf(next));
     cycle.push(next);
     return cycle;
    }
    if(color.get(next)===0){
     const cycle=visit(next);
     if(cycle)return cycle;
    }
   }
   stack.pop();color.set(node,2);
   return null;
  };
  for(const scene of graph.scenes)if(color.get(scene.id)===0){
   const cycle=visit(scene.id);
   if(cycle)return cycle;
  }
  return null;
 }
 function assertScenesExist(graph,edge){
  if(!graph.scenes.some(scene=>scene.id===edge.from))
   fail('dangling-edge','edge '+edge.id+' references unknown scene '+edge.from);
  if(!graph.scenes.some(scene=>scene.id===edge.to))
   fail('dangling-edge','edge '+edge.id+' references unknown scene '+edge.to);
 }
 function addEdge(graph,input){
  useGraph(graph);
  if(graph.edges.length>=LIMITS.edges)fail('budget','edge budget');
  const edge=normalizeEdge(input,'add');
  if(graph.edges.some(existing=>existing.id===edge.id))fail('duplicate','duplicate edge ID '+edge.id);
  assertScenesExist(graph,edge);
  assertNoCycle(graph,edge);
  const edges=graph.edges.concat([edge]).sort(compareIds);
  return freezeGraph({...graph,revision:graph.revision+1,edges});
 }
 function updateEdge(graph,edgeId,patch){
  useGraph(graph);
  id(edgeId,'edge ID');
  allowed(patch,EDGE_PATCH_KEYS);
  const index=indexOfEdge(graph,edgeId),current=graph.edges[index];
  const merged={...current};
  for(const [key,value] of Object.entries(patch)){
   if(value===null)delete merged[key];
   else merged[key]=value;
  }
  merged.id=current.id;
  const edge=normalizeEdge(merged,'add');
  assertScenesExist(graph,edge);
  const without=freezeGraph({...graph,edges:graph.edges.filter((_,i)=>i!==index)});
  assertNoCycle(without,edge);
  const edges=graph.edges.slice();
  edges[index]=edge;
  edges.sort(compareIds);
  return freezeGraph({...graph,revision:graph.revision+1,edges});
 }

 // --- deterministic traversal ----------------------------------------------------------
 // BFS visits in FIFO order; DFS in LIFO order with sorted neighbours pushed in reverse,
 // so both visit the smallest (priority, edge ID) edge first. Each scene is visited once,
 // at its first-discovery depth; `viaEdgeId` names the edge that discovered it.
 function traverse(graph,startSceneId,options){
  useGraph(graph);
  id(startSceneId,'start scene ID');
  indexOfScene(graph,startSceneId);
  if(options!==undefined)allowed(options,['order']);
  const order=options===undefined||options.order===undefined?'bfs':oneOf(options.order,TRAVERSAL_ORDERS,'traversal order');
  const map=adjacency(graph),seen=new Set([startSceneId]),entries=[];
  const queue=[{sceneId:startSceneId,depth:0,viaEdgeId:null}];
  while(queue.length){
   const entry=order==='bfs'?queue.shift():queue.pop();
   entries.push(Object.freeze(entry));
   const next=[];
   for(const edge of map.get(entry.sceneId)||[]){
    if(seen.has(edge.to))continue;
    seen.add(edge.to);
    next.push({sceneId:edge.to,depth:entry.depth+1,viaEdgeId:edge.id});
   }
   if(order==='bfs')queue.push(...next);
   else for(let i=next.length-1;i>=0;i--)queue.push(next[i]);
  }
  return Object.freeze(entries);
 }

 // --- transition execution -------------------------------------------------------------
 // Guards run in outgoingEdges order (priority, then edge ID) for the requested trigger;
 // evaluation short-circuits at the first pass. Missing state keys fail a guard. The
 // receipt reports old/new texture lifetime: shared handles stay retained (never
 // re-acquired), so reconnecting a shot does not duplicate FX invocation.
 function diffResources(current,next){
  const from=new Set(current?current.resources:[]),to=new Set(next?next.resources:[]);
  const released=[],retained=[],acquired=[];
  for(const value of from)if(to.has(value))retained.push(value);else released.push(value);
  for(const value of to)if(!from.has(value))acquired.push(value);
  return {released:sortedStrings(released),acquired:sortedStrings(acquired),retained:sortedStrings(retained)};
 }
 function stepTransition(graph,input){
  useGraph(graph);
  allowed(input,['sceneId','state','trigger']);
  const sceneId=id(input.sceneId,'scene ID');
  const index=indexOfScene(graph,sceneId);
  const trigger=input.trigger===undefined?'auto':oneOf(input.trigger,TRIGGERS,'trigger');
  const state=readState(input.state);
  const trace=[];
  let selected=null;
  for(const edge of outgoingEdges(graph,sceneId,trigger)){
   const result=guardVerdict(edge.guard,state);
   trace.push(Object.freeze({edgeId:edge.id,from:edge.from,to:edge.to,guardKind:edge.guard.kind,
    priority:edge.priority,passed:result.passed,reason:result.reason}));
   if(result.passed){selected=edge;break;}
  }
  const current=graph.scenes[index];
  const next=selected?graph.scenes[indexOfScene(graph,selected.to)]:null;
  const lifetime=next?diffResources(current,next):{released:[],acquired:[],retained:[]};
  return Object.freeze({
   sceneId,trigger,state,
   status:selected?'transitioned':'no-transition',
   edgeId:selected?selected.id:null,
   nextSceneId:next?next.id:null,
   trace:Object.freeze(trace),
   released:Object.freeze(lifetime.released),
   acquired:Object.freeze(lifetime.acquired),
   retained:Object.freeze(lifetime.retained)
  });
 }

 // --- canonical serialization ----------------------------------------------------------
 function sortValue(value){
  if(Array.isArray(value))return value.map(sortValue);
  if(value&&typeof value==='object'){
   const out={};
   for(const key of Object.keys(value).sort())out[key]=sortValue(value[key]);
   return out;
  }
  return value;
 }
 function sceneDocument(scene){
  const out={id:scene.id,resources:scene.resources};
  if(scene.label!==undefined)out.label=scene.label;
  if(scene.contextRef!==undefined)out.contextRef=scene.contextRef;
  if(scene.layout!==undefined)out.layout=scene.layout;
  return out;
 }
 function edgeDocument(edge){
  const guard=edge.guard.kind==='always'?{kind:'always'}:{kind:edge.guard.kind,params:edge.guard.params};
  return {id:edge.id,from:edge.from,to:edge.to,kind:edge.kind,trigger:edge.trigger,
   guard,priority:edge.priority,resources:edge.resources};
 }
 function serializeGraph(graph){
  useGraph(graph);
  return JSON.stringify(sortValue({
   schemaVersion:SCHEMA_VERSION,flowId:graph.flowId,revision:graph.revision,
   scenes:graph.scenes.map(sceneDocument),edges:graph.edges.map(edgeDocument),
   provenance:graph.provenance
  }));
 }
 function checkGraph(graph){
  const sceneIds=new Set();
  for(const scene of graph.scenes){
   if(sceneIds.has(scene.id))fail('duplicate','duplicate scene ID '+scene.id);
   sceneIds.add(scene.id);
  }
  const edgeIds=new Set();
  for(const edge of graph.edges){
   if(edgeIds.has(edge.id))fail('duplicate','duplicate edge ID '+edge.id);
   edgeIds.add(edge.id);
   assertScenesExist(graph,edge);
  }
  const cycle=findCycle(graph);
  if(cycle)fail('cycle','cycle detected: '+cycle.join(' -> '),{path:Object.freeze(cycle)});
 }
 function deserializeGraph(textInput){
  if(typeof textInput!=='string')fail('invalid','JSON text required');
  let raw;
  try{raw=JSON.parse(textInput);}catch{fail('invalid','invalid JSON');}
  object(raw,'graph');
  if(raw.schemaVersion!==SCHEMA_VERSION)fail('invalid','unsupported schema version '+raw.schemaVersion);
  allowed(raw,GRAPH_KEYS);
  for(const key of GRAPH_KEYS)if(!Object.hasOwn(raw,key))fail('invalid','missing '+key);
  const flowId=id(raw.flowId,'flow ID');
  const revision=int(raw.revision,0,Number.MAX_SAFE_INTEGER,'revision');
  const provenance=parseProvenance(raw.provenance);
  if(!Array.isArray(raw.scenes)||raw.scenes.length>LIMITS.scenes)fail('invalid','invalid graph scenes');
  if(!Array.isArray(raw.edges)||raw.edges.length>LIMITS.edges)fail('invalid','invalid graph edges');
  const scenes=raw.scenes.map(scene=>normalizeScene(scene,'deserialize')).sort(compareIds);
  const edges=raw.edges.map(edge=>normalizeEdge(edge,'deserialize')).sort(compareIds);
  const graph=freezeGraph({flowId,revision,scenes,edges,provenance});
  checkGraph(graph);
  return graph;
 }

 return {LIMITS,EDGE_KINDS,TRIGGERS,GUARD_KINDS,TRAVERSAL_ORDERS,
  createGraph,addScene,updateScene,removeScene,addEdge,updateEdge,removeEdge,
  getScene,getEdge,outgoingEdges,evaluateGuard,traverse,stepTransition,
  serializeGraph,deserializeGraph};
});
