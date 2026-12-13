// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync(require.resolve('../../desktop/renderer.js'),'utf8');
const offer=source.slice(source.indexOf('function showPdfCopyOffer(){'),source.indexOf('function exportCopy(){'));
function fixture(){const calls=[],state={accept:false,busy:false};
 const buttons=[],bar={
  querySelector:s=>s==='[data-pdf-copy-offer]'?buttons[0]:null,
  insertBefore:button=>buttons.push(button),
 };
 const c={controller:{},file:{},opening:false,operationBusy:false,choosingSaveAs:false,closeCheck:false,$:()=>bar,
  document:{createElement:tag=>({tag,dataset:{},addEventListener(_event,listener){this.click=listener;}})},
  status:value=>{calls.push(['status',value]);if(value==='saving')buttons.splice(0);},t:x=>x,messageHeight(){},
  feedback:{dismiss(){}},window:{EOLocalFailure:null},
  pdf:async(print,ticket)=>{calls.push(['pdf',print,ticket]);c.status('saving');if(state.accept)c.window.EOLastPdf={artifactId:'saved'};return state.accept;},
  run:fn=>fn(),eoDesktop:{savedOpen:async id=>calls.push(['opened',id])},
 };
 vm.createContext(c);vm.runInContext(offer,c);return {c,calls,state,buttons};
}
test('catalog copy is explicit, retries after cancellation and opens only the saved artifact',async()=>{
 const x=fixture();x.c.showPdfCopyOffer();x.c.showPdfCopyOffer();assert.equal(x.buttons.length,1);
 assert.equal(x.buttons[0].textContent,'pdfOpenCopyAction');
 assert.ok(!x.calls.some(([kind])=>kind==='pdf'));
 await x.buttons[0].click();assert.equal(x.buttons.length,1);assert.ok(!x.calls.some(([kind])=>kind==='opened'));
 x.state.accept=true;await x.buttons[0].click();assert.deepEqual(x.calls.at(-1),['opened','saved']);
 assert.deepEqual(x.calls.find(([kind])=>kind==='pdf'),['pdf',false,undefined]);
});
test('a detached, busy or closing editor cannot start a PDF copy',async()=>{
 const x=fixture();x.c.showPdfCopyOffer();const action=x.buttons[0];
 x.c.closeCheck=true;await action.click();x.c.closeCheck=false;
 x.c.file={};await action.click();assert.ok(!x.calls.some(([kind])=>kind==='pdf'));
});
test('only the specific catalog incompatibility offers the shortcut and original PDF gates stay in place',()=>{
 assert.match(source,/kind==='pdf'&&!controller\.canSave\(\)&&stats\?\.policy\?\.reason==='unsupported-catalog'&&!info\.capture\)showPdfCopyOffer/);
 assert.match(source,/else status\(kind==='pdf'&&!controller\.canSave\(\)\?controller\.readOnlyMessage/);
 const main=fs.readFileSync(require.resolve('../../desktop/main.cjs'),'utf8');
 assert.match(main,/!selected&&!await policy\.confirmCopy/);assert.match(main,/await policy\.assertCopyDestination/);
});
test('PDF bootstrap waits for the app user and aborts without loading the document',async()=>{
 const path=source.slice(source.indexOf('async function awaitPdfEditorUser('),source.indexOf('async function open(selected)'));
 const c={performance,setTimeout};
 vm.createContext(c);vm.runInContext(path,c);
 const editor={appOptions:{}},ready=c.awaitPdfEditorUser(editor,new AbortController().signal);
 setTimeout(()=>{editor.appOptions.user={id:'local'};},1);
 await ready;
 const cancelled=new AbortController();cancelled.abort();
 await assert.rejects(c.awaitPdfEditorUser({appOptions:{}},cancelled.signal),{name:'AbortError',code:'cancelled'});
});
