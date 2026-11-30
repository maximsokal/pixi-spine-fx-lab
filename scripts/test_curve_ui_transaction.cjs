'use strict';
function suite(read,A,T){
 const base='assets/template/src/';
 class Node {
  constructor(tag){this.tag=tag;this.children=[];this.attrs={};this.listeners={};this.style={};this.value='';this.textContent='';}
  setAttribute(k,v){this.attrs[k]=String(v);if(k==='value')this.value=String(v);}
  getAttribute(k){return this.attrs[k];}
  get options(){return this.children;}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  addEventListener(k,fn){this.listeners[k]=fn;}
  find(id){if(this.attrs.id===id)return this;for(const child of this.children){const n=child.find?.(id);if(n)return n;}}
 }
 function fixture(){
  const g={},host=new Node('host'),dom={head:new Node('head'),createElement:t=>new Node(t),createElementNS:(_ns,t)=>new Node(t),createTextNode:t=>({textContent:t}),getElementById(){return null;}};
  new Function('globalThis','module',read(base+'curve-core.js'))(g,undefined);
  new Function('globalThis','document',read(base+'curve-editor.js'))(g,dom);
  const C=g.FxCurves,initial=C.createPreset('linear',{parameterKey:'opacity',monotonic:false}),calls=[];
  let reject=false,locked=false,mutate=false,accepted=C.normalize(initial);
  const widget=g.FxCurveEditor.mount(host,{curve:initial,getFrameCount:()=>60,isLocked:()=>locked,onScrub(){},onChange(v){calls.push(C.normalize(v));if(reject==='throw')throw Error('rejected candidate');if(reject==='false')return false;accepted=C.normalize(v);if(mutate)v.keys[0].y=.9;}});
  const $=id=>{const n=host.find('fxCurve'+id);if(!n)throw Error('missing '+id);return n;};
  return {widget,$,calls,C,initial,get accepted(){return accepted;},reject(v){reject=v;},lock(v){locked=v;},mutate(v){mutate=v;},edit(id,value){const n=$(id);n.value=String(value);(n.onchange??n.listeners.change)();},click(id){$(id).onclick();}};
 }
 T('rejected insert preserves accepted curve and selection, then retry adds exactly one key',()=>{
  const f=fixture();f.reject('throw');f.click('Add');A.deepEqual(f.widget.getCurve(),f.initial);A.equal(f.$('Frame').value,'0');A.match(f.$('Status').textContent,/rejected candidate/);f.reject(false);f.click('Add');A.equal(f.widget.getCurve().keys.length,3);A.deepEqual(f.widget.getCurve(),f.accepted);A.equal(f.$('Frame').value,'30');
 });
 T('rejected numeric edit redraws the accepted value and graph',()=>{
  const f=fixture();f.click('Add');const before=f.widget.getCurve();f.reject('throw');f.edit('Value',.2);A.deepEqual(f.widget.getCurve(),before);A.equal(f.$('Value').value,'0.5');A.match(f.$('Status').textContent,/rejected candidate/);
 });
 T('rejected deletion preserves previous selected key and allows another edit',()=>{
  const f=fixture();f.click('Add');const before=f.widget.getCurve();f.reject('throw');f.click('Delete');A.deepEqual(f.widget.getCurve(),before);A.equal(f.$('Frame').value,'30');f.reject(false);f.edit('Value',.3);A.equal(f.widget.getCurve().keys[1].y,.3);
 });
 T('rejected preset restores the accepted preset selector and reset target',()=>{
  const f=fixture();f.edit('Preset','easeIn');const before=f.widget.getCurve();f.reject('throw');f.edit('Preset','pulse');A.deepEqual(f.widget.getCurve(),before);A.equal(f.$('Preset').value,'easeIn');f.reject(false);f.click('Reset');A.deepEqual(f.widget.getCurve(),before);
 });
 T('locked copy does not change selection or call the host',()=>{
  const f=fixture();f.lock(true);f.click('Copy');A.equal(f.calls.length,0);A.deepEqual(f.widget.getCurve(),f.initial);f.lock(false);f.edit('Value',.25);A.equal(f.widget.getCurve().keys[0].y,.25);
 });
 T('explicit false from host rejects candidate; callback snapshot cannot mutate accepted local state',()=>{
  const f=fixture();f.reject('false');f.click('Add');A.deepEqual(f.widget.getCurve(),f.initial);f.reject(false);f.mutate(true);f.click('Add');A.deepEqual(f.widget.getCurve(),f.accepted);A.equal(f.widget.getCurve().keys[0].y,0);
 });
 T('invalid numeric input restores the accepted field without host mutation',()=>{
  const f=fixture();f.edit('Value','');A.equal(f.calls.length,0);A.equal(f.$('Value').value,'0');A.deepEqual(f.widget.getCurve(),f.initial);
 });
}
if(typeof module==='object'&&module.exports){module.exports={suite};if(require.main===module){const fs=require('node:fs'),path=require('node:path');suite(p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8'),require('node:assert/strict'),require('node:test').test);}}
