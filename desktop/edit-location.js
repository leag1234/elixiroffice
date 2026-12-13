// SPDX-License-Identifier: AGPL-3.0-only
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.EOEditLocation=factory();
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const limit=0x7fffffff,maxRuns=2048;
 const natural=value=>Number.isSafeInteger(value)&&value>=0&&value<=limit;
 const normalize=value=>value&&natural(value.paragraph)&&natural(value.offset)?{paragraph:value.paragraph,offset:value.offset}:null;

 // The profile already tracks these local paths. Keep only a hash and two
 // bounded numbers in that same recent entry, never text or SDK object IDs.
 function eligible(current){
  return current&&typeof current.target==='string'&&['docx','odt'].includes(current.format)&&current.sourceFormat===current.format&&
    !current.readOnly&&!current.temporary&&!current.protected&&typeof current.hash==='string'&&/^[0-9a-f]{64}$/.test(current.hash);
 }
 function recalled(entry,current){
  if(!eligible(current)||entry?.target!==current.target||entry.editLocation?.hash!==current.hash)return null;
  return normalize(entry.editLocation.position);
 }
 function record(entries,current,snapshot){
  if(!eligible(current)||snapshot?.token!==current.token||typeof current.token!=='string')return false;
  const entry=entries.find(item=>item.target===current.target),position=normalize(snapshot.position);
  if(!entry||!position)return false; // clearing Recents also clears this history
  const old=recalled(entry,current);
  if(old?.paragraph===position.paragraph&&old?.offset===position.offset)return false;
  entry.editLocation={hash:current.hash,position};return true;
 }

 function body(win,api){
  const doc=api?.WordControl?.m_oLogicDocument,bodyType=win?.AscCommonWord?.docpostype_Content;
  if(!doc||typeof bodyType!=='number'||doc.GetDocPosType?.()!==bodyType||doc.IsFillingFormMode?.())return null;
  if(doc.IsSelectionUse?.()&&!doc.IsSelectionEmpty?.(true))return null;
  return doc;
 }
 function paragraphAt(doc,index){
  const para=doc.Content?.[index],runs=para?.Content;
  return para?.IsParagraph?.()&&Array.isArray(runs)&&runs.length<=maxRuns&&!para.IsInFixedForm?.()?para:null;
 }
 function runLength(win,run){
  const Run=win.AscWord?.ParaRun;
  if(typeof Run!=='function'||!(run instanceof Run)||run.IsMathRun?.()||run.IsParaEndRun?.())return null;
  const n=run.GetElementsCount?.();return natural(n)?n:null;
 }
 function capture(win,api){
  try{
   const doc=body(win,api),pos=doc?.GetContentPosition?.(false,false);
   if(!Array.isArray(pos)||pos.length!==3||pos[0]?.Class!==doc)return null;
   const paragraph=pos[0].Position,runIndex=pos[1]?.Position,inRun=pos[2]?.Position;
   if(!natural(paragraph)||!natural(runIndex)||!natural(inRun))return null;
   const para=paragraphAt(doc,paragraph),runs=para?.Content;
   if(!runs||pos[1].Class!==para||runs[runIndex]!==pos[2].Class)return null;
   let offset=0;
   for(let i=0;i<=runIndex;i++){
    const n=runLength(win,runs[i]);if(n===null)return null;
    if(i===runIndex){if(inRun>n)return null;offset+=inRun;}
    else offset+=n;
   }
   return normalize({paragraph,offset});
  }catch{return null}
 }
 function restore(win,api,value){
  try{
   const pos=normalize(value),doc=body(win,api);
   if(!pos||!doc||typeof doc.SetContentPosition!=='function'||typeof doc.ScrollToTarget!=='function')return false;
   const para=paragraphAt(doc,pos.paragraph);if(!para)return false;
   let offset=pos.offset;
   for(let i=0;i<para.Content.length;i++){
    const run=para.Content[i],n=runLength(win,run);if(n===null)return false;
    if(offset>n){offset-=n;continue;}
    doc.SetContentPosition([{Class:doc,Position:pos.paragraph},{Class:para,Position:i},{Class:run,Position:offset}],0,0);
    doc.RecalculateCurPos?.();doc.UpdateSelection?.();doc.UpdateInterface?.();doc.ScrollToTarget();
    return true;
   }
  }catch{}
  return false;
 }
 function watch(win,api,position){
  if(position)restore(win,api,position);
  let last=null;
  const mark=()=>{
   const h=win?.AscCommon?.History,p=h?.Points?.[h.Index];
   return h&&Array.isArray(h.Points)?[h.Index,p,p?.Items?.length]:null;
  };
  let previous=mark();
  api?.asc_registerCallback?.('asc_onUserActionEnd',()=>{
   const next=mark();
   if(!next||!previous||next.some((v,index)=>v!==previous[index]))last=capture(win,api);
   previous=next;
  });
  return ()=>last;
 }
 return {normalize,recalled,record,capture,restore,watch};
});
