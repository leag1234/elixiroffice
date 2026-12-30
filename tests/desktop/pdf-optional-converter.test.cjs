// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const baseline=process.env.EO_WARM_RENDERER_TEST_SOURCE;
const source=fs.readFileSync(baseline||path.join(__dirname,'../../desktop/renderer.js'),'utf8');
const renderer=source.slice(source.indexOf('async function warmEditor()'),source.indexOf("window.addEventListener('eo:backstage-visibility'"));
const runtime='eoapp://desktop.elixiroffice.invalid/runtime/';
const conversionUrl='/sdkjs/common/wasm-convert/worker.js';

function setup(){
 const workers=[],failures=[],scripts=[];
 let state,ready,readRuntime=0,handoff,paint,activeFrame,loadedFrame,loadedKind,currentWorker;
 const window={};
 const buttonState={};
 class Worker{
  constructor(url){this.url=url;this.messages=[];this.terminated=0;workers.push(this);}
  postMessage(message){this.messages.push(message);}
  terminate(){this.terminated++;}
 }
 function makeFrame(kind){
  const frame={Worker,URL,location:{href:'https://example.invalid/editor/'},
   Common:{ElixirLocal:{prepare(){}}},
  };
  const main={api:{},loadDocument(){
   loadedFrame=frame;loadedKind=kind;
   if(kind==='pdf')throw Error('Fixture reached PDF loading without conversion');
   const candidate=new frame.Worker(conversionUrl);
   currentWorker=candidate;
   // Stand in for the conversion client that disposes its consumed worker.
   candidate.terminate();
   throw Error('Fixture reached document loading');
  }};
  for(const editor of ['DE','SSE','PDFE','PE'])frame[editor]={getController:()=>main};
  return frame;
 }
 let ctx;
 const feedback={dispose(){},reset(){}};
 const context={
  window,Worker,AbortController,info:{language:'en',strings:{}},opening:false,editor:null,
  frame:null,main:null,controller:null,abort:null,backstage:null,compactChrome:null,pdfCompatibility:null,
  recoveryNotified:null,lastRecovery:null,lastOperation:null,openingOperation:null,file:null,feedback:null,
  EOMarkdownWriter:{},EODesktopAI:async()=>{},buttons(){},installFonts:async()=>{},
  $:()=>buttonState,t:key=>key,status(){},script:async(f,url)=>{scripts.push(url);if(url.endsWith('/wasm-convert/api.js'))f.EOWasmConvert={formats:{},convert(){}};},refreshHome:async()=>{},
  fail:error=>failures.push(error),recent:async()=>{},openPerformance(){},operationEvent(){},
  document:{body:{},querySelector:()=>activeFrame&&{contentWindow:activeFrame}},
  eoDesktop:{
   perfTrace(){},warmRuntime:async()=>{readRuntime++;return runtime;},
   warmReady:async()=>{ready=window.EOWarmEditor;handoff?.();},author:async()=>'',
  },
  DocsAPI:{DocEditor:class{
   constructor(_,opts){activeFrame=makeFrame(opts.documentType);queueMicrotask(()=>opts.events.onAppReady());}
   destroyEditor(){activeFrame=null;}
  }},
  EOOperationFeedback:{mount:()=>feedback,paint:()=>paint?.(),isolate:x=>x},
  Common:{ElixirLocalOperation:{create:()=>({begin:()=>({phase(){},fail(){}})})}},
  performance,crypto:{randomUUID:()=> 'fixture'},
 };
 ctx=vm.createContext(context);
 state=vm.runInContext(renderer+'\n;({warmEditor,open,cancel:()=>abort.abort()})',ctx);
 return {state,workers,failures,scripts,readRuntime:()=>readRuntime,ready:()=>ready,Worker,loadedFrame:()=>loadedFrame,loadedKind:()=>loadedKind,
  onReady:fn=>{handoff=fn;},onPaint:fn=>{paint=fn;},currentWorker:()=>currentWorker};
}
const input=(format='docx',location=runtime)=>({format,runtime:location,token:'fixture',name:'Fixture.'+format});

test('a cold PDF open does not request or initialize the Office converter',async()=>{
 const e=setup();
 await e.state.open(input('pdf'));
 assert.equal(e.loadedKind(),'pdf');
 assert.equal(e.loadedFrame().EOWasmConvert,undefined);
 assert.equal(e.loadedFrame().Worker,e.Worker);
 assert.equal(e.workers.length,0);
 assert.ok(!e.scripts.some(url=>url.includes('/wasm-convert/')));
 assert.ok(e.scripts.some(url=>url.endsWith('/wasm-fonts.js')));
});

test('a cold Office open retains converter initialization and consumes its prepared worker',async()=>{
 const e=setup();
 await e.state.open(input('docx'));
 assert.equal(e.loadedKind(),'word');
 assert.equal(typeof e.loadedFrame().EOWasmConvert.convert,'function');
 assert.equal(e.workers.length,1);
 assert.equal(e.currentWorker(),e.workers[0]);
 assert.equal(e.workers[0].terminated,1);
 assert.ok(e.scripts.some(url=>url.endsWith('/wasm-convert/api.js')));
});
