// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.env.EO_PRODUCT_ROOT||path.join(__dirname,'../..'));
const source=fs.readFileSync(path.join(root,'desktop/renderer.js'),'utf8');
const start=source.indexOf('async function showOptions(){'),end=source.indexOf('\nasync function',start+2);
assert(start>=0&&end>start,'Load the complete production Options function');

function fixture({home=false,bodyInvoker=false,closedInvoker=false,pending=false,customTitleBar=false,customTitleBarAvailable=false,nativeQuickCommands,openInTabs=false,showHomeTab=false,defaultSaveFormat='office',appearanceMode='system',appearanceAvailable=true,miniToolbar=true}={}){
 const focused=[],boxes=[],appearanceSaved=[],windowSaved=[],revealSaved=[],languageSaved=[],interfaceSaved=[],defaultFormatSaved=[],miniToolbarSaved=[],restarts=[];let release,opened;const opening=new Promise(r=>opened=r);
 const document={documentElement:{lang:'fr'},activeElement:null,createTextNode:text=>({textContent:text}),createElement:tag=>element(tag),querySelector:selector=>selector==='dialog[open]'?boxes.find(b=>b.open)||null:null};
 function element(tag,doc=document){
  let ownText='';const e={tagName:tag.toUpperCase(),ownerDocument:doc,isConnected:true,children:[],listeners:{},parentElement:null,
   get textContent(){return ownText+this.children.map(c=>c.textContent||'').join('');},set textContent(value){ownText=value;this.children=[];},
   append(...children){for(const c of children){this.children.push(c);c.parentElement=this;}},
   attributes:{},setAttribute(name,value){this.attributes[name]=value;},getAttribute(name){return this.attributes[name]??null;},scrollIntoView(){this.scrolled=true;},contains(other){return other===this||this.children.some(c=>c.contains?.(other));},
   closest(selector){if(selector!=='dialog.desktop-options:not([open])')throw Error('Unsupported fixture selector: '+selector);let n=this;while(n){if(n.tagName==='DIALOG'&&!n.open&&n.className?.split(/\s+/).includes('desktop-options'))return n;n=n.parentElement;}return null;},
   addEventListener(type,fn){(this.listeners[type]||=[]).push(fn);},
   focus(){focused.push(this);doc.activeElement=this;if(doc!==document)document.activeElement=target;},
   close(){this.open=false;document.activeElement=document.body;},
   dispatchClose(){this.isConnected=false;for(const fn of this.listeners.close||[])fn();}
  };return e;
 }
 document.body=element('body');const inner={body:{},activeElement:null},child=element('textarea',inner),target=element(home?'button':'iframe');
 target.contentDocument=inner;inner.activeElement=child;
 const originalFrame=home?null:{frameElement:target,Common:{localStorage:{getBool:(key,otherwise)=>key==='eo-minitoolbar-context'?miniToolbar:otherwise,setBool:(key,value)=>miniToolbarSaved.push([key,value])}}},originalFile=home?null:{format:'docx'},originalController=home?null:{};
 let invoker=target;
 if(bodyInvoker)invoker=document.body;
 if(closedInvoker){const old=element('dialog');old.className='desktop-options';old.open=false;invoker=element('button');old.append(invoker);}
 document.activeElement=invoker;
 const context={document,window:{},EOAppearance:{choices:['system','light','dark'],read:()=>({available:appearanceAvailable,value:appearanceMode}),set:(_window,value,frame)=>appearanceSaved.push({value,frame})},frame:originalFrame,file:originalFile,controller:originalController,main:null,compactChrome:{currentNativeQuickCommands:()=>nativeQuickCommands},
  t:x=>x,eoDesktop:{defaultSaveFormat:async()=>defaultSaveFormat,defaultSaveFormatSet:async value=>defaultFormatSaved.push(value),interfaceSize:async()=>({value:100,levels:require('../../desktop/interface-size.cjs').levels}),interfaceSizeSet:async value=>{interfaceSaved.push(require('../../desktop/interface-size.cjs').validate(value));return {value};},languageOptions:async()=>({value:'',active:'en',system:'en',locales:[{language:'en',name:'English'},{language:'de',name:'Deutsch'},{language:'fr',name:'français'}]}),languageSettings:async value=>languageSaved.push(value),restart:async()=>restarts.push(true),releaseOptions:async()=>({enabled:true}),releaseSettings:async()=>{},windowOptions:async()=>({customTitleBar,customTitleBarAvailable,openInTabs,showHomeTab,effectiveFrame:'native'}),windowSettings:async value=>windowSaved.push(value),autoRevealFullScreenTitleBarSet:async value=>revealSaved.push(value),recoveryOptions:async()=>({enabled:false,seconds:30}),author:()=>pending?new Promise(r=>release=r):Promise.resolve('Public author'),recoverySettings:async()=>{},authorSave:async v=>v},
  modal:()=>{const box=element('dialog');box.className='desktop-options';box.open=true;boxes.push(box);document.activeElement=document.body;opened();return box;},
  addFontOptions:async()=>{},modalButton:(box,label,fn)=>{const b=element('button');b.textContent=label;b.action=fn;box.append(b);return b;}
 };
 vm.createContext(context);vm.runInContext(source.slice(start,end)+'\nthis.runOptions=showOptions;',context);
 const open=async()=>{const result=context.runOptions();await opening;return {box:boxes.at(-1),result};};
 const clear=()=>focused.splice(0);const close=box=>{box.close();clear();box.dispatchClose();};
 return {appearanceSaved,windowSaved,revealSaved,languageSaved,interfaceSaved,defaultFormatSaved,miniToolbarSaved,restarts,document,inner,child,target,context,boxes,focused,originalFrame,originalFile,originalController,element,open,clear,close,release:()=>release('Public delayed author')};
}

test('Options focuses its attached search field before delayed author IPC',async()=>{
 const f=fixture({pending:true}),{box,result}=await f.open();
 const controls=node=>(node.children||[]).flatMap(child=>['INPUT','SELECT','BUTTON'].includes(child.tagName)?[child]:controls(child));
 const first=controls(box)[0];
 assert.equal(first.id,'options-search');assert.equal(f.document.activeElement,first);assert(box.contains(first));
 f.close(box);f.clear();f.release();await result;
 assert.deepEqual(f.focused,[],'Late detached content must not retake focus');
});
test('Ordinary close restores the captured frame and its actual child',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;f.close(box);
 assert.deepEqual(f.focused,[f.target,f.child]);
});
for(const mode of ['bodyInvoker','closedInvoker'])test(mode+' close recovers the current document owner',async()=>{
 const f=fixture({[mode]:true}),{box,result}=await f.open();await result;f.close(box);
 assert.deepEqual(f.focused,[f.target,f.child]);
});
test('Home preserves its connected ordinary invoker',async()=>{
 const f=fixture({home:true}),{box,result}=await f.open();await result;f.close(box);assert.deepEqual(f.focused,[f.target]);
});
for(const key of ['frame','file','controller'])test('A replaced '+key+' cancels stale restoration',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;f.context[key]={};f.close(box);assert.deepEqual(f.focused,[]);
});
test('A newer modal keeps ownership',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;box.close();const newer=f.element('dialog');newer.open=true;f.boxes.push(newer);f.clear();box.dispatchClose();assert.deepEqual(f.focused,[]);
});
test('Another top-level control keeps ownership',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;box.close();f.document.activeElement=f.element('input');f.clear();box.dispatchClose();assert.deepEqual(f.focused,[]);
});
test('Another inner control keeps ownership even with BODY as the top-level owner',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;box.close();f.inner.activeElement=f.element('input',f.inner);f.clear();box.dispatchClose();assert.deepEqual(f.focused,[]);
});
test('A replaced iframe Document cancels the old child restoration',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;f.target.contentDocument={activeElement:f.child,body:{}};f.close(box);assert.deepEqual(f.focused,[]);
});
for(const key of ['target','child'])test('A detached '+key+' cannot receive stale focus',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;f[key].isConnected=false;f.close(box);assert.deepEqual(f.focused,[]);
});


for(const [customTitleBar,customTitleBarAvailable] of [[false,false],[true,false],[false,true]])test('grouped Options retains native-frame preference '+customTitleBar+'/'+customTitleBarAvailable,async()=>{
 const f=fixture({customTitleBar,customTitleBarAvailable}),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box),checkbox=nodes.find(e=>e.id==='custom-title-bar');
 assert(checkbox);assert.equal(checkbox.checked,customTitleBar);assert.equal(checkbox.disabled,!customTitleBarAvailable&&!customTitleBar);
 assert(nodes.some(e=>e.id==='custom-title-bar-description'));assert(nodes.some(e=>e.id==='custom-title-bar-note'));
 checkbox.checked=false;await nodes.find(e=>e.className==='btn btn-primary').action();
 assert.equal(f.windowSaved.length,1);assert.equal(f.windowSaved[0].customTitleBar,false);
});

test('Window Options defaults to A and enables Home only for tab modes without forgetting its stored choice',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 const tabs=nodes.find(n=>n.id==='open-documents-in-tabs'),home=nodes.find(n=>n.id==='show-home-tab');
 assert(tabs&&home);assert.equal(tabs.checked,false);assert.equal(home.checked,false);assert.equal(home.disabled,true);
 tabs.checked=true;for(const fn of tabs.listeners.change||[])fn();assert.equal(home.disabled,false);
 home.checked=true;tabs.checked=false;for(const fn of tabs.listeners.change||[])fn();assert.equal(home.disabled,true);assert.equal(home.checked,true);
 await nodes.find(n=>n.className==='btn btn-primary').action();assert.equal(f.windowSaved[0].openInTabs,false);assert.equal(f.windowSaved[0].showHomeTab,true);
});


test('Display language keeps its selection separate until Save and offers a guarded restart',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 const field=nodes.find(n=>n.id==='display-language'),notice=nodes.find(n=>n.id==='display-language-restart'),restart=nodes.find(n=>n.id==='display-language-restart-now');
 assert.equal(field.value,'');assert.equal(notice.hidden,true);assert.equal(restart.hidden,true);
 assert.deepEqual(field.children.map(n=>n.textContent),['displayLanguageSystem','English','Deutsch','français']);
 field.value='de';for(const fn of field.listeners.change||[])fn();
 assert.equal(notice.hidden,false);assert.equal(restart.hidden,false);assert.equal(f.languageSaved.length,0);assert.equal(f.restarts.length,0);
 await restart.action();assert.deepEqual(f.languageSaved,['de']);assert.equal(f.restarts.length,1);assert.equal(box.open,false);
});
test('Display language Save preserves the current session without relaunching',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 nodes.find(n=>n.id==='display-language').value='fr';await nodes.find(n=>n.className==='btn btn-primary').action();
 assert.deepEqual(f.languageSaved,['fr']);assert.equal(f.restarts.length,0);
});
test('A display-language persistence error prevents restart',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;
 f.context.eoDesktop.languageSettings=async()=>{throw Error('Synthetic language write failure');};
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 await assert.rejects(nodes.find(n=>n.id==='display-language-restart-now').action(),/language write failure/);
 assert.equal(f.restarts.length,0);assert.equal(box.open,true);
});

test('General interface size offers bounded presets and persists only after explicit Save',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box),field=nodes.find(node=>node.id==='interface-size');
 assert.equal(field.value,'100');assert.deepEqual(field.children.map(node=>node.textContent),['80%','90%','100%','110%','125%','150%','175%','200%']);
 field.value='125';assert.deepEqual(f.interfaceSaved,[]);
 await nodes.find(node=>node.className==='btn btn-primary').action();assert.deepEqual(f.interfaceSaved,[125]);
});
test('a failed interface-size write keeps Options open and prevents restart',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;
 f.context.eoDesktop.interfaceSizeSet=async()=>{throw Error('Synthetic interface-size failure')};
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 await assert.rejects(nodes.find(node=>node.id==='display-language-restart-now').action(),/interface-size failure/);
 assert.equal(box.open,true);assert.deepEqual(f.restarts,[]);
});
test('Save and recovery lets the user choose the default format and commits it only on Save',async()=>{
 const f=fixture({home:true,defaultSaveFormat:'opendocument'}),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 const field=nodes.find(n=>n.id==='default-save-format');
 assert(field);assert.equal(field.value,'opendocument');
 assert(nodes.find(n=>n.id==='desktop-options-save').contains(field));
 assert(nodes.find(n=>n.id==='desktop-options-save').contains(nodes.find(n=>n.id==='recovery-enabled')));
 assert.match(field.parentElement.textContent,/^defaultSaveFormat/);
 assert.deepEqual(field.children.map(n=>[n.value,n.textContent]),[['office','defaultSaveFormatOffice'],['opendocument','defaultSaveFormatOpenDocument']]);
 assert(nodes.some(n=>n.id==='default-save-format-description'));
 field.value='office';assert.deepEqual(f.defaultFormatSaved,[]);
 await nodes.find(n=>n.className==='btn btn-primary').action();
 assert.deepEqual(f.defaultFormatSaved,['office']);
 const cancelled=fixture({defaultSaveFormat:'office'}),dialog=await cancelled.open();await dialog.result;
 all(dialog.box).find(n=>n.id==='default-save-format').value='opendocument';
 all(dialog.box).find(n=>n.textContent==='cancel').action();
 assert.deepEqual(cancelled.defaultFormatSaved,[]);
});


test('Options search matches localized text, keeps edits intact, and clears with Escape',async()=>{
 const f=fixture({defaultSaveFormat:'office'});f.context.t=key=>({hardwareAcceleration:'Accélération matérielle',optionsSearchEmpty:'Aucun résultat'})[key]||key;
 const {box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 const field=nodes.find(node=>node.id==='options-search'),status=nodes.find(node=>node.className==='desktop-options-search-status');
 const groups=nodes.filter(c=>c.tagName==='SECTION'),nav=nodes.find(node=>node.tagName==='NAV');
 const gpu=nodes.find(node=>node.id==='hardware-acceleration'),format=nodes.find(node=>node.id==='default-save-format'),restart=nodes.find(node=>node.id==='display-language-restart-now');
 const section=node=>{for(let n=node;n;n=n.parentElement){if(n.tagName==='SECTION')return n;}};
 const apply=query=>{field.value=query;field.listeners.input[0]();};
 format.value='opendocument';apply('  ACCELERATION   materielle  ');
 assert.equal(section(gpu).hidden,false);assert.equal(section(format).hidden,true);assert.equal(nav.hidden,true);
 assert.equal(format.value,'opendocument');assert.equal(status.textContent,'');assert.equal(restart.hidden,true);
 apply('zzzzzz');assert.equal(groups.length,7);assert(groups.every(c=>c.hidden));assert.equal(status.textContent,'Aucun résultat');
 let prevented=0,stopped=0;
 const escape=isComposing=>field.listeners.keydown[0]({key:'Escape',isComposing,preventDefault(){prevented++;},stopPropagation(){stopped++;}});
 escape(true);assert.equal(field.value,'zzzzzz');assert.equal(prevented,0);
 escape(false);assert.equal(field.value,'');assert.equal(prevented,1);assert.equal(stopped,1);
 assert(groups.every(c=>!c.hidden));assert.equal(restart.hidden,true);assert.equal(nav.hidden,false);
 escape(false);assert.equal(prevented,1,'Escape with no query remains available to close the dialog');
 await nodes.find(n=>n.className==='btn btn-primary').action();
 assert.deepEqual(f.defaultFormatSaved,['opendocument']);
});

test('Options stages Quick Access buttons for both frame types',async()=>{
 const f=fixture({customTitleBarAvailable:true}),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 const find=id=>nodes.find(node=>node.id===id);
 assert.equal(find('quick-access-save').checked,true);
 assert.equal(find('quick-access-print').checked,false);
 find('quick-access-undo').checked=false;find('quick-access-save-as').checked=true;find('quick-access-print').checked=true;
 assert.deepEqual(f.windowSaved,[]);
 await nodes.find(n=>n.className==='btn btn-primary').action();
 assert.deepEqual(Array.from(f.windowSaved[0].quickAccessCommands),['save','redo','save-as','print']);
 const native=fixture({nativeQuickCommands:['save','undo','redo','print']}),opened=await native.open();await opened.result;
 const controls=all(opened.box);
 assert.equal(controls.find(n=>n.id==='quick-access-print').checked,true);
 await controls.find(n=>n.className==='btn btn-primary').action();
 assert.equal(Object.hasOwn(native.windowSaved[0],'quickAccessCommands'),false,'unrelated Settings saves must not customize the toolbar');
 const changed=fixture({nativeQuickCommands:['save','undo','redo','print']}),editing=await changed.open();await editing.result;
 const nativeControls=all(editing.box);nativeControls.find(n=>n.id==='quick-access-save-as').checked=true;
 await nativeControls.find(n=>n.className==='btn btn-primary').action();
 assert.deepEqual(Array.from(changed.windowSaved[0].quickAccessCommands),['save','undo','redo','save-as','print']);
});

test('Options stages the fullscreen reveal separately and requires a supported custom frame',async()=>{
 for(const customTitleBarAvailable of [false,true]){
  const f=fixture({customTitleBar:false,customTitleBarAvailable}),{box,result}=await f.open();await result;
  const controls=node=>[node,...node.children.flatMap(child=>child.children?controls(child):[])];
  const all=controls(box),custom=all.find(item=>item.id==='custom-title-bar'),reveal=all.find(item=>item.id==='auto-reveal-full-screen-title-bar');
  const save=all.find(item=>item.tagName==='BUTTON'&&item.textContent==='save');
  assert.equal(reveal.checked,false);assert.equal(reveal.disabled,true);
  custom.checked=true;for(const onChange of custom.listeners.change||[])onChange();
  assert.equal(reveal.disabled,!customTitleBarAvailable);
  if(!customTitleBarAvailable)continue;
  reveal.checked=true;assert.deepEqual(f.revealSaved,[]);
  await save.action();assert.deepEqual(f.revealSaved,[true]);
 }
});


test('Options category links target labelled sections and focus their heading without saving',async()=>{
 const f=fixture(),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 const nav=nodes.find(n=>n.tagName==='NAV');
 assert.equal(nav.getAttribute('aria-label'),'optionsCategories');
 assert.deepEqual(nav.children.map(n=>n.getAttribute('data-option-category')),['general','save','personal','language','window','fonts','updates']);
 const link=nav.children[1],heading=nodes.find(n=>n.id===link.href.slice(1)),section=heading.parentElement;
 assert.equal(heading.textContent,'optionsSaveRecovery');assert.equal(heading.tabIndex,-1);
 assert.equal(section.getAttribute('aria-labelledby'),heading.id);
 let prevented=0;link.listeners.click[0]({preventDefault(){prevented++;}});
 assert.equal(prevented,1);assert.equal(f.document.activeElement,heading);assert.equal(heading.scrolled,true);
 assert.deepEqual(f.windowSaved,[]);assert.deepEqual(f.defaultFormatSaved,[]);assert.equal(box.open,true);
});

test('General Options exposes light, dark and system on Home without overwriting a custom choice',async()=>{
 const f=fixture({home:true,appearanceMode:'current'}),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 const select=nodes.find(node=>node.id==='interface-appearance'),save=nodes.find(node=>node.className==='btn btn-primary');
 assert.equal(select.value,'current');assert.equal(select.disabled,false);
 assert.deepEqual(select.children.map(option=>option.value),['current','system','light','dark']);
 await save.action();assert.deepEqual(f.appearanceSaved,[]);
 select.value='dark';await save.action();assert.deepEqual(f.appearanceSaved,[{value:'dark',frame:null}]);
});
test('appearance selector is disabled if the existing browser profile cannot be read',async()=>{
 const f=fixture({home:true,appearanceAvailable:false}),{box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box),select=nodes.find(node=>node.id==='interface-appearance');
 assert.equal(select.disabled,true);
});

test('keyboard settings appear in Options and edits cannot target a replaced editor',async()=>{
 for(const home of [true,false]){
  const f=fixture({home}),mounts=[];
  f.context.info={capture:false};f.context.operationBusy=false;f.context.closeCheck=false;
  f.context.window.EOShortcutEditor={mount:(group,frame,t,isCurrent)=>mounts.push({group,frame,isCurrent})};
  const {box,result}=await f.open();await result;
  assert.equal(mounts.length,1);
  const {group,frame,isCurrent}=mounts[0];
  assert.equal(group.id,'desktop-options-keyboard');assert(box.contains(group));
  assert.equal(frame,f.originalFrame);assert(isCurrent());
  f.context.controller={};assert.equal(isCurrent(),false);
 }
});

test('automatic PDF copies are opt-in and persist only on the Options Save action',async()=>{
 const f=fixture(),changes=[];
 f.context.eoDesktop.pdfDraftSetting=async value=>changes.push(value);
 const {box,result}=await f.open();await result;
 const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box);
 const option=nodes.find(node=>node.id==='open-unsupported-pdf-copies');
 assert.equal(option.checked,false);option.checked=true;assert.deepEqual(changes,[]);
 await nodes.find(node=>node.className==='btn btn-primary').action();assert.deepEqual(changes,[true]);
});


test('Mini Toolbar only persists at Save, never when toggled and cancelled',async()=>{
 for(const mode of ['cancel','save','unchanged','replaced-editor']){
  const f=fixture(),{box,result}=await f.open();await result;
  const all=node=>[node,...(node.children||[]).flatMap(all)],nodes=all(box),field=nodes.find(n=>n.id==='mini-toolbar-context');
  assert.equal(field.checked,true);
  if(mode!=='unchanged'){
   field.checked=false;for(const fn of field.listeners.change||[])fn();
   assert.deepEqual(f.miniToolbarSaved,[]);
  }
  if(mode==='replaced-editor')f.context.frame={};
  if(mode==='cancel')nodes.find(n=>n.textContent==='cancel').action();
  else await nodes.find(n=>n.className==='btn btn-primary').action();
  assert.deepEqual(f.miniToolbarSaved,mode==='save'?[['eo-minitoolbar-context',false]]:[]);
 }
});
