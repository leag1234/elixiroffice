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
 // Affect only ribbon command artwork, not semantic swatches, gallery images,
 // document content or the operating system's forced-colors mode.
 const iconKey='eo-ribbon-icon-style',styleId='eo-ribbon-icons-monochrome';
 const iconCss=`@media (forced-colors: none) {
  #toolbar :is(button.btn-toolbar svg.icon,button.btn-toolbar i.icon,button.btn-toolbar span.icon,svg.menu-item-icon,i.menu-item-icon),
  .ribbon-menu :is(svg.menu-item-icon,i.menu-item-icon) {filter:grayscale(1)}
 }`;
 const iconLabels={en:['Ribbon icon style','Standard','Monochrome'],es:['Estilo de iconos de la cinta','Estándar','Monocromático'],
  fr:['Style des icônes du ruban','Standard','Monochrome'],pt:['Estilo dos ícones da faixa de opções','Padrão','Monocromático']};
 function readIcons(win){
  try{return {available:true,value:win.localStorage.getItem(iconKey)==='mono'?'mono':'standard'};}
  catch{return {available:false,value:'standard'};}
 }
 function applyIcons(win,frame){
  try{
   const doc=frame?.document;
   if(!doc?.head||frame.PDFE)return;
   const old=doc.getElementById(styleId);
   if(readIcons(win).value==='standard'){old?.remove();return;}
   if(old)return;
   const style=doc.createElement('style');style.id=styleId;style.textContent=iconCss;
   doc.head.append(style);
  }catch{/* An iframe may be changing document; the new editor reapplies on ready. */}
 }
 function setIcons(win,value,frame){
  if(!['standard','mono'].includes(value))throw new TypeError('Invalid ribbon icon style');
  win.localStorage.setItem(iconKey,value);
  applyIcons(win,frame);
 }
 function iconControl(win,language){
  const [title,standard,mono]=iconLabels[String(language||'').toLowerCase().split(/[-_]/)[0]]||iconLabels.en;
  const preference=readIcons(win),label=win.document.createElement('label'),select=win.document.createElement('select');
  label.textContent=title;select.id='ribbon-icon-style';select.disabled=!preference.available;
  for(const [value,text] of [['standard',standard],['mono',mono]]){
   const option=win.document.createElement('option');option.value=value;option.textContent=text;select.append(option);
  }
  select.value=preference.value;label.append(select);
  return {label,save:frame=>{if(preference.available&&select.value!==preference.value)setIcons(win,select.value,frame);}};
 }
 function observe(win,frame){
  const changed=event=>{
   if(event.key!==key&&event.key!==iconKey&&event.key!==null)return;
   try{if(event.storageArea!==win.localStorage)return;}catch{return;}
   // Read current storage, not the queued event, so a stale notification
   // cannot revert the newer theme selected by a different document.
   const active=frame();
   if(event.key!==iconKey)sync(win,active);
   if(event.key!==key)applyIcons(win,active);
  };
  win.addEventListener('storage',changed);
  return ()=>win.removeEventListener('storage',changed);
 }
 return Object.freeze({choices,read,set,observe,applyIcons,iconControl,readIcons,setIcons});
});
