// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../desktop/renderer.js'),'utf8');
const setupStart=source.indexOf('\n',source.indexOf('main.loadDocument({doc:'));
const setupEnd=source.indexOf('\n        // a PDF has no editor print panel',setupStart);
const beforeOpen=source.indexOf('timings.beforeConvert=performance.now();',setupEnd);
const afterOpen=source.indexOf('timings.contentReady=performance.now();',beforeOpen);
assert(setupStart>=0&&setupEnd>setupStart&&beforeOpen>setupEnd&&afterOpen>beforeOpen);
const setup=source.slice(setupStart,setupEnd),open=source.slice(beforeOpen,afterOpen);
function fixture(file,fail){
 const paints=[],window={};
 let options;
 const ctx=vm.createContext({
  info:{language:'en'},file,main:{api:{}},window,controller:null,
  frame:{Common:{ElixirLocal:{install(_api,o){
   options=o;
   return {async open(){await options.beforeOperationWork();if(fail)throw fail;return {};}};
  }}}},
  format:'docx',kind:'word',operationEvent(){},exportOutput(){},buildLocalPdf(){},chooseMailMergeRecipients(){},
  buttons(){},fail(){},EOOperationFeedback:{async paint(view){assert.equal(view,window);paints.push('paint');}},
  abort:new AbortController(),input:new ArrayBuffer(1),openingOperation:{},timings:{},performance,
 });
 vm.runInContext(setup+'\nthis.open=async()=>{'+open+'\n}',ctx);
 return {open:ctx.open,later:()=>options.beforeOperationWork(),paints};
}
test('built-in blank skips the controller opening paint but retains later save and export paint',async()=>{
 const f=fixture({blankStart:true,token:'public',name:'Untitled.docx'});
 await f.open();assert.equal(f.paints.length,0);
 await f.later();await f.later();assert.equal(f.paints.length,2);
});
test('a normal file keeps its controller opening paint',async()=>{
 const f=fixture({token:'public',name:'Synthetic.docx'});
 await f.open();assert.equal(f.paints.length,1);
});
test('a failed blank opening does not leave later work permanently exempt',async()=>{
 const failure=new Error('synthetic open failure'),f=fixture({blankStart:true,token:'public',name:'Untitled.docx'},failure);
 await assert.rejects(f.open(),error=>error===failure);
 assert.equal(f.paints.length,0);
 await f.later();assert.equal(f.paints.length,1);
});
