// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../desktop/main.cjs'),'utf8');
function harness(){
 const start=source.indexOf("  handle('state',"),end=source.indexOf('\n  handle(',start+1);
 assert(start>=0&&end>start);
 const state={current:{token:'file'},dirty:false},document={state,dirty:false},updates=[];
 let handle;
 vm.runInNewContext(source.slice(start,end),{
  handle(_name,callback){handle=callback;},registry:{context:()=>document},documentState:()=>state,
  title(){document.dirty=state.dirty;updates.push(state.dirty);},
 });
 return {state,document,updates,handle};
}
test('native dirty reports accept repeats without updating title or layout and reject stale tokens',()=>{
 const {state,updates,handle}=harness();
 assert.equal(handle('old',true),false);
 assert.equal(state.dirty,false);
 for(const value of [false,true,true,true,false,false])assert.equal(handle('file',value),true);
 assert.deepEqual(updates,[true,false]);
 state.current=null;assert.equal(handle('file',true),false);assert.deepEqual(updates,[true,false]);
});
test('native dirty reports publish a change after close logic changed internal state without repainting',()=>{
 const {state,document,updates,handle}=harness();
 state.dirty=true;assert.equal(document.dirty,false);
 assert.equal(handle('file',true),true);assert.equal(document.dirty,true);
 state.dirty=false;assert.equal(document.dirty,true);
 assert.equal(handle('file',false),true);assert.equal(document.dirty,false);
 assert.deepEqual(updates,[true,false]);
});
