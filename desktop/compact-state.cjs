// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
function normalize(value){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid compact state');
 const result={};
 for(const name of ['save','undo','redo','search']){
  const item=value[name];
  if(!item||typeof item!=='object'||typeof item.visible!=='boolean'||typeof item.enabled!=='boolean'||typeof item.label!=='string'||item.label.length>200||/[\u0000-\u001f\u007f]/.test(item.label))throw Error('Invalid compact state');
  result[name]={visible:item.visible,enabled:item.enabled,label:item.label};
 }
 // The document AutoSave switch is mirrored here because the compact frame hides the editor title row.
 const auto=value.autosave;
 if(auto!==undefined){
  if(!auto||typeof auto!=='object'||typeof auto.visible!=='boolean'||typeof auto.enabled!=='boolean'||typeof auto.checked!=='boolean'||typeof auto.label!=='string'||auto.label.length>200||/[\u0000-\u001f\u007f]/.test(auto.label))throw Error('Invalid compact state');
  result.autosave={visible:auto.visible,enabled:auto.enabled,checked:auto.checked,label:auto.label};
 }
 return result;
}
module.exports={normalize};
