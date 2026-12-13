// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../../desktop'),source=fs.readFileSync(path.join(root,'renderer.js'),'utf8');
const loaderSource=source.slice(source.indexOf('function script('),source.indexOf('async function chooseMailMergeRecipients'));
function setup(){
 const context=vm.createContext({WeakMap,Set,Map,Promise,TextEncoder});
 const requests=[];
 function view(){
  const win={TextEncoder,AscCommon:{},document:{createElement:()=>({}),head:{appendChild(element){requests.push({win,element});}}}};
  return win;
 }
 context.window=view();context.frame=view();
 vm.runInContext(loaderSource+';Object.assign(this,{optionalScript,loadPdfClient,loadDesktopPdf,encodeMarkdown,buildLocalPdf});',context);
 function next(suffix){
  const request=requests.find(({element})=>element.src.endsWith(suffix)&&!element.complete);
  assert.ok(request,'expected script '+suffix);
  request.element.complete=true;return request;
 }
 const finish=(suffix,install=()=>{})=>{const {win,element}=next(suffix);install(win);element.onload();};
 return {context,requests,view,next,finish};
}
test('one optional script is in flight per document with a checked result and retry after failure',async()=>{
 const e=setup(),win=e.context.frame,url='/bundled-test.js',ready=()=>win.answer===true;
 const first=e.context.optionalScript(win,url,ready),second=e.context.optionalScript(win,url,ready);
 assert.equal(first,second);
 assert.equal(e.requests.length,1);
 e.next(url).element.onerror();
 await assert.rejects(first,/bundled editor asset/);
 const missing=e.context.optionalScript(win,url,ready);e.finish(url);
 await assert.rejects(missing,/Bundled editor feature/);
 const retry=e.context.optionalScript(win,url,ready);e.finish(url,w=>{w.answer=true;});
 await retry;await second.catch(()=>{});await e.context.optionalScript(win,url,ready);
 assert.equal(e.requests.length,3);
 const other=e.view(),otherPending=e.context.optionalScript(other,url,()=>other.answer===true);
 e.finish(url,w=>{w.answer=true;});await otherPending;
 assert.equal(e.requests.length,4,'a second view gets its own script');
});
test('a script from a replaced frame document is not accepted as ready in its successor',async()=>{
 const e=setup(),win=e.context.frame,load=e.context.optionalScript(win,'/bundled-test.js',()=>win.answer===true);
 const oldDocument=win.document;
 win.document=e.view().document;
 e.finish('/bundled-test.js',w=>{w.answer=true;});
 await assert.rejects(load,/Bundled editor feature/);
 assert.notEqual(win.document,oldDocument);
});
const tick=()=>new Promise(ok=>setImmediate(ok));
test('Word leaves Wasm backend loading to its bundled client, while Spreadsheet loads its direct backend once',async()=>{
 const e=setup(),win=e.context.frame;
 const word=e.context.loadDesktopPdf(win,'docx');
 e.finish('/clientpdf.js',w=>{w.AscCommon.ClientPdf={build(){return 'word';}}});
 await tick();e.finish('/desktop/pdf.js',w=>{w.EODesktopPdf=()=>{}});
 await word;assert.equal(await e.context.buildLocalPdf({},'docx',{},null),'word');
 await e.context.loadDesktopPdf(win,'odt');
 assert.ok(!e.requests.some(r=>r.element.src.endsWith('/wasm-pdf.js')));
 const cell=e.view(),first=e.context.loadDesktopPdf(cell,'xlsx'),second=e.context.loadDesktopPdf(cell,'xlsx');
 e.finish('/clientpdf.js',w=>{w.AscCommon.ClientPdf={build(){}};});
 await tick();e.finish('/wasm-pdf.js',w=>{w.EOWasmPdf={Writer:function(){}}});
 await tick();e.finish('/desktop/pdf.js',w=>{w.EODesktopPdf=()=>{}});
 await Promise.all([first,second]);await e.context.loadDesktopPdf(cell,'ods');
 assert.equal(e.requests.filter(({win})=>win===cell).length,3);
});
test('the shell does not evaluate Markdown or PDF compatibility code on Home, but Markdown loads at first output',async()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.doesNotMatch(html,/\/(?:markdown-writer|pdf-compat)\.js/);
 assert.match(source,/if\(kind==='pdf'\)\{\s+await optionalScript\(window,'\/pdf-compat\.js'/);
 const e=setup(),out=e.context.encodeMarkdown(e.context.frame,{}),out2=e.context.encodeMarkdown(e.context.frame,{});
 assert.equal(e.requests.length,1);
 e.finish('/markdown-writer.js',w=>{w.EOMarkdownWriter={extract:()=>({blocks:[]}),emit:()=>'*real markdown*'};});
 assert.equal(Buffer.from(await out).toString(),'*real markdown*');
 assert.equal(Buffer.from(await out2).toString(),'*real markdown*');
});
