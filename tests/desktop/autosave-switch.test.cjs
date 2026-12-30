// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../desktop/backstage.js'),'utf8');
const start=source.indexOf('function mountAutoSaveSwitch('),end=source.indexOf('window.EODesktopBackstage=',start);
const mount=vm.runInNewContext(source.slice(start,end)+'\nmountAutoSaveSwitch');
function fixture(initial){
 const state={...initial},calls=[];
 function node(){
  const classes=new Set(),attributes={},children=[];
  return {children,attributes,isConnected:false,disabled:false,append(...items){children.push(...items);},
   setAttribute(key,value){attributes[key]=value},classList:{toggle(name,on){if(on)classes.add(name);else classes.delete(name)},contains:name=>classes.has(name)},
   addEventListener(name,fn){this[name]=fn;},remove(){this.isConnected=false;this.removed=true;}};
 }
 const title=node(),head=node(),old=node();let observer,connected;
 title.querySelectorAll=()=>old.removed?[]:[old];title.querySelector=()=>({before(label){connected=label;label.isConnected=true;}});
 const win={document:{querySelector:()=>title,createElement:node,head},MutationObserver:class{constructor(callback){observer=callback;}observe(){}disconnect(){}}};
 const control={state:()=>state,async change(enabled){calls.push(enabled);state.enabled=enabled;}};
 const adapter=mount(win,{autoSaveSwitch:'AutoSave',autoSaveFailed:'Paused',autoSaveUnavailable:'Save first',autoSaveDocumentTip:'Current document'},control);
 return {state,calls,adapter,label:connected,toggle:connected.children[1],old,reattach:()=>observer()};
}
test('native title bar AutoSave switch reflects only its own document and removes the web switch',async()=>{
 const a=fixture({eligible:true,enabled:true}),b=fixture({eligible:true,enabled:false});
 assert.equal(a.old.removed,true);assert.equal(a.toggle.attributes.role,'switch');assert.equal(a.toggle.attributes['aria-checked'],'true');assert.equal(b.toggle.attributes['aria-checked'],'false');
 await a.toggle.click({preventDefault(){},stopPropagation(){}});
 assert.deepEqual(a.calls,[false]);assert.deepEqual(b.calls,[]);assert.equal(a.toggle.attributes['aria-checked'],'false');assert.equal(b.toggle.attributes['aria-checked'],'false');
 await b.toggle.click({preventDefault(){},stopPropagation(){}});
 assert.equal(a.toggle.attributes['aria-checked'],'false');assert.equal(b.toggle.attributes['aria-checked'],'true');
 b.label.isConnected=false;b.reattach();assert.equal(b.label.isConnected,true);assert.equal(b.toggle.attributes['aria-checked'],'true');
});
test('native title bar AutoSave switch is disabled before first Save, while busy and after a failed automatic write',async()=>{
 const f=fixture({eligible:false,enabled:true});assert.equal(f.toggle.disabled,true);assert.equal(f.toggle.attributes['aria-checked'],'false');assert.equal(f.label.title,'Save first');
 await f.toggle.click({preventDefault(){},stopPropagation(){}});assert.deepEqual(f.calls,[]);
 f.state.eligible=true;f.adapter.update();assert.equal(f.toggle.disabled,false);assert.equal(f.toggle.attributes['aria-checked'],'true');
 f.state.busy=true;f.adapter.update();assert.equal(f.toggle.disabled,true);
 f.state.busy=false;f.state.failed=true;f.adapter.update();assert.equal(f.toggle.disabled,true);assert.equal(f.toggle.attributes['aria-checked'],'false');assert.equal(f.label.title,'Paused');
 f.state.failed=false;f.adapter.update();assert.equal(f.toggle.disabled,false);assert.equal(f.toggle.attributes['aria-checked'],'true');
});
test('renderer repeatedly autosaves dirty eligible documents only while their own switch is on',async()=>{
 const renderer=fs.readFileSync(path.join(__dirname,'../../desktop/renderer.js'),'utf8');
 const file={token:'current',autoSaveEligible:true,autoSaveEnabled:false},cleared=[],writes=[];
 const context={file,controller:{isModified:()=>true,hasPendingImages:()=>false,save:async()=>{writes.push(file.autoSaving)}},
  opening:false,operationBusy:false,choosingSaveAs:false,recoveryBusy:false,closeCheck:false,document:{querySelector:()=>null},
  eoDesktop:{recoveryClear:async token=>cleared.push(token),autoSaveEnabled:async()=>{throw Error('Global default must not be queried by the timer');}}};
 vm.runInNewContext(renderer.slice(renderer.indexOf('function canRunAutoSave('),renderer.indexOf('function scheduleAutoSave(')),context);
 await context.autoSave();assert.deepEqual(writes,[]);
 file.autoSaveEnabled=true;await context.autoSave();await context.autoSave();assert.deepEqual(writes,[true,true]);
 file.autoSaveEnabled=false;await context.autoSave();assert.deepEqual(writes,[true,true]);
 file.autoSaveEnabled=true;file.autoSaveEligible=false;await context.autoSave();assert.deepEqual(writes,[true,true]);
 assert.equal(file.autoSaving,false);assert.deepEqual(cleared,[]);
});
