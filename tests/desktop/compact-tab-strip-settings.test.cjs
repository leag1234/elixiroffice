// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const desktop=file=>fs.readFileSync(path.join(__dirname,'../../desktop',file),'utf8');
const source=desktop('main.cjs');

function setup({initial={},save=async()=>{},capture=false}={}){
 const windows=[{id:'first'},{id:'second'}],settings={...initial};
 const calls=[],handlers=new Map();
 const captureOptions=capture?{}:undefined;
 const start=source.indexOf("  handle('window-options',"),end=source.indexOf("  handle('recovery-options',",start);
 vm.runInNewContext(source.slice(start,end),{
  handle:(name,callback)=>handlers.set(name,callback),
  settings,captureOptions,quickAccess:require('../../desktop/quick-access.cjs'),quitPending:false,appClosing:false,systemExiting:false,graphicsState:{disabled:false},
  tabHost:{compactAvailable:()=>false,bounds(owner){calls.push(['layout',owner.id,settings.compactDocumentTabs]);}},
  registry:{context:()=>({windowId:'first'}),window:()=>({frame:{effectiveFrame:'native'}}),windows:()=>windows,changed(id){calls.push(['publish',id,settings.compactDocumentTabs]);}},
  preferences:{save},preferenceWrite:callback=>Promise.resolve().then(callback),
  persist:()=>save({...settings})
 });
 return {options:handlers.get('window-options'),set:handlers.get('window-settings'),reveal:handlers.get('auto-reveal-full-screen-title-bar'),calls};
}
test('density is an ordinary Window option, independent of custom title bar support',async()=>{
 const saved=[],e=setup({save:async value=>saved.push(value)});
 assert.equal(e.options().compactDocumentTabs,false);
 assert.equal(e.options().customTitleBarAvailable,false);
 for(const value of ['true',1,null])await assert.rejects(e.set({compactDocumentTabs:value}),/Invalid window settings/);
 await e.set({compactDocumentTabs:true});
 assert.equal(saved[0].compactDocumentTabs,true);
 assert.equal(e.options().compactDocumentTabs,true);
 assert.deepEqual(e.calls,[['layout','first',true],['layout','second',true],['publish','first',true],['publish','second',true]]);
 assert.equal(setup({initial:saved[0]}).options().compactDocumentTabs,true);
});
test('a failed or pending write does not apply the tentative density',async()=>{
 let reject;const e=setup({save:()=>new Promise((_resolve,fail)=>{reject=fail;})});
 const saving=e.set({compactDocumentTabs:true}),rejected=assert.rejects(saving,/disk unavailable/);
 await new Promise(setImmediate);
 assert.equal(e.options().compactDocumentTabs,false);
 assert.deepEqual(e.calls,[]);
 reject(Error('disk unavailable'));await rejected;
 assert.equal(e.options().compactDocumentTabs,false);
 assert.deepEqual(e.calls,[]);
});
test('renderer options use a labelled native checkbox and forward the choice on Save',()=>{
 const renderer=desktop('renderer.js');
 assert.match(renderer,/density\.type='checkbox';density\.id='compact-document-tabs';density\.checked=windowOptions\.compactDocumentTabs===true/);
 assert.match(renderer,/densityLabel\.append\(density,document\.createTextNode\(t\('compactDocumentTabs'\)\)\)/);
 assert.match(renderer,/eoDesktop\.windowSettings\(\{[^}]+compactDocumentTabs:density\.checked/);
 assert.match(source,/compactDocumentTabs:'Use compact document tabs'/);
});
test('drop hit-testing uses the currently scaled strip and does not accept fullscreen drops',()=>{
 const start=source.indexOf('function containsPoint('),end=source.indexOf('async function finishTabDrag(',start);
 const context={tabHost:{contentTop:()=>45}};
 vm.runInNewContext(source.slice(start,end),context);
 const owner={window:{isDestroyed:()=>false,isFullScreen:()=>false,getContentBounds:()=>({x:20,y:30,width:100,height:100})}};
 assert.equal(context.inTabStrip(owner,{x:20,y:74}),true);
 assert.equal(context.inTabStrip(owner,{x:20,y:75}),false);
 owner.window.isFullScreen=()=>true;
 assert.equal(context.inTabStrip(owner,{x:20,y:30}),false);
});

test('fullscreen title reveal applies only after persistence and is unavailable in capture mode',async()=>{
 const saved=[],e=setup({save:async value=>saved.push(value)});
 assert.equal(e.options().autoRevealFullScreenTitleBar,false);
 for(const value of ['true',1,null])assert.throws(()=>e.reveal(value),/Invalid full-screen title bar setting/);
 await e.reveal(true);
 assert.equal(saved[0].autoRevealFullScreenTitleBar,true);
 assert.equal(e.options().autoRevealFullScreenTitleBar,true);
 assert.deepEqual(e.calls.map(entry=>entry.slice(0,2)),[['layout','first'],['publish','first'],['layout','second'],['publish','second']]);
 const reopened=setup({initial:saved[0],save:()=>Promise.reject(Error('disk unavailable'))});
 await assert.rejects(reopened.reveal(false),/disk unavailable/);
 assert.equal(reopened.options().autoRevealFullScreenTitleBar,true);
 assert.deepEqual(reopened.calls,[]);
 const capture=setup({capture:true,initial:saved[0]});
 assert.equal(capture.options().autoRevealFullScreenTitleBar,false);
 assert.throws(()=>capture.reveal(true),/Invalid full-screen title bar setting/);
});
