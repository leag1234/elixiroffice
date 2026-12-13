// SPDX-License-Identifier: AGPL-3.0-only
(function(factory){if(typeof module==='object'&&module.exports)module.exports=factory();else window.EODesktopPdfCompatibility=factory();})(function(){
 'use strict';
 function mountFormTools(win,api,strings,options){
  const {workspace,canAdd,changed}=options,parent=workspace.ownerDocument;
  const make=(tag,text)=>{const e=parent.createElement(tag);if(text)e.textContent=text;return e;};
  const panel=make('form'),label=make('label',strings.pdfFormFieldName),input=make('input'),
   submit=make('button',strings.pdfFormAddText),hint=make('small',strings.pdfFormHelp),result=make('small');
  panel.className='pdf-form-tools';panel.setAttribute('aria-label',strings.pdfFormTools);
  input.type='text';input.id='pdf-form-field-name';input.maxLength=80;label.htmlFor=input.id;
  hint.id='pdf-form-field-help';input.setAttribute('aria-describedby',hint.id);
  submit.type='submit';submit.className='btn';result.setAttribute('role','status');result.hidden=true;
  panel.append(label,input,submit,hint,result);workspace.prepend(panel);workspace.classList.add('pdf-form-workspace');
  function say(key){result.textContent=strings[key];result.hidden=false;}
  function add(event){
   event.preventDefault();
   if(!canAdd())return;
   const name=input.value.trim().normalize('NFC');
   if(!name||Array.from(name).length>40||/[.\u0000-\u001f\u007f-\u009f]/u.test(name)){say('pdfFormInvalidName');input.focus();return;}
   const doc=api.getPDFDoc(),viewer=api.DocumentRenderer||api.getDocumentRenderer();
   if(doc.GetPagesCount()!==1||viewer.getPageRotate(0)!==0){say('pdfFormUnavailable');return;}
   if(doc.GetField(name)){say('pdfFormDuplicateName');input.focus();return;}
   const widgetCount=doc.widgets.length;
   if(widgetCount>=12){say('pdfFormPageFull');return;}
   try{
    const row=52+widgetCount*57;
    const added=doc.DoAction(()=>{
     const widget=doc.CreateTextField();
     widget.SetPartialName(name);widget.SetTooltip(name);widget.SetRect([52,row,559,row+28]);
     widget.SetBorderColor([0.26,0.36,0.58]);widget.SetBorderWidth(1);widget.SetBackgroundColor([1,1,1]);
     // The regular ribbon enters a full PDF edit mode that is not appropriate for
     // a local draft. Add a standard text widget without requiring that mode.
     return doc.AddField(widget,0,false);
    },win.AscDFH.historydescription_Pdf_AddField,doc);
    if(!added){say('pdfFormUnavailable');return;}
    api.CheckChangedDocument();changed();input.value='';input.focus();say('pdfFormAdded');
   }catch{say('pdfFormUnavailable');}
  }
  panel.addEventListener('submit',add);
  return ()=>{panel.removeEventListener('submit',add);panel.remove();workspace.classList.remove('pdf-form-workspace');};
 }
 return function(win,main,strings,status,formTools){
  const api=main.api,viewer=api.DocumentRenderer||api.getDocumentRenderer(),parent=viewer.parent;
  if(!api.DocInfo?.get_OfflineApp()||!parent)throw Error('Local PDF scrolling adapter requires an offline viewer');
  const hint=()=>status(strings.pdfTextUnavailable||'Editing the original text of a PDF is not available yet; you can annotate, comment and fill in forms');
  const originalWheel=parent.onmousewheel;parent.onmousewheel=null;
  parent.removeEventListener('DOMMouseScroll',viewer.onMouseWhell,false);
  let zoomDelta=0,zoomTime=0;
  function wheel(event){
   if(event.ctrlKey||event.metaKey){
    if(event.deltaY){
     event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();
     const now=Date.now(),scale=event.deltaMode===1?45:event.deltaMode===2?(viewer.height||800):1;
     const delta=Math.max(-300,Math.min(300,event.deltaY*scale));
     if(now-zoomTime>250||Math.sign(delta)!==Math.sign(zoomDelta))zoomDelta=0;
     zoomTime=now;zoomDelta+=delta;
     while(Math.abs(zoomDelta)>=100){zoomDelta<0?api.zoomIn():api.zoomOut();zoomDelta+=zoomDelta<0?100:-100;}
    }
    return;
   }
   zoomDelta=0;
   const scale=event.deltaMode===1?45:event.deltaMode===2?(viewer.height||parent.clientHeight||800):1;
   let x=event.deltaX*scale,y=event.deltaY*scale;
   if(event.shiftKey&&viewer.isVisibleHorScroll){x=x||y;y=0;}
   const normalized={wheelDelta:y?-y*120/45:0,wheelDeltaY:y?-y*120/45:0,wheelDeltaX:x?-x*120/45:0,deltaX:x,deltaY:y,ctrlKey:false,metaKey:false,altKey:event.altKey,shiftKey:event.shiftKey,
    pageX:event.pageX,pageY:event.pageY,clientX:event.clientX,clientY:event.clientY,target:event.target,srcElement:event.target,
    preventDefault:()=>event.preventDefault(),stopPropagation:()=>event.stopPropagation()};
   // Reuse the SDK's field scrolling, axis choice and pointer-update behavior.
   viewer.onMouseWhell(normalized);
  }
  parent.addEventListener('wheel',wheel,{passive:false,capture:true});
  const options=main.appOptions;options.canPDFEdit=false;options.isPDFEdit=false;options.isEditTextSupport=false;
  const holder=win.PDFE.getController('DocumentHolder'),editPage=api.asc_EditPage;
  const guardedEdit=()=>{hint();return false;};api.asc_EditPage=guardedEdit;
  holder?.documentHolder?.btnEditText?.cmpEl?.hide();
  const notifications=win.Common.NotificationCenter,trigger=notifications.trigger;
  function localTrigger(name,...args){if(name==='pdf:mode-apply'&&args[0]==='edit'){hint();return false;}return trigger.call(this,name,...args);}
  notifications.trigger=localTrigger;
  function keydown(event){
   const target=event.target,doc=api.getPDFDoc();
   if(target?.isContentEditable||target?.closest?.('input,textarea,[contenteditable=true]')||doc.activeForm||doc.mouseDownAnnot||doc.GetActiveForm?.()||doc.GetActiveAnnot?.())return;
   if(!viewer.file?.Selection?.IsSelection)return;
   const key=event.key||'',command=event.ctrlKey||event.metaKey;
   if((!command&&!event.altKey&&(key.length===1||key==='Delete'||key==='Backspace'))||(command&&['x','v'].includes(key.toLowerCase()))){
    event.preventDefault();event.stopImmediatePropagation();hint();
   }
  }
  win.document.addEventListener('keydown',keydown,true);
  const disposeFormTools=formTools?mountFormTools(win,api,strings,formTools):null;
  return {dispose(){
   disposeFormTools?.();
   parent.removeEventListener('wheel',wheel,{passive:false,capture:true});if(parent.onmousewheel===null)parent.onmousewheel=originalWheel;
   parent.addEventListener('DOMMouseScroll',viewer.onMouseWhell,false);
   win.document.removeEventListener('keydown',keydown,true);if(api.asc_EditPage===guardedEdit)api.asc_EditPage=editPage;
   if(notifications.trigger===localTrigger)notifications.trigger=trigger;
  }};
 };
});
