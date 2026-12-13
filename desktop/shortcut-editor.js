// SPDX-License-Identifier: AGPL-3.0-only
(function (root) {
'use strict';

function combination(event,mac) {
 // Keep the native file accelerators, clipboard keys and OS combinations out
 // of the editor. Only an explicit Shift+primary+letter chord is assignable.
 if(event.isComposing||event.repeat||event.altKey||event.getModifierState?.('AltGraph')||
    !event.shiftKey||(mac?(!event.metaKey||event.ctrlKey):(!event.ctrlKey||event.metaKey)))return null;
 const key=String(event.key||'').toUpperCase();
 if(!/^[A-Z]$/.test(key)||key==='S'||key==='V'||key==='Z')return null;
 return {keyCode:key.charCodeAt(0),keys:[mac?'⌘':'Ctrl',mac?'⇧':'Shift',key],mac};
}
function adapter(win) {
 const app=win?.DE||win?.SSE||win?.PE;
 const ctrl=app?.getController?.('Common.Controllers.Shortcuts'),Shortcut=win?.Asc?.CAscShortcut;
 if(!Shortcut||!ctrl?.getActionsMap||!ctrl?.updateShortcutsForAction)return null;
 const mac=!!win.Common?.Utils?.isMac;
 const nativeActions=new Set(Object.entries(ctrl.getDefaultShortcutActions?.()||{}).filter(([name])=>/^(Save|Print|Close|New|Open)/.test(name)).map(([,type])=>type));
 const rows=()=>Object.values(ctrl.getActionsMap()).filter(row=>row?.action?.name&&Array.isArray(row.shortcuts));
 const visible=row=>row.shortcuts.filter(item=>!item.ascShortcut.asc_IsHidden());
 const sort=(a,b)=>a.action.name.localeCompare(b.action.name,win.document?.documentElement?.lang||undefined);
 // The Word SDK applies its locale profile to the running key map, not to
 // getActionsMap(). Editing one of those English defaults re-applies the whole
 // row, which can steal the real localized binding from another action.
 const locale=!mac&&win.DE&&ctrl.api?.asc_getLocale?.();
 const profile=locale?win.AscCommon?.getLocalizedShortcuts?.(locale):null;
 const fixedKeys=new Map(),fixedActions=new Set();
 for(const entry of profile||[]){
  const {action,key,ctrl:control,shift,alt}=entry;
  const shortcut=new Shortcut();
  shortcut.asc_SetKeyCode(key);shortcut.asc_SetIsCtrl(!!control);shortcut.asc_SetIsShift(!!shift);
  shortcut.asc_SetIsAlt(!!alt);shortcut.asc_SetIsCommand(false);
  fixedKeys.set(shortcut.asc_GetShortcutIndex(),entry);fixedActions.add(action);
 }
 if(locale)for(const action of win.AscCommon?.getLocalizedRemoveOnly?.(locale)||[])fixedActions.add(action);
 const editable=row=>row&&!row.action.isLocked&&typeof row.action.type==='number'&&
   !fixedActions.has(row.action.type)&&!row.shortcuts.some(item=>fixedKeys.has(item.ascShortcut.asc_GetShortcutIndex()))&&
   !nativeActions.has(row.action.type)&&!/^((Save|Print|Close|New|Open)($|[A-Z]))/.test(String(win.AscCommon?.getStringFromShortcutType?.(row.action.type)||row.action.name));
 const list=()=>rows().filter(editable).sort(sort);
 // Expose only shortcuts still active in the SDK; saved overrides from another
 // editor session must not be advertised as active localized defaults.
 const localized=()=>rows().sort(sort).flatMap(({action})=>Array.from(fixedKeys.values())
  .filter(entry=>entry.action===action.type&&ctrl.api?.asc_getShortcutAction?.(entry.key,!!entry.ctrl,!!entry.shift,!!entry.alt)===action.type)
  .map(entry=>({name:action.name,label:'shortcutBuiltin'+win.AscCommon?.getStringFromShortcutType?.(action.type),keys:[entry.ctrl&&'Ctrl',entry.alt&&'Alt',entry.shift&&'Shift',
   ctrl.keyCodeToKeyName?.(entry.key)||String.fromCharCode(entry.key)].filter(Boolean).join('+')})));
 function change(type,command,removed,restore=false) {
  const row=rows().find(item=>item.action.type===type);
  if(!editable(row))return 'shortcutUnavailable';
  const current=restore?row.shortcuts.filter(item=>!item.isCustom):visible(row);
  if(restore){
   // A saved shortcut on another command must not be silently reassigned.
   const other=rows().filter(item=>item!==row).flatMap(visible);
   if(current.some(item=>other.some(v=>v.ascShortcut.asc_GetShortcutIndex()===item.ascShortcut.asc_GetShortcutIndex())))return 'shortcutConflict';
  }else if(removed!==undefined){
   if(!current.some(item=>!item.ascShortcut.asc_IsLocked()&&item.ascShortcut.asc_GetShortcutIndex()===removed))return 'shortcutUnavailable';
  }else{
   if(!command)return 'shortcutInvalid';
   const shortcut=new Shortcut();
   shortcut.asc_SetType(type);shortcut.asc_SetKeyCode(command.keyCode);shortcut.asc_SetIsCtrl(!mac);shortcut.asc_SetIsCommand(mac);
   shortcut.asc_SetIsShift(true);shortcut.asc_SetIsAlt(false);shortcut.asc_SetIsLocked(false);shortcut.asc_SetIsHidden(false);
   const index=shortcut.asc_GetShortcutIndex();
   if(fixedKeys.has(index)||rows().some(item=>visible(item).some(other=>other.ascShortcut.asc_GetShortcutIndex()===index)))return 'shortcutConflict';
   current.push({ascShortcut:shortcut,keys:command.keys});
  }
  ctrl.updateShortcutsForAction(type,current.filter(item=>item.ascShortcut.asc_GetShortcutIndex()!==removed));
  return null;
 }
 return {mac,list,visible,localized,add:(type,value)=>change(type,value),remove:(type,index)=>change(type,null,index),restore:type=>change(type,null,undefined,true)};
}

function mount(group,win,t,isCurrent=()=>true){
 const document=group.ownerDocument;
 const e=(tag,text)=>{const node=document.createElement(tag);if(text)node.textContent=text;return node;};
 const a=adapter(win),commands=a?.list(),localized=a?.localized();
 if(localized?.length){
  const details=e('details'),summary=e('summary',t('shortcutLocalized')),items=e('ul');
  const label=binding=>{const text=t(binding.label);return text&&text!==binding.label?text:binding.name;};
  for(const binding of localized.sort((a,b)=>label(a).localeCompare(label(b),document.documentElement.lang||undefined)))
   items.append(e('li',label(binding)+' — '+binding.keys));
  details.append(summary,items);group.append(details);
 }
 if(!commands?.length){group.append(e('p',t('shortcutUnavailable')));return;}
 group.append(e('p',t('shortcutHelp')));
 const commandLabel=e('label',t('shortcutCommand')),select=e('select');
 const details=e('p');details.id=group.id+'-details';select.setAttribute('aria-describedby',details.id);
 for(const {action} of commands){const option=e('option',action.name);option.value=String(action.type);select.append(option);}
 commandLabel.append(select);
 const keys=e('ul'),captureLabel=e('label',t('shortcutCapture')),capture=e('input');
 capture.type='text';capture.readOnly=true;capture.autocomplete='off';captureLabel.append(capture);
 const add=e('button',t('shortcutAdd')),feedback=e('p');add.type='button';add.className='btn';add.disabled=true;
 const restore=e('button',t('shortcutRestore'));restore.type='button';restore.className='btn';
 feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
 group.append(commandLabel,details,keys,captureLabel,add,' ',restore,feedback);
 let pending;
 const type=()=>Number(select.value);
 function update(){
  const row=a.list().find(item=>item.action.type===type());
  keys.replaceChildren();details.textContent=row?.action.description||'';
  restore.disabled=!row?.shortcuts.some(item=>!!item.isCustom!==item.ascShortcut.asc_IsHidden());
  for(const item of row?a.visible(row):[]){
   const text=item.keys.join('+'),line=e('li',text);
   if(!item.ascShortcut.asc_IsLocked()){
    const drop=e('button',t('shortcutRemove'));drop.type='button';drop.className='btn';
    drop.setAttribute('aria-label',t('shortcutRemove')+': '+text);
    drop.addEventListener('click',()=>{run(()=>a.remove(type(),item.ascShortcut.asc_GetShortcutIndex()));capture.focus();});
    line.append(' ',drop);
   }
   keys.append(line);
  }
 }
 function run(change){
  try{
   const message=isCurrent()?change():'shortcutUnavailable';
   feedback.textContent=t(message||'shortcutSaved');update();return !message;
  }catch{feedback.textContent=t('shortcutFailed');return false;}
 }
 function clear(){pending=null;capture.value='';add.disabled=true;}
 select.addEventListener('change',()=>{clear();feedback.textContent='';update();});
 capture.addEventListener('keydown',event=>{
  if(['Tab','Escape','Control','Shift','Meta','Alt'].includes(event.key)||event.isComposing||event.repeat)return;
  event.preventDefault();event.stopPropagation();
  pending=combination(event,a.mac);capture.value=pending?.keys.join('+')||'';add.disabled=!pending;
  feedback.textContent=pending?'':t('shortcutInvalid');
 });
 restore.addEventListener('click',()=>{if(run(()=>a.restore(type())))capture.focus();});
 add.addEventListener('click',()=>{if(pending&&run(()=>a.add(type(),pending))){clear();capture.focus();}});
 update();
}
const api={combination,adapter,mount};
if(typeof module==='object')module.exports=api;
else root.EOShortcutEditor=api;
})(typeof window==='undefined'?globalThis:window);
