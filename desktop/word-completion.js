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
  en:['Complete word','Type at least {n} letters at the end of a word first.','Loading local dictionary…','No matching words.','The local dictionary is unavailable.','Close'],
  es:['Completar palabra','Escriba al menos {n} letras al final de una palabra.','Cargando el diccionario local…','No hay palabras que coincidan.','El diccionario local no está disponible.','Cerrar'],
  pt:['Completar palavra','Digite pelo menos {n} letras no final de uma palavra.','Carregando o dicionário local…','Nenhuma palavra correspondente.','O dicionário local não está disponível.','Fechar'],
  'pt-pt':['Completar palavra','Escreva pelo menos {n} letras no fim de uma palavra.','A carregar o dicionário local…','Nenhuma palavra correspondente.','O dicionário local não está disponível.','Fechar'],
  fr:['Compléter un mot','Tapez au moins {n} lettres à la fin d’un mot.','Chargement du dictionnaire local…','Aucun mot correspondant.','Le dictionnaire local est indisponible.','Fermer'],
  de:['Wort vervollständigen','Geben Sie zuerst mindestens {n} Buchstaben am Ende eines Wortes ein.','Lokales Wörterbuch wird geladen…','Keine passenden Wörter.','Das lokale Wörterbuch ist nicht verfügbar.','Schließen']
 });
 const automaticLabels=Object.freeze({
  en:['Suggest words as I type','↑/↓ to choose · Enter to accept · Esc to dismiss','Writer word completion','Minimum letters before suggesting'],
  es:['Sugerir palabras mientras escribo','↑/↓ para elegir · Intro para aceptar · Esc para descartar','Completar palabras en Writer','Mínimo de letras para sugerir'],
  pt:['Sugerir palavras enquanto digito','↑/↓ para escolher · Enter para aceitar · Esc para dispensar','Completar palavras no Writer','Mínimo de letras para sugerir'],
  'pt-pt':['Sugerir palavras enquanto escrevo','↑/↓ para escolher · Enter para aceitar · Esc para rejeitar','Completar palavras no Writer','Mínimo de letras para sugerir'],
  fr:['Suggérer des mots pendant la saisie','↑/↓ pour choisir · Entrée pour accepter · Échap pour ignorer','Complétion des mots dans Writer','Nombre minimal de lettres avant une suggestion'],
  de:['Beim Tippen Wörter vorschlagen','↑/↓ zum Auswählen · Eingabe zum Übernehmen · Esc zum Verwerfen','Wortvervollständigung in Writer','Mindestanzahl an Buchstaben für Vorschläge']
 });
 const typedLetter=/^\p{L}\p{M}*$/u,validWord=/^\p{L}[\p{L}\p{M}]{2,63}$/u;
 const maxBytes=8*1024*1024,maxWords=350000,removedReviewType=1,settingsKey='elixir-writer-word-completion';
 function settings(value){
  return {enabled:value?.enabled===true,minimum:Number.isInteger(value?.minimum)&&value.minimum>=3&&value.minimum<=12?value.minimum:4};
 }
 function readSettings(win){
  try{return settings(JSON.parse(win.localStorage.getItem(settingsKey)))}
  catch{return settings()}
 }
 function writeSettings(win,value){
  try{win.localStorage.setItem(settingsKey,JSON.stringify(settings(value)));return true}
  catch{return false}
 }
 function settingsControls(win,language){
  if(!dictionaryPath(language))return null;
  const doc=win.document,current=readSettings(win),[name,,heading,minimum]=automaticLabels[language]||automaticLabels.en;
  const group=doc.createElement('fieldset'),legend=doc.createElement('legend'),toggleLabel=doc.createElement('label'),
   toggle=doc.createElement('input'),minLabel=doc.createElement('label'),min=doc.createElement('select');
  group.className='desktop-word-completion-settings';legend.textContent=heading;
  toggle.type='checkbox';toggle.id='writer-completion-enabled';toggle.checked=current.enabled;
  toggleLabel.append(toggle,doc.createTextNode(name));
  min.id='writer-completion-minimum';
  for(let n=3;n<=12;n++){const option=doc.createElement('option');option.value=String(n);option.textContent=String(n);min.append(option);}
  min.value=String(current.minimum);minLabel.append(doc.createTextNode(minimum+' '),min);
  group.append(legend,toggleLabel,minLabel);
  return {group,save:()=>{
   const next={enabled:toggle.checked,minimum:Number(min.value)};
   return next.enabled===current.enabled&&next.minimum===current.minimum||writeSettings(win,next);
  }};
 }
 function eligible(prefix,minimum){
  return typeof prefix==='string'&&validWord.test(prefix)&&prefix===prefix.normalize('NFC')&&
   (prefix.match(/\p{L}/gu)?.length||0)>=minimum;
 }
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
 function lowerBound(words,key){
  let start=0,end=words.length;
  while(start<end){const mid=(start+end)>>1;if(words[mid]<key)start=mid+1;else end=mid;}
  return start;
 }
 function casing(prefix){
  const lower=prefix.toLowerCase(),title=word=>word[0].toUpperCase()+word.slice(1);
  return prefix===lower?word=>word:prefix===prefix.toUpperCase()?word=>word.toUpperCase():
   prefix===title(lower)?title:null;
 }
 function suggestions(words,prefix,language,minimum=4){
  if(!Object.hasOwn(locales,language)||!eligible(prefix,minimum))return [];
  const lower=prefix.toLowerCase(),transform=casing(prefix);
  if(!transform)return [];
  const result=[];
  for(let i=lowerBound(words,lower);i<words.length&&result.length<6&&words[i].startsWith(lower);i++){
   const candidate=transform(words[i]);
   if(candidate.length>prefix.length&&candidate.startsWith(prefix))result.push(candidate);
  }
  return result;
 }
 // Read only the spellchecker's existing personal dictionary. Never save words from a document.
 function personalVocabulary(win){
  try{
   const words=win.AscWord?.CDocumentSpellChecker?.GetUserDictionary?.();
   return Array.isArray(words)?words.slice(0,2000).filter(word=>typeof word==='string'&&validWord.test(word)):[];
  }catch{return []}
 }
 function documentVocabulary(selection){
  const {doc,parts}=selection,center=parts[0][1],words=new Set();
  // Read at most 49 ordinary surrounding paragraphs, 8192 characters, 48 runs per paragraph.
  // Do not select document text or descend into fields, embedded objects or annotated deletions.
  let budget=8192;
  for(let step=0;step<49&&budget>0;step++){
   const n=center+(step%2?-1:1)*Math.ceil(step/2);
   if(n<0)continue;
   const paragraph=doc.GetElement?.(n);
   if(!paragraph?.IsParagraph?.())continue;
   let string='';
   const runCount=paragraph.GetElementsCount?.()||0;
   for(let r=0;r<Math.min(runCount,48)&&budget>0;r++){
    const run=paragraph.GetElement?.(r);
    if(!run?.IsRun?.()||run.GetReviewType?.()===removedReviewType){string+=' ';continue;}
    const available=run.GetElementsCount?.()||0,limit=Math.min(available,budget,512);
    for(let i=0;i<limit;i++){
     const element=run.GetElement?.(i),code=element?.IsText?.()?element.GetCodePoint?.():null;
     string+=Number.isInteger(code)&&code>=0&&code<=0x10ffff?String.fromCodePoint(code):' ';
    }
    budget-=limit;
    if(limit<available)string=string.replace(/[\p{L}\p{M}]+$/u,'')+' ';
   }
   if(runCount>48)string=string.replace(/[\p{L}\p{M}]+$/u,'');
   for(const word of string.normalize('NFC').match(/\p{L}[\p{L}\p{M}]*/gu)||[]){
    if(validWord.test(word))words.add(word);
   }
  }
  return [...words];
 }
 const latin='abcdefghijklmnopqrstuvwxyzáàâãäåæçčďéèêëěíìîïłñńóòôõöøœřśšúùûüůýźżž';
 const cyrillic='абвгдеёжзийклмнопрстуфхцчшщъыьэюяђјљњћџ';
 function fuzzyPrefixes(prefix){
  const chars=Array.from(prefix),out=new Set();
  if(chars.length>16)return out;
  const alphabet=/\p{Script=Cyrillic}/u.test(prefix)?cyrillic:latin;
  for(let i=0;i<chars.length;i++){
   const left=chars.slice(0,i).join(''),right=chars.slice(i+1).join('');
   if(chars.length>3)out.add(left+right);
   if(i+1<chars.length&&chars[i]!==chars[i+1])out.add(left+chars[i+1]+chars[i]+chars.slice(i+2).join(''));
   for(const letter of alphabet)if(letter!==chars[i])out.add(left+letter+right);
   for(const letter of alphabet)out.add(left+letter+chars[i]+right);
  }
  for(const letter of alphabet)out.add(prefix+letter);
  out.delete(prefix);return out;
 }
 function completionChoices(dictionary,personal,document,prefix,language,minimum){
  if(!eligible(prefix,minimum))return [];
  const lower=prefix.toLowerCase(),applyCase=casing(prefix),ordered=(a,b)=>a.length-b.length||(a<b?-1:a>b?1:0);
  const local=[...new Set([...personal,...document])];
  const localWord=word=>word.startsWith(prefix)?word:applyCase?.(word.toLowerCase());
  const localMatches=[...new Set(local.map(localWord))].filter(word=>word?.length>prefix.length&&word.startsWith(prefix)).sort(ordered);
  const exact=[...new Set([...localMatches,...suggestions(dictionary,prefix,language,minimum).sort(ordered)])].slice(0,6);
  if(exact.length||!applyCase||dictionary[lowerBound(dictionary,lower)]===lower||personal.some(word=>word.toLowerCase()===lower))return exact;
  const localSorted=[...new Set(local.map(word=>word.toLowerCase()))].sort(),alternatives=new Set();
  for(const variant of fuzzyPrefixes(lower)){
   for(const words of [localSorted,dictionary]){
    const start=lowerBound(words,variant);
    // Bound lookups even for a common short corrected prefix and favor close-length matches.
    for(let i=start;i<Math.min(words.length,start+4)&&words[i].startsWith(variant);i++){
     if(words[i]!==lower&&words[i].length<=lower.length+5)alternatives.add(words[i]);
    }
   }
  }
  return [...alternatives].sort((a,b)=>Math.abs(a.length-lower.length)-Math.abs(b.length-lower.length)||ordered(a,b)).slice(0,6).map(applyCase);
 }
 function automaticAction(event){
  if(event.isComposing||event.keyCode===229||event.ctrlKey||event.shiftKey||event.metaKey||event.getModifierState?.('AltGraph'))return null;
  if(event.key==='Enter'&&!event.repeat)return 'accept';
  if(event.altKey)return null;
  if(event.key==='Escape'&&!event.repeat)return 'dismiss';
  if(event.key==='ArrowDown')return 'next';
  if(event.key==='ArrowUp')return 'previous';
  return null;
 }
 function caret(win,api,minimum=4){
  try{
   const doc=api.WordControl?.m_oLogicDocument;
   if(!doc||win.AscCommon?.g_inputContext?.isCompositionProcess?.()||doc.GetDocPosType?.()!==win.AscCommonWord?.docpostype_Content||doc.IsFillingFormMode?.()||doc.IsSelectionUse?.())return null;
   const parts=doc.GetContentPosition?.(false,false),prefix=api.asc_GetCurrentWord(-1);
   if(!Array.isArray(parts)||parts.length!==3||parts[0].Class!==doc||!parts[1].Class?.IsParagraph?.()||api.asc_GetCurrentWord(1)||!eligible(prefix,minimum))return null;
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
  const [autoLabel,autoKeys]=automaticLabels[language]||automaticLabels.en;
  const button=doc.createElement('button'),dialog=doc.createElement('dialog'),heading=doc.createElement('h2'),
   status=doc.createElement('p'),list=doc.createElement('div'),close=doc.createElement('button');
  const autoOption=doc.createElement('label'),autoToggle=doc.createElement('input'),hint=doc.createElement('div'),
   hintWords=doc.createElement('ul'),hintKeys=doc.createElement('span'),live=doc.createElement('span');
  const style=doc.createElement('style');
  style.textContent='.eo-word-completion{position:fixed;margin:0;inset:auto;max-width:min(21rem,calc(100vw - 16px));padding:12px;border:1px solid var(--border-regular-control,GrayText);border-radius:6px;background:var(--background-normal,Canvas);color:var(--text-normal,CanvasText)}.eo-word-completion::backdrop{background:transparent}.eo-word-completion h2{font-size:14px;margin:0 0 6px}.eo-word-completion p{margin:6px 0}.eo-word-completion button{margin:2px;max-width:100%;overflow-wrap:anywhere;white-space:normal}.eo-word-completion-list{display:flex;flex-wrap:wrap;max-height:30vh;overflow:auto}.eo-word-completion-trigger{flex-shrink:0;min-width:30px}';
  style.textContent+='.eo-word-completion-option{display:flex;align-items:center;gap:6px;margin:6px 0}.eo-word-completion-hint{position:fixed;z-index:20;pointer-events:none;box-sizing:border-box;max-width:calc(100vw - 16px);overflow-wrap:anywhere;padding:4px 8px;border:1px solid var(--border-regular-control,GrayText);border-radius:4px;background:var(--background-normal,Canvas);color:var(--text-normal,CanvasText);font-size:12px}.eo-word-completion-live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}';
  style.textContent+='.eo-word-completion-hint ul{list-style:none;padding:0;margin:0 0 3px;display:flex;flex-wrap:wrap;gap:2px}.eo-word-completion-hint li{padding:2px 4px}.eo-word-completion-hint li.active{font-weight:bold;text-decoration:underline;outline:1px solid currentColor;border-radius:2px}';
  doc.head.append(style);
  dialog.className='eo-word-completion';heading.id='eo-word-completion-title';heading.textContent=title;
  dialog.setAttribute('aria-labelledby',heading.id);list.className='eo-word-completion-list';status.setAttribute('role','status');
  close.type='button';close.className='btn';close.textContent=closeText;close.onclick=()=>dialog.close();
  autoToggle.type='checkbox';autoOption.className='eo-word-completion-option';autoOption.append(autoToggle,autoLabel);
  hint.className='eo-word-completion-hint';hint.hidden=true;hint.setAttribute('aria-hidden','true');
  hintKeys.textContent=autoKeys;hint.append(hintWords,hintKeys);
  live.className='eo-word-completion-live';live.setAttribute('role','status');live.setAttribute('aria-atomic','true');
  dialog.append(heading,autoOption,status,list,close);doc.body.append(dialog,hint,live);
  button.type='button';button.className='btn btn-toolbar eo-word-completion-trigger';button.textContent='Aa+';button.title=title;
  button.setAttribute('aria-label',title);button.setAttribute('aria-haspopup','dialog');
  bar.insertBefore(button,bar.querySelector('.status-group[style*="width:100%"]')||null);
  let words,request,pending,serial=0,currentSettings=readSettings(win);
  let composing=false,timer,shown,automaticListening,autoGeneration=0,dictionaryFailed=false;
  const lifecycle=new win.AbortController();
  const editorInput=()=>win.AscCommon?.g_inputContext?.HtmlArea;
  const hideHint=()=>{
   autoGeneration++;win.clearTimeout(timer);shown=null;hint.hidden=true;hintWords.replaceChildren();live.textContent='';
  };
  async function loadWords(){
   if(words)return words;
   if(!pending){
    request=new win.AbortController();
    pending=(async()=>{
     const response=await win.fetch(path,{signal:request.signal});
     if(!response.ok||Number(response.headers.get('content-length'))>maxBytes)throw Error('Dictionary unavailable');
     const data=await response.arrayBuffer();
     if(data.byteLength>maxBytes)throw Error('Dictionary too large');
     return words=dictionaryWords(new win.TextDecoder('utf-8',{fatal:true}).decode(data),language);
    })().finally(()=>{pending=null;request=null;});
   }
   return pending;
  }
  const composingInWriter=()=>win.AscCommon?.g_inputContext?.isCompositionProcess?.();
  const canSuggest=()=>autoToggle.checked&&!dialog.open&&!composing&&allowed()&&!composingInWriter()&&doc.hasFocus()&&doc.activeElement===editorInput();
  const showHint=(point,choices,index)=>{
   hintWords.replaceChildren(...choices.map((word,i)=>{
    const row=doc.createElement('li');row.textContent=word;if(index===i)row.className='active';return row;
   }));
   hint.hidden=false;
   const width=hint.offsetWidth,height=hint.offsetHeight,below=point.Y+point.Height+4;
   hint.style.left=Math.max(8,Math.min(point.X,win.innerWidth-width-8))+'px';
   hint.style.top=Math.max(8,below+height+8>win.innerHeight?point.Y-height-4:below)+'px';
   live.textContent=choices[index]+' ('+(index+1)+' / '+choices.length+') · '+autoKeys;
  };
  function suggestionsFor(selection,dictionary){
   return completionChoices(dictionary,personalVocabulary(win),documentVocabulary(selection),selection.prefix,language,currentSettings.minimum);
  }
  function configure(value){
   currentSettings=settings(value);autoToggle.checked=currentSettings.enabled;
   hideHint();automaticListening?.abort();automaticListening=null;composing=false;dictionaryFailed=false;
   if(!autoToggle.checked)return;
   automaticListening=new win.AbortController();
   const capture={capture:true,signal:automaticListening.signal};
   win.addEventListener('input',event=>{
    if(!event.isTrusted||event.target!==editorInput())return;
    hideHint();
    if(event.isComposing||event.inputType!=='insertText'||composingInWriter())return;
    // Chromium can cancel an IME session without sending compositionend to the area.
    // A real non-composing text input plus Writer's own state is safe to resume from.
    composing=false;
    if(!typedLetter.test(event.data||'')||!canSuggest()||dictionaryFailed)return;
    const generation=autoGeneration;
    // Defer until the Writer SDK has processed the input and positioned its caret.
    timer=win.setTimeout(async()=>{
     if(generation!==autoGeneration||!canSuggest())return;
     const selection=caret(win,api,currentSettings.minimum);
     if(!selection)return;
     try{
      const dictionary=await loadWords();
      if(generation!==autoGeneration||!canSuggest()||!same(selection,caret(win,api,currentSettings.minimum)))return;
      const point=anchor(api,selection.doc),choices=suggestionsFor(selection,dictionary);
      if(!choices.length||!point||point.X<0||point.X>=win.innerWidth||point.Y<0||point.Y>=win.innerHeight)return;
      shown={selection,choices,point:{...point,Height:Number.isFinite(point.Height)?point.Height:14},index:0};
      showHint(shown.point,choices,0);
     }catch{dictionaryFailed=true;}
    },150);
   },capture);
   win.addEventListener('keydown',event=>{
    if(!event.isTrusted||event.target!==editorInput())return;
    if(!shown||!canSuggest()||event.defaultPrevented||event.isComposing||event.keyCode===229||event.getModifierState?.('AltGraph')){
     hideHint();return;
    }
    const action=automaticAction(event);
    if(!action){
     if(event.key!=='Alt')hideHint();
     return;
    }
    const {selection,choices,point,index}=shown;
    if(!same(selection,caret(win,api,currentSettings.minimum))){hideHint();return;}
    event.preventDefault();event.stopImmediatePropagation();
    if(action==='next'||action==='previous'){
     shown.index=(index+(action==='next'?1:choices.length-1))%choices.length;
     showHint(point,choices,shown.index);
     return;
    }
    hideHint();
    if(action==='accept')api.asc_ReplaceCurrentWord(-1,choices[index]);
   },capture);
   win.addEventListener('compositionstart',event=>{if(event.target===editorInput()){composing=true;hideHint();}},capture);
   win.addEventListener('compositionend',event=>{if(event.target===editorInput()){composing=false;hideHint();}},capture);
   for(const event of ['pointerdown','scroll','wheel','resize','pagehide'])win.addEventListener(event,hideHint,capture);
   let focusFrame;
   const reassessFocus=()=>{
    if(focusFrame)return;
    // Writer moves focus briefly as it updates its hidden typing area.
    // Dismiss on an actual focus departure, not that internal round trip.
    focusFrame=win.requestAnimationFrame(()=>{
     focusFrame=null;if(!capture.signal.aborted&&!canSuggest())hideHint();
    });
   };
   win.addEventListener('focusout',reassessFocus,capture);
   win.addEventListener('blur',reassessFocus,capture);
   doc.addEventListener('visibilitychange',hideHint,{signal:automaticListening.signal});
   // Load once while the opt-in dialog is still open, rather than during typing.
   void loadWords().catch(()=>{dictionaryFailed=true;});
  }
  autoToggle.addEventListener('change',()=>{
   const next={...currentSettings,enabled:autoToggle.checked};
   if(writeSettings(win,next))configure(next);else autoToggle.checked=currentSettings.enabled;
  });
  win.addEventListener('storage',event=>{
   if(event.key===settingsKey||event.key===null)configure(readSettings(win));
  },{signal:lifecycle.signal});
  configure(currentSettings);
  const focusEditor=()=>{try{if(allowed())win.AscCommon?.g_inputContext?.HtmlArea?.focus({preventScroll:true});}catch{}};
  const dispose=()=>{serial++;lifecycle.abort();hideHint();automaticListening?.abort();request?.abort();dialog.remove();button.remove();hint.remove();live.remove();style.remove();mounted.delete(win)};
  const place=point=>{
   const width=dialog.offsetWidth,height=dialog.offsetHeight,offset=8;
   const x=point?.X??button.getBoundingClientRect().left;
   const y=point?point.Y+16:button.getBoundingClientRect().top-height-offset;
   dialog.style.left=Math.max(offset,Math.min(x,win.innerWidth-width-offset))+'px';
   dialog.style.top=Math.max(offset,Math.min(y,win.innerHeight-height-offset))+'px';
  };
  dialog.addEventListener('close',()=>{if(dialog.open)return;serial++;list.replaceChildren();focusEditor()});
  button.addEventListener('mousedown',event=>{if(event.button===0)event.preventDefault()});
  button.addEventListener('click',async()=>{
   if(!allowed()||dialog.open)return;
   hideHint();
   const current=++serial,selection=caret(win,api,currentSettings.minimum),point=selection?anchor(api,selection.doc):null;
   list.replaceChildren();status.textContent=selection?loading:emptyPrefix.replace('{n}',currentSettings.minimum);dialog.showModal();close.focus();place(point);
   if(!selection)return;
   try{
    const choices=await loadWords();
    if(serial!==current||!dialog.open||!allowed())return;
    const matches=suggestionsFor(selection,choices);
    status.textContent=matches.length?'':empty;
    for(const word of matches){
     const choice=doc.createElement('button');choice.type='button';choice.className='btn';choice.textContent=word;
     choice.onclick=()=>{
      try{if(allowed()&&same(selection,caret(win,api,currentSettings.minimum)))api.asc_ReplaceCurrentWord(-1,word)}
      finally{dialog.close()}
     };
     list.append(choice);
    }
    place(point);
    if(doc.activeElement===close)list.firstElementChild?.focus();
   }catch{if(serial===current&&dialog.open){status.textContent=unavailable;place(point);}}
  });
  dialog.addEventListener('keydown',event=>{
   if(event.isComposing||!['ArrowDown','ArrowUp'].includes(event.key)||!list.contains(doc.activeElement))return;
   const choices=[...list.children],at=choices.indexOf(doc.activeElement),next=(at+(event.key==='ArrowDown'?1:choices.length-1))%choices.length;
   event.preventDefault();event.stopPropagation();choices[next]?.focus();
  });
  mounted.set(win,dispose);
  return dispose;
 }
 return Object.freeze({dictionaryPath,dictionaryWords,suggestions,completionChoices,documentVocabulary,personalVocabulary,settings,settingsControls,readSettings,writeSettings,automaticAction,caret,same,mount});
});
