'use strict';
// Fixture DOM/application around the real editor; injected scene, no browser or GPU.
function run(read,H,U,Ed,A,test){
 const ids=[...read('assets/ground-cracks/src/ui.html').matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
 class Element{
  constructor(id=''){this.id=id;this.children=[];this.style={};this.dataset={};this.validity={valid:true};this._value='';this.checked=false;this.hidden=false;this.disabled=false;this.textContent='';this.className='';this.type='text';this.listeners={};this.clientWidth=512;this.clientHeight=512;}
  set value(v){this._value=String(v);}get value(){return this._value;}
  append(...v){this.children.push(...v);}prepend(...v){this.children.unshift(...v);}replaceChildren(...v){this.children=v;}
  setAttribute(){}addEventListener(n,f){(this.listeners[n]??=[]).push(f);}remove(){}
  getBoundingClientRect(){return {left:0,top:0,width:512,height:512};}
 }
 const nodes=Object.fromEntries(ids.map(id=>[id,new Element(id)]));
 for(const [k,v] of Object.entries({backend:'webgl2',marker:'impact',curveKey:'crackGrowth',paletteKey:'primary',background:'checker',speed:'1'}))nodes[k].value=v;
 nodes.sampleData.textContent='{}';nodes.developerData.textContent='{}';nodes.showSpine.checked=true;nodes.reverse.checked=false;
 nodes.viewport.listeners.wheel=[];nodes.handle.listeners={};
 const document={body:new Element(),getElementById:id=>{if(!nodes[id])throw Error('Missing '+id);return nodes[id];},createElement:()=>new Element()};
 let raf=null,closed=0,created=0,rendered=0,failBackend=false,session=null,exports=0,exportPanelDestroyed=0,panelRefreshed=0;
 const makeSession=(settings)=>{let c=H.normalize(settings),seconds=0,source={name:'sample.json'},options={animation:'idle',skin:'default',speed:1,visible:true},destroyed=false;
  const s={get settings(){return c;},get seconds(){return seconds;},get source(){return source;},get options(){return options;},get asset(){return {model:{skeleton:{bones:[{data:{name:'root'}}],slots:[{data:{name:'impact'},getAttachment:()=>null}]}},animations:['idle'],skins:['default']};},get meta(){return {frames:40,fps:60,primitiveBound:4,limit:96,omitted:{}};},get sample(){return {primitives:2};},get missing(){return [];},get broken(){return false;},get busy(){return false;},
   configure(n){s.last=H.normalize(n);c=s.last;},seek(t){seconds=t;},setOptions(o){options=o;},async replaceSource(v){source=v;},destroy(){destroyed=true;closed++;}};
  return s;};
 const env={...{document,Option:function(label,value){return {label,value};},Blob:class{constructor(v){this.v=v;}},atob:s=>s,AbortController:class{constructor(){this.signal={aborted:false};}abort(){this.signal.aborted=true;}},URL:{createObjectURL:()=> 'blob:x',revokeObjectURL(){}},addEventListener(){},requestAnimationFrame:f=>{raf=f;return 1;},cancelAnimationFrame(){}},
  FxGroundCracks:H,FxGroundCracksAuthoring:U,FxGroundCracksSelection:{createSelection:()=>({})},FxGroundCracksAssetPanel:{mount:(host,o)=>({refresh(){panelRefreshed++;},destroy(){}})},FxGroundCracksExportPanel:{mount:()=>({refresh(){},destroy(){exportPanelDestroyed++;}})},FxShieldExport:{},FxCurveEditor:{mount(){}},FxColorUi:{mount(){}},PIXI:{Container:class{addChild(){}toLocal(p){return p;}}},spine:{}};
 const createScene=async(backend,settings)=>{created++;if(failBackend)throw Error('backend rejected');const canvas=new Element();session=makeSession(settings);const own=session;return {actual:backend,fallback:false,canvas,world:{destroyed:false,toLocal:p=>({x:p.x,y:p.y})},session,render(){rendered++;},destroy(){own.destroy();canvas.remove();}};};
 const near=(a,b)=>A.ok(Math.abs(a-b)<1e-9,a+' != '+b),field=(host,k)=>nodes[host].children.flatMap(x=>x.children).find(x=>x.dataset.field===k);
 const change=(host,k,v)=>{const x=field(host,k);A.ok(x,'missing field '+k);if(x.type==='checkbox')x.checked=v;else x.value=v;x.onchange();};
 const cfg=()=>JSON.parse(nodes.preset.value);
 test('mount, default controls, field edit and validation',async()=>{
  const editor=Ed.mount(env,{createScene});A.equal(await editor.ready,true);A.equal(nodes.actual.textContent,'webgl2');A.equal(editor.session.settings.mainBranches,5);A.equal(nodes.frame.value,'0');
  change('general','mainBranches',7);A.equal(editor.session.settings.mainBranches,7);A.equal(cfg().mainBranches,7);
  change('general','mainBranches',0);A.equal(editor.session.settings.mainBranches,7);A.equal(nodes.status.dataset.error,'true');
  nodes.marker.value='dust';nodes.marker.onchange();A.ok(field('layerFields','x'));change('layerFields','x',12);A.equal(editor.session.settings.layers.dust.x,12);
  nodes.marker.value='primary';nodes.marker.onchange();change('anchorFields','type','world');A.equal(editor.session.settings.layers.primary.x,256);A.equal(editor.session.settings.layers.primary.y,256);
  nodes.frame.value='17';nodes.frame.oninput();near(editor.session.seconds,17/60);A.equal(nodes.frameLabel.textContent.split(' ')[0],'17');
  editor.destroy();A.equal(closed,1);
 });
 test('preset draft survives scrub and playback; apply, reject and defaults',async()=>{
  const editor=Ed.mount(env,{createScene});await editor.ready;
  nodes.frame.value='12';nodes.frame.oninput();
  const draft=JSON.stringify({...editor.session.settings,mainBranches:9});nodes.preset.value=draft;nodes.preset.oninput();
  nodes.frame.value='18';nodes.frame.oninput();A.equal(nodes.preset.value,draft);
  nodes.play.onclick();raf(0);raf(1000);A.equal(nodes.preset.value,draft);nodes.play.onclick();
  nodes.apply.onclick();A.equal(editor.session.settings.mainBranches,9);
  nodes.preset.value='{"mainBranches":0}';nodes.preset.oninput();nodes.apply.onclick();A.equal(editor.session.settings.mainBranches,9);A.equal(nodes.preset.value,'{"mainBranches":0}');A.equal(nodes.status.dataset.error,'true');
  nodes.defaults.onclick();A.equal(editor.session.settings.mainBranches,5);
  editor.destroy();
 });
 test('backend rebuild keeps session on failure and swaps on success',async()=>{
  const editor=Ed.mount(env,{createScene});await editor.ready;const before=editor.session,seconds=editor.session.seconds;
  failBackend=true;nodes.backend.value='webgl1';await nodes.backend.onchange();A.equal(editor.session,before);A.equal(nodes.backend.value,'webgl2');A.equal(nodes.status.dataset.error,'true');
  failBackend=false;nodes.backend.value='webgl1';await nodes.backend.onchange();A.equal(nodes.actual.textContent,'webgl1');A.notEqual(editor.session,before);A.equal(editor.session.seconds,seconds);
  editor.destroy();
 });
 test('export panel lifecycle and destroy is idempotent',async()=>{
  const closed0=closed,panels0=exportPanelDestroyed,editor=Ed.mount(env,{createScene});await editor.ready;A.equal(nodes.exportHost.textContent,'');
  editor.destroy();editor.destroy();A.equal(exportPanelDestroyed-panels0,1);A.equal(closed-closed0,1);
 });
}
module.exports=run;
if(require.main===module){const fs=require('node:fs'),path=require('node:path');run(p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8'),require('../assets/ground-cracks/src/ground-cracks-core.js'),require('../assets/ground-cracks/src/ground-cracks-authoring.js'),require('../assets/ground-cracks/src/ground-cracks-editor.js'),require('node:assert/strict'),require('node:test').test);}
