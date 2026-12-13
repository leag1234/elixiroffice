// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('eoTabs',Object.freeze({
 quickAction:(id,name)=>ipcRenderer.invoke('eo:tabs-shell','quick-action',id,name),
 appearance:name=>ipcRenderer.invoke('eo:tabs-shell','appearance',name),
 home:()=>ipcRenderer.invoke('eo:tabs-shell','home'),
 initial:()=>ipcRenderer.invoke('eo:tabs-shell','initial'),
 activate:(id,focus=true)=>ipcRenderer.invoke('eo:tabs-shell','activate',id,focus),
 close:id=>ipcRenderer.invoke('eo:tabs-shell','close',id),
 beginDrag:(id,token)=>ipcRenderer.invoke('eo:tabs-shell','begin-drag',id,token),
 endDrag:token=>ipcRenderer.invoke('eo:tabs-shell','end-drag',token),
 dropDrag:token=>ipcRenderer.invoke('eo:tabs-shell','drop-drag',token),
 detach:id=>ipcRenderer.invoke('eo:tabs-shell','detach',id),
 moveMenu:id=>ipcRenderer.invoke('eo:tabs-shell','move-menu',id),
 create:()=>ipcRenderer.invoke('eo:tabs-shell','new'),
 onTitleBarFocus:callback=>{const listener=()=>callback();ipcRenderer.on('eo:focus-title-bar',listener);return ()=>ipcRenderer.removeListener('eo:focus-title-bar',listener);},
 onLimit:callback=>{const listener=()=>callback();ipcRenderer.on('eo:tabs-limit',listener);return ()=>ipcRenderer.removeListener('eo:tabs-limit',listener);},
 onState:callback=>{const listener=(_event,state)=>callback(state);ipcRenderer.on('eo:tabs-state',listener);return ()=>ipcRenderer.removeListener('eo:tabs-state',listener);}
}));
