// SPDX-License-Identifier: AGPL-3.0-only
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.EOAppearance=factory();
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 // Share the SDK's profile preference. Do not create a second theme store or
 // change the separate document-page ("content-theme") choice.
 const key='ui-theme-id',modes=new Map([['system','theme-system'],['light','theme-light'],['dark','theme-dark']]);
 const choices=Object.freeze([...modes.keys()]);
 function read(win){
  try{
   const id=win.localStorage.getItem(key);
   const value=id?choices.find(mode=>modes.get(mode)===id)||'current':'system';
   return {available:true,value};
  }catch{return {available:false,value:'system'};}
 }
 function sync(win,frame){
  try{
   const id=win.localStorage.getItem(key),themes=frame?.Common?.UI?.Themes;
   if(id&&themes&&frame.uitheme?.id!==id&&(/^[a-zA-Z0-9-]{1,128}$/.test(id))&&
     ([...modes.values()].includes(id)||themes.get?.(id)))themes.setTheme(id,'desktop-appearance');
  }catch{/* A loading or disposed iframe will read the saved theme on its next open. */}
 }
 function set(win,value,frame){
  const id=modes.get(value);
  if(!id)throw new TypeError('Invalid appearance preference');
  const storage=win.localStorage,oldValue=storage.getItem(key);
  if(oldValue===id)return;
  storage.setItem(key,id);
  sync(win,frame);
  // A normal storage event updates the other views. Only the writer has to
  // notify its own Home resolver, which already listens to this same key.
  win.dispatchEvent(new win.StorageEvent('storage',{key,oldValue,newValue:id,storageArea:storage,url:win.location.href}));
 }
 function observe(win,frame){
  const changed=event=>{
   if(event.key!==key&&event.key!==null)return;
   try{if(event.storageArea!==win.localStorage)return;}catch{return;}
   // Read current storage, not the queued event, so a stale notification
   // cannot revert the newer theme selected by a different document.
   sync(win,frame());
  };
  win.addEventListener('storage',changed);
  return ()=>win.removeEventListener('storage',changed);
 }
 return Object.freeze({choices,read,set,observe});
});
