// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {map,command}=require('../../desktop/shortcuts.cjs'),{accelerators,template}=require('../../desktop/menu.cjs');
const base={type:'keyDown',control:true,meta:false,alt:false,shift:false};
test('Spanish app-level map follows the Microsoft Word Spanish table',()=>{
 assert.deepEqual(map('es','linux'),{u:'new',a:'open',g:'save',p:'print',r:'close-tab',w:'close-tab'});
 assert.deepEqual(map('es','win32'),map('es','linux'));
 // macOS Cmd shortcuts are unchanged.
 assert.deepEqual(map('es','darwin'),map('en','darwin'));
});
test('English app-level map keeps the classic meanings',()=>{
 assert.deepEqual(map('en','linux'),{n:'new',o:'open',s:'save',p:'print',w:'close-tab'});
 assert.deepEqual(map('en','darwin'),{n:'new',o:'open',s:'save',p:'print',w:'close-tab',q:'quit'});
});
test('Spanish: reassigned letters fire their Spanish action, English meanings are gone',()=>{
 for(const platform of ['linux','win32']){
  assert.equal(command({...base,key:'u'},platform,'docx','es'),'new-docx');
  assert.equal(command({...base,key:'a'},platform,'docx','es'),'open');
  assert.equal(command({...base,key:'g'},platform,'docx','es'),'save');
  assert.equal(command({...base,key:'p'},platform,'docx','es'),'print');
  assert.equal(command({...base,key:'r'},platform,'docx','es'),'close-tab');
  assert.equal(command({...base,key:'w'},platform,'docx','es'),'close-tab');
  // English app-level meanings of these letters must not fire in Spanish.
  for(const key of ['n','s','o','e','l','d','j','t','q','b','i','f','h','k'])assert.equal(command({...base,key},platform,'docx','es'),null,key);
  // Format-dependent new still works on the Spanish letter.
  assert.equal(command({...base,key:'u'},platform,'xlsx','es'),'new-xlsx');
  assert.equal(command({...base,key:'u'},platform,'pptx','es'),'new-pptx');
 }
});
test('English: classic letters still fire and Spanish letters do not',()=>{
 for(const platform of ['linux','win32']){
  assert.equal(command({...base,key:'n'},platform,'docx','en'),'new-docx');
  assert.equal(command({...base,key:'o'},platform,'docx','en'),'open');
  assert.equal(command({...base,key:'s'},platform,'docx','en'),'save');
  assert.equal(command({...base,key:'p'},platform,'docx','en'),'print');
  assert.equal(command({...base,key:'w'},platform,'docx','en'),'close-tab');
  for(const key of ['u','a','g','r'])assert.equal(command({...base,key},platform,'docx','en'),null,key);
 }
});
test('Spanish menu labels show the active shortcuts',()=>{
 for(const platform of ['linux','win32']){
  const items=template(platform,()=>()=>{},()=>{},undefined,{language:'es'}).flatMap(item=>[item,...(item.submenu||[])]);
  const find=label=>items.find(item=>item.label===label);
  assert.equal(find('New document').accelerator,'CommandOrControl+U');
  assert.equal(find('Open').accelerator,'CommandOrControl+A');
  assert.equal(find('Save').accelerator,'CommandOrControl+G');
  assert.equal(find('Print').accelerator,'CommandOrControl+P');
  assert.equal(find('Close').accelerator,'CommandOrControl+R');
  const en=template(platform,()=>()=>{},()=>{},undefined,{language:'en'}).flatMap(item=>[item,...(item.submenu||[])]);
  assert.equal(en.find(item=>item.label==='New document').accelerator,'CommandOrControl+N');
  assert.equal(en.find(item=>item.label==='Close').accelerator,'CommandOrControl+W');
 }
 assert.deepEqual(accelerators('es','darwin'),accelerators('en','darwin'));
});

test('install() resolves the interface language getter that main.cjs passes',()=>{
 const {install}=require('../../desktop/shortcuts.cjs');
 let handler=null,language='es';const dispatched=[];
 install({on:(name,fn)=>{if(name==='before-input-event')handler=fn;}},'linux',()=>'docx',name=>dispatched.push(name),()=>true,()=>language);
 const press=key=>{let prevented=false;handler({preventDefault(){prevented=true;}},{type:'keyDown',key,control:true,meta:false,shift:false,alt:false});return prevented;};
 assert.equal(press('g'),true);assert.equal(press('s'),false);assert.equal(press('u'),true);
 assert.deepEqual(dispatched,['save','new-docx']);
 language='en';dispatched.length=0;
 assert.equal(press('s'),true);assert.equal(press('g'),false);assert.deepEqual(dispatched,['save']);
});
