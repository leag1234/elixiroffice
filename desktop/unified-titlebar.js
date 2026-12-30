// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// The editor header (or the tab strip above it) doubles as the window title bar.
(()=>{
 const bridge=window.eoDesktop;if(!bridge?.chromeMode||!window.document?.body)return;
 const HOME_BAND=40,BANNER_GAP=6,BANNER_TOP=162;
 const colors={documenteditor:'#2B579A',spreadsheeteditor:'#217346',presentationeditor:'#C43E1C',pdfeditor:'#B30B00'};
 // The document icons Finder shows (build/doc-icons), cropped to the page for this size.
 const flask="<g transform='translate(408.8 738) scale(4.3)' fill='#fff'><path d='M18 4h12v4h-2v10.5l11.6 19.3A5 5 0 0 1 35.3 45H12.7a5 5 0 0 1-4.3-7.2L20 18.5V8h-2z'/><path d='M14.2 32h19.6l4.2 7a2.2 2.2 0 0 1-1.9 3.3H11.9A2.2 2.2 0 0 1 10 39z' opacity='.55'/></g>";
 const bar=(y,width,height=34,opacity=.55,x=300)=>`<rect x='${x}' y='${y}' width='${width}' height='${height}' rx='${height/2}' opacity='${opacity}'/>`;
 const pages={
  documenteditor:c=>`<g fill='${c}'>${bar(290,424,52,1)}${bar(390,424)}${bar(458,424)}${bar(526,424)}${bar(594,260)}</g>`,
  spreadsheeteditor:c=>`<g fill='none' stroke='${c}' stroke-width='30' stroke-linejoin='round'><rect x='292' y='282' width='440' height='372' rx='30'/><path d='M292 406H732M292 530H732M512 282V654'/></g><rect x='307' y='297' width='195' height='94' rx='16' fill='${c}' opacity='.35'/>`,
  presentationeditor:c=>`<g fill='none' stroke='${c}' stroke-width='30' stroke-linejoin='round'><rect x='280' y='282' width='464' height='300' rx='30'/><path d='M512 582V646M440 646H584' stroke-linecap='round'/></g><g fill='${c}'>${bar(342,200,44,1,340)}${bar(420,344,32,.55,340)}${bar(480,260,32,.55,340)}</g>`,
  pdfeditor:c=>`<g fill='${c}'><rect x='300' y='290' width='424' height='180' rx='30' opacity='.35'/><path d='M300 470l110-110 80 80 60-60 174 90z' opacity='.85'/>${bar(520,424)}${bar(588,300)}</g>`
 };
 const icon=(name,color)=>'url("data:image/svg+xml,'+encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='176 72 672 880'><path fill='#fff' d='M216 72H688L848 232V912Q848 952 808 952H216Q176 952 176 912V112Q176 72 216 72Z'/><path fill='${color}' d='M176 712H848V912Q848 952 808 952H216Q176 952 176 912Z'/><path fill='#c9d0da' d='M688 72V192Q688 232 728 232H848Z'/>${pages[name](color)}${flask}</svg>`)+'")';
 let left=0,right=0,homeBand=false,active=false,queued=false,drawn='',observer,editorObserver,editorBody,lastRow;
 const message=document.getElementById('message'),layer=document.createElement('div'),style=document.createElement('style');
 layer.id='eo-titlebar-drag-regions';
 const set=(style,name,value)=>{if(style.getPropertyValue(name)!==value)style.setProperty(name,value);};

 function decorate(doc){
  if(doc.getElementById('eo-titlebar-style'))return;
  const name=Object.keys(colors).find(key=>doc.defaultView.location.pathname.includes('/'+key+'/')),color=colors[name];if(!color)return;
  const bar='#app-title #box-document-title',style=doc.createElement('style');style.id='eo-titlebar-style';
  style.textContent=`#app-title,${bar}{background:${color}!important;color:#fff}
   #header-logo,#app-title .extra,#box-document-title .extra{display:none!important}
   ${bar} .elx-autosave,${bar} .elx-autosave-label{color:#fff!important}
   ${bar} .elx-switch{background:transparent!important;border-color:#fff!important}
   ${bar} .elx-switch-knob{background:#fff!important}
   ${bar} .elx-switch.on{background:#fff!important}
   ${bar} .elx-switch.on .elx-switch-knob{background:${color}!important}
   ${bar} .elx-switch:disabled{opacity:.5}
   .loadmask>.brendpanel{background:${color}!important}
   ${bar} .btn-header{color:#fff}
   ${bar} .hedset[role=menubar] .btn-header svg{width:20px!important;height:20px!important}
   ${bar} .btn-header svg,${bar} .elx-docname svg{fill:#fff!important}
   ${bar} .btn-header .icon,${bar} .btn-header i{filter:brightness(0) invert(1)}
   ${bar} .btn-header:hover:not(.disabled),${bar} .elx-docname:hover{background:#ffffff26!important}
   ${bar} .elx-docname-box{position:static!important}
   ${bar} .elx-docname{position:absolute!important;left:50%;top:4px;transform:translateX(-50%);color:#fff!important;max-width:34%}
   ${bar} .elx-docname::before{content:'';flex:none;width:12px;height:16px;margin:0 2px 0 6px;vertical-align:middle;display:inline-block;background:${icon(name,color)} center/contain no-repeat}
   ${bar} .elx-docname *{color:#fff!important}
   ${bar} #title-doc-name{position:absolute!important;left:50%;top:6px;transform:translateX(-50%);field-sizing:content;width:auto!important;max-width:34%;padding-left:18px!important;border-color:transparent!important;color:#fff!important;background:${icon(name,color)} left center/12px 16px no-repeat!important}
   ${bar} .elx-search{top:4px!important;left:auto!important;right:60px!important;transform:none!important;width:var(--eo-search-width,min(300px,26%))!important}
   ${bar} .elx-search-input{background:transparent!important;border-color:transparent!important;color:#fff!important}
   ${bar} .elx-search-input::placeholder{color:#ffffffcc!important}
   ${bar} .elx-search-input:hover,${bar} .elx-search-input:focus{background:#ffffff26!important}
   ${bar} .elx-search-ic svg{fill:#fff!important}
   /* A read-only document has no header row: its row of ribbon tabs is the title bar. */
   #toolbar .box-tabs.eo-title-row{box-sizing:border-box;background:${color}!important}
   /* The row is inset; paint its margins on the layout item that holds it. */
   #toolbar:has(.eo-title-row){background:linear-gradient(${color} 0 32px,transparent 32px)!important}
   .eo-title-row .tabs,.eo-title-row .extra,.eo-title-row section,.eo-title-row .hedset,.eo-title-row li,.eo-title-row .btn-slot{background:transparent!important}
   .eo-title-row .ribtab a,.eo-title-row .btn-header{color:#fff!important}
   .eo-title-row .btn-header svg{fill:#fff!important}
   .eo-title-row .btn-header .icon,.eo-title-row .btn-header i{filter:brightness(0) invert(1)}
   .eo-title-row .ribtab.active a{background:#ffffff26!important}
   .eo-title-row #rib-doc-name{field-sizing:content;width:auto!important;max-width:100%;padding-left:18px!important;border-color:transparent!important;color:#fff!important;background:${icon(name,color)} left center/12px 16px no-repeat!important}`;
  doc.head.append(style);
 }
 // The editor's header row, null while another page than the home page is loading.
 function header(includeHidden=false){
  const workspace=document.getElementById('workspace');if(!workspace||workspace.hidden&&!includeHidden)return null;
  const frame=workspace.querySelector('iframe'),page=frame?.contentDocument,title=page?.getElementById('app-title');
  // A read-only document hides the header row and starts with the ribbon tabs instead.
  const tabs=title?.offsetHeight?null:page?.querySelector('#toolbar .box-tabs');
  // add() rewrites the attribute even when the class is there, which would wake the observer again and again.
  const row=tabs||title;
  return row?{row,doc:page,origin:frame.getBoundingClientRect(),tabs:!!tabs}:null;
 }
 // The home page has no header row: keep a free band above both of its columns.
 function home(){
  const page=document.getElementById('home');if(!page||page.hidden)return [];
  return homeBand?[[left,0,Math.max(0,window.innerWidth-left-right),HOME_BAND]]:[];
 }
 // The editor grows its ribbon row by the message's height, so the document moves
 // down and the message never pushes the title bar away.
 function placeMessage(target,show=true){
  let top=target?BANNER_TOP:homeBand?HOME_BAND:0;
  if(target){
   const win=target.doc.defaultView,layout=(win.DE||win.SSE||win.PE||win.PDFE)?.getController('Viewport')?.viewport?.vlayout,item=layout?.getItem('toolbar');
   if(item?.height){
    // The editor sets the height itself, for example when the ribbon collapses.
    if(item.height!==item.eoHeight)item.eoExtra=0;
    const base=item.height-(item.eoExtra||0),extra=!show||!message||message.hidden?0:message.offsetHeight+BANNER_GAP;
    if(base+extra!==item.height){item.height=base+extra;item.eoExtra=extra;layout.doLayout();win.Common?.NotificationCenter?.trigger('layout:changed','toolbar');}
    item.eoHeight=item.height;
    top=Math.round(target.origin.top+(item.el[0]||item.el).getBoundingClientRect().top+base+BANNER_GAP);
   }
  }
  set(document.body.style,'--eo-banner-top',top+'px');
 }
 // Gaps between the header's controls become drag areas in the top document.
 function dragAreas({row,doc,origin}){
  const view=doc.defaultView,box=row.getBoundingClientRect(),busy=[],areas=[];
  // Ignore the native button rectangles even if the row contains no HTML controls there.
  const edgeLeft=left-origin.left,edgeRight=window.innerWidth-right-origin.left;
  const start=Math.max(box.left,edgeLeft),end=Math.min(box.right,edgeRight);
  for(const node of row.querySelectorAll('*')){
   const r=node.getBoundingClientRect();if(!r.width||!r.height||r.width>=box.width*.9)continue;
   const style=view.getComputedStyle(node);if(style.visibility==='hidden')continue;
   if(node.matches('button,input,select,a,[role=button],.btn,svg,img')||style.cursor==='pointer'||(!node.children.length&&node.textContent.trim()))busy.push([r.left,r.right]);
  }
  busy.sort((a,b)=>a[0]-b[0]);busy.push([end,end]);
  let x=start;
  for(const [left,right] of busy){
   if(left>end)break;
   const width=left-x-4;
   // Skip stretches that a dialog or the File page covers.
   if(width>12&&row.contains(doc.elementFromPoint(x+2+width/2,box.top+box.height/2)))areas.push([origin.left+x+2,origin.top+box.top,width,box.height]);
   x=Math.max(x,right);
  }
  return areas;
 }
 function resetRow(row){
  if(!row)return;
  if(row.classList.contains('eo-title-row'))row.classList.remove('eo-title-row');
  for(const property of ['box-sizing','padding-left','padding-right','--eo-search-width'])set(row.style,property,'');
 }
 function paint(){
  queued=false;if(!active)return;
  // Style the editor while it builds, before its own logo can show.
  const frame=document.querySelector('#workspace iframe'),page=frame?.contentDocument;
  if(page?.body!==editorBody){
   editorObserver.disconnect();editorBody=page?.body;
   if(editorBody)editorObserver.observe(editorBody,watchOptions);
  }
  if(page?.head)decorate(page);
  if(frame&&!page?.querySelector('#box-document-title .hedset, #toolbar .box-tabs'))schedule();
  const target=header();let areas=target?[]:home();
  if(lastRow!==target?.row){resetRow(lastRow);lastRow=target?.row;}
  if(target){
   const {row,tabs,doc}=target,box=row.getBoundingClientRect();
   if(tabs&&!row.classList.contains('eo-title-row'))row.classList.add('eo-title-row');
   set(row.style,'box-sizing','border-box');
   set(row.style,'padding-left',left?Math.max(0,left-box.left)+'px':'');
   set(row.style,'padding-right',right?Math.max(0,right-(doc.defaultView.innerWidth-box.right))+'px':'');
   set(row.style,'--eo-search-width',right?'min(300px,26%,max(32px,33% - 64px))':'');
  }
  placeMessage(target);
  if(target)areas=dragAreas(target);
  const key=JSON.stringify(areas);if(key===drawn)return;drawn=key;
  layer.replaceChildren(...areas.map(([x,y,w,h])=>{const area=document.createElement('div');area.style.cssText=`position:fixed;left:${x}px;top:${y}px;width:${w}px;height:${h}px;z-index:2100;app-region:drag`;return area;}));
 }
 function schedule(){if(!active||queued)return;queued=true;window.requestAnimationFrame(paint);}
 const watchOptions={subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden']};
 let timer;
 function start(){
  active=true;
  style.textContent=`body.eo-unified-titlebar #workspace{inset-block-start:0!important}body.eo-unified-titlebar #message{top:var(--eo-banner-top,${BANNER_TOP}px)!important;padding-block:4px!important;min-height:30px;box-sizing:border-box}
   body.eo-titlebar-home #home .layout>*{box-sizing:border-box;padding-top:${HOME_BAND}px}`;
  document.head.append(style);document.body.append(layer);document.body.classList.add('eo-unified-titlebar');
  observer=new window.MutationObserver(schedule);observer.observe(document.body,watchOptions);
  editorObserver=new window.MutationObserver(schedule);
  window.addEventListener('resize',schedule);
  // The nested frame can finish building without a mutation in the outer document.
  timer=window.setInterval(schedule,500);
 }
 function stop(){
  active=false;observer.disconnect();editorObserver.disconnect();editorBody=undefined;
  window.clearInterval(timer);window.removeEventListener('resize',schedule);
  placeMessage(header(true),false);
  const page=document.querySelector('#workspace iframe')?.contentDocument;
  page?.getElementById('eo-titlebar-style')?.remove();
  resetRow(lastRow);lastRow=null;
  document.body.classList.remove('eo-unified-titlebar','eo-titlebar-home','eo-mac-titlebar');
  document.body.style.removeProperty('--eo-banner-top');
  style.remove();layer.remove();layer.replaceChildren();drawn='';
 }
 function apply(value){
  const mac=value?.macTitleBar===true,linux=value?.linuxTitleBar===true;
  if(!mac&&!linux){if(active)stop();return;}
  left=linux?value.controls.left:value.inset;right=linux?value.controls.right:0;
  homeBand=linux?value.homeBand:left>0;
  if(!active)start();
  document.body.classList.toggle('eo-titlebar-home',homeBand);
  document.body.classList.toggle('eo-mac-titlebar',mac);
  schedule();
 }
 // An event can carry a newer owner than the initial IPC response.
 let receivedMode=false;
 bridge.onChromeMode?.(value=>{receivedMode=true;apply(value);});
 bridge.chromeMode().then(value=>{if(!receivedMode)apply(value);},()=>{});
})();
