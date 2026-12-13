// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const renderer=fs.readFileSync(path.resolve(__dirname,'../../desktop/renderer.js'),'utf8');
const main=fs.readFileSync(path.resolve(__dirname,'../../desktop/main.cjs'),'utf8');
const raw=renderer.slice(renderer.indexOf('const dirtyReports='),renderer.indexOf('\nasync function save(',renderer.indexOf('const dirtyReports=')));
function context(){
 const calls=[];
 const ctx={file:{token:'first'},controller:{isModified:()=>ctx.edited,hasPendingImages:()=>ctx.image},edited:false,image:false,
  eoDesktop:{state:(token,dirty)=>new Promise((resolve,reject)=>calls.push({token,dirty,resolve,reject}))}};
 vm.runInNewContext(raw+'\nthis.report=updateDirty',ctx);return {ctx,calls,report:ctx.report};
}
test('repeated SDK announcements share one in-flight and acknowledged report',async()=>{
 const {ctx,calls,report}=context();
 const initial=report();const same=Array.from({length:100},report);
 assert.equal(calls.length,1);assert.equal(calls[0].dirty,false);calls[0].resolve(true);await Promise.all([initial,...same]);
 await report();assert.equal(calls.length,1);
 ctx.edited=true;const changed=report();for(let i=0;i<100;i++)report();
 assert.equal(calls.length,2);calls[1].resolve(true);await changed;assert.equal(calls[1].dirty,true);
});
test('pending images and undo transitions are not coalesced, even while prior reports are pending',async()=>{
 const {ctx,calls,report}=context();
 ctx.image=true;const old=report();ctx.image=false;const cleared=report();ctx.edited=true;const again=report();
 assert.deepEqual(calls.map(call=>call.dirty),[true,false,true]);
 calls[2].resolve(true);await again;calls[1].resolve(false);calls[0].resolve(false);
 await Promise.all([old,cleared]);await report();assert.equal(calls.length,3);
});
test('negative acknowledgement, failure and replacement allow a fresh report',async()=>{
 const {ctx,calls,report}=context();
 const old=report();calls[0].reject(Error('IPC rejected'));await assert.rejects(old,/IPC rejected/);
 const retry=report();calls[1].resolve(false);await retry;
 const third=report();calls[2].resolve(true);await third;
 ctx.file={token:'second'};const newToken=report();calls[3].resolve(true);await newToken;
 ctx.controller={...ctx.controller};const newController=report();calls[4].resolve(true);await newController;
 assert.deepEqual(calls.map(call=>call.token),['first','first','first','second','second']);
 ctx.controller=null;await report();assert.equal(calls.length,5);
});
test('main skips duplicate title/layout work but rejects a stale token',()=>{
 const start=main.indexOf("  handle('state',"),end=main.indexOf('\n  handle(',start+1);
 const state={current:{token:'file'},dirty:false};let update,redraws=0;
 vm.runInNewContext(main.slice(start,end),{handle(_event,fn){update=fn;},documentState:()=>state,title:()=>redraws++});
 assert.equal(update('old',true),false);assert.equal(update('file',false),true);
 assert.equal(update('file',true),true);assert.equal(update('file',true),true);
 assert.equal(update('file',false),true);assert.equal(redraws,2);assert.equal(state.dirty,false);
});
