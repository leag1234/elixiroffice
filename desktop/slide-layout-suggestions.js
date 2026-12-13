// SPDX-License-Identifier: AGPL-3.0-only
// Rank the current theme's built-in layouts. Applying uses the same checked and
// undoable SDK command as the normal Layout ribbon, never a slide rewrite.
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.EOSlideLayoutSuggestions=factory();
})(globalThis,()=>{
 'use strict';
 const supported={en:['Design suggestions','Choose a layout from the current theme for this slide. Existing content is kept.','Select one editable slide in Normal view to see suggestions.','No alternative layouts are available for this theme.','The slide changed. Reopen Design suggestions to try again.'],fr:['Suggestions de conception','Choisissez une disposition du thème actuel pour cette diapositive. Le contenu existant est conservé.','Sélectionnez une seule diapositive modifiable en mode Normal pour voir les suggestions.','Ce thème ne propose aucune autre disposition.','La diapositive a changé. Rouvrez les suggestions de conception pour réessayer.'],es:['Sugerencias de diseño','Elija un diseño del tema actual para esta diapositiva. Se conserva el contenido existente.','Seleccione una sola diapositiva editable en la vista Normal para ver las sugerencias.','No hay diseños alternativos para este tema.','La diapositiva ha cambiado. Vuelva a abrir las sugerencias de diseño para intentarlo de nuevo.']};
 function labels(lang){return supported[String(lang||'').toLowerCase().split(/[-_]/)[0]]||supported.en;}
 function summarize(shapes,format){
  const result={title:0,text:0,visual:0,flexible:0};
  for(const shape of (shapes||[]).slice(0,128)){
   if(!shape?.isPlaceholder?.())continue;
   const type=shape.getPlaceholderType?.();
   if(type===format.phType_title||type===format.phType_ctrTitle)result.title++;
   else if(type===format.phType_body||type===format.phType_subTitle)result.text++;
   else if(type===format.phType_obj)result.flexible++;
   else if([format.phType_pic,format.phType_chart,format.phType_clipArt,format.phType_dgm,format.phType_media,format.phType_tbl].includes(type))result.visual++;
  }
  return result;
 }
 function recommend(slide,layouts,format,imageType){
  const existing=(slide.cSld?.spTree||[]).slice(0,128);
  const used=summarize(existing.filter(s=>!s.isEmptyPlaceholder?.()),format);
  if(Number.isInteger(imageType))used.visual+=existing.filter(s=>!s.isPlaceholder?.()&&s.getObjectType?.()===imageType).length;
  used.text+=used.flexible;
  if(used.title+used.text+used.visual===0)used.title=used.text=1;
  return layouts.map((layout,idx)=>{
   if(!layout||layout===slide.Layout)return null;
   const slots=summarize(layout.cSld?.spTree,format);
   const spareText=Math.max(0,slots.text-used.text),spareVisual=Math.max(0,slots.visual-used.visual);
   let flexible=slots.flexible,missingText=Math.max(0,used.text-slots.text),missingVisual=Math.max(0,used.visual-slots.visual);
   const fillVisual=Math.min(flexible,missingVisual);flexible-=fillVisual;missingVisual-=fillVisual;
   const fillText=Math.min(flexible,missingText);flexible-=fillText;missingText-=fillText;
   const score=(used.title>slots.title?12:0)+missingVisual*9+missingText*7+spareText+spareVisual+flexible+
     (used.title===0&&slots.title?1:0)-(used.visual>0&&slots.visual>0?2:0);
   return {layout,idx,score};
  }).filter(Boolean).sort((a,b)=>a.score-b.score||a.idx-b.idx);
 }
 function eligible(win,api){
  const book=api?.WordControl?.m_oLogicDocument,slide=book?.GetCurrentSlide?.(),selected=api?.WordControl?.Thumbnails?.GetSelectedArray?.();
  if(typeof api?.ChangeLayout!=='function'||!slide?.Layout||!book.CanEdit?.()||!api.isNormalMode?.()||
    selected?.length!==1||selected[0]!==api.getCurrentPage?.()||!win.AscFormat)return null;
  return slide;
 }
 function open(win,api,{document,language,close='Close',allowed=()=>true}={}){
  if(!document||document.querySelector('.eo-slide-suggestions[open]'))return false;
  const [title,description,selectOne,empty,stale]=labels(language),create=(name,text)=>{
   const element=document.createElement(name);if(text)element.textContent=text;return element;
  };
  const slide=allowed()?eligible(win,api):null,current=slide?.Layout,layouts=current?.Master?.sldLayoutLst||[];
  const collection=win.PE?.getController?.('Toolbar')?.getCollection?.('SlideLayouts');
  const previews=new Map((collection?.toJSON?.()||[]).map(item=>[item.data?.idx,item]));
  const choices=slide?recommend(slide,layouts,win.AscFormat,win.AscDFH?.historyitem_type_ImageShape)
   .filter(item=>previews.get(item.idx)?.title).slice(0,3):[];
  const dialog=create('dialog'),heading=create('h2',title),tip=create('p',slide?(choices.length?description:empty):selectOne);
  heading.id='eo-slide-suggestions-heading';
  dialog.className='eo-slide-suggestions';
  dialog.setAttribute('aria-labelledby',heading.id);
  dialog.append(heading,tip);
  const grid=create('div');grid.className='eo-slide-layout-grid';
  for(const {idx,layout} of choices){
   const preview=previews.get(idx),button=create('button');
   button.type='button';
   if(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(preview.imageUrl||'')&&preview.imageUrl.length<1024*1024){
    const image=create('img');image.src=preview.imageUrl;image.alt='';button.append(image);
   }
   button.append(create('span',String(preview.title).slice(0,160)));
   button.addEventListener('click',()=>{
    if(!allowed()||eligible(win,api)!==slide||slide.Layout!==current||current.Master?.sldLayoutLst[idx]!==layout){
     tip.textContent=stale;tip.setAttribute('role','status');for(const card of grid.children)card.disabled=true;return;
    }
    api.ChangeLayout(idx);dialog.close();
   });
   grid.append(button);
  }
  const cancel=create('button',close);cancel.className='btn';cancel.type='button';cancel.addEventListener('click',()=>dialog.close());
  dialog.append(grid,cancel);dialog.addEventListener('close',()=>{dialog.remove();if(allowed())win.focus();},{once:true});
  document.body.append(dialog);dialog.showModal();(grid.firstElementChild||cancel).focus();return true;
 }
 return {labels,recommend,eligible,open};
});
