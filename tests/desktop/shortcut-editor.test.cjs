// SPDX-License-Identifier: AGPL-3.0-only
const {test}=require('node:test'),assert=require('node:assert/strict');
const {combination,adapter}=require('../../desktop/shortcut-editor.js');

function event(key,modifiers={}){
 return {key,shiftKey:true,ctrlKey:true,metaKey:false,altKey:false,...modifiers};
}
test('capture keeps native, clipboard, IME, OS, and plain typing keys untouched',()=>{
 const samples=[event('S'),event('V'),event('Z'),event('F12'),event('8'),event('é'),event('N',{repeat:true}),
  event('K',{isComposing:true}),event('K',{altKey:true}),event('K',{getModifierState:()=>true}),
  event('J',{shiftKey:false}),event('J',{ctrlKey:false}),event('J',{metaKey:true})];
 for(const i of samples)assert.equal(combination(i,false),null);
 assert.deepEqual(combination(event('k'),false),{keyCode:75,keys:['Ctrl','Shift','K'],mac:false});
 assert.deepEqual(combination(event('k',{ctrlKey:false,metaKey:true}),true),{keyCode:75,keys:['⌘','⇧','K'],mac:true});
});
class Key {
 asc_SetType(type){this.type=type} asc_SetKeyCode(code){this.code=code}
 asc_SetIsCtrl(value){this.ctrl=value} asc_SetIsCommand(value){this.mac=value}
 asc_SetIsShift(value){this.shift=value} asc_SetIsAlt(value){this.alt=value}
 asc_SetIsLocked(value){this.locked=value} asc_SetIsHidden(value){this.hidden=value}
 asc_IsLocked(){return !!this.locked} asc_IsHidden(){return !!this.hidden}
 asc_GetShortcutIndex(){return [this.code,!!this.ctrl,!!this.shift,!!this.alt,!!this.mac].join(':')}
}
const item=(key,options={})=>({keys:[key],isCustom:false,ascShortcut:Object.assign(new Key(),{ctrl:true,code:key.charCodeAt(0)},options)});
function fake(localized=false){
 const map={1:{action:{name:'Bold',type:1},shortcuts:[item('B')]},
  2:{action:{name:'Italic',type:2},shortcuts:[item('K',{shift:true})]},
  3:{action:{name:'Localized Save',type:3},shortcuts:[item('S')]},
  4:{action:{name:'Locked',type:4,isLocked:true},shortcuts:[item('F')]}};
 const controller={api:{asc_getLocale:()=>localized?'es-ES':'en',asc_getShortcutAction:key=>key===78?1:undefined},getActionsMap:()=>map,updateShortcutsForAction(type,next){
  const row=map[type],wanted=new Set(next.map(entry=>entry.ascShortcut.asc_GetShortcutIndex()));
  for(const entry of row.shortcuts)entry.ascShortcut.asc_SetIsHidden(!wanted.has(entry.ascShortcut.asc_GetShortcutIndex()));
  for(const entry of next)if(!row.shortcuts.some(x=>x.ascShortcut.asc_GetShortcutIndex()===entry.ascShortcut.asc_GetShortcutIndex())){
   entry.isCustom=true;row.shortcuts.push(entry);
  }
 }};
 return {map,a:adapter({DE:{getController:()=>controller},Asc:{CAscShortcut:Key},Common:{Utils:{isMac:false}},
  AscCommon:{getLocalizedShortcuts:locale=>locale==='es-ES'?[{action:1,key:78,ctrl:true},{action:8,key:66,ctrl:true}]:null,
   getStringFromShortcutType:type=>type===3?'Save':map[type].action.name}})};
}
test('shows supported editing commands and rejects native, locked, and cross-command chords',()=>{
 const {a}=fake();
 assert.deepEqual(a.list().map(row=>row.action.name),['Bold','Italic']);
 assert.equal(a.add(1,combination(event('K'),false)),'shortcutConflict');
 assert.equal(a.add(3,combination(event('J'),false)),'shortcutUnavailable');
 assert.equal(a.add(4,combination(event('J'),false)),'shortcutUnavailable');
 assert.equal(adapter({PDFE:{}}),null);
});
test('can add, hide an editable default, and restore one command without changing the other',()=>{
 const {a,map}=fake(),defaultIndex=map[1].shortcuts[0].ascShortcut.asc_GetShortcutIndex();
 assert.equal(a.add(1,combination(event('J'),false)),null);
 assert.equal(a.visible(map[1]).length,2);
 assert.equal(a.remove(1,defaultIndex),null);
 assert.deepEqual(a.visible(map[1]).map(item=>item.keys.at(-1)),['J']);
 assert.equal(a.restore(1),null);
 assert.deepEqual(a.visible(map[1]).map(item=>item.keys.at(-1)),['B']);
 assert.equal(a.visible(map[2]).length,1);
});
test('restore refuses to override a different command that now owns the original key',()=>{
 const {a,map}=fake();
 assert.equal(a.remove(1,map[1].shortcuts[0].ascShortcut.asc_GetShortcutIndex()),null);
 map[2].shortcuts.push(item('B',{isCustom:true}));
 assert.equal(a.restore(1),'shortcutConflict');
 assert.equal(a.visible(map[1]).length,0);
});

test('localized Writer defaults are not exposed as editable English shortcuts',()=>{
 const {a,map}=fake(true);
 assert.deepEqual(a.list().map(row=>row.action.name),['Italic']);
 assert.deepEqual(a.localized(),[{name:'Bold',label:'shortcutBuiltinBold',keys:'Ctrl+N'}]);
 assert.equal(a.add(1,combination(event('J'),false)),'shortcutUnavailable');
 assert.equal(a.restore(1),'shortcutUnavailable');
 assert.equal(a.remove(1,map[1].shortcuts[0].ascShortcut.asc_GetShortcutIndex()),'shortcutUnavailable');
 assert.equal(a.add(2,combination(event('J'),false)),null,'unaffected shortcut can still be assigned');
});


test('every built-in shortcut label used by the Spanish profile has a desktop translation',()=>{
 const locales=require('../../tools/desktop/i18n-extra.json');
 const names=['Bold','Italic','Underline','CenterPara','LeftPara','RightPara','JustifyPara','PrintPreviewAndPrint','EditSelectAll',
  'OpenFindDialog','OpenFindAndReplaceMenu','MoveToLocation','Save','OpenExistingFile','CloseFile','InsertHyperlink'];
 for(const name of names){
  const key='shortcutBuiltin'+name;
  assert.equal(typeof locales.en[key],'string',key);
  assert.equal(typeof locales.es[key],'string',key);
  assert.notEqual(locales.en[key],locales.es[key],key);
 }
});
