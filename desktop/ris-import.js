// SPDX-License-Identifier: AGPL-3.0-only
(function(root,factory){
 'use strict';
 if(typeof module==='object'&&module.exports)module.exports=factory();
 else root.EORisImport=factory();
})(globalThis,()=>{
 'use strict';
 const property='ElixirSources',maxBytes=1024*1024,maxRecords=500,maxSources=500,maxStored=256*1024;
 const fields=['type','author','title','year','container','publisher','volume','pages','url'];
 const kinds=Object.freeze({BOOK:'book',JOUR:'article',JFULL:'article',ELEC:'web',WEB:'web'});
 const clean=value=>String(value||'').normalize('NFC').replace(/[\u0000-\u001f\u007f]+/g,' ').replace(/\s+/g,' ').trim();
 function citation(record){
  const first=(...tags)=>tags.map(tag=>clean(record.get(tag)?.[0])).find(Boolean)||'';
  const key=first('TY').toUpperCase();
  if(!Object.hasOwn(kinds,key))return null;
  const title=first('TI','T1','CT');
  if(!title)return null;
  const author=(record.get('AU')||record.get('A1')||[]).map(value=>clean(value).replace(/;/g,',')).filter(Boolean).join('; ');
  const year=(first('PY','Y1','DA').match(/^(\d{4})(?:\b|\/)/)||[])[1]||'';
  const start=first('SP'),end=first('EP'),doi=first('DO');
  let url='';
  try{const direct=new URL(first('UR'));if(['http:','https:'].includes(direct.protocol)&&!direct.username&&!direct.password)url=direct.href;}catch{}
  if(!url&&/^10\.\d{4,9}\/[-._;()/:A-Z0-9]+$/i.test(doi))url='https://doi.org/'+doi;
  const source={type:kinds[key],author,title,year,container:first('JO','JF','T2','JA'),publisher:first('PB'),
   volume:first('VL'),pages:start&&end&&start!==end?start+'–'+end:start||end,url};
  if(fields.some(key=>source[key].length>1500))return null;
  return source;
 }
 function parse(text){
  if(typeof text!=='string'||new TextEncoder().encode(text).length>maxBytes)throw Error('limit');
  let record,last,count=0,skipped=0;
  const entries=[];
  for(const line of text.replace(/^\uFEFF/,'').split(/\r\n|\r|\n/)){
   if(!line.trim())continue;
   const match=/^([A-Z0-9]{2})[ \t]+-[ \t]?(.*)$/.exec(line);
   if(!match){
    if(!record||!last||!/^\s/.test(line))throw Error('invalid');
    const values=record.get(last);values[values.length-1]+=' '+line.trim();continue;
   }
   const [,tag,value]=match;
   if(tag==='TY'){
    if(record||!value.trim())throw Error('invalid');
    if(++count>maxRecords)throw Error('limit');
    record=new Map();last=null;
   }
   if(!record)throw Error('invalid');
   if(tag==='ER'){
    const source=citation(record);
    if(source)entries.push(source);else skipped++;
    record=null;last=null;continue;
   }
   if(!record.has(tag))record.set(tag,[]);
   record.get(tag).push(value);last=tag;
  }
  if(record||!count)throw Error('invalid');
  return {entries,skipped};
 }
 function merge(raw,entries){
  if(raw!==null&&raw!==undefined&&typeof raw!=='string')throw Error('storage');
  if(raw&&raw.length>maxStored)throw Error('limit');
  let list;
  try{list=raw?JSON.parse(raw):[];}catch{throw Error('storage');}
  if(!Array.isArray(list)||list.some(value=>!value||typeof value!=='object'||typeof value.tag!=='string'))throw Error('storage');
  const signature=source=>JSON.stringify(fields.map(key=>clean(source[key]).toLowerCase()));
  const seen=new Set(list.map(signature)),tags=new Set(list.map(source=>source.tag));
  let id=1,added=0,duplicates=0;
  for(const source of entries){
   const sign=signature(source);
   if(seen.has(sign)){duplicates++;continue;}
   let tag;do{tag='zotero-ris-'+id++;}while(tags.has(tag));
   list.push({tag,...source});tags.add(tag);seen.add(sign);added++;
  }
  const value=JSON.stringify(list);
  if(added&&(list.length>maxSources||new TextEncoder().encode(value).length>maxStored))throw Error('limit');
  return {added,duplicates,value};
 }
 function commit(win,api,entries){
  const doc=api?.getJsApi?.()?.GetDocument?.(),props=doc?.GetCustomProperties?.(),type=win.AscCommon?.c_oVariantTypes?.vtLpwstr;
  if(!props||type===undefined||typeof api.asc_addCustomProperty!=='function'||typeof api.CheckChangedDocument!=='function'||api.isViewMode)throw Error('storage');
  const result=merge(props.Get(property),entries);
  if(result.added){
   // The native custom-property action respects document locks and creates one undo point.
   api.asc_addCustomProperty(property,type,result.value);
   if(props.Get(property)!==result.value)throw Error('storage');
   // The custom-properties command maintains history but does not refresh save state itself.
   api.CheckChangedDocument();
  }
  return result;
 }
 const labels=Object.freeze({
  en:['Import Zotero RIS…','Choose a local RIS file exported by Zotero. Nothing is sent online.','RIS file','Import sources','Close','{n} supported sources; {s} skipped.','{n} imported; {d} already present.','This is not a complete UTF-8 RIS bibliography.','This file or document exceeds the import size limit.','The document could not accept the imported sources.'],
  es:['Importar RIS de Zotero…','Elija un archivo RIS local exportado de Zotero. No se envía nada por internet.','Archivo RIS','Importar fuentes','Cerrar','{n} fuentes compatibles; {s} omitidas.','{n} importadas; {d} ya presentes.','No es una bibliografía RIS completa en UTF-8.','El archivo o el documento supera el límite de importación.','No se pudieron importar las fuentes en el documento.'],
  fr:['Importer un RIS de Zotero…','Choisissez un fichier RIS local exporté depuis Zotero. Rien n’est envoyé en ligne.','Fichier RIS','Importer les sources','Fermer','{n} sources prises en charge ; {s} ignorées.','{n} importées ; {d} déjà présentes.','Ce fichier n’est pas une bibliographie RIS complète en UTF-8.','Ce fichier ou document dépasse la limite d’importation.','Impossible d’ajouter les sources au document.'],
  pt:['Importar RIS do Zotero…','Escolha um arquivo RIS local exportado do Zotero. Nada é enviado pela internet.','Arquivo RIS','Importar fontes','Fechar','{n} fontes compatíveis; {s} ignoradas.','{n} importadas; {d} já existentes.','O arquivo não é uma bibliografia RIS completa em UTF-8.','O arquivo ou documento excede o limite de importação.','Não foi possível importar as fontes para o documento.']
 });
 function mount(win,api,{document,language,allowed}){
  const caption=labels[language]||labels.en,doc=win.document,toolbar=doc.querySelector('#toolbar');
  if(!toolbar||!document||typeof allowed!=='function'||typeof api?.asc_addCustomProperty!=='function')return;
  let observer,timer;
  function setup(){
   if(toolbar.querySelector('[data-eo-ris-import]'))return true;
   const slot=toolbar.querySelector('#elx-ref-manage');
   if(!slot?.parentElement)return false;
   const item=doc.createElement('div'),button=doc.createElement('button');
   item.className='elset';button.className='btn btn-toolbar';button.type='button';button.dataset.eoRisImport='';
   button.textContent=caption[0];button.setAttribute('aria-haspopup','dialog');
   item.append(button);slot.parentElement.after(item);
   button.addEventListener('click',()=>{
    const manage=slot.querySelector('button');
    if(!allowed()||api.isViewMode||!manage||manage.disabled||manage.closest('.disabled'))return;
    show(document,win,api,caption,allowed,button);
   });
   return true;
  }
  if(!setup()){
   const stop=()=>{observer?.disconnect();win.clearTimeout(timer);};
   observer=new win.MutationObserver(()=>{if(setup())stop();});
   observer.observe(toolbar,{childList:true,subtree:true});timer=win.setTimeout(stop,3000);
   win.addEventListener('pagehide',stop,{once:true});
  }
 }
 function show(doc,win,api,caption,allowed,invoker){
  const [title,help,pickText,confirm,closeText,review,done,invalid,limit,storage]=caption;
  if(doc.querySelector('dialog[open]'))return;
  const box=doc.createElement('dialog'),head=doc.createElement('h2'),info=doc.createElement('p'),label=doc.createElement('label'),
   pick=doc.createElement('input'),status=doc.createElement('p'),actions=doc.createElement('div'),add=doc.createElement('button'),close=doc.createElement('button');
  box.className='desktop-options';head.textContent=title;box.setAttribute('aria-label',title);info.textContent=help;
  pick.type='file';pick.accept='.ris,application/x-research-info-systems';label.append(doc.createTextNode(pickText+' '),pick);
  status.setAttribute('role','status');actions.className='desktop-dialog-actions';add.type=close.type='button';
  add.textContent=confirm;close.textContent=closeText;add.disabled=true;actions.append(add,close);
  box.append(head,info,label,status,actions);doc.body.append(box);
  let generation=0,prepared;
  const values=(text,n,s,d)=>text.replace('{n}',String(n)).replace('{s}',String(s)).replace('{d}',String(d));
  const error=reason=>reason.message==='limit'?limit:reason.message==='storage'?storage:invalid;
  const closeBox=()=>box.close();
  close.addEventListener('click',closeBox);
  box.addEventListener('close',()=>{generation++;prepared=null;box.remove();if(invoker.isConnected&&allowed())invoker.focus({preventScroll:true});},{once:true});
  pick.addEventListener('change',async()=>{
   const current=++generation;prepared=null;add.disabled=true;status.textContent='';
   const file=pick.files?.[0];if(!file)return;
   try{
    if(file.size>maxBytes)throw Error('limit');
    const data=await file.arrayBuffer();if(data.byteLength>maxBytes)throw Error('limit');
    if(current!==generation||!box.open)return;
    prepared=parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
    status.textContent=values(review,prepared.entries.length,prepared.skipped);add.disabled=!prepared.entries.length;
   }catch(reason){if(current===generation&&box.open)status.textContent=error(reason);}
  });
  add.addEventListener('click',()=>{
   if(!prepared||!allowed()||add.disabled)return;
   try{
    const result=commit(win,api,prepared.entries);
    status.textContent=values(done,result.added,0,result.duplicates);prepared=null;add.disabled=true;
   }catch(reason){status.textContent=error(reason);}
  });
  box.showModal();pick.focus();
 }
 return Object.freeze({parse,merge,commit,mount});
});
