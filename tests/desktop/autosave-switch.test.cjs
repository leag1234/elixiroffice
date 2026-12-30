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
test('a warning from an automatic write reaches the operation feedback',()=>{
 const renderer=fs.readFileSync(path.join(__dirname,'../../desktop/renderer.js'),'utf8');
 const {mount}=require('../../desktop/feedback.js');
 const node=()=>({children:[],classList:{toggle(){},contains:()=>false},append(...items){this.children.push(...items)},setAttribute(){},removeAttribute(){},addEventListener(){},replaceChildren(){},contains:()=>false,remove(){}});
 const document={createElement:node,activeElement:null,defaultView:{setTimeout:()=>0,clearTimeout(){},Date}};
 const feedback=mount(document,node(),{});feedback.reset('current');
 const context={file:{token:'current',autoSaving:true},feedback,backstage:null,info:{},lastOperation:null,statusOperation:null,status(){},fail(){},window:{dispatchEvent(){}},CustomEvent:class{}};
 vm.runInNewContext(renderer.slice(renderer.indexOf('function operationEvent('),renderer.indexOf('\n}',renderer.indexOf('function operationEvent('))+2),context);
 const event={id:'local-operation-1',scope:'current',kind:'save'};
 context.operationEvent({...event,phase:'preparing'});assert.equal(feedback.element.hidden,true,'an ordinary automatic write stays silent');
 context.operationEvent({...event,phase:'warning',reason:'durability-unconfirmed'});assert.equal(feedback.element.hidden,false);
});
test('the compact title bar mirrors the document switch and toggles it',()=>{
 const code=fs.readFileSync(path.join(__dirname,'../../desktop/compact-editor.js'),'utf8');
 let clicks=0,published;const attributes={'aria-checked':'true','aria-label':'AutoSave'};
 const toggle={disabled:false,getAttribute:name=>attributes[name],click:()=>{clicks++}};
 const item={height:40},title={},element=()=>({});
 const doc={getElementById:()=>title,querySelector:()=>toggle,createElement:element,head:{append(){}},body:{classList:{add(){},remove(){}}}};
 const window={},win={document:doc,cancelAnimationFrame(){},Common:{Utils:{InternalSettings:{get:()=>40,set(){}}}}};
 const application={getController:name=>name==='Viewport'?{viewport:{vlayout:{getItem:()=>item,doLayout(){}}}}:undefined};
 vm.runInNewContext(code,{window});
 const chrome=window.EOCompactChrome.create({win,main:{getApplication:()=>application},bridge:{chromeState:async state=>{published=state}}});
 chrome.configure(true);
 assert.deepEqual({...published.autosave},{visible:true,enabled:true,checked:true,label:'AutoSave'});
 assert.equal(chrome.perform('autosave'),true);assert.equal(clicks,1);
 toggle.disabled=true;assert.equal(chrome.perform('autosave'),false);assert.equal(clicks,1);
 const {normalize}=require('../../desktop/compact-state.cjs');
 assert.equal(normalize({...published}).autosave.checked,true);
 assert.throws(()=>normalize({...published,autosave:{...published.autosave,checked:'yes'}}),/compact state/i);
});
