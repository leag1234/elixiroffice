// SPDX-License-Identifier: AGPL-3.0-only
// Use the shared web home stylesheet, Fluent sprite and approved template previews.
(() => {
'use strict';
const base='/example/local-assets/desktop-home/';
const recentSearchState=new WeakMap();
const recentSearchLabels=Object.freeze({
 en:['Search recent files','No matching recent files.'],
 ar:['البحث في الملفات الأخيرة','لا توجد ملفات أخيرة مطابقة.'],
 de:['Zuletzt verwendete Dateien durchsuchen','Keine passenden zuletzt verwendeten Dateien.'],
 es:['Buscar archivos recientes','No hay archivos recientes que coincidan.'],
 fr:['Rechercher dans les fichiers récents','Aucun fichier récent ne correspond.'],
 pt:['Pesquisar arquivos recentes','Nenhum arquivo recente correspondente.'],
 'pt-pt':['Pesquisar ficheiros recentes','Não foram encontrados ficheiros recentes correspondentes.']
});
function searchKey(value,language){
 return String(value||'').toLocaleLowerCase(language||'en').normalize('NFKD').replace(/\p{M}/gu,'');
}
function render(container,info,actions,view='home'){
 const doc=container.ownerDocument,t=key=>info.strings[key],element=(tag,cls,text)=>{const el=doc.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el};
 const icon=name=>{const svg=doc.createElementNS('http://www.w3.org/2000/svg','svg'),use=doc.createElementNS(svg.namespaceURI,'use');svg.setAttribute('class','ic');svg.setAttribute('aria-hidden','true');use.setAttribute('href',base+'icons.svg#i-'+name);svg.append(use);return svg};
 const button=(label,fn,cls='btn')=>{const b=element('button',cls,label);b.type='button';b.onclick=fn;return b};
 const previousSearch=recentSearchState.get(container);
 const keepSearch=previousSearch?.view===view;
 const searchFocused=keepSearch&&doc.activeElement===previousSearch.input;
 if(!keepSearch)recentSearchState.delete(container);
 container.replaceChildren();container.classList.add('eo-desktop-page');window.EOHomeTheme?.bind(container);
 const layout=element('div',info.embedded?'desktop-home-content':'layout'),rail=element('nav','rail');rail.setAttribute('aria-label',t('home'));
 for(const [name,symbol] of [['home','home'],['new','add'],['open','open']]){
  const b=button('',()=>render(container,info,actions,name),'rail-item');b.append(icon(symbol),element('span','',t(name)));b.dataset.view=name;if(name===view)b.setAttribute('aria-current','page');rail.append(b);
 }
 if(!info.embedded){
  const application=element('div','rail-actions');
  for(const [label,command]of [['options','settings'],['help','help'],['about','about']]){
   const b=button(t(label),()=>actions(command),'rail-item');b.dataset.action=command;application.append(b);
  }
  rail.append(application);layout.append(rail);
 }
 const main=element('main');main.append(element('h1','section-title',t(view)));layout.append(main);container.append(layout);
 if(view!=='open'){
  const section=element('section','start'),tiles=element('div','tiles');
  const newItems=[['docx','word','blankDoc'],['xlsx','cell','blankBook'],['pptx','slide','blankSlide']];
  if(view==='new'&&!info.capture&&t('blankPdfForm'))newItems.push(['pdf','pdf','blankPdfForm']);
  for(const [format,type,key] of newItems){
   const tile=button('',()=>actions('new',format),'tile tile-blank');tile.dataset.new=format;
   const thumb=element('span','thumb thumb-'+type),sheet=element('span','sheet');thumb.setAttribute('aria-hidden','true');thumb.append(sheet);
   tile.append(thumb,element('span','tile-label',t(key)));tiles.append(tile);
  }
  for(const template of info.templates){
   const tile=button('',()=>actions('template',template.id),'tile tile-template'),thumb=element('span','thumb thumb-image'),img=element('img');img.src=base+'templates/'+template.thumb;img.alt='';thumb.append(img);
   tile.append(thumb,element('span','tile-label',template.title||t(template.titleKey)));tile.dataset.template=template.id;tiles.append(tile);
  }
  section.append(tiles);
  if(view==='new'&&!info.capture){
   for(const [command,options] of [['envelope',info.envelopeSizes],['labels',info.labelSizes]]){
    if(!options?.length)continue;
    const mailing=button(t(command),()=>actions(command,options));mailing.dataset.action=command;
    section.append(mailing);
   }
  }
  main.append(section);
  if(view==='new'&&!info.capture&&Array.isArray(info.personalTemplates)){
   const gallery=element('section','personal-templates');main.append(gallery);
   let busy=false;
   async function update(command,id){
    if(busy)return;
    busy=true;gallery.setAttribute('aria-busy','true');
    try{
     const updated=await actions(command,id);
     if(Array.isArray(updated)){info.personalTemplates=updated;draw().focus();}
    }finally{busy=false;gallery.removeAttribute('aria-busy');}
   }
   function draw(){
    const heading=element('div','personal-templates-heading'),title=element('h2','section-title',t('personalTemplates'));
    const add=button(t('addPersonalTemplate'),()=>update('personal-template-import'));heading.append(title,add);
    gallery.replaceChildren(heading);
    if(!info.personalTemplates.length)gallery.append(element('p','recent-empty',t('noPersonalTemplates')));
    else{
     const cards=element('div','tiles');
     for(const template of info.personalTemplates){
      const card=element('div','personal-template-card'),tile=button('',()=>{if(!busy)actions('personal-template-open',template.id);},'tile tile-template');
      const preview=element('span','thumb thumb-personal'),excerpt=element('span','personal-template-preview');
      preview.setAttribute('aria-hidden','true');
      if(template.preview){excerpt.dir='auto';excerpt.textContent=template.preview;}else excerpt.append(icon('word'));
      preview.append(excerpt);
      if(template.thumbnail){
       const image=element('img');image.alt='';image.onload=()=>{excerpt.hidden=true;};image.onerror=()=>image.remove();image.src=template.thumbnail;preview.append(image);
      }
      const name=element('span','tile-label');name.append(element('bdi','',template.name));tile.append(preview,name);
      const remove=button('×',()=>update('personal-template-remove',template.id),'btn personal-template-remove'),removeLabel=t('removePersonalTemplate').replace('{name}',()=>template.name);
      remove.setAttribute('aria-label',removeLabel);remove.setAttribute('title',removeLabel);
      card.append(tile,remove);cards.append(card);
     }
     gallery.append(cards);
    }
    return add;
   }
   draw();
  }
 }
 const recent=element('section','recent'),head=element('div','recent-head');head.append(element('h2','section-title',t('recent')),element('span','recent-fill'),button(t('browse'),()=>actions('open')));
 if(info.recents.length){const clear=button(t('clearRecents'),()=>actions('recents-clear'),'recent-clear');clear.setAttribute('title',t('clearRecents'));clear.setAttribute('aria-label',t('clearRecents'));head.append(clear);}
 recent.append(head);
 if(view==='open'){
  const drop=button('',()=>actions('open'),'dropzone');
  drop.setAttribute('role','button');drop.setAttribute('aria-label',t('browse'));
  drop.append(icon('open'),element('span','btn btn-primary',t('browse')));main.append(drop);
 }
 const table=element('table','files'),thead=element('thead'),tr=element('tr');for(const [text,cls] of [[t('name'),''],[t('modified'),'c-mod'],['','c-act']]){const th=element('th',cls,text);if(!text)th.setAttribute('aria-hidden','true');tr.append(th)}thead.append(tr);table.append(thead);
 const tbody=element('tbody'),fileRows=[];
 for(const item of info.recents){
  const row=element('tr'),cell=element('td','c-name'),b=button('',()=>actions('recent',item.id),'file-link');
  const type=/\.pdf$/i.test(item.name)?'pdf':/\.(xlsx|xls|ods|csv|xltx|xlsm)$/i.test(item.name)?'cell':/\.(pptx|ppt|odp|potx|ppsx)$/i.test(item.name)?'slide':'word',symbol=icon(type);symbol.classList.add('t-'+type);
  const label=element('span'),name=element('span','file-name'),where=element('span','file-where');
  name.append(element('bdi','',item.name));where.append(element('bdi','',item.folder));label.append(name,where);b.append(symbol,label);cell.append(b);row.append(cell);
  const remove=button('×',()=>actions('recent-remove',item.id),'recent-remove');remove.setAttribute('title',t('removeRecent'));remove.setAttribute('aria-label',t('removeRecent'));
  fileRows.push({row,open:b,text:searchKey(item.name+' '+item.folder,info.language)});
  const date=item.modified?new Intl.DateTimeFormat(info.language,{dateStyle:'medium',timeStyle:'short'}).format(new Date(item.modified)):'—';row.append(element('td','c-date c-mod',date));const removeCell=element('td','c-remove c-act');removeCell.append(remove);row.append(removeCell);tbody.append(row);
 }
 table.append(tbody);
 if(fileRows.length){
  if(!info.capture&&view!=='new'&&(fileRows.length>1||keepSearch&&previousSearch.input.value)){
   const [label,noMatches]=recentSearchLabels[info.language]||recentSearchLabels[info.language?.split('-')[0]]||recentSearchLabels.en;
   const search=element('input','recent-search'),empty=element('p','recent-empty recent-search-empty',noMatches);
   search.type='search';search.maxLength=160;search.autocomplete='off';search.dir='auto';
   search.placeholder=label;search.setAttribute('aria-label',label);empty.setAttribute('role','status');
   search.value=keepSearch?previousSearch.input.value:'';
   let matched=[];
   const filter=()=>{
    const tokens=searchKey(search.value,info.language).trim().split(/\s+/).filter(Boolean);
    matched=fileRows.filter(entry=>{
     const match=tokens.every(token=>entry.text.includes(token));entry.row.hidden=!match;return match;
    });
    table.hidden=!matched.length;empty.hidden=!!matched.length;
   };
   search.addEventListener('input',filter);
   search.addEventListener('keydown',event=>{
    if(event.isComposing||event.defaultPrevented||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
    if(event.key==='Escape'&&search.value){event.preventDefault();event.stopPropagation();search.value='';filter();}
    if(event.key==='Enter'&&search.value.trim()&&matched.length===1&&!matched[0].open.disabled){event.preventDefault();matched[0].open.click();}
   });
   recent.append(search,table,empty);recentSearchState.set(container,{view,input:search});filter();
   if(searchFocused){main.append(recent);search.focus({preventScroll:true});}
  }else{recentSearchState.delete(container);recent.append(table);}
 }else{recentSearchState.delete(container);recent.append(element('p','recent-empty',t('noRecent')));}
 if(recent.parentNode!==main)main.append(recent);
 const footer=element('footer','desktop-footer',t('privacy'));container.append(footer);
}
window.EODesktopHome={render};
})();
