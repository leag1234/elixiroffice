// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const {readFileSync}=require('node:fs');
const assert=require('node:assert/strict');
const test=require('node:test');
const vm=require('node:vm');
const source=readFileSync(require.resolve('../../desktop/legacy-worker.js'),'utf8');
function fixture({budget=64,output=8,media=4}={}){
 const events=[],writes=[],reads=[],outputPath='/work/output.docx',resourcePath='/work/media/image.png';
 let instantiated=0,compiled=0;
 const module=new WebAssembly.Module(Uint8Array.of(0,97,115,109,1,0,0,0));
 const sizes=new Map([[outputPath,output],[resourcePath,media]]);
 const FS={mkdirTree(){},writeFile:(...args)=>writes.push(args),
  readdir:p=>p==='/work/media'?['.','..','image.png']:['.','..'],
  stat:p=>({mode:0,size:sizes.get(p)}),isDir:()=>false,
  readFile:p=>{reads.push(p);return new Uint8Array(sizes.get(p));}};
 const password={check(){},tags:()=>'',failure:e=>({error:e.message})};
 const self={EOWasmPasswordOptions:password,postMessage:(...args)=>events.push(args)};
 const context=vm.createContext({self,Uint8Array,ArrayBuffer,performance,
  importScripts(){},fetch:async()=>({ok:true}),WebAssembly:{Module:WebAssembly.Module,compileStreaming:async()=>{compiled++;return module;}},
  createX2t:async()=>{instantiated++;return {FS,HEAPU8:new Uint8Array(32),callMain:()=>0};}});
 vm.runInContext(source,context);
 context.stagedBudget=budget;
 return {self,events,writes,reads,instantiated:()=>instantiated,compiled:()=>compiled,module};
}
const input=()=>({runtime:'https://example.invalid/runtime/',from:'odt',to:'docx',bytes:new Uint8Array(12),
 files:[{path:'/fonts/font1.ttf',bytes:new Uint8Array(8)}],resources:[{path:'media/model.png',bytes:new Uint8Array(4)}]});
test('worker gives incoming payloads to MEMFS once and retains transferable outputs',async()=>{
 const f=fixture(),job=input();await f.self.onmessage({data:job});
 for(const [entry,value] of [['/work/input.odt',job.bytes],['/fonts/font1.ttf',job.files[0].bytes],['/work/media/model.png',job.resources[0].bytes]]){
  const write=f.writes.find(x=>x[0]===entry);assert.equal(write[1],value);assert.equal(write[2].canOwn,true);
 }
 assert.deepEqual(f.reads,['/work/output.docx','/work/media/image.png']);
 const [result,transfer]=f.events.at(-1);assert.equal(result.bytes.length,8);assert.equal(result.resources[0].path,'media/image.png');
 assert.equal(transfer.length,2);assert.equal(transfer[0],result.bytes.buffer);assert.equal(transfer[1],result.resources[0].bytes.buffer);
});
test('rejects the aggregate of input, fonts and media before creating WASM or staging anything',async()=>{
 const f=fixture({budget:23});await f.self.onmessage({data:input()});
 assert.equal(f.instantiated(),0);assert.equal(f.writes.length,0);assert.equal(f.events.at(-1)[0].code,'memory-budget');
});
test('rejects aggregate output before copying either the main result or resources',async()=>{
 const f=fixture({budget:47});await f.self.onmessage({data:input()});
 assert.equal(f.instantiated(),1);assert.equal(f.reads.length,0);assert.equal(f.events.at(-1)[0].code,'memory-budget');
});

test('the input budget counts backing memory once rather than the visible slice only',async()=>{
 const raw=new Uint8Array(30),job=input();job.bytes=raw.subarray(0,4);
 job.files[0].bytes=raw.subarray(4,10);job.resources[0].bytes=raw.subarray(12,24);
 const denied=fixture({budget:29});await denied.self.onmessage({data:job});
 assert.equal(denied.instantiated(),0);assert.equal(denied.events.at(-1)[0].code,'memory-budget');
 const accepted=fixture({budget:54});await accepted.self.onmessage({data:job});
 assert.equal(accepted.events.at(-1)[0].bytes.length,8);
});

test('a worker can reuse a verified module for the same runtime without sharing document state',async()=>{
 const f=fixture(),job=input();
 await f.self.onmessage({data:{type:'eo-converter-compiled-module',runtime:job.runtime,compiled:f.module}});
 await f.self.onmessage({data:job});
 assert.equal(f.compiled(),0);assert.equal(f.instantiated(),1);assert.equal(f.events.at(-1)[0].stats.wasmCached,true);
 assert.ok(f.writes.some(([filename])=>filename==='/work/input.odt'));
 const g=fixture();
 await g.self.onmessage({data:{type:'eo-converter-compiled-module',runtime:job.runtime+'elsewhere/',compiled:f.module}});
 await g.self.onmessage({data:input()});
 assert.equal(g.compiled(),1);assert.equal(g.events.at(-1)[0].stats.wasmCached,false);
});
test('the worker responds on a dedicated module port, never on the document result channel',async()=>{
 const f=fixture(),observed=[];
 await f.self.onmessage({data:{type:'eo-observe-converter-compile'},ports:[{postMessage:data=>observed.push(data),close(){}}]});
 await f.self.onmessage({data:input()});
 assert.equal(observed.length,1);assert.equal(observed[0].compiled,f.module);assert.equal(observed[0].runtime,input().runtime);
 assert.ok(!f.events.some(([data])=>data.compiled));
});
