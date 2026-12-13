// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
window.EOCompactChrome=Object.freeze({create({win,main,bridge,isBusy=()=>false,extraActions={},onPreferenceError=()=>{}}){
 const app=main.getApplication(),viewport=app.getController('Viewport'),header=viewport?.header||viewport?.getView?.('Common.Views.Header');
 const bar=app.getController('ElixirChrome')?.titleBar,doc=win.document,title=doc.getElementById('app-title'),layout=viewport?.viewport?.vlayout;
 let compact=false,disposed=false,last='',saved,observer,searchFrame,quickAccess=true;
 const names=['save','undo','redo','save-as','print'],controls={save:'btnSave',undo:'btnUndo',redo:'btnRedo',print:'btnPrint'};
 let nativeChoices,saveAsButton,saveAsItem,nativeMenu,bus,applyingNative=false,legacyChoices,pendingChoices;
 const supported=name=>name==='save-as'?!!saveAsButton:!!header?.[controls[name]];
 const nativeVisible=name=>name!=='save-as'&&header?.[controls[name]]?.isVisible?.()!==false;
 function applyNativeChoices(choices){
  if(disposed)return;
  nativeChoices=Array.isArray(choices)?names.filter(name=>choices.includes(name)):undefined;
  refreshNativeSaveAs();
  if(nativeChoices&&bus){
   const toggles=Object.fromEntries(names.filter(name=>name!=='save-as'&&supported(name)&&nativeVisible(name)!==nativeChoices.includes(name)).map(name=>[name,nativeChoices.includes(name)]));
   if(Object.keys(toggles).length){
    applyingNative=true;
    try{bus.trigger('quickaccess:changed',toggles);}finally{applyingNative=false;}
   }
  }
  publish();
 }
 function refreshNativeSaveAs(){
  if(!saveAsButton)return;
  const selected=nativeChoices?.includes('save-as')===true;
  if(saveAsItem&&saveAsItem.checked!==selected)saveAsItem.setChecked(selected,true);
  const hidden=compact||!quickAccess||!selected,busy=!!isBusy();
  if(saveAsButton.parentElement.hidden!==hidden)saveAsButton.parentElement.hidden=hidden;
  if(saveAsButton.disabled!==busy)saveAsButton.disabled=busy;
 }
 function changeNativeChoices(changes){
  if(disposed||compact||applyingNative||!changes)return;
  const base=nativeChoices||legacyChoices||[],next=names.filter(name=>
   supported(name)&&typeof changes[name]==='boolean'?changes[name]:base.includes(name));
  if(pendingChoices){applyNativeChoices(pendingChoices);return;}
  if(next.length===base.length&&next.every((name,index)=>name===base[index]))return;
  pendingChoices=next;applyNativeChoices(next);
  Promise.resolve().then(()=>bridge.windowSettings({quickAccessCommands:next})).catch(error=>{
   if(!disposed){applyNativeChoices(base);onPreferenceError(error);}
  }).finally(()=>{pendingChoices=undefined;});
 }
 function nativeMenuClick(_menu,item){
  if(item===saveAsItem)changeNativeChoices({'save-as':item.checked===true});
 }
 function installNativeChoices(){
  const action=extraActions['save-as'],menu=header?.btnQuickAccess?.menu,notifications=win.Common?.NotificationCenter;
  const anchor=doc.getElementById('slot-btn-dt-quick-access');
  if(!anchor||typeof action?.run!=='function'||!menu?.addItem||!notifications?.on||!win.Common?.UI?.MenuItem||!bridge.windowSettings)return;
  legacyChoices=names.filter(name=>supported(name)&&nativeVisible(name));
  const slot=doc.createElement('div');slot.className='btn-slot eo-native-save-as';slot.hidden=true;
  const button=doc.createElement('button');button.type='button';button.className='btn btn-header canfocused';
  button.setAttribute('aria-label',action.label);button.title=action.label;
  const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','eo-native-save-as-icon');
  const path=doc.createElementNS(svg.namespaceURI,'path');path.setAttribute('d','M4 4h12l4 4v6h-2V9l-3-3H6v12h8v2H4zM8 6h2v4h4V6h2v6H8zm10 9 1.4-1.4 4 4-4 4L18 20.2l1.6-1.6H14v-2h5.6z');svg.append(path);button.append(svg);
  button.addEventListener('click',()=>{if(!disposed&&!compact&&quickAccess&&!isBusy()&&nativeChoices?.includes('save-as'))void action.run();});
  slot.append(button);anchor.before(slot);saveAsButton=button;bus=notifications;nativeMenu=menu;
  saveAsItem=new win.Common.UI.MenuItem({caption:action.label,value:'save-as',checkable:true});
  menu.addItem(saveAsItem);menu.on('item:click',nativeMenuClick);menu.on('show:before',refreshNativeSaveAs);
  bus.on('quickaccess:changed',changeNativeChoices);
 }
 function removeNativeChoices(){
  bus?.off?.('quickaccess:changed',changeNativeChoices);
  nativeMenu?.off?.('item:click',nativeMenuClick);nativeMenu?.off?.('show:before',refreshNativeSaveAs);
  if(saveAsItem)nativeMenu?.removeItem?.(saveAsItem);saveAsButton?.parentElement?.remove();
 }

 const clean=value=>String(value||'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,200);
 const node=button=>button?.$el?.[0]||button?.el;
 function control(name){
  if(name==='search'){
   if(bar)return {visible:!!bar.$input?.[0],enabled:!!bar.$input?.[0]&&!isBusy(),label:clean(bar.$input?.[0]?.placeholder||bar.txtSearch||'Search')};
   const button=header?.btnSearch,element=node(button),visible=!!element&&element.nodeType===1&&!element.classList.contains('hidden')&&win.getComputedStyle(element).display!=='none';
   return {visible,enabled:visible&&!button.isDisabled()&&!isBusy(),label:clean(button?.hint||header?.tipSearch||'Search')};
  }
  if(name==='save-as'||name==='print'){
   const action=Object.hasOwn(extraActions,name)?extraActions[name]:undefined,visible=quickAccess&&typeof action?.run==='function';
   return {visible,enabled:visible&&!isBusy(),label:clean(action?.label||'')};
  }
  const button=header?.[{save:'btnSave',undo:'btnUndo',redo:'btnRedo'}[name]],element=node(button);
  const visible=quickAccess&&!!element&&element.nodeType===1&&!element.classList.contains('hidden')&&win.getComputedStyle(element).display!=='none';
  return {visible,enabled:visible&&!button.isDisabled()&&!isBusy(),label:clean(button?.hint||header?.[{save:'tipSave',undo:'tipUndo',redo:'tipRedo'}[name]]||name)};
 }
 function attachSearch(){
  if(!compact||saved.search)return;
  const search=bar?.$search?.[0];if(!search)return;
  Object.assign(saved,{search,parent:search.parentNode,next:search.nextSibling,hidden:search.hidden,focus:bar.focusSearch,close:bar.closeSearch});
  doc.body.append(search);search.classList.add('eo-compact-search');search.hidden=true;
  bar.focusSearch=function(){search.hidden=false;return saved.focus.apply(this,arguments)};
  bar.closeSearch=function(){const result=saved.close.apply(this,arguments);search.hidden=true;return result};
 }
 function publish(){
  if(disposed)return;attachSearch();refreshNativeSaveAs();
  const state=Object.fromEntries(['save','undo','redo','search','save-as','print'].map(name=>[name,control(name)])),key=JSON.stringify(state);
  if(key===last)return;last=key;void bridge.chromeState(state).catch(()=>{last=''});
 }
 function setQuickAccess(value){quickAccess=value!==false;publish();}
 function layoutChanged(){layout?.doLayout();win.Common?.NotificationCenter?.trigger('layout:changed','header');}
 function configure(value){
  if(disposed)return;
  const next=value===true;
  if(!next){win.cancelAnimationFrame(searchFrame);searchFrame=null;}
  if(next===compact){publish();return;}
  if(next){
   const item=layout?.getItem('title'),settings=win.Common?.Utils?.InternalSettings;
   if(!title||!item||!settings)throw Error('Compact editor layout unavailable');
   saved={item,height:item.height,setting:settings.get('document-title-height'),settings};
   item.height=0;settings.set('document-title-height',0);doc.body.classList.add('eo-compact-editor');compact=true;attachSearch();
  }else{
   const value=saved;
   value.item.height=value.height;value.settings.set('document-title-height',value.setting);doc.body.classList.remove('eo-compact-editor');
   if(value.search){
    bar.closeSearch();bar.focusSearch=value.focus;bar.closeSearch=value.close;
    value.search.classList.remove('eo-compact-search');value.search.hidden=value.hidden;
    if(value.parent.isConnected)value.parent.insertBefore(value.search,value.next?.parentNode===value.parent?value.next:null);else value.search.remove();
   }
   compact=false;saved=null;
  }
  layoutChanged();win.ElixirQuickAccess?.refresh?.();publish();
 }
 const style=doc.createElement('style');
 // Center the native header logo in its full-height box, independently of inline font metrics.
 style.textContent='#app-title #header-logo{display:flex;align-items:center}.eo-compact-editor #app-title{display:none!important}body .eo-compact-search{position:fixed!important;top:8px!important;left:50%!important;right:auto!important;transform:translateX(-50%);width:min(440px,calc(100vw - 32px))!important;z-index:10020!important;background:var(--background-toolbar,#fff);box-shadow:0 4px 20px #0003}body .eo-compact-search[hidden],.eo-native-save-as[hidden]{display:none!important}.eo-native-save-as-icon{width:18px;height:18px;fill:currentColor;vertical-align:middle}';
 doc.head.append(style);
 try{installNativeChoices();}catch{removeNativeChoices();saveAsButton=saveAsItem=nativeMenu=bus=null;}
 if(header){observer=new win.MutationObserver(publish);const container=doc.getElementById('box-document-title');if(container)observer.observe(container,{attributes:true,subtree:true,childList:true,attributeFilter:['disabled','style','class','title','aria-label']});}
 publish();
 return Object.freeze({
  configure,setQuickAccess,setQuickCommands:applyNativeChoices,
  currentNativeQuickCommands:()=>bus?[...(nativeChoices||legacyChoices)]:undefined,refresh:publish,
  perform(name){
   if(disposed||!compact||!['save','undo','redo','search','save-as','print'].includes(name))return false;
   attachSearch();const state=control(name);if(!state.visible||!state.enabled)return false;
   if(name==='search'){
    // Moving focus between native WebContents lets the SDK focus its canvas.
    // Open the original search after that handoff, without racing its textarea.
    win.cancelAnimationFrame(searchFrame);
    searchFrame=win.requestAnimationFrame(()=>{searchFrame=win.requestAnimationFrame(()=>{
     searchFrame=null;if(disposed||!compact||!control('search').enabled)return;
     if(bar?.focusSearch)bar.focusSearch();else (header.btnSearch.cmpEl?.[0]||node(header.btnSearch)?.querySelector('button')||node(header.btnSearch))?.click();
    })});
   }
   else if(name==='save-as'||name==='print')void extraActions[name].run();
   else header.fireEvent(name,header);
   return true;
  },
  dispose(){if(disposed)return;configure(false);disposed=true;observer?.disconnect();removeNativeChoices();style.remove();}
 });
}});
