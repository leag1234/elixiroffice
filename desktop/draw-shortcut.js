// SPDX-License-Identifier: AGPL-3.0-only
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.EODrawShortcut=factory();
})(globalThis,()=>{
 'use strict';
 const editors=Object.freeze({word:['DE','WordKeyTips'],cell:['SSE','ExcelKeyTips'],slide:['PE','PowerPointKeyTips']});
 const drawSelector='#toolbar .ribtab > a[data-tab="draw"]';
 function chord(event){
  return event.type==='keydown'&&event.isTrusted&&event.cancelable&&!event.defaultPrevented&&!event.repeat&&
   !event.isComposing&&event.keyCode!==229&&event.altKey&&!event.ctrlKey&&!event.shiftKey&&!event.metaKey&&
   !event.getModifierState?.('AltGraph')&&(event.key==='j'||event.key==='J');
 }
 function enabledTab(win,tab){
  return tab&&tab.getClientRects().length>0&&win.getComputedStyle(tab).visibility==='visible'&&
   !tab.closest('.disabled, [aria-disabled="true"], [aria-hidden="true"], [hidden], [inert]');
 }
 function mount(win,kind,allowed=()=>true){
  if(!Object.hasOwn(editors,kind))return;
  const [namespace,controllerName]=editors[kind],doc=win.document,common=win.Common;
  if(typeof common?.UI?.HintManager?.isHintVisible!=='function'||!common.Utils||common.Utils.isMac)return;
  const shortcuts=win[namespace]?.getController?.(controllerName);
  if(!shortcuts)return;
  const onKey=event=>{
   if(!chord(event)||!allowed()||!doc.hasFocus()||common.UI.HintManager.isHintVisible()||
    common.Utils.ModalWindow?.isVisible?.()||common.UI.ScreenReaderFocusManager?.isFocusMode?.())return;
   const input=win.AscCommon?.g_inputContext;
   if(!input?.HtmlArea||input.isCompositionProcess?.()||event.target!==input.HtmlArea||doc.activeElement!==input.HtmlArea)return;
   const filter=common.localStorage?.getKeysFilter?.(),prefix=filter?.split(',')[0]||'';
   if(!common.Utils.InternalSettings?.get(prefix+'settings-show-alt-hints'))return;
   // The alias is only for the existing JI Draw tab; a real J KeyTip must win.
   if(shortcuts.tabs?.draw!=='JI'||Object.entries(shortcuts.tabs).some(([key,value])=>key!=='draw'&&value==='J'))return;
   for(const control of doc.querySelectorAll('[data-hint="0"]')){
    if(enabledTab(win,control)&&[control.getAttribute('data-hint-title'),control.getAttribute('data-hint-title-lang')].includes('J'))return;
   }
   const draw=doc.querySelector(drawSelector);
   if(!enabledTab(win,draw)||draw.closest('.ribtab.active')||doc.querySelector('#file-menu-panel:is(.active,:focus-within), #toolbar .toolbar-mask, dialog[open]'))return;
   // Bubble after the SDK so that any established direct binding can consume the chord first.
   // The regular tab action does not focus the ribbon or change the current selection.
   event.preventDefault();
   draw.click();
  };
  win.addEventListener('keydown',onKey);
  return ()=>win.removeEventListener('keydown',onKey);
 }
 return Object.freeze({chord,mount});
});
