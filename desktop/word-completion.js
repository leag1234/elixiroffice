// SPDX-License-Identifier: AGPL-3.0-only
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.EOWordCompletion=factory();
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 // The path is selected from this allowlist, never assembled from document text.
 const locales=Object.freeze({en:'en_US',es:'es_ES',fr:'fr_FR',de:'de_DE',it:'it_IT',pt:'pt_BR','pt-pt':'pt_PT',
  nl:'nl_NL',pl:'pl_PL',sv:'sv_SE',cs:'cs_CZ',da:'da_DK',ro:'ro_RO',ru:'ru_RU','sr-cyrl':'sr_Cyrl_RS',sr:'sr_Latn_RS'});
 const labels=Object.freeze({
  en:['Complete word','Type at least four letters at the end of a word first.','Loading local dictionary…','No matching words.','The local dictionary is unavailable.','Close'],
  es:['Completar palabra','Escriba al menos cuatro letras al final de una palabra.','Cargando el diccionario local…','No hay palabras que coincidan.','El diccionario local no está disponible.','Cerrar'],
  pt:['Completar palavra','Digite pelo menos quatro letras no final de uma palavra.','Carregando o dicionário local…','Nenhuma palavra correspondente.','O dicionário local não está disponível.','Fechar'],
  'pt-pt':['Completar palavra','Escreva pelo menos quatro letras no fim de uma palavra.','A carregar o dicionário local…','Nenhuma palavra correspondente.','O dicionário local não está disponível.','Fechar'],
  fr:['Compléter un mot','Tapez au moins quatre lettres à la fin d’un mot.','Chargement du dictionnaire local…','Aucun mot correspondant.','Le dictionnaire local est indisponible.','Fermer'],
  de:['Wort vervollständigen','Geben Sie zuerst mindestens vier Buchstaben am Ende eines Wortes ein.','Lokales Wörterbuch wird geladen…','Keine passenden Wörter.','Das lokale Wörterbuch ist nicht verfügbar.','Schließen']
 });
 const maxBytes=8*1024*1024,maxWords=350000,validWord=/^\p{L}[\p{L}\p{M}]{3,63}$/u;
 function dictionaryPath(language){
  const file=Object.hasOwn(locales,language)?locales[language]:null;
  return file?'/example/local-assets/dictionaries/'+file+'/'+file+'.dic':null;
 }
 function dictionaryWords(text,language){
  if(!Object.hasOwn(locales,language))return [];
  const words=new Set();
  for(const line of text.split('\n')){
   if(words.size>=maxWords)break;
   const word=line.trim().split(/[\/\t ]/,1)[0].normalize('NFC');
   if(validWord.test(word))words.add(word.toLowerCase());
  }
  return [...words].sort();
 }
 function suggestions(words,prefix,language){
  if(!Object.hasOwn(locales,language)||!validWord.test(prefix)||prefix!==prefix.normalize('NFC'))return [];
  const lower=prefix.toLowerCase(),title=word=>word[0].toUpperCase()+word.slice(1);
  const transform=prefix===lower?word=>word:prefix===prefix.toUpperCase()?word=>word.toUpperCase():
   prefix===title(lower)?title:null;
  if(!transform)return [];
  let start=0,end=words.length;
  while(start<end){const mid=(start+end)>>1;if(words[mid]<lower)start=mid+1;else end=mid;}
  const result=[];
  for(let i=start;i<words.length&&result.length<6&&words[i].startsWith(lower);i++){
   const candidate=transform(words[i]);
   if(candidate.length>prefix.length&&candidate.startsWith(prefix))result.push(candidate);
  }
  return result;
 }
 function caret(win,api){
  try{
   const doc=api.WordControl?.m_oLogicDocument;
   if(!doc||win.AscCommon?.g_inputContext?.isCompositionProcess?.()||doc.GetDocPosType?.()!==win.AscCommonWord?.docpostype_Content||doc.IsFillingFormMode?.()||doc.IsSelectionUse?.())return null;
   const parts=doc.GetContentPosition?.(false,false),prefix=api.asc_GetCurrentWord(-1);
   if(!Array.isArray(parts)||parts.length!==3||parts[0].Class!==doc||!parts[1].Class?.IsParagraph?.()||api.asc_GetCurrentWord(1)||!validWord.test(prefix))return null;
   return {doc,prefix,parts:parts.map(part=>[part.Class,part.Position])};
  }catch{return null}
 }
 function same(a,b){
  return !!(a&&b&&a.doc===b.doc&&a.prefix===b.prefix&&a.parts.every(([object,position],i)=>object===b.parts[i][0]&&position===b.parts[i][1]));
 }
 function anchor(api,doc){
  try{
   const point=doc.GetCursorPosXY();
   const pixel=api.WordControl.m_oDrawingDocument.ConvertCoordsToCursorWR(point.X,point.Y,doc.CurPage);
   return pixel.Error||!Number.isFinite(pixel.X)||!Number.isFinite(pixel.Y)?null:pixel;
  }catch{return null}
 }
 const mounted=new WeakMap();
 function mount(win,api,{language,allowed=()=>true}={}){
  const path=dictionaryPath(language),doc=win.document,bar=doc.querySelector('#statusbar .statusbar');
  if(!path||!bar||typeof api.asc_GetCurrentWord!=='function'||typeof api.asc_ReplaceCurrentWord!=='function')return;
  mounted.get(win)?.();
  const [title,emptyPrefix,loading,empty,unavailable,closeText]=labels[language]||labels.en;
  const button=doc.createElement('button'),dialog=doc.createElement('dialog'),heading=doc.createElement('h2'),
   status=doc.createElement('p'),list=doc.createElement('div'),close=doc.createElement('button');
  const style=doc.createElement('style');
  style.textContent='.eo-word-completion{position:fixed;margin:0;inset:auto;max-width:min(21rem,calc(100vw - 16px));padding:12px;border:1px solid var(--border-regular-control,GrayText);border-radius:6px;background:var(--background-normal,Canvas);color:var(--text-normal,CanvasText)}.eo-word-completion::backdrop{background:transparent}.eo-word-completion h2{font-size:14px;margin:0 0 6px}.eo-word-completion p{margin:6px 0}.eo-word-completion button{margin:2px;max-width:100%;overflow-wrap:anywhere;white-space:normal}.eo-word-completion-list{display:flex;flex-wrap:wrap;max-height:30vh;overflow:auto}.eo-word-completion-trigger{flex-shrink:0;min-width:30px}';
  doc.head.append(style);
  dialog.className='eo-word-completion';heading.id='eo-word-completion-title';heading.textContent=title;
  dialog.setAttribute('aria-labelledby',heading.id);list.className='eo-word-completion-list';status.setAttribute('role','status');
  close.type='button';close.className='btn';close.textContent=closeText;close.onclick=()=>dialog.close();
  dialog.append(heading,status,list,close);doc.body.append(dialog);
  button.type='button';button.className='btn btn-toolbar eo-word-completion-trigger';button.textContent='Aa+';button.title=title;
  button.setAttribute('aria-label',title);button.setAttribute('aria-haspopup','dialog');
  bar.insertBefore(button,bar.querySelector('.status-group[style*="width:100%"]')||null);
  let words,request,serial=0;
  const focusEditor=()=>{try{if(allowed())win.AscCommon?.g_inputContext?.HtmlArea?.focus({preventScroll:true});}catch{}};
  const dispose=()=>{serial++;request?.abort();dialog.remove();button.remove();style.remove();mounted.delete(win)};
  const place=point=>{
   const width=dialog.offsetWidth,height=dialog.offsetHeight,offset=8;
   const x=point?.X??button.getBoundingClientRect().left;
   const y=point?point.Y+16:button.getBoundingClientRect().top-height-offset;
   dialog.style.left=Math.max(offset,Math.min(x,win.innerWidth-width-offset))+'px';
   dialog.style.top=Math.max(offset,Math.min(y,win.innerHeight-height-offset))+'px';
  };
  dialog.addEventListener('close',()=>{if(dialog.open)return;serial++;request?.abort();request=null;list.replaceChildren();focusEditor()});
  button.addEventListener('mousedown',event=>{if(event.button===0)event.preventDefault()});
  button.addEventListener('click',async()=>{
   if(!allowed()||dialog.open)return;
   const current=++serial,selection=caret(win,api),point=selection?anchor(api,selection.doc):null;
   list.replaceChildren();status.textContent=selection?loading:emptyPrefix;dialog.showModal();place(point);
   if(!selection)return;
   try{
    if(!words){
     request=new win.AbortController();
     const response=await win.fetch(path,{signal:request.signal});
     if(!response.ok||Number(response.headers.get('content-length'))>maxBytes)throw Error('Dictionary unavailable');
     const data=await response.arrayBuffer();
     if(data.byteLength>maxBytes)throw Error('Dictionary too large');
     if(serial!==current||!dialog.open)return;
     words=dictionaryWords(new win.TextDecoder('utf-8',{fatal:true}).decode(data),language);
    }
    if(serial!==current||!dialog.open||!allowed())return;
    const matches=suggestions(words,selection.prefix,language);
    status.textContent=matches.length?'':empty;
    for(const word of matches){
     const choice=doc.createElement('button');choice.type='button';choice.className='btn';choice.textContent=word;
     choice.onclick=()=>{
      try{if(allowed()&&same(selection,caret(win,api)))api.asc_ReplaceCurrentWord(-1,word)}
      finally{dialog.close()}
     };
     list.append(choice);
    }
    place(point);
    if(doc.activeElement===close)list.firstElementChild?.focus();
   }catch{if(serial===current&&dialog.open){status.textContent=unavailable;place(point);}}
   finally{if(serial===current)request=null;}
  });
  dialog.addEventListener('keydown',event=>{
   if(event.isComposing||!['ArrowDown','ArrowUp'].includes(event.key)||!list.contains(doc.activeElement))return;
   const choices=[...list.children],at=choices.indexOf(doc.activeElement),next=(at+(event.key==='ArrowDown'?1:choices.length-1))%choices.length;
   event.preventDefault();event.stopPropagation();choices[next]?.focus();
  });
  mounted.set(win,dispose);
  return dispose;
 }
 return Object.freeze({dictionaryPath,dictionaryWords,suggestions,caret,same,mount});
});
