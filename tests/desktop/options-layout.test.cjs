// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.env.EO_PRODUCT_ROOT||path.join(__dirname,'../..'));
const source=fs.readFileSync(path.join(root,'desktop/renderer.js'),'utf8');
const start=source.indexOf('async function showOptions(){'),end=source.indexOf(String.fromCharCode(10)+'async function',start+2);
assert(start>=0&&end>start,'Load the complete production Options function');
function fixture(){
 const boxes=[];const opening=new Promise(r=>fixture.opened=r);
 const document={activeElement:null,createTextNode:text=>({text}),createElement:tag=>element(tag),querySelector:()=>null};
 function element(tag){
  const e={tagName:tag.toUpperCase(),isConnected:true,children:[],listeners:{},parentElement:null,className:'',
   append(...children){for(const c of children){this.children.push(c);c.parentElement=this;}},
   setAttribute(){},contains(other){return other===this||this.children.some(c=>c.contains&&c.contains(other));},
   addEventListener(type,fn){(this.listeners[type]||=[]).push(fn);},
   focus(){document.activeElement=this;},close(){this.open=false;},dispatchClose(){for(const fn of this.listeners.close||[])fn();}};
  return e;
 }
 document.body=element('body');
 const context={document,window:{},EOAppearance:{choices:['system','light','dark'],read:()=>({available:true,value:'system'})},frame:null,file:{format:'docx'},controller:{},main:null,t:x=>x,
  eoDesktop:{defaultSaveFormat:async()=>'office',defaultSaveFormatSet:async()=>{},interfaceSize:async()=>({value:100,levels:[100]}),interfaceSizeSet:async()=>({}),languageOptions:async()=>({value:'',active:'en',system:'en',locales:[{language:'en',name:'English'}]}),languageSettings:async()=>{},restart:async()=>{},releaseOptions:async()=>({enabled:true}),releaseSettings:async()=>{},windowOptions:async()=>({customTitleBar:false,customTitleBarAvailable:true,openInTabs:false,showHomeTab:false,hardwareAcceleration:true}),windowSettings:async()=>{},recoveryOptions:async()=>({enabled:true,seconds:30}),author:async()=>'A',recoverySettings:async()=>{},authorSave:async v=>v},
  modal:()=>{const box=element('dialog');box.className='desktop-options';box.open=true;boxes.push(box);fixture.opened();return box;},
  addFontOptions:async()=>{},modalButton:(box,label,fn)=>{const b=element('button');b.textContent=label;b.action=fn;box.append(b);return b;}};
 vm.createContext(context);vm.runInContext(source.slice(start,end)+String.fromCharCode(10)+'this.runOptions=showOptions;',context);
 return {context,boxes,open:async()=>{const result=context.runOptions();await opening;return {box:boxes.at(-1),result};}};
}
test('hardware acceleration checkbox is inside the dialog content, before the actions footer',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;
 const find=(node,id)=>node.children&&node.children.some(c=>c.id===id)?node.children.find(c=>c.id===id):(node.children||[]).map(c=>find(c,id)).find(Boolean);
 const gpu=find(box,'hardware-acceleration');
 assert.ok(gpu,'hardware-acceleration checkbox exists');
 const actions=box.children.find(c=>c.className==='desktop-dialog-actions');
 assert.ok(actions,'actions footer exists');
 assert.ok(box.contains(gpu),'checkbox is inside the dialog');
 assert.ok(!actions.contains(gpu),'checkbox is NOT inside the footer');
 assert.ok(box.children.indexOf(actions)>box.children.findIndex(c=>c.contains&&c.contains(gpu)),'checkbox section precedes the footer');
 assert.equal(box.children.at(-1),actions,'the actions footer is the last element of the dialog (privacy note and every section above it)');
 const privacy=box.children.findIndex(c=>c.className==='desktop-privacy');
 assert.ok(privacy>=0&&privacy<box.children.indexOf(actions),'privacy note precedes the footer');
});
test('Japanese catalog translates miniToolbarContext via the real catalog file',()=>{
 const catalog=JSON.parse(fs.readFileSync(path.join(root,'tools/desktop/i18n-extra.json'),'utf8'));
 assert.equal(catalog.ja.miniToolbarContext,'右クリック時にミニ ツール バーを表示する');
});
