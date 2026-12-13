// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),path=require('node:path'),fs=require('node:fs');
const {chord,mount}=require('../../desktop/draw-shortcut.js');
const key=(overrides={})=>({type:'keydown',key:'j',altKey:true,isTrusted:true,cancelable:true,...overrides});
test('recognizes the held Alt+J chord, not sequential letters, alternate modifiers, IME, repeats or consumed keys',()=>{
 assert(chord(key()));
 assert(chord(key({key:'J'})));
 for(const change of [
  {key:'i'},{key:'й',code:'KeyJ'},{altKey:false},{type:'keyup'},{isTrusted:false},{isComposing:true},{keyCode:229},
  {repeat:true},{ctrlKey:true},{shiftKey:true},{metaKey:true},{defaultPrevented:true},{cancelable:false},
  {getModifierState:name=>name==='AltGraph'}
 ])assert.equal(chord(key(change)),false);
});
function rig(overrides={}){
 const state={settings:true,allow:true,focus:true,modal:false,hints:false,screenReader:false,composing:false,drawVisible:true,drawDisabled:false,
  lockedToolbar:false,drawActive:false,drawKey:'JI',competingTab:false,competingHeader:false,mac:false,...overrides};
 const input={},draw={
  getClientRects:()=>state.drawVisible?[{}]:[],
  closest:selector=>selector==='.ribtab.active'?state.drawActive:state.drawDisabled,
  click(){state.clicked=(state.clicked||0)+1;}
 },controls=state.competingHeader?[{getClientRects:()=>[{}],closest:()=>null,getAttribute:()=>state.headerKey||'J'}]:[];
 const tabs={draw:state.drawKey,home:state.competingTab?'J':'H'};
 const doc={hasFocus:()=>state.focus,activeElement:state.focusElsewhere?{}:input,
  querySelector:selector=>selector.includes('[data-tab="draw"]')?draw:state.lockedToolbar,
  querySelectorAll:()=>controls};
 const listeners=new Map(),win={document:doc,
  Common:{UI:{HintManager:{isHintVisible:()=>state.hints},ScreenReaderFocusManager:{isFocusMode:()=>state.screenReader}},
   Utils:{isMac:state.mac,ModalWindow:{isVisible:()=>state.modal},InternalSettings:{get:key=>key==='de-settings-show-alt-hints'&&state.settings}},
   localStorage:{getKeysFilter:()=>'de-'}},
  AscCommon:{g_inputContext:{HtmlArea:input,isCompositionProcess:()=>state.composing}},getComputedStyle:()=>({visibility:'visible'}),
  DE:{getController:()=>({tabs})},SSE:{getController:()=>({tabs})},PE:{getController:()=>({tabs})},
  addEventListener:(event,callback,options)=>{assert.equal(options,undefined,'bubble after the SDK');listeners.set(event,callback);},
  removeEventListener:(event)=>listeners.delete(event)
 };
 const dispatch=(overrides={})=>listeners.get('keydown')?.(key({target:input,preventDefault(){state.prevented=true;},...overrides}));
 return {state,win,dispatch};
}
test('runs in the normal editing area and only consumes a chord that opens the enabled Draw tab',()=>{
 for(const kind of ['word','cell','slide']){
  const {state,win,dispatch}=rig();
  const dispose=mount(win,kind,()=>state.allow);
  dispatch();
  assert.equal(state.clicked,1);assert.equal(state.prevented,true);
  dispose();dispatch();assert.equal(state.clicked,1);
 }
 for(const conditions of [
  {allow:false},{focus:false},{focusElsewhere:true},{mac:true},{modal:true},{hints:true},{screenReader:true},
  {composing:true},{settings:false},{drawVisible:false},{drawDisabled:true},{lockedToolbar:true},{drawActive:true},
  {drawKey:'Y'},{competingTab:true},{competingHeader:true}
 ]){
  const {state,win,dispatch}=rig(conditions);mount(win,'word',()=>state.allow);dispatch();
  assert.equal(state.clicked,undefined,JSON.stringify(conditions));
  assert.equal(state.prevented,undefined,JSON.stringify(conditions));
 }
 const {state,win,dispatch}=rig();mount(win,'word',()=>state.allow);dispatch({target:{}});
 assert.equal(state.clicked,undefined,'do not hijack inputs outside the editor');
});
test('shell route registers the guarded change only for editable non-PDF desktop files',async()=>{
 const root=path.resolve(__dirname,'../../desktop'),{response,ORIGIN}=require(path.join(root,'resources.cjs'));
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),renderer=fs.readFileSync(path.join(root,'renderer.js'),'utf8');
 assert.match(html,/<script src="\/draw-shortcut.js"><\/script><script src="\/renderer.js"><\/script>/);
 assert.match(renderer,/if\(kind!=='pdf'&&!file\.readOnly&&!info\.capture\)\{\s+const session=window\.EOLocalSession;\s+window\.EODrawShortcut\?\.mount/);
 const served=await response(new Request(ORIGIN+'/draw-shortcut.js'),'/test/assets',root);
 assert.equal(served.status,200);
 assert.equal(await served.text(),fs.readFileSync(path.join(root,'draw-shortcut.js'),'utf8'));
});
