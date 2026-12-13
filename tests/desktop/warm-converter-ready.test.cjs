// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../desktop/renderer.js'),'utf8');
const start=source.indexOf('async function warmEditor()'),end=source.indexOf('async function open(selected)',start);
assert(start>=0&&end>start);
const runtime='eoapp://desktop.elixiroffice.invalid/runtime/';
function fixture(){
 let selectedAtReady,reads=0,frame;
 const workers=[],window={};
 class Worker{
  constructor(){workers.push(this);}
  postMessage(message){this.runtime=message.runtime;}
 }
 const ctx={
  window,Worker,AbortController,opening:false,editor:null,frame:null,main:null,controller:null,abort:null,
  info:{language:'en'},$:()=>({}),script:async()=>{},installFonts:async()=>{},
  document:{querySelector:()=>({contentWindow:frame})},
  eoDesktop:{perfTrace(){},warmRuntime:async()=>{reads++;return runtime;},
   warmReady:async()=>{const warm=window.EOWarmEditor;selectedAtReady={runtime:warm.runtime,worker:warm.worker};}},
  DocsAPI:{DocEditor:class{
   constructor(_,options){
    frame={Worker,DE:{getController:()=>({api:{}})},EOWasmConvert:{formats:{}},Common:{ElixirLocal:{prepare(){}}}};
    queueMicrotask(()=>options.events.onAppReady());
   }
  }},
 };
 vm.createContext(ctx);vm.runInContext(source.slice(start,end),ctx);
 return {ctx,workers,selectedAtReady:()=>selectedAtReady,reads:()=>reads};
}
test('Word prewarm publishes its exact converter runtime before reporting ready',async()=>{
 const f=fixture();
 assert.equal(await f.ctx.warmEditor(),true);
 const ready=f.selectedAtReady();
 assert.equal(f.reads(),1);
 assert.equal(f.workers.length,1);
 assert.equal(ready.worker,f.workers[0]);
 assert.equal(ready.runtime,ready.worker.runtime);
 assert.equal(ready.runtime,runtime);
});
