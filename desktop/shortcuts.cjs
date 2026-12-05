// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// App-level accelerators per interface language. English keeps the classic
// Office/Windows meanings; Spanish follows the Microsoft Word Spanish table,
// so letters the Spanish editor owns (Ctrl+N bold, Ctrl+S underline, ...) are
// left to the editor at app level. macOS Cmd shortcuts are unchanged.
function map(language,platform){
 if(language==='es'&&platform!=='darwin')return {u:'new',a:'open',g:'save',p:'print',r:'close-tab',w:'close-tab'};
 return {n:'new',o:'open',s:'save',p:'print',w:'close-tab',...(platform==='darwin'?{q:'quit'}:{})};
}
// Handle native file commands before a focused editor iframe consumes them.
function command(input,platform,format,language) {
 if(input.type!=='keyDown'||input.isComposing||input.alt||(input.modifiers||[]).some(value=>/^altgr(?:aph)?$/i.test(value)))return null;
 if((input.key==="F1"||input.code==="F1")&&!input.control&&!input.meta&&!input.shift)return "help";
 if(platform!=='darwin'&&(input.key==='F12'||input.code==="F12")&&!input.control&&!input.meta&&!input.shift)return 'save-as';
 if(platform==='darwin'?(!input.meta||input.control):(!input.control||input.meta))return null;
 let key=String(input.key||'').toLowerCase();
 // Keep Latin layout labels (including AZERTY); use physical letters for non-Latin layouts.
 if(/^[^\x00-\x7f]+$/u.test(key)&&/^Key[A-Z]$/.test(input.code||''))key=input.code.slice(3).toLowerCase();
 if(platform!=='darwin'&&input.key==='F4'&&!input.shift)return 'close-tab';
 if(input.shift)return platform==='darwin'&&key==='s'?'save-as':null;
 const action=map(language,platform)[key];
 if(!action)return null;
 if(action==='new')return ['xlsx','ods','xls','csv'].includes(format)?'new-xlsx':['pptx','odp','ppt'].includes(format)?'new-pptx':'new-docx';
 return action;
}
function install(contents,platform,format,dispatch,enabled=()=>true,language) {
 contents.on('before-input-event',(event,input)=>{
  // main.cjs passes the interface language as a getter: it can change at run time.
  const action=command(input,platform,format(),typeof language==='function'?language():language);
  if(!action)return;
  // Prevent both the editor default and a second dispatch from the native menu.
  event.preventDefault();
  if(!input.isAutoRepeat&&enabled())dispatch(action);
 });
}
module.exports={map,command,install};
