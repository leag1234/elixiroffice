// SPDX-License-Identifier: AGPL-3.0-only
(() => {
'use strict';
window.EODesktopMediaAvailable = true;
// Opt-in renderer probes: OFF unless the main process enabled EO_PERF_TRACE.
const perfTrace=(()=>{try{const f=window.EOPerfTraceFile;if(!f)return{enabled:false};return{enabled:true,file:f}}catch{return{enabled:false}}})();
const perfSend=(phase,name,ms,meta)=>{try{if(!perfTrace.enabled)return;window.eoDesktop?.perfTrace?.({phase,name,ms:Math.round(ms*100)/100,...(meta?{meta}:{})})}catch{}};
if(perfTrace.enabled){
 try{
  const docType=()=>window.EOLocalSession?.format||file?.format||'home';
  new PerformanceObserver(list=>{for(const e of list.getEntries()){if(e.duration>50)perfSend('longtask',e.name||'task',e.duration,{doc:docType(),start:e.startTime})}}).observe({entryTypes:['longtask']});
  let last=performance.now(),worst=0;
  setInterval(()=>{const now=performance.now(),drift=now-last-100;last=now;if(drift>worst)worst=drift;if(drift>50)perfSend('lag','event-loop-drift',drift,{doc:docType()})},100);
  setInterval(()=>{if(worst>0){perfSend('lag','event-loop-worst',worst,{doc:docType()});worst=0}},5000);
 }catch{}
}
const $=id=>document.getElementById(id);let editor,controller,file,abort,opening=false,frame,main,savingAs=false,saveAsTicket=null,choosingSaveAs=false,closeCheck=false,pendingRequested=false,pendingRunning=false,openingOperation;
Object.defineProperty(window,'EODesktopState',{value:(lock=true)=>{
 if(lock)closeCheck=true;
 const position=window.EOLocalSession?.lastEditPosition?.();
 return {dirty:!!(controller&&(controller.isModified()||controller.hasPendingImages())),opening:opening||choosingSaveAs||!!controller?.isSaving?.()||!!lastOperation&&!['ready','warning','complete','error','cancelled'].includes(lastOperation.phase),...(position?{editLocation:{token:file.token,position}}:{})};
}});
Object.defineProperty(window,'EODesktopCancelOperation',{value:()=>{abort?.abort();openingOperation?.cancel();controller?.dispose();}});
// Markdown and plain text carry no language: proof them in the interface language without marking the document changed.
function plainTextLanguage(frame,main){
 try{
  const code=Number(frame.Common.util.LanguageInfo.getDefaultLanguageCode(info.language)),doc=main.api.WordControl&&main.api.WordControl.m_oLogicDocument;
  if(!code||!doc)return false;
  const lang=doc.GetStyles().Default.TextPr.Lang;
  if(lang.Val!==code){lang.Val=code;if(doc.RestartSpellCheck)doc.RestartSpellCheck();}
  return true;
 }catch{return false}
}
function blockDuringClose(event){if(closeCheck||info?.capture){event.preventDefault();event.stopImmediatePropagation()}}
for(const name of ['keydown','beforeinput','click','drop'])document.addEventListener(name,blockDuringClose,true);
let fontRefreshRequested=false,fontRefreshRunning=false,fontRefreshNotify=false;
let compactChrome,compactMode=false,showQuickAccess=true;
let info,operationBusy=false,backstage,recoveryBusy=false,pdfCompatibility,recoveryNotified=false,feedback,lastOperation,statusOperation;
const t=key=>info?.strings[key]||({recoveryFailed:'AutoRecover could not keep a recovery copy. Save your document manually.',pdfRecoveryOff:'AutoRecover is not available for PDF files. Save manually; these settings apply to Office files.',pdfAutomaticCopies:'Open unsupported PDFs as editable copies',pdfAutomaticCopiesNote:'For eligible PDFs, edits start in an unsaved copy. Some PDF features may not carry over; the original is never changed.',pdfDraftNotice:'Editing a copy. Saving creates a separate file; the original stays unchanged.',pdfCopyOffer:'This PDF can’t be saved in place. You can open a separate copy for supported edits.',pdfOpenCopyAction:'Save and open a copy',optionsSearch:'Search settings',appearance:'Interface theme',appearanceSystem:'Same as system',appearanceLight:'Light',appearanceDark:'Dark',appearanceCurrent:'Keep current theme',optionsSearchEmpty:'No matching settings.',optionsCategories:'Settings categories',optionsSaveRecovery:'Save and recovery',optionsPersonal:'Personal',autoRevealFullScreenTitleBar:'Reveal the compact title bar in full screen',autoRevealFullScreenTitleBarDesc:'On Linux/X11 with a custom title bar, move the pointer to the top edge or press Alt+Shift+F6. Press Escape to return to the document.',quickAccessCommands:'Quick Access buttons',quickAccessCommandsDesc:'Choose the buttons shown in the Quick Access toolbar.'})[key]||key;
$('message').querySelector('.eo-message-close').addEventListener('click',()=>{$('message').hidden=true;messageHeight();});
const status=(text,operationId)=>{statusOperation=operationId||null;const recovery=controller?.isRecoveryLocked?.()?'AutoRecover is disabled for this session because password protection was used':'';const message=[...new Set([text,recovery,frame?.EOComputerFontWarning].filter(Boolean))].join(' — ');const bar=$('message');if(bar.dataset.text!==message)bar.querySelector('[data-pdf-copy-offer]')?.remove();if(!message){bar.hidden=true;delete bar.dataset.text;messageHeight();return}if(bar.dataset.text===message)return;bar.dataset.text=message;bar.querySelector('.eo-message-text').textContent=message;bar.hidden=false;messageHeight();};
function messageHeight(){const bar=$('message');document.body.style.setProperty('--eo-message-height',bar.hidden?'0px':bar.offsetHeight+'px');}
let homeRefresh=0;
async function refreshHome(view){
 const home=$('home'),revision=++homeRefresh,data=await eoDesktop.home();
 if(revision!==homeRefresh||home.hidden)return;
 // A background refresh must keep the page the user is on when it completes,
 // not the page that was visible before asynchronous metadata reads.
 const active=view||home.querySelector('[aria-current="page"]')?.dataset.view||'home';
 EODesktopHome.render(home,{...data,...info},desktopAction,active);
}
async function returnHome(){
 try{
  let decision=await eoDesktop.returnHome();
  while(decision==='save'||decision==='save-as'){
   if(!await save(decision==='save-as'))return;
   decision=await eoDesktop.returnHome();
  }
  if(decision!==true)return;
  compactChrome?.dispose();compactChrome=null;pdfCompatibility?.dispose();pdfCompatibility=null;controller?.dispose();controller=null;feedback?.dispose();feedback=null;lastOperation=null;lastRecovery=null;editor?.destroyEditor();editor=null;file=null;frame=null;main=null;window.EOLocalSession=null;$('workspace').hidden=true;$('home').hidden=false;status('');await refreshHome('home');
 }catch(error){fail(error)}
}
function desktopAction(action,value){if(choosingSaveAs)return;return ({open:()=>run(()=>eoDesktop.choose()),new:()=>run(()=>eoDesktop.create(value)),envelope:()=>showMailing(value),labels:()=>showMailing(value,true),template:()=>run(()=>eoDesktop.template(value)),'personal-template-open':()=>run(()=>eoDesktop.personalTemplateOpen(value)),'personal-template-import':()=>eoDesktop.personalTemplateImport().catch(fail),'personal-template-remove':()=>eoDesktop.personalTemplateRemove(value).catch(fail),recent:()=>run(()=>eoDesktop.recent(value)),'recent-remove':()=>eoDesktop.removeRecent(value).then(()=>refreshHome()).catch(fail),'recents-clear':()=>eoDesktop.clearRecents().then(()=>refreshHome()).catch(fail),save:()=>save(),'save-as':()=>save(true),export:()=>exportCopy(),rename:()=>rename(value),pdf:()=>openPrint(false),print:()=>openPrint(true),'pdf-now':()=>pdf(false,undefined,value),'print-now':()=>pdf(true,undefined,value),help:()=>eoDesktop.help(),about:()=>eoDesktop.about(),quit:()=>eoDesktop.quit(),settings:()=>showOptions(), 'slide-design':()=>{const session=window.EOLocalSession;if(session?.win?.PE)window.EOSlideLayoutSuggestions?.open(session.win,session.api,{document,language:info.language,close:t('close'),allowed:()=>window.EOLocalSession===session&&!file?.readOnly&&!opening&&!operationBusy&&!closeCheck&&!choosingSaveAs})},fonts:()=>fontConsent(),'move-menu':()=>eoDesktop.moveMenu().catch(fail),close:()=>info?.capture?returnHome():eoDesktop.closeTab().catch(fail),home:()=>returnHome(),cancel:()=>abort?.abort()}[action]||(()=>{}))();}

const fail=(error,saveError=false)=>{if(EODesktopErrors.cancelled(error)){window.EOLocalFailure=null;status('');return}const reason=EODesktopErrors.message(error,info?.strings);window.EOLocalFailure=reason;status('');EOOfficeAlert.show(document,{message:reason,detail:typeof error==='string'?error:error?.reason||error?.message||'',error:error instanceof Error?error:null,strings:info?.strings,name:file?.name,diagnostics:saveError?()=>eoDesktop.copySaveDiagnostics().catch(()=>{}):null});};
function buttons(busy) {
  operationBusy=busy;compactChrome?.refresh();
  for(const button of $('home').querySelectorAll('button'))button.disabled=busy;
  if(!busy && pendingRequested)setTimeout(drainPending,0);
  if(!busy && fontRefreshRequested)setTimeout(refreshFonts,0);
}

function script(win,url){return new Promise((resolve,reject)=>{const element=win.document.createElement('script');element.src=url;element.onload=resolve;element.onerror=()=>reject(Error('Cannot load bundled editor asset'));win.document.head.appendChild(element)})}
const optionalScriptsByDocument=new WeakMap();
function optionalScript(win,url,ready){
 if(ready())return Promise.resolve();
 const doc=win.document;
 let pending=optionalScriptsByDocument.get(doc);
 if(!pending){pending=new Map();optionalScriptsByDocument.set(doc,pending);}
 if(pending.has(url))return pending.get(url);
 const task=script(win,url).then(()=>{
  if(win.document!==doc||!ready())throw Error('Bundled editor feature is unavailable');
 }).finally(()=>pending.delete(url));
 pending.set(url,task);return task;
}
function loadPdfClient(win){
 return optionalScript(win,'/example/local-assets/sdkjs/common/clientpdf/clientpdf.js',()=>typeof win.AscCommon?.ClientPdf?.build==='function');
}
async function loadDesktopPdf(win,format){
 await loadPdfClient(win);
 // Word's client chooses and lazily loads its own backend; eagerly inserting
 // wasm-pdf.js here meant the first Wasm Word export loaded the same script twice.
 if(format!=='docx'&&format!=='odt')await optionalScript(win,'/example/local-assets/sdkjs/common/clientpdf/wasm-pdf.js',()=>typeof win.EOWasmPdf?.Writer==='function');
 await optionalScript(win,'/example/local-assets/sdkjs/common/desktop/pdf.js',()=>typeof win.EODesktopPdf==='function');
}
async function buildLocalPdf(api,_format,downloadOptions,signal){
 const win=frame;
 await loadPdfClient(win);
 return win.AscCommon.ClientPdf.build(api,Object.assign({},downloadOptions,{signal:signal}));
}
async function encodeMarkdown(win,api){
 await optionalScript(window,'/markdown-writer.js',()=>typeof window.EOMarkdownWriter?.emit==='function');
 const writer=window.EOMarkdownWriter;
 return new win.TextEncoder().encode(writer.emit(writer.extract(win,api)));
}
async function chooseMailMergeRecipients(){
 if(!file||operationBusy||choosingSaveAs)return null;
 const selectedFile=file,selectedController=controller;
 choosingSaveAs=true;buttons(true);
 try{
  const result=await eoDesktop.mailMergeRecipients(file.token);
  return file===selectedFile&&controller===selectedController?result:null;
 }finally{
  choosingSaveAs=false;buttons(false);
  if(pendingRequested)setTimeout(drainPending,0);
  if(fontRefreshRequested)setTimeout(refreshFonts,0);
 }
}
const openPerformance=(stage,durationMs,outcome='ok')=>{perfSend('sdkjs',stage,durationMs,{outcome});void eoDesktop.openPerformance({stage,durationMs,outcome}).catch(()=>{});};
async function recent(){if(!$('home').hidden)await refreshHome();}

async function installFonts(win,waitForIndex=false,isCurrent=()=>true,api) {
  // A renderer owns one document view; keep startup state attached to that exact engine.
  const pendingByView=installFonts.pendingByView ||= new WeakMap();
  const pending=pendingByView.get(win);
  const clearPending=()=>pending?.cancel();
  const LF=win.Common?.ElixirLocalFonts;
  if(!LF)throw Error('Bundled local font interface missing');
  const allowed=await eoDesktop.fontPermission();if(!isCurrent())return false;
  LF.setConsent(allowed);win.EOComputerFontWarning=null;
  if(!allowed){clearPending();LF.setStatus('off');if(pending)status('');return false;}
  if(pending?.failed&&!LF.engineReady?.()){LF.setConsent(false);LF.setStatus('error');win.EOComputerFontWarning=t('fontFailed');status('');return false;}
  // A ready engine may use the remaining attempt immediately on a notification.
  // Initial, post-open and later/deadline work share one three-attempt budget.
  if(pending?.failed){clearPending();return installFonts(win,waitForIndex,isCurrent,api);}
  if(pending?.attempts>=3){
    if(!pending.expired){LF.setStatus('loading');return false;}
    pending.failed=true;pending.stop();LF.setConsent(false);LF.setStatus('error');win.EOComputerFontWarning=t('fontFailed');status('');return false;
  }
  if(pending?.retried&&!pending.expired&&!LF.engineReady?.()){LF.setStatus('loading');return false;}
  if(pending){pending.retried=true;pending.attempts++;}
  try{
    if(!LF.desktopPolicy){
      await script(win,'/font-resolver.js');await script(win,'/computer-fonts.js');
      const index=await eoDesktop.fontIndex(!waitForIndex,!waitForIndex);
      if(!isCurrent())return false;
      if(!await eoDesktop.fontPermission()){if(isCurrent()){clearPending();LF.setConsent(false);LF.setStatus('off');}return false;}
      if(!isCurrent())return false;
      if(!index){LF.setConsent(false);LF.setStatus('loading');return false;}
      win.EOComputerFonts.install(index);
      // Install eligible families and ranges before document symbol scanning.
      await LF.readList();if(!isCurrent())return false;
      if(!await eoDesktop.fontPermission()){if(isCurrent()){clearPending();LF.setConsent(false);LF.setStatus('off');}return false;}
      if(!isCurrent())return false;
      const added=LF.register();
      // A late inventory arrives after the SDK initialized the font selector.
      if(api?.sync_InitEditorFonts && added?.length)api.sync_InitEditorFonts(LF.guiFonts(added));
    }
    clearPending();if(pending)status('');
    return true;
  }catch(error){
    // Optional discovery must not prevent opening a document with the packaged fonts.
    if(!isCurrent())return false;
    if(error?.message==='Font engine is not ready'&&!pending?.expired){
      LF.setStatus('loading');win.EOComputerFontWarning=null;status('');
      if(!pending){
        const state={retried:false,expired:false,attempts:1,timer:null};
        let observer;
        state.stop=()=>{
          clearTimeout(state.timer);observer?.disconnect();
          for(const view of [win,window])for(const event of ['pagehide','unload'])view.removeEventListener?.(event,state.cancel);
        };
        state.cancel=()=>{state.stop();pendingByView.delete(win);};
        for(const view of [win,window])for(const event of ['pagehide','unload'])view.addEventListener?.(event,state.cancel,{once:true});
        // Replacing/removing the editor iframe must release its captured window.
        if(typeof MutationObserver==='function'&&win.frameElement?.ownerDocument?.documentElement){
          observer=new MutationObserver(()=>{if(!win.frameElement?.isConnected)state.cancel();});
          observer.observe(win.frameElement.ownerDocument.documentElement,{childList:true,subtree:true});
        }
        pendingByView.set(win,state);fontRefreshRequested=true;
        // One deadline notification, not recurring polling. Save/open/close guards
        // retain it until the current document can safely refresh.
        state.timer=setTimeout(()=>{
          state.expired=true;
          if(frame!==win){state.cancel();return;}
          fontRefreshRequested=true;
          if(window.EOLocalSession?.win===win)return refreshFonts();
        },30000);
      }
      return false;
    }
    if(error?.message==='Font engine is not ready'&&pending?.expired){pending.failed=true;pending.stop();}else clearPending();
    LF.setConsent(false);LF.setStatus('error');win.EOComputerFontWarning=t('fontFailed');status('');
    return false;
  }
}

// Keep readiness notifications across opening, native choices and save/close checks.
async function refreshFonts(){
  if(!fontRefreshRequested||fontRefreshRunning||opening||operationBusy||choosingSaveAs||closeCheck)return;
  const session=window.EOLocalSession;
  fontRefreshRequested=false;
  if(!session)return;
  const current=()=>window.EOLocalSession===session && frame===session.win && file===session.file && controller===session.controller;
  const usable=()=>current()&&!opening&&!operationBusy&&!closeCheck&&!choosingSaveAs;
  // Font discovery is optional: never take the save/AutoRecover operation lock.
  fontRefreshRunning=true;
  try{
    const LF=session.win.Common.ElixirLocalFonts;
    if(!await installFonts(session.win,true,usable,session.api)){
      if(current()&&!usable()){fontRefreshRequested=true;return;}
      fontRefreshNotify=false;return false;
    }
    if(!usable()){if(current())fontRefreshRequested=true;return;}
    await LF.enable(session.api);
    if(!current())return false;
    const allowed=await eoDesktop.fontPermission();
    if(!current())return false;
    if(!allowed){LF.setConsent(false);LF.setStatus('off');fontRefreshNotify=false;return false;}
    if(!usable()){fontRefreshRequested=true;return;}
    if(fontRefreshNotify){fontRefreshNotify=false;status(t('fontUse'));}
    return true;
  }catch(error){
    fontRefreshNotify=false;
    if(current()){session.win.EOComputerFontWarning=t('fontFailed');status('');}
    return false;
  }finally{
    fontRefreshRunning=false;
    if(fontRefreshRequested&&!opening&&!operationBusy&&!choosingSaveAs&&!closeCheck)setTimeout(refreshFonts,0);
  }
}

async function drainPending(){
  if(!pendingRequested||pendingRunning||opening||operationBusy||choosingSaveAs||closeCheck)return;
  pendingRequested=false;pendingRunning=true;
  try{const selected=await eoDesktop.initial();if(selected?.morePending)pendingRequested=true;await run(async()=>selected?.token?selected:null)}
  finally{pendingRunning=false;if(pendingRequested)setTimeout(drainPending,0)}
}
// Reuse code, not converter instances or their document file systems. The
// renderer keeps at most one module briefly, keyed to the pinned runtime URL.
let recentConverterModule=null,recentConverterExpiry;
function legacyConverterWorker(WorkerType,runtime,options){
 const worker=new WorkerType('/example/local-assets/sdkjs/common/desktop/legacy-worker.js',options);
 if(typeof MessageChannel!=='function'||typeof runtime!=='string'||!runtime)return worker;
 try{
  const entry=recentConverterModule;
  if(entry?.runtime===runtime){
   worker.postMessage({type:'eo-converter-compiled-module',runtime,compiled:entry.compiled});
  }else{
   const {port1,port2}=new MessageChannel();
   const release=()=>port1.close();
   const deadline=setTimeout(release,15000);
   port1.onmessage=({data})=>{
    clearTimeout(deadline);release();
    if(data?.runtime!==runtime||!(data.compiled instanceof WebAssembly.Module))return;
    clearTimeout(recentConverterExpiry);recentConverterModule={runtime,compiled:data.compiled};
    recentConverterExpiry=setTimeout(()=>{recentConverterModule=null;},120000);
   };
   worker.postMessage({type:'eo-observe-converter-compile'},[port2]);
  }
 }catch{/* A browser without module cloning can compile locally as before. */}
 return worker;
}
async function warmEditor() {
  if(opening||editor||frame||window.EOLocalSession)return false;
  opening=true;window.EOLocalFailure=null;abort=new AbortController();
  let preparedWorker;
  try{
    const runtime=await eoDesktop.warmRuntime();
    eoDesktop.perfTrace({phase:'warm-editor',name:'worker-start',ms:0});preparedWorker=legacyConverterWorker(Worker,runtime);
    preparedWorker.postMessage({prepare:true,runtime});
    const kind='word';eoDesktop.perfTrace({phase:'warm-editor',name:'editor-start',ms:0});
    $('home').hidden=true;$('workspace').hidden=false;
    await new Promise((resolve,reject)=>{
      editor=new DocsAPI.DocEditor('editor',{documentType:kind,type:'desktop',width:'100%',height:'100%',
        editorConfig:{mode:'view',lang:info.language,...(info.region?{region:info.region}:{}),user:{id:'local',name:''},customization:{elixirLocal:true,autosave:false,forcesave:false,plugins:false,macros:false,features:{featuresTips:false}},coEditing:{mode:'strict',change:false}},
        events:{onAppReady:async()=>{
          if(controller)return;
          try{
            eoDesktop.perfTrace({phase:'warm-editor',name:'app-ready',ms:0});frame=document.querySelector('#workspace iframe').contentWindow;
            await Promise.all([
              script(frame,'/example/local-assets/sdkjs/common/clientpdf/wasm-fonts.js'),
              script(frame,'/example/local-assets/sdkjs/common/wasm-convert/api.js'),
              frame.Common?.ElixirLocal?Promise.resolve():new Promise((resolve,reject)=>frame.require(['common/main/lib/elixir-local/Controller'],resolve,reject))
            ]);
            Object.assign(frame.EOWasmConvert.formats,{doc:66,xls:258,ppt:130,rtf:68,txt:69,md:92,markdown:92,docm:75,dotx:76,csv:260,xlsm:261,xltx:262,ppsx:132,potx:135});
            eoDesktop.perfTrace({phase:'warm-editor',name:'imports-done',ms:0});main=frame.DE.getController('Main');
            frame.Common.ElixirLocal.prepare(main.api,main,{mailMerge:true});
            await installFonts(frame,true,()=>frame===document.querySelector('#workspace iframe')?.contentWindow,main.api);
            eoDesktop.perfTrace({phase:'warm-editor',name:'fonts-done',ms:0});window.EOWarmEditor={worker:preparedWorker,runtime,frame,main,kind};eoDesktop.perfTrace({phase:'warm-editor',name:'warm-editor-ready',ms:0});void eoDesktop.warmReady();
            resolve();
          }catch(error){reject(error)}
        },onError:event=>{eoDesktop.perfTrace({phase:'warm-editor',name:'error-event',ms:0,meta:{event:JSON.stringify(event)}});reject(Error(event.data?.errorDescription||'Local editor failed'))}}
      });
    });
    return true;
  }catch(error){
    eoDesktop.perfTrace({phase:'warm-editor',name:'failure',ms:0,meta:{error:String(error),stack:error&&error.stack}});
    preparedWorker?.terminate();
    editor?.destroyEditor();editor=null;frame=null;main=null;window.EOWarmEditor=null;
    $('home').hidden=false;$('workspace').hidden=true;
    return false;
  }finally{opening=false}
}
function openInputBuffer(bytes) {
  // Full-span IPC input already belongs to this renderer. If a caller passes a
  // slice or a shared view, copy just the file range into editor-owned memory.
  return bytes instanceof Uint8Array&&bytes.buffer instanceof ArrayBuffer&&
    bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:new Uint8Array(bytes).buffer;
}
async function awaitPdfEditorUser(editor,signal){
 // The PDF frame signals onAppReady before it receives its editor settings.
 // Avoid relying on the optional module loads to give that message time to arrive.
 const deadline=performance.now()+5000;
 for(;;){
  if(signal?.aborted)throw Object.assign(Error('Opening cancelled'),{name:'AbortError',code:'cancelled'});
  if(editor.appOptions?.user?.id)return;
  if(performance.now()>=deadline)throw Error('The PDF editor did not finish starting.');
  await new Promise(resolve=>setTimeout(resolve,16));
 }
}
async function open(selected,{copyCandidate=false,fallback=null}={}) {
  if(!selected||opening)return;
  let nextDraft,nextOriginal,retryOriginal;
  opening=true;recoveryNotified=false;buttons(true);window.EOLocalFailure=null;window.EOLocalSession=null;abort=new AbortController();
  let preparedWorker,idleWorker;
  const cancelPreparation=()=>{preparedWorker?.terminate();preparedWorker=null;idleWorker?.terminate();idleWorker=null};
  abort.signal.addEventListener('abort',cancelPreparation,{once:true});
  try {
    const warm=window.EOWarmEditor;window.EOWarmEditor=null;idleWorker=warm?.worker;
    // Do not keep the startup payload on the long-lived tab/session descriptor.
    let {bytes:openBytes,...selection}=selected;selected=null;
    const format=selection.format,kind={pdf:'pdf',docx:'word',odt:'word',xlsx:'cell',ods:'cell',pptx:'slide',odp:'slide'}[format];
    const warmUsable=!!warm?.frame&&warm.kind===kind&&warm.frame===document.querySelector('#workspace iframe')?.contentWindow;
    // The preparation worker lives in this renderer, not in the Word iframe. It
    // has only compiled the matching converter; a spreadsheet or slide can use it
    // after replacing the warm Word UI. Never keep it for PDF or a different runtime.
    if(!kind||format==='pdf'||warm?.runtime!==selection.runtime){idleWorker?.terminate();idleWorker=null;}
    if(!kind)throw Error('Unsupported local format');
    if(!warmUsable){
      compactChrome?.dispose();compactChrome=null;pdfCompatibility?.dispose();pdfCompatibility=null;controller?.dispose();controller=null;editor?.destroyEditor();
    }
    file=selection;feedback?.dispose();lastOperation=null;feedback=EOOperationFeedback.mount(document,document.body,info.strings,{diagnostics:()=>eoDesktop.copySaveDiagnostics(),open:id=>run(()=>eoDesktop.savedOpen(id)),show:id=>eoDesktop.savedShow(id),error:operationEvent,cancel:id=>{if(lastOperation?.id===id&&EOOperationFeedback.canCancel(lastOperation))abort?.abort();}});feedback.reset(file.token);
    const openingTracker=Common.ElixirLocalOperation.create(operationEvent,file.token,'desktop-open');openingOperation=openingTracker.begin('open',{name:file.name});
    // Known blank seeds open immediately; ordinary documents still paint the opening feedback first.
    if(!file.blankStart)await EOOperationFeedback.paint(window);
    const timings={selected:performance.now()};
    // Compile for this opening while the editor UI loads; never reuse a document FS.
    if(abort.signal.aborted)throw Object.assign(Error('Opening cancelled'),{name:'AbortError',code:'cancelled'});
    if(file.format!=='pdf'){openingOperation.phase('loading-runtime');
      if(idleWorker){preparedWorker=idleWorker;idleWorker=null;}
      else{preparedWorker=legacyConverterWorker(Worker,file.runtime);preparedWorker.postMessage({prepare:true,runtime:file.runtime});}
    }
    $('home').hidden=true;$('workspace').hidden=false;status(t('open')+' '+EOOperationFeedback.isolate(file.name)+'…');
    const authorName=await eoDesktop.author();
    const initialize=async()=>{
      if(controller)return;
      try {
        timings.appReady=performance.now();if(!warmUsable)openPerformance('renderer-ready',timings.appReady-timings.selected);openingOperation.phase('initializing');frame=warmUsable?warm.frame:document.querySelector('#workspace iframe').contentWindow;
        const needsConverter=kind!=='pdf'||!!(file.sourceFormat&&file.sourceFormat!==format);
        if(warm?.frame!==frame)await Promise.all([
        ...(needsConverter?[
          script(frame,'/example/local-assets/sdkjs/common/clientpdf/wasm-fonts.js'),
          script(frame,'/example/local-assets/sdkjs/common/wasm-convert/api.js')
        ]:[]),
        frame.Common?.ElixirLocal?Promise.resolve():new Promise((resolve,reject)=>frame.require(['common/main/lib/elixir-local/Controller'],resolve,reject))
        ]);
        timings.imports=performance.now();if(!warmUsable)openPerformance('sdk-load',timings.imports-timings.appReady);
        // PDF opens, annotation saves, and printing use the PDF engine directly.
        if(needsConverter){
          const NativeWorker=frame.Worker;
          frame.Worker=function(url,options){
            const parsed=new frame.URL(url,frame.location.href);
            if(parsed.pathname.endsWith('/wasm-convert/worker.js')){
              if(preparedWorker){const worker=preparedWorker;preparedWorker=null;return worker}
              return legacyConverterWorker(NativeWorker,file.runtime,options);
            }
            return new NativeWorker(url,options);
          };
          frame.Worker.prototype=NativeWorker.prototype;
          Object.assign(frame.EOWasmConvert.formats,{doc:66,xls:258,ppt:130,rtf:68,txt:69,md:92,markdown:92,docm:75,dotx:76,csv:260,xlsm:261,xltx:262,ppsx:132,potx:135});
          const convert=frame.EOWasmConvert.convert;
          frame.EOWasmConvert.convert=async function(input,source,target,options){if(source==='docx'&&target==='md')return encodeMarkdown(frame,main.api);return convert.call(frame.EOWasmConvert,input,source,target,options)};
        }
        if(warm?.frame!==frame)await EODesktopAI(frame);
        if(warm?.frame!==frame){const fontsAt=performance.now();await installFonts(frame);openPerformance('font-install',performance.now()-fontsAt);}
        if(warm?.frame!==frame)main=(kind==='word'?frame.DE:kind==='cell'?frame.SSE:kind==='pdf'?frame.PDFE:frame.PE).getController('Main');
        if(kind==='pdf')await awaitPdfEditorUser(main,abort.signal);
        if(warm?.frame!==frame)frame.Common.ElixirLocal.prepare(main.api,main,{mailMerge:true});
        if(kind==='slide'){
          frame.EODesktopMedia={
            IsSupportMedia:()=>true,
            OpenFilenameDialog:async(kind,_flags,done)=>{
              const selected=await eoDesktop.mediaChoose(kind);
              done(selected?selected.filename:null);
            },
            LocalFileGetImageUrl:async filename=>(await eoDesktop.mediaUrl(filename)).replaceAll('#','%23'),
            AddVideo:async(filename,done)=>{
              done(await eoDesktop.mediaUrl(filename),filename);
            },
            AddAudio:async(filename,done)=>{
              done(await eoDesktop.mediaUrl(filename),filename);
            }
          };
        }
        main.loadDocument({doc:{fileType:format,title:file.name,url:'_offline_',key:'local-'+crypto.randomUUID(),permissions:{edit:kind!=='pdf'&&!file.readOnly,comment:true,fillForms:true,download:true,print:kind!=='pdf',chat:false}}});
        controller=frame.Common.ElixirLocal.install(main.api,{format,name:file.name,lang:info.language,pdfStrings:info.strings,saveAcknowledgesOriginal:kind==='pdf',operationScope:file.token,onOperation:operationEvent,beforeOperationWork:()=>EOOperationFeedback.paint(window),onExport:exportOutput,buildPdf:buildLocalPdf,chooseMailMergeRecipients:chooseMailMergeRecipients,getSignal:()=>abort.signal,
        onSave:async (bytes,protection)=>{
        if(file.sourceFormat==='md'&&!savingAs){
        const markdown=await encodeMarkdown(frame,main.api);
        const saved=await nativeWrite(()=>eoDesktop.saveSource(file.token,markdown,lastOperation?.id),file.token,lastOperation?.id);
        file.name=saved.name;setDocumentName(saved.name);file.recoveryVersion=saved.recoveryVersion;window.EOLastSave=saved;return outputOutcome(saved);
        }
        const saved=await nativeWrite(()=>eoDesktop.save(file.token,bytes,savingAs,protection,lastOperation?.id,saveAsTicket),file.token,lastOperation?.id);file.name=saved.name;setDocumentName(saved.name);file.recoveryVersion=saved.recoveryVersion;window.EOLastSave=saved;if(saved.reopen)setTimeout(function again(){if(opening||operationBusy)return void setTimeout(again,200);run(()=>eoDesktop.reopenSaved(file.token))},200);return outputOutcome(saved)},
        onProtectionLock:async()=>{const locked=await eoDesktop.passwordLock(file.token);file.recoveryVersion=locked.recoveryVersion;status('AutoRecover is disabled for this session because password protection was used');},
        onBeforeSave:()=>{abort=new AbortController();buttons(true)},onAfterSave:()=>{buttons(false);updateDirty().catch(fail)},
        onError:fail});
        // a PDF has no editor print panel here (permissions.print is false): the quick access Print button asks for the native print
        if(kind==='pdf')frame.Common.NotificationCenter.on('eo:native-print',()=>openPrint(true));
        let input=openInputBuffer(openBytes);openBytes=null;
        if(!input.byteLength&&['txt','csv'].includes(file.sourceFormat))input=new Uint8Array([10]).buffer;
        if(file.sourceFormat && file.sourceFormat!==format)input=(await frame.EOWasmConvert.convert(new frame.Uint8Array(input),file.sourceFormat,format,{signal:abort.signal,onProgress:openingOperation.progress})).buffer;
        timings.beforeConvert=performance.now();const stats=await controller.open(input,openingOperation);
        if(copyCandidate&&!controller.canSave())throw Error('The generated PDF copy cannot be edited safely.');
        // Try an in-memory copy only for the supported catalog fallback. Keep
        // the original input until the replacement has passed the same writer gate.
        if(kind==='pdf'&&file.autoPdfDraft&&!copyCandidate&&!info.capture&&
          stats?.policy?.reason==='unsupported-catalog'&&input.byteLength<=64*1024*1024){
          try{
            const bytes=await controller.serialize();
            if(bytes?.byteLength&&bytes.byteLength<=64*1024*1024&&!abort.signal.aborted){
              nextOriginal={...file,bytes:new Uint8Array(input),autoPdfDraft:false};
              nextDraft={...file,name:file.name.replace(/\.pdf$/i,'')+'-copy.pdf',bytes,temporary:false,autoPdfDraft:false};
              openingOperation.finish({kind:'opened'});return;
            }
          }catch{/* The existing original preview and explicit copy action are still available. */}
        }
        input=null;timings.contentReady=performance.now();
        if(kind==='word'&&['md','markdown','txt'].includes(file.sourceFormat))plainTextLanguage(frame,main);
        openPerformance('document-convert',timings.contentReady-timings.beforeConvert);
        for(const [stage,key] of [['wasm-fetch','wasmFetchMs'],['wasm-compile','wasmCompileMs'],['wasm-instantiate','wasmInstantiateMs']])if(Number.isFinite(stats?.[key]))openPerformance(stage,stats[key],stats.wasmCached&&stage!=='wasm-instantiate'?'skipped':'ok');
        if(kind==='pdf'){
          await optionalScript(window,'/pdf-compat.js',()=>typeof window.EODesktopPdfCompatibility==='function');
          pdfCompatibility=window.EODesktopPdfCompatibility(frame,main,info.strings,status,file.newPdfForm?{
            workspace:$('workspace'),canAdd:()=>!opening&&!operationBusy&&!choosingSaveAs&&!closeCheck&&controller?.canSave(),
            changed:()=>updateDirty().catch(fail)
          }:undefined);
        }
        main.api.asc_registerCallback('asc_onDocumentModifiedChanged',()=>{updateDirty().catch(fail)});
        for(const name of ['keydown','beforeinput','click','drop'])frame.document.addEventListener(name,blockDuringClose,true);
        frame.document.addEventListener('dragover',event=>{if(event.dataTransfer?.types.includes('Files'))event.preventDefault()},true);
        frame.document.addEventListener('drop',drop,true);
        // F6 moves focus to the status-bar message (Office convention); Escape in it returns to the document.
        frame.document.addEventListener('keydown',event=>{if(event.key==='F6'&&!event.ctrlKey&&!event.altKey&&!event.shiftKey&&feedback?.focus()){event.preventDefault();event.stopPropagation();}},true);
        if(file.recovered||file.newContent){
        // Staged or recovered content has no saved destination; keep it dirty across SDK recalculation.
        frame.AscCommon.History.ForceSave=true;main.api.SetDocumentModified(true);
        }
        EOAppearance.applyIcons(window,frame);
        await updateDirty();backstage=await EODesktopBackstage(frame,main,info,desktopAction);
        compactChrome=EOCompactChrome.create({win:frame,main,bridge:eoDesktop,isBusy:()=>opening||operationBusy||choosingSaveAs||closeCheck,
         onPreferenceError:fail,extraActions:info.capture?{}:{'save-as':{label:t('saveAs'),run:()=>chooseExport()},print:{label:t('print'),run:()=>openPrint(true)}}});
        compactChrome.configure(compactMode);await applyQuickAccess(true);
        frame.requestAnimationFrame(()=>frame.requestAnimationFrame(()=>openPerformance('first-paint',performance.now()-timings.contentReady)));
        // Report readiness only after the native file actions have been installed.
        openPerformance('document-ready',performance.now()-timings.selected);
        const lastEditPosition=kind==='word'&&!file.readOnly&&!info.capture&&
          (!file.sourceFormat||file.sourceFormat===format)?window.EOEditLocation?.watch(frame,main.api,file.editLocation):undefined;
        window.EOLocalSession={controller,format,stats,api:main.api,file,win:frame,timings,editableMs:performance.now(),lastEditPosition};
        if(format==='docx'&&(!file.sourceFormat||file.sourceFormat==='docx')&&!file.readOnly&&!info.capture){
          const session=window.EOLocalSession,allowed=()=>window.EOLocalSession===session&&!file?.readOnly&&!opening&&!operationBusy&&!closeCheck&&!choosingSaveAs;
          void optionalScript(window,'/ris-import.js',()=>typeof window.EORisImport?.mount==='function').then(()=>{
            if(window.EOLocalSession===session)window.EORisImport.mount(session.win,session.api,{document,language:info.language,allowed});
          }).catch(()=>{});
        }
        if(kind!=='pdf'&&!file.readOnly&&!info.capture){
          const session=window.EOLocalSession;
          window.EODrawShortcut?.mount(frame,kind,()=>window.EOLocalSession===session&&!file.readOnly&&!main.api.isViewMode&&
            !opening&&!closeCheck&&!operationBusy&&!choosingSaveAs&&!document.querySelector('dialog[open]'));
        }
        if(kind==='word'&&!file.readOnly&&!info.capture){
          const session=window.EOLocalSession;
          try{window.EOWordCompletion?.mount(frame,main.api,{language:info.language,allowed:()=>window.EOLocalSession===session&&!file.readOnly&&!opening&&!closeCheck&&!operationBusy&&!choosingSaveAs})}catch{}
        }
        if(copyCandidate){
         const staged=await eoDesktop.beginPdfDraft(file.token);file.name=staged.name;
         status(t('pdfDraftNotice'));
        }else if(kind==='pdf'&&!controller.canSave()&&stats?.policy?.reason==='unsupported-catalog'&&!info.capture)showPdfCopyOffer();
        else status(kind==='pdf'&&!controller.canSave()?controller.readOnlyMessage():file.readOnly?t('readOnlySave'):'');
        if(file.temporary){
        status(t('temporaryLocation'));
        const saveAsButton=document.createElement('button');
        saveAsButton.type='button';saveAsButton.textContent=t('saveAs');
        saveAsButton.addEventListener('click',()=>save(true));
        $('message').append(' ',saveAsButton);
        }
        openingOperation.finish({kind:'opened'});
      } catch(error){throw error}
    };
    if(warmUsable)await initialize();
    else await new Promise((resolve,reject)=>{
      editor=new DocsAPI.DocEditor('editor',{documentType:kind,type:'desktop',width:'100%',height:'100%',
        editorConfig:{mode:file.readOnly?'view':'edit',lang:info.language,...(info.region?{region:info.region}:{}),user:{id:'local',name:authorName},customization:{elixirLocal:true,autosave:false,forcesave:false,plugins:false,macros:false,features:{featuresTips:false},...(info.measurementUnit?{unit:info.measurementUnit}:{})},coEditing:{mode:'strict',change:false}},
        events:{...(!info.capture&&!file.temporary?{onRequestRename:()=>{}}:{}),onAppReady:()=>initialize().then(resolve,reject),onError:event=>reject(Error(event.data?.errorDescription||'Local editor failed'))}
      });
    });
  } catch(error){
    if(copyCandidate&&fallback&&!abort.signal.aborted)retryOriginal=fallback;
    else openingOperation?.fail(error);
    compactChrome?.dispose();compactChrome=null;pdfCompatibility?.dispose();pdfCompatibility=null;controller?.dispose();controller=null;feedback?.dispose();feedback=null;lastOperation=null;lastRecovery=null;editor?.destroyEditor();editor=null;file=null;frame=null;main=null;window.EOLocalSession=null;
    if(!retryOriginal){$('workspace').hidden=true;$('home').hidden=false;await refreshHome();fail(error);}
  }finally{abort.signal.removeEventListener('abort',cancelPreparation);cancelPreparation();opening=false;openingOperation=null;buttons(false);recent().catch(fail)}
  if(retryOriginal)return open(retryOriginal);
  if(nextDraft&&!abort.signal.aborted)return open(nextDraft,{copyCandidate:true,fallback:nextOriginal});
}
window.addEventListener('eo:backstage-visibility',event=>feedback?.obscure(event.detail));
window.addEventListener('eo:saved-open',event=>run(()=>eoDesktop.savedOpen(event.detail)));
function operationEvent(event){if(event.scope!==file?.token||lastOperation&&event.phase!=='preparing'&&event.id!==lastOperation.id)return;if(file.blankStart&&event.kind==='open'&&('completed' in event||'total' in event)){event={...event};delete event.completed;delete event.total;}if(event.phase==='error')event={...event,reason:EODesktopErrors.message(event.reason,info?.strings)};lastOperation=event;if(['ready','warning','complete','error','cancelled'].includes(event.phase)&&statusOperation===event.id)status('');if(event.phase==='error')fail(event,!['open','print'].includes(event.kind));feedback?.update(event);backstage?.operation?.(event);window.dispatchEvent(new CustomEvent('eo:local-operation',{detail:event}));}
function outputOutcome(saved,print=false){
 if(!saved)return {kind:'cancelled'};
 if(print){if(saved.printed)return {kind:'print-started'};if(saved.reason&&!['cancelled','canceled','Print job cancelled','Print job canceled'].includes(saved.reason))throw Error(saved.reason);return {kind:'cancelled'};}
 return {...saved,kind:'saved',committed:true};
}
async function nativeWrite(run,scope,id) {
 const signal=abort?.signal;
 const cancel=()=>{if(typeof id==='string')void eoDesktop.cancelWrite(scope,id).catch(()=>{});};
 if(signal?.aborted)throw Object.assign(Error('Save cancelled'),{name:'AbortError',code:'cancelled'});
 signal?.addEventListener('abort',cancel,{once:true});
 try{return await run()}finally{signal?.removeEventListener('abort',cancel);}
}
async function exportOutput(bytes,target,options={},stats,protection){
 const print=target==='pdf'&&!!options.isPdfPrint;
 const saved=target==='pdf'
  ?await nativeWrite(()=>eoDesktop.pdf(file.token,bytes,print,!!options.allowPlainCopy,lastOperation?.id,saveAsTicket),file.token,lastOperation?.id)
  :await nativeWrite(()=>eoDesktop.export(file.token,bytes,target,protection,lastOperation?.id,saveAsTicket),file.token,lastOperation?.id);
 if(target==='pdf')window.EOLastPdf={...saved,stats:stats||{backend:'drawingfile'}};
 else window.EOLastExport=saved;
 return outputOutcome(saved,print);
}
const dirtyReports=new WeakMap();
async function updateDirty(){
 if(!controller||!file)return;
 const editorController=controller,token=file.token,modified=!!(editorController.isModified()||editorController.hasPendingImages());
 const previous=dirtyReports.get(editorController);
 if(previous?.token===token&&previous.modified===modified)return previous.pending;
 const report={token,modified};
 // The SDK may announce the same modification repeatedly on each keystroke.
 // Share only consecutive, identical reports. Undo/redo and pending-image
 // transitions still reach main immediately, even while a prior IPC is pending.
 report.pending=eoDesktop.state(token,modified).then(accepted=>{
  if(!accepted&&dirtyReports.get(editorController)===report)dirtyReports.delete(editorController);
  return accepted;
 },error=>{
  if(dirtyReports.get(editorController)===report)dirtyReports.delete(editorController);
  throw error;
 });
 dirtyReports.set(editorController,report);
 return report.pending;
}
async function run(select){if(opening||operationBusy)return;window.EOLocalFailure=null;buttons(true);try{await open(await select())}catch(error){fail(error)}finally{buttons(false)}}
async function save(as=false){
  if(!controller||choosingSaveAs)return false;if(operationBusy){status(lastOperation?EOOperationFeedback.label(lastOperation,info?.strings):t('opPreparing'));return false;}if(as)return chooseExport();window.EOLocalFailure=null;savingAs=as;
  try{await controller.save();await updateDirty();if(!controller.isModified())await eoDesktop.recoveryClear(file.token);return !controller.isModified()}catch(error){fail(error,true);return false}finally{savingAs=false}
}
function setDocumentName(name){
 main.api.documentTitle=name;main.api.DocInfo?.put_Title(name);const doc=main.document||main.appOptions.spreadsheet;if(doc)doc.title=name;main.onDocumentName(name);backstage?.setName();
}
async function rename(baseName){
 if(!controller||operationBusy)return;
 if(baseName!==undefined){
  const name=String(baseName).trim();
  if(!name)return;
  window.EOLocalFailure=null;buttons(true);
  try{
   const renamed=await eoDesktop.rename(file.token,name);Object.assign(file,renamed);
   setDocumentName(renamed.name);window.EOLastRename=renamed;await recoveryCopy();
  }catch(error){fail(error)}
  finally{buttons(false)}
  return;
 }
 window.EOLocalFailure=null;
 const label=backstage?.renameLabel||'Rename',box=modal(label),form=document.createElement('form'),fieldLabel=document.createElement('label'),input=document.createElement('input'),notice=document.createElement('p'),actions=document.createElement('div');
 box.className+=' desktop-rename';actions.className='desktop-dialog-actions';fieldLabel.textContent=label;fieldLabel.htmlFor='desktop-rename-name';
 input.type='text';input.id='desktop-rename-name';input.value=file.name.replace(/\.[^.]+$/,'');input.maxLength=200;input.setAttribute('aria-label',label);notice.setAttribute('role','status');form.append(fieldLabel,input,notice,actions);box.append(form);
 const button=document.createElement('button');button.type='submit';button.textContent=t('save');button.className='btn btn-primary';actions.append(button);
 form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(operationBusy)return;buttons(true);button.disabled=true;
  try{
   const renamed=await eoDesktop.rename(file.token,input.value);Object.assign(file,renamed);
   setDocumentName(renamed.name);window.EOLastRename=renamed;box.close();await recoveryCopy();
  }catch(error){notice.textContent=error.message;window.EOLocalFailure=error.message}
  finally{buttons(false);button.disabled=false}
 });
 modalButton(actions,t('cancel'),()=>box.close()).className='btn';input.focus();input.select();
}
function showPdfCopyOffer(){
 const session=controller,original=file;
 const current=()=>controller===session&&file===original;
 status(t('pdfCopyOffer'));
 const bar=$('message');
 if(bar.querySelector('[data-pdf-copy-offer]'))return;
 const action=document.createElement('button');
 action.type='button';action.className='btn eo-pdf-copy-offer';action.dataset.pdfCopyOffer='true';
 action.textContent=t('pdfOpenCopyAction');
 action.addEventListener('click',async()=>{
  if(!current()||opening||operationBusy||choosingSaveAs||closeCheck)return;
  const saved=await pdf(false);
  if(!current())return;
  const id=saved&&window.EOLastPdf?.artifactId;
  if(id){feedback?.dismiss();await run(()=>eoDesktop.savedOpen(id));}
  else if(!window.EOLocalFailure)showPdfCopyOffer();
 });
 bar.insertBefore(action,bar.querySelector('.eo-message-close'));messageHeight();
}
function exportCopy(){
 if(!controller||choosingSaveAs)return false;
 if(operationBusy){status(lastOperation?EOOperationFeedback.label(lastOperation,info?.strings):t('opPreparing'));return false;}
 return chooseExport(true);
}
async function chooseExport(copy=false){
 if(!controller||operationBusy||choosingSaveAs)return false;
 const selectedFile=file,selectedController=controller;
 choosingSaveAs=true;window.EOLocalFailure=null;
 try{
  const options=await eoDesktop.saveAsInfo(file.token);
  // An exported copy never rebinds the open document, so the document's own format is not offered for it.
  const formats=copy&&file.format!=='pdf'?options.formats.filter(item=>item.value!==file.format):options.formats;
  const format=options.nativeFormats?undefined:await EOFormatDialog.open({
   ...options,formats,defaultFormat:formats.some(item=>item.value===options.defaultFormat)?options.defaultFormat:formats[0]?.value,
   title:copy?t('exportTitle'):t('saveAs'),note:copy?t('exportNote'):undefined,label:t('saveFormat'),ok:copy?t('exportButton'):t('ok'),cancel:t('cancel'),language:info.language,
   dark:frame.document.body.className.includes('theme-type-dark'),
   accent:frame.getComputedStyle(frame.document.body).getPropertyValue('--background-accent-button').trim()});
  if(format===null)return false;
  // PDF goes through the print panel (page range or sheets, layout, scale, preview) like Print and Export as PDF.
  if(format==='pdf'&&file.format!=='pdf'&&frame?.Common?.NotificationCenter&&main?.appOptions?.canPrint){setTimeout(()=>openPrint(false),0);return false;}
  const selected=await eoDesktop.saveAsChoose(file.token,format,file.format==='pdf'&&!controller.canSave(),copy);
  if(!selected||file!==selectedFile||controller!==selectedController)return false;
  saveAsTicket=selected.ticket;
  return await exportAs(selected.format);
 }catch(error){fail(error,true);return false}
 finally{
  saveAsTicket=null;choosingSaveAs=false;
  await eoDesktop.saveAsCancel(selectedFile.token).catch(()=>{});
  if(pendingRequested)setTimeout(drainPending,0);
  if(fontRefreshRequested)setTimeout(refreshFonts,0);
 }
}
async function exportAs(format){
 if(!controller||operationBusy)return false;
 if(format==='pdf'&&(file.format!=='pdf'||!controller.canSave()))return pdf(false,saveAsTicket);
 if(format===file.format){
  savingAs=true;try{await (controller.saveAs?controller.saveAs():controller.save());await updateDirty();if(!controller.isModified())await eoDesktop.recoveryClear(file.token);return !controller.isModified()}catch(error){fail(error,true);return false}finally{savingAs=false}
 }
 buttons(true);abort=new AbortController();
 try{
  let saved;await controller.exportCopy(format,async (bytes,protection)=>{saved=await nativeWrite(()=>eoDesktop.export(file.token,bytes,format,protection,lastOperation?.id,saveAsTicket),file.token,lastOperation?.id);return outputOutcome(saved)});window.EOLastExport=saved;if(saved?.personalTemplateWarning)status(saved.personalTemplateWarning);return true;
 }catch(error){fail(error,true);return false}finally{buttons(false)}
}
// Office-style print preview panel of the editor (page range, sheets, scaling, margins...) for Office documents.
// Its Print and Save as PDF buttons come back through api.asc_Print / api.downloadAs as the "print-now" / "pdf-now" actions.
function openPrint(print=false){
  if(!controller||operationBusy)return;
  if(file.format==='pdf'||!frame?.Common?.NotificationCenter||!main?.appOptions?.canPrint)return pdf(print);
  // one panel, two entry points: the panel reads this once when it is shown (Print vs Export as PDF title and primary button)
  frame.Common.Utils?.InternalSettings?.set('eo-print-mode',print?'print':'pdf');
  frame.Common.NotificationCenter.trigger('file:print');
}
// The print panel passes the selected printer through the native options of the print request (asc_setNativeOptions), not as a top-level field.
function selectedPrinterName(printOptions){
  const nativeOptions=printOptions?.advancedOptions?.asc_getNativeOptions?.();
  // A plain object: web-apps sets it with asc_setNativeOptions({printer,...}) and sdkjs reads nativeOptions["pages"].
  const printer=nativeOptions?.["printer"];
  return typeof printer==='string'&&printer?printer:null;
}
function isPdfPrinterSelected(printOptions){
  return selectedPrinterName(printOptions)===frame?.EOPdfPrinterName&&!!frame?.EOPdfPrinterName;
}
async function pdf(print=false,ticket,printOptions){
  const pdfPrinter=isPdfPrinterSelected(printOptions);
  if(!controller||operationBusy)return;window.EOLocalFailure=null;buttons(true);abort=new AbortController();
  let operation,openAfter=null;
  try {
    operation=controller.beginOperation(print?'print':'pdf-export');
    await EOOperationFeedback.paint(window);
    status(t('pdf')+'…',operation.id);
    if(file.format!=='pdf')await loadDesktopPdf(frame,file.format);
    if(abort.signal.aborted)throw Object.assign(Error('PDF export cancelled'),{name:'AbortError',code:'aborted'});
    // The local snapshot barrier awaits queued picture decoding/insertion before drawing.
    if(file.format!=='pdf')await controller.snapshot();
    if(abort.signal.aborted)throw Object.assign(Error('PDF export cancelled'),{name:'AbortError',code:'aborted'});
    const plainCopy=await controller.confirmUnprotectedExport?.();
    const result=file.format==='pdf'?{bytes:await controller.serialize(operation),stats:{backend:controller.canSave()?'original-append':'drawingfile'}}:await frame.EODesktopPdf(main.api,file.format,{signal:abort.signal,onProgress:operation.progress,advancedOptions:printOptions?.advancedOptions});
    if(!['wasm','drawingfile','original-append'].includes(result.stats.backend))throw Error('Native local PDF export unavailable');
    if(abort.signal.aborted)throw Object.assign(Error('PDF export cancelled'),{name:'AbortError',code:'aborted'});
    operation.phase('awaiting-output');
    const saved=await nativeWrite(()=>eoDesktop.pdf(file.token,result.bytes,print&&!pdfPrinter,plainCopy,operation.id,ticket),file.token,operation.id);operation.finish(outputOutcome(saved,print&&!pdfPrinter));window.EOLastPdf={...saved,stats:result.stats};
    // Print panel "Open the PDF after export" (remembered, default off): open it instead of showing the status message.
    if(!print&&printOptions&&saved?.artifactId&&frame?.Common?.localStorage?.getBool('eo-pdf-open-after',false))openAfter=saved.artifactId;
    return !!saved;

  }catch(error){operation?.fail(error);fail(error,!print)}finally{buttons(false);if(openAfter)setTimeout(()=>{feedback?.dismiss();run(()=>eoDesktop.savedOpen(openAfter))},0)}
}
let lastRecovery=null;
// The editor's undo history tells whether the document changed since the last recovery copy: the same current
// history point at the same position means no edit, undo or redo happened. A .docx snapshot cannot be compared
// by bytes because it carries a new modification date each time. Recheck the content at least every 10 minutes.
const RECOVERY_REFRESH_MS=10*60*1000;
function historyMark(win){
 try{const h=win?.AscCommon?.History;if(!h||!Array.isArray(h.Points)||typeof h.Index!=='number')return null;return {point:h.Points[h.Index]||null,index:h.Index,length:h.Points.length};}catch{return null}
}
function recoveryUnchanged(last,token,version,mark,now){
 return !!(last&&mark&&last.mark&&last.token===token&&last.version===version&&last.mark.point===mark.point&&last.mark.index===mark.index&&last.mark.length===mark.length&&now-last.at<RECOVERY_REFRESH_MS);
}
async function recoveryDigest(snap){
 const view=part=>typeof part==='string'?new TextEncoder().encode(part):ArrayBuffer.isView(part)?new Uint8Array(part.buffer,part.byteOffset,part.byteLength):new Uint8Array(part||0);
 const parts=[snap.format||'',snap.bytes];for(const resource of snap.resources||[])parts.push(resource.path||'',resource.bytes);
 const views=parts.map(view),total=views.reduce((size,bytes)=>size+8+bytes.length,0);
 // Hash the length-framed snapshot in fixed chunks. The digest is only an
 // in-memory equality check; the stored recovery file and its SHA stay unchanged.
 const blockSize=1024*1024,block=new Uint8Array(Math.min(total,blockSize));
 const hashes=new Uint8Array(32*Math.ceil(total/blockSize)),header=new DataView(new ArrayBuffer(8));
 let used=0,hashed=0;
 const flush=async()=>{hashes.set(new Uint8Array(await crypto.subtle.digest('SHA-256',block.subarray(0,used))),hashed);hashed+=32;used=0};
 for(const bytes of views){
  header.setFloat64(0,bytes.length);
  for(const part of [new Uint8Array(header.buffer),bytes]){
   let offset=0;
   while(offset<part.byteLength){
    const take=Math.min(block.length-used,part.byteLength-offset);
    block.set(part.subarray(offset,offset+take),used);used+=take;offset+=take;
    if(used===block.length)await flush();
   }
  }
 }
 if(used)await flush();
 const hash=await crypto.subtle.digest('SHA-256',hashes);return [...new Uint8Array(hash)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
async function recoveryCopy(){
 if(!controller||file?.format==='pdf'||opening||operationBusy||choosingSaveAs||recoveryBusy||closeCheck||info.capture||controller.isRecoveryLocked?.()||!controller.isModified())return;
 recoveryBusy=true;const selected=file,local=controller,editorWindow=frame,version=file.recoveryVersion||0;
 try{
  const mark=historyMark(editorWindow);
  if(recoveryUnchanged(lastRecovery,selected.token,version,mark,Date.now()))return;
  const snap=await local.snapshot();
  const digest=await recoveryDigest(snap);
  if(lastRecovery&&lastRecovery.token===selected.token&&lastRecovery.version===version&&lastRecovery.digest===digest){lastRecovery.mark=mark;lastRecovery.at=Date.now();return;}
  const result=selected.format==='pdf'?snap.bytes:await editorWindow.EOWasmConvert.convert(snap.bytes,snap.format,selected.format,{resources:snap.resources});
  if(controller===local&&file===selected){await eoDesktop.recoverySave(selected.token,version,result);lastRecovery={token:selected.token,version,digest,mark,at:Date.now()};}
 }catch(error){await eoDesktop.recoveryFailure().catch(()=>{});if(!recoveryNotified){recoveryNotified=true;status(t('recoveryFailed'));}}finally{recoveryBusy=false}
}
function scheduleRecovery(){
 let timer;
 const schedule=async()=>{
  const options=await eoDesktop.recoveryOptions();
  timer=setTimeout(async()=>{if(options.enabled)await recoveryCopy();await schedule()},options.seconds*1000);
 };
 schedule().catch(fail);
 window.addEventListener('unload',()=>clearTimeout(timer),{once:true});
}
// Show Quick Access Toolbar: the host setting is applied to this document's editor; a change made in the editor (right-click menu) goes back to the host, which saves it and updates every window and tab.
async function applyQuickAccess(fresh){
 if(fresh){
  const options=await eoDesktop.windowOptions();
  showQuickAccess=options.showQuickAccess!==false;
  if(options.quickAccessCustomized)compactChrome?.setQuickCommands(options.quickAccessCommands);
 }
 compactChrome?.setQuickAccess(showQuickAccess);
 try{frame?.ElixirQuickAccess?.set(showQuickAccess,{host:true});}catch{}
 if(frame&&!frame.EOQuickAccessBound){
  frame.EOQuickAccessBound=true;
  frame.addEventListener('elixir:quickaccess',event=>{const visible=event.detail?.visible!==false;showQuickAccess=visible;compactChrome?.setQuickAccess(visible);eoDesktop.windowSettings({showQuickAccess:visible}).catch(fail);});
 }
}
let dialogSerial=0;
function modal(title){
 const box=document.createElement('dialog');box.className='desktop-options';
 const heading=document.createElement('h2');heading.id='desktop-dialog-title-'+(++dialogSerial);heading.textContent=title;box.setAttribute('aria-labelledby',heading.id);box.append(heading);
 document.body.append(box);box.addEventListener('close',()=>box.remove(),{once:true});box.showModal();return box;
}
function showMailing(sizes,labels=false){
 if(!Array.isArray(sizes)||!sizes.length||opening||operationBusy||closeCheck||info?.capture)return;
 const box=modal(t(labels?'labels':'envelope')),form=document.createElement('form'),hint=document.createElement('p');
 box.className+=' desktop-envelope';
 const label=(key,control)=>{const row=document.createElement('label'),span=document.createElement('span');span.textContent=t(key);row.append(span,control);form.append(row);};
 const size=document.createElement('select');
 for(const item of sizes){const option=document.createElement('option');option.value=item.id;option.textContent=item.label+' · '+item.dimensions;size.append(option);}
 const regional=labels?'a4-14':'dl';
 if(info.region&&!/-(?:US|CA)$/i.test(info.region)&&sizes.some(item=>item.id===regional))size.value=regional;
 label(labels?'labelSheet':'envelopeSize',size);
 const delivery=document.createElement('textarea'),sender=labels?null:document.createElement('textarea');
 const addresses=sender?[delivery,sender]:[delivery];
 for(const control of addresses){control.dir='auto';control.autocomplete='off';control.spellcheck=false;control.maxLength=600;}
 delivery.required=true;delivery.rows=5;if(sender)sender.rows=3;
 label(labels?'labelText':'envelopeDelivery',delivery);if(sender)label('envelopeReturn',sender);
 const selected=()=>sizes.find(item=>item.id===size.value);
 if(labels){
  const note=document.createElement('p');note.id='desktop-label-limit-'+dialogSerial;form.append(note);
  const limits=()=>{const row=selected();if(row)note.textContent=t('labelsLimit').replace('{lines}',row.maxLines).replace('{chars}',row.maxChars)+' '+t('labelsPrintHint');};
  size.addEventListener('change',limits);limits();
  delivery.setAttribute('aria-describedby',note.id);
 }
 hint.id='desktop-envelope-status-'+dialogSerial;hint.setAttribute('role','status');form.append(hint);
 for(const control of addresses){const description=control.getAttribute('aria-describedby');control.setAttribute('aria-describedby',description?description+' '+hint.id:hint.id);}
 const buttons=document.createElement('div');buttons.className='desktop-dialog-actions';
 const cancel=document.createElement('button');cancel.type='button';cancel.textContent=t('cancel');cancel.onclick=()=>box.close();
 const create=document.createElement('button');create.type='submit';create.textContent=t(labels?'labelsCreate':'envelopeCreate');buttons.append(cancel,create);form.append(buttons);
 box.addEventListener('cancel',event=>{if(create.disabled)event.preventDefault();});
 form.addEventListener('submit',event=>{
  event.preventDefault();if(create.disabled||opening||operationBusy||closeCheck)return;
  const tooLong=(value,lines,chars)=>{const source=value.trim().split('\n');return source.length>lines||source.some(line=>Array.from(line.trim()).length>chars);};
  const preset=selected();
  if(!preset||!delivery.value.trim()||tooLong(delivery.value,labels?preset.maxLines:6,labels?preset.maxChars:48)||(sender&&tooLong(sender.value,4,48))){
   hint.textContent=t(labels?'labelsInvalid':'envelopeInvalid');return;
  }
  const request=labels?{size:size.value,labelText:delivery.value}:{size:size.value,deliveryAddress:delivery.value,returnAddress:sender.value};
  const controls=[size,...addresses,cancel,create];
  for(const control of controls)control.disabled=true;
  form.setAttribute('aria-busy','true');hint.textContent='';
  void run(async()=>{
   try{const document=await (labels?eoDesktop.createLabels(request):eoDesktop.createEnvelope(request));box.close();return document;}
   catch(error){hint.textContent=EODesktopErrors.message(error,info.strings);}
   finally{for(const control of controls)control.disabled=false;form.removeAttribute('aria-busy');}
  });
 });
 box.append(form);delivery.focus();
}
function modalButton(box,label,action){
 const button=document.createElement('button');button.type='button';button.textContent=label;button.addEventListener('click',()=>Promise.resolve(action()).catch(fail));box.append(button);return button;
}
let releaseBanner;
async function showOptions(){
 const options=await eoDesktop.recoveryOptions(),windowOptions=await eoDesktop.windowOptions(),releaseOptions=await eoDesktop.releaseOptions(),languageOptions=await eoDesktop.languageOptions(),interfaceOptions=await eoDesktop.interfaceSize(),saveFormat=await eoDesktop.defaultSaveFormat(),invoker=document.activeElement,returnFrame=frame,returnFile=file,returnController=controller;
 const returnTarget=returnFrame&&(invoker===document.body||invoker?.closest('dialog.desktop-options:not([open])'))?returnFrame.frameElement:invoker;
 const returnDocument=returnTarget?.tagName==='IFRAME'?returnTarget.contentDocument:null,returnChild=returnDocument?.activeElement;
 const box=modal(t('options')),label=document.createElement('label'),enabled=document.createElement('input');
 const searchLabel=document.createElement('label'),search=document.createElement('input'),searchStatus=document.createElement('p');
 const generalGroup=document.createElement('section'),recoveryGroup=document.createElement('section'),recoveryRow=document.createElement('div'),authorGroup=document.createElement('section'),windowGroup=document.createElement('section'),fontGroup=document.createElement('section'),releaseGroup=document.createElement('section'),languageGroup=document.createElement('section'),actions=document.createElement('div');
 box.className+=' desktop-preferences';
 const body=document.createElement('div'),navigation=document.createElement('nav'),content=document.createElement('div');
 body.className='desktop-options-body';navigation.className='desktop-options-navigation';content.className='desktop-options-content';
 navigation.setAttribute('aria-label',t('optionsCategories'));body.append(navigation,content);
 const categories=[
  ['general',generalGroup,'generalSettings'],['save',recoveryGroup,'optionsSaveRecovery'],['personal',authorGroup,'optionsPersonal'],
  ['language',languageGroup,'displayLanguageHeading'],['window',windowGroup,'window'],['fonts',fontGroup,'fonts'],['updates',releaseGroup,'releaseUpdates']
 ];
 const keyboardGroup=window.EOShortcutEditor&&document.createElement('section');
 if(keyboardGroup)categories.splice(4,0,['keyboard',keyboardGroup,'shortcutEditor']);
 const scope=box.getAttribute?.('aria-labelledby')||'desktop-options';
 for(const [name,group,key] of categories){
  const heading=document.createElement('h3'),link=document.createElement('a');
  group.className='desktop-setting-section';group.id=scope+'-'+name;
  heading.id=group.id+'-heading';heading.textContent=t(key);heading.tabIndex=-1;group.setAttribute('aria-labelledby',heading.id);
  link.textContent=heading.textContent;link.href='#'+heading.id;link.setAttribute('data-option-category',name);
  link.addEventListener('click',event=>{
   event.preventDefault();
   heading.focus({preventScroll:true});heading.scrollIntoView({block:'start',inline:'nearest'});
  });
  group.append(heading);content.append(group);navigation.append(link);
 }
 if(keyboardGroup)window.EOShortcutEditor.mount(keyboardGroup,returnController&&!info.capture?returnFrame:null,t,
  ()=>box.open&&returnFrame===frame&&returnFile===file&&returnController===controller&&!operationBusy&&!closeCheck);
 searchLabel.className='desktop-options-search';searchLabel.textContent=t('optionsSearch');
 search.type='search';search.id='options-search';search.maxLength=150;search.autocomplete='off';search.spellcheck=false;
 searchStatus.className='desktop-options-search-status';searchStatus.setAttribute('role','status');
 const searchable=text=>text.normalize('NFKC').toLocaleLowerCase(document.documentElement?.lang||undefined)
  .normalize('NFD').replace(/(\p{Script=Latin})\p{M}+/gu,'$1');
 function filterOptions(){
  const terms=searchable(search.value||'').trim().split(/\s+/).filter(Boolean);
  navigation.hidden=terms.length>0;
  let matched=0;
  for(const [,group] of categories){
   const text=terms.length?searchable(group.textContent||''):'';
   group.hidden=terms.some(term=>!text.includes(term));
   if(!group.hidden)matched++;
  }
  searchStatus.textContent=matched?'':t('optionsSearchEmpty');
 }
 search.addEventListener('input',filterOptions);
 search.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||event.isComposing||!search.value)return;
  event.preventDefault();event.stopPropagation();search.value='';filterOptions();
 });
 recoveryRow.className='desktop-recovery-row';actions.className='desktop-dialog-actions';
 searchLabel.append(search);recoveryGroup.append(recoveryRow);box.append(searchLabel,searchStatus,body);
 const interfaceLabel=document.createElement('label'),interfaceSelect=document.createElement('select'),interfaceNote=document.createElement('p');
 interfaceLabel.textContent=t('interfaceSize');interfaceSelect.id='interface-size';interfaceNote.id='interface-size-description';interfaceNote.textContent=t('interfaceSizeDescription');interfaceSelect.setAttribute('aria-describedby',interfaceNote.id);
 for(const size of interfaceOptions.levels){const option=document.createElement('option');option.value=size;option.textContent=size+'%';interfaceSelect.append(option);}
 interfaceSelect.value=String(interfaceOptions.value);interfaceLabel.append(interfaceSelect);generalGroup.append(interfaceLabel,interfaceNote);
 const appearance=EOAppearance.read(window),appearanceLabel=document.createElement('label'),appearanceSelect=document.createElement('select');
 appearanceLabel.textContent=t('appearance');appearanceSelect.id='interface-appearance';appearanceSelect.disabled=!appearance.available;
 for(const mode of [...(appearance.value==='current'?['current']:[]),...EOAppearance.choices]){
  const choice=document.createElement('option');choice.value=mode;choice.textContent=t('appearance'+mode[0].toUpperCase()+mode.slice(1));appearanceSelect.append(choice);
 }
 appearanceSelect.value=appearance.value;appearanceLabel.append(appearanceSelect);generalGroup.append(appearanceLabel);
 const iconStyle=EOAppearance.iconControl?.(window,document.documentElement.lang);
 if(iconStyle)generalGroup.append(iconStyle.label);
 const completionSettings=globalThis.EOWordCompletion?.settingsControls(globalThis,info.language);
 if(completionSettings)generalGroup.append(completionSettings.group);
 const formatLabel=document.createElement('label'),formatSelect=document.createElement('select'),formatNote=document.createElement('p');
 formatLabel.textContent=t('defaultSaveFormat');formatSelect.id='default-save-format';
 formatNote.id='default-save-format-description';formatNote.textContent=t('defaultSaveFormatDescription');
 formatSelect.setAttribute('aria-describedby',formatNote.id);
 for(const [value,key] of [['office','defaultSaveFormatOffice'],['opendocument','defaultSaveFormatOpenDocument']]){
  const option=document.createElement('option');option.value=value;option.textContent=t(key);formatSelect.append(option);
 }
 formatSelect.value=saveFormat;formatLabel.append(formatSelect);recoveryGroup.append(formatLabel,formatNote);
 const pdfLabel=document.createElement('label'),pdfCopies=document.createElement('input'),pdfNote=document.createElement('p');
 pdfCopies.type='checkbox';pdfCopies.id='open-unsupported-pdf-copies';pdfCopies.checked=windowOptions.openUnsupportedPdfCopies===true;
 pdfNote.id='open-unsupported-pdf-description';pdfNote.textContent=t('pdfAutomaticCopiesNote');pdfCopies.setAttribute('aria-describedby',pdfNote.id);
 pdfLabel.append(pdfCopies,document.createTextNode(t('pdfAutomaticCopies')));recoveryGroup.append(pdfLabel,pdfNote);
 // Mini Toolbar on right-click (Word and Excel editors read this per-user setting; default on like Office).
 const editorStorage=returnFrame?.Common?.localStorage,mini=editorStorage?.getBool&&editorStorage?.setBool?document.createElement('input'):null;
 const miniInitial=mini?editorStorage.getBool('eo-minitoolbar-context',true):null;
 if(mini){const miniLabel=document.createElement('label');mini.type='checkbox';mini.id='mini-toolbar-context';mini.checked=miniInitial;
  miniLabel.append(mini,document.createTextNode(t('miniToolbarContext')));generalGroup.append(miniLabel);}
 box.addEventListener('close',()=>{
  const active=document.activeElement;
  // A close event may run after another dialog, control or document took ownership.
  if(returnFrame!==frame||returnFile!==file||returnController!==controller||document.querySelector('dialog[open]')||
    (active!==document.body&&active!==box&&!box.contains(active))||!returnTarget?.isConnected)return;
  if(returnChild){
   const doc=returnTarget.contentDocument;
   if(doc!==returnDocument||!returnChild.isConnected||(doc.activeElement!==returnChild&&doc.activeElement!==doc.body))return;
  }
  returnTarget.focus();returnChild?.focus();
 },{once:true});
 enabled.type='checkbox';enabled.checked=options.enabled;enabled.id='recovery-enabled';label.append(enabled,document.createTextNode(t('autoRecover')));recoveryRow.append(label);search.focus();
 const interval=document.createElement('select');interval.id='recovery-interval';interval.setAttribute('aria-label',t('autoRecover'));
 if(file?.format==='pdf'){const pdfNote=document.createElement('p');pdfNote.textContent=t('pdfRecoveryOff');recoveryGroup.append(pdfNote);}
 for(const seconds of [15,30,60,120,300]){const option=document.createElement('option');option.value=seconds;option.textContent=String(seconds)+' s';option.selected=seconds===options.seconds;interval.append(option)}recoveryRow.append(interval);
 const authorLabel=document.createElement('label'),author=document.createElement('input');author.type='text';author.id='author-name';author.maxLength=200;author.value=await eoDesktop.author();authorLabel.textContent=t('authorName');authorLabel.append(author);authorGroup.append(authorLabel);
 const aiController=(frame?.DE||frame?.SSE||frame?.PE||frame?.PDFE)?.getController('Common.Controllers.ElixirAI');
 if(aiController){const aiButton=modalButton(authorGroup,'Elixir — '+t('settings'),()=>{box.close();aiController.openSettings(false)});aiButton.className='btn desktop-ai-settings';}
 const note=document.createElement('p');note.className='desktop-privacy';note.textContent=t('privacy');box.append(note);
 const tabsLabel=document.createElement('label'),tabs=document.createElement('input'),homeLabel=document.createElement('label'),home=document.createElement('input'),homeNote=document.createElement('p'),readyLabel=document.createElement('label'),ready=document.createElement('input');
 tabs.type='checkbox';tabs.id='open-documents-in-tabs';tabs.checked=windowOptions.openInTabs===true;
 home.type='checkbox';home.id='show-home-tab';home.checked=windowOptions.showHomeTab===true;home.disabled=!tabs.checked;
 homeNote.id='home-tab-requires-tabs';homeNote.textContent=t('homeTabRequiresTabs');home.setAttribute('aria-describedby',homeNote.id);
 ready.type='checkbox';ready.id='keep-ready-in-background';ready.checked=windowOptions.keepReadyInBackground===true;
 tabs.addEventListener('change',()=>{home.disabled=!tabs.checked;});
 tabsLabel.append(tabs,document.createTextNode(t('openDocumentsInTabs')));homeLabel.append(home,document.createTextNode(t('showHomeTab')));readyLabel.append(ready,document.createTextNode(t('keepReadyInBackground')));
 const densityLabel=document.createElement('label'),density=document.createElement('input'),densityNote=document.createElement('p');
 density.type='checkbox';density.id='compact-document-tabs';density.checked=windowOptions.compactDocumentTabs===true;
 densityNote.id='compact-document-tabs-description';densityNote.textContent=t('compactDocumentTabsDesc');
 density.setAttribute('aria-describedby',densityNote.id);densityLabel.append(density,document.createTextNode(t('compactDocumentTabs')));
 const quickLabel=document.createElement('label'),quick=document.createElement('input');
 quick.type='checkbox';quick.id='show-quick-access';quick.checked=windowOptions.showQuickAccess!==false;quickLabel.append(quick,document.createTextNode(t('showQuickAccess')));
 const placementLabel=document.createElement('label'),placement=document.createElement('input');
 placement.type='checkbox';placement.id='remember-window-placement';placement.checked=windowOptions.rememberWindowPlacement!==false;
 placementLabel.append(placement,document.createTextNode(t('rememberWindowPlacement')));
 const quickCommands=[];
 windowGroup.append(quickLabel);
 {
  const controls=document.createElement('fieldset'),title=document.createElement('legend'),description=document.createElement('p');
  controls.className='desktop-quick-commands';title.textContent=t('quickAccessCommands');description.textContent=t('quickAccessCommandsDesc');controls.append(title,description);
  const nativeDefault=!windowOptions.quickAccessCustomized&&windowOptions.effectiveFrame==='native'&&compactChrome?.currentNativeQuickCommands?.();
  const selected=new Set(nativeDefault||windowOptions.quickAccessCommands||['save','undo','redo']);
  for(const [name,labelKey] of [['save','save'],['undo','undo'],['redo','redo'],['save-as','saveAs'],['print','print']]){
   const item=document.createElement('label'),checkbox=document.createElement('input');
   checkbox.type='checkbox';checkbox.id='quick-access-'+name;checkbox.checked=selected.has(name);
   item.append(checkbox,document.createTextNode(t(labelKey)));controls.append(item);quickCommands.push({name,checkbox,initial:checkbox.checked});
  }
  windowGroup.append(controls);
 }
 windowGroup.append(placementLabel,tabsLabel,homeLabel,homeNote,densityLabel,densityNote,readyLabel);
 const customFrameLabel=document.createElement('label'),customFrame=document.createElement('input'),customFrameDescription=document.createElement('p'),customFrameNote=document.createElement('p');
 customFrame.type='checkbox';customFrame.id='custom-title-bar';customFrame.checked=windowOptions.customTitleBar;
 customFrame.disabled=!windowOptions.customTitleBarAvailable&&!customFrame.checked;
 customFrame.addEventListener('change',()=>{if(!windowOptions.customTitleBarAvailable&&!customFrame.checked)customFrame.disabled=true;});
 customFrameDescription.id='custom-title-bar-description';customFrameDescription.textContent=t('customTitleBarDesc');
 customFrameNote.id='custom-title-bar-note';customFrameNote.textContent=windowOptions.customTitleBarAvailable?t('customTitleBarRestart'):t('nativeTitleBarUnavailable');
 customFrame.setAttribute('aria-describedby',customFrameDescription.id+' '+customFrameNote.id);customFrameLabel.append(customFrame,document.createTextNode(t('customTitleBar')));windowGroup.append(customFrameLabel,customFrameDescription,customFrameNote);
 const revealLabel=document.createElement('label'),reveal=document.createElement('input'),revealNote=document.createElement('p');
 reveal.type='checkbox';reveal.id='auto-reveal-full-screen-title-bar';reveal.checked=windowOptions.autoRevealFullScreenTitleBar===true;
 revealNote.id='auto-reveal-full-screen-title-bar-note';revealNote.textContent=t('autoRevealFullScreenTitleBarDesc');
 reveal.setAttribute('aria-describedby',revealNote.id);revealLabel.append(reveal,document.createTextNode(t('autoRevealFullScreenTitleBar')));
 const refreshReveal=()=>{reveal.disabled=!windowOptions.customTitleBarAvailable||!customFrame.checked;};
 customFrame.addEventListener('change',refreshReveal);refreshReveal();windowGroup.append(revealLabel,revealNote);
 const gpuLabel=document.createElement('label'),gpu=document.createElement('input'),gpuNote=document.createElement('p'),gpuRestart=document.createElement('p');
 gpu.type='checkbox';gpu.id='hardware-acceleration';gpu.checked=windowOptions.hardwareAcceleration!==false;
 gpuNote.id='hardware-acceleration-note';gpuNote.textContent=t('hardwareAccelerationNote');
 gpuRestart.id='hardware-acceleration-restart';gpuRestart.textContent=t('hardwareAccelerationRestart');
 gpu.setAttribute('aria-describedby',gpuNote.id+' '+gpuRestart.id);
 gpuLabel.append(gpu,document.createTextNode(t('hardwareAcceleration')));windowGroup.append(gpuLabel,gpuNote,gpuRestart);
 const gpuChanged=()=>gpu.checked!==(windowOptions.hardwareAcceleration!==false);
 await addFontOptions(fontGroup);
 const releaseLabel=document.createElement('label'),releaseEnabled=document.createElement('input'),releasePrivacy=document.createElement('p');
 releaseEnabled.type='checkbox';releaseEnabled.id='release-checks-enabled';releaseEnabled.checked=releaseOptions.enabled;
 releaseLabel.append(releaseEnabled,document.createTextNode(t('releaseChecks')));releasePrivacy.id='release-checks-privacy';releasePrivacy.textContent=t('releasePrivacy');releaseEnabled.setAttribute('aria-describedby',releasePrivacy.id);releaseGroup.append(releaseLabel,releasePrivacy);
 const automaticLabel=document.createElement('label'),automatic=document.createElement('input'),automaticNote=document.createElement('p');
 automatic.type='checkbox';automatic.id='release-install-automatically';automatic.checked=releaseOptions.automatic===true;
 automaticNote.id='release-install-privacy';automatic.setAttribute('aria-describedby',automaticNote.id);
 automaticLabel.append(automatic,document.createTextNode(t('releaseAutomatic')));
 const refreshAutomatic=()=>{automatic.disabled=!releaseOptions.installationAvailable||!releaseEnabled.checked;automaticNote.textContent=t(releaseOptions.installationAvailable?'releaseAutomaticDescription':'releaseInstallUnavailable');};
 releaseEnabled.addEventListener('change',refreshAutomatic);refreshAutomatic();releaseGroup.append(automaticLabel,automaticNote);
 const languageLabel=document.createElement('label'),displayLanguage=document.createElement('select'),restartNotice=document.createElement('p');
 languageLabel.textContent=t('displayLanguage');
 displayLanguage.id='display-language';restartNotice.id='display-language-restart';restartNotice.textContent=t('displayLanguageRestart');
 displayLanguage.setAttribute('aria-describedby',restartNotice.id);
 const systemLanguage=document.createElement('option');systemLanguage.value='';systemLanguage.textContent=t('displayLanguageSystem');displayLanguage.append(systemLanguage);
 for(const locale of languageOptions.locales){const option=document.createElement('option');option.value=locale.language;option.textContent=locale.name;displayLanguage.append(option);}
 displayLanguage.value=languageOptions.value;languageLabel.append(displayLanguage);languageGroup.append(languageLabel,restartNotice);
 let savingOptions=false;
 const restartButton=modalButton(languageGroup,t('displayLanguageRestartNow'),()=>saveOptions(true));restartButton.id='display-language-restart-now';restartButton.className='btn';
 const refreshRestart=()=>{const changed=(displayLanguage.value||languageOptions.system)!==languageOptions.active;restartNotice.hidden=!changed;gpuRestart.hidden=!gpuChanged();restartButton.hidden=!changed&&!gpuChanged();};
 displayLanguage.addEventListener('change',refreshRestart);gpu.addEventListener('change',refreshRestart);refreshRestart();
 async function saveOptions(restart=false){
  if(savingOptions)return;savingOptions=true;saveButton.disabled=true;restartButton.disabled=true;
  try{
   if(pdfCopies.checked!==(windowOptions.openUnsupportedPdfCopies===true))await eoDesktop.pdfDraftSetting(pdfCopies.checked);
   if(reveal.checked!==(windowOptions.autoRevealFullScreenTitleBar===true))await eoDesktop.autoRevealFullScreenTitleBarSet(reveal.checked);
    await eoDesktop.releaseSettings({enabled:releaseEnabled.checked,automatic:automatic.checked});await eoDesktop.windowSettings({showQuickAccess:quick.checked,customTitleBar:customFrame.checked,openInTabs:tabs.checked,showHomeTab:home.checked,compactDocumentTabs:density.checked,rememberWindowPlacement:placement.checked,hardwareAcceleration:gpu.checked,keepReadyInBackground:ready.checked,...(quickCommands.some(({checkbox,initial})=>checkbox.checked!==initial)?{quickAccessCommands:quickCommands.filter(({checkbox})=>checkbox.checked).map(({name})=>name)}:{})});await eoDesktop.recoverySettings({enabled:enabled.checked,seconds:Number(interval.value)});const name=await eoDesktop.authorSave(author.value);if(main?.api){main.api.User?.setUserName(name);main.api.DocInfo?.get_UserInfo()?.put_FullName(name);frame.AscCommon.UserInfoParser.setCurrentName(name);if(main.appOptions.user)main.appOptions.user.fullname=name;if(main.editorConfig.user)main.editorConfig.user.name=name;(frame.DE||frame.SSE||frame.PE||frame.PDFE).getController('Viewport').getView('Common.Views.Header')?.setUserName(frame.AscCommon.UserInfoParser.getParsedName(name));}await eoDesktop.interfaceSizeSet(Number(interfaceSelect.value));await eoDesktop.languageSettings(displayLanguage.value);await eoDesktop.defaultSaveFormatSet(formatSelect.value);
   if(appearance.available&&appearanceSelect.value!==appearance.value&&appearanceSelect.value!=='current')EOAppearance.set(window,appearanceSelect.value,frame);
   if(completionSettings&&!completionSettings.save())throw Error(t('error'));
   iconStyle?.save(frame);
   if(mini&&mini.checked!==miniInitial&&box.open&&returnFrame===frame&&returnFile===file&&returnController===controller)
    editorStorage.setBool('eo-minitoolbar-context',mini.checked);
   box.close();if(restart)await eoDesktop.restart();}
  finally{savingOptions=false;saveButton.disabled=false;restartButton.disabled=false;}
 }
 const saveButton=modalButton(actions,t('save'),()=>saveOptions());
 saveButton.className='btn btn-primary';
 modalButton(actions,t('cancel'),()=>box.close()).className='btn';box.append(actions);filterOptions();
}
async function offerRecovery(){
 const entries=await eoDesktop.recoveryOffer();if(!entries.length)return;
 const english={recoveryTitle:'Recover documents',recoveryUnavailable:'Unavailable recovery copy',recoveryDamaged:'This copy is damaged or unavailable and cannot be restored.'};
 const text=key=>{const value=info?.strings?.[key];return typeof value==='string'&&value.trim()?value:english[key]};
 const box=modal(text('recoveryTitle'));box.className+=' desktop-recovery';let firstRestore,index=0;
 for(const entry of entries){
  const row=document.createElement('section'),heading=document.createElement('h3'),name=document.createElement('bdi'),actions=document.createElement('div');
  row.className='desktop-recovery-entry';heading.id='desktop-recovery-entry-'+(++index);row.setAttribute('aria-labelledby',heading.id);
  name.textContent=entry.damaged?text('recoveryUnavailable'):entry.name;heading.append(name);row.append(heading);box.append(row);
  if(entry.damaged){const note=document.createElement('p');note.className='desktop-recovery-damaged';note.textContent=text('recoveryDamaged');row.append(note)}
  const modified=new Date(entry.modified);
  if(entry.modified&&Number.isFinite(modified.getTime())){const date=document.createElement('time');date.dateTime=modified.toISOString();date.textContent=new Intl.DateTimeFormat(info.language,{dateStyle:'short',timeStyle:'short'}).format(modified);row.append(date)}
  actions.className='desktop-dialog-actions';row.append(actions);
  if(!entry.damaged){const restore=modalButton(actions,t('restore'),async()=>{box.close();await run(()=>eoDesktop.recoveryRestore(entry.id))});restore.className='btn btn-primary desktop-recovery-restore';firstRestore??=restore;}
  modalButton(actions,t('discard'),async()=>{await eoDesktop.recoveryRemove(entry.id);row.remove();if(!box.querySelector('section'))box.close()}).className='btn';
 }
 const footer=document.createElement('div');footer.className='desktop-recovery-footer';box.append(footer);
 const cancel=modalButton(footer,t('cancel'),()=>box.close());cancel.className='btn';(firstRestore||cancel).focus();
}
async function fontConsent(){try{if(!await eoDesktop.fontConsent())return false;if(frame){fontRefreshRequested=true;fontRefreshNotify=true;return await refreshFonts()!==false;}status(t('fontUse'));return true}catch(error){fail(error);return false}}
async function addFontOptions(box){
 const label=document.createElement('label'),enabled=document.createElement('input'),state=document.createElement('p'),hint=document.createElement('p');
 enabled.type='checkbox';enabled.id='computer-fonts-enabled';state.id='computer-fonts-status';hint.id='computer-fonts-hint';
 label.append(enabled,document.createTextNode(t('fontComputer')));hint.textContent=t('fontReopen');box.append(label,state,hint);
 async function refresh(){enabled.checked=await eoDesktop.fontPermission();const choice=await eoDesktop.fontChoice();state.textContent=t(enabled.checked?'fontEnabled':choice==='declined'?'fontDisabled':'fontUnset');}
 await refresh();
 enabled.addEventListener('change',async()=>{
  enabled.disabled=true;
  try{
   if(enabled.checked)await fontConsent();
   else{await eoDesktop.fontDisable();const LF=frame?.Common?.ElixirLocalFonts;if(LF){LF.fonts=null;LF.setConsent(false);LF.setStatus('off');}}
  }catch(error){fail(error)}
  finally{try{await refresh()}catch(error){fail(error)}enabled.disabled=false;}
 });
}

async function drop(event){
  if(!event.dataTransfer?.files.length)return;
  // Only intercept Office documents; other drops retain the editor's behavior.
 if(!/\.(docx|doc|odt|rtf|txt|md|markdown|docm|dotx|xlsx|xls|ods|csv|xlsm|xltx|pptx|ppt|odp|ppsx|potx|pdf)$/i.test(event.dataTransfer.files[0].name))return;
  event.preventDefault();event.stopImmediatePropagation();document.body.classList.remove('drag');
  await run(()=>eoDesktop.drop(event.dataTransfer.files[0]));
}

eoDesktop.onOperationStage(event=>{
 if(!lastOperation||event.id!==lastOperation.id||event.scope!==file?.token||['ready','warning','complete','error','cancelled'].includes(lastOperation.phase))return;
 if(['awaiting-user','writing'].includes(event.phase))operationEvent({id:event.id,scope:event.scope,kind:lastOperation.kind,phase:event.phase});
});
eoDesktop.onAction(async (action,details)=>{
  if(action==='font-index-ready'){fontRefreshRequested=true;const home=$('home');if(!home.hidden&&!closeCheck&&!choosingSaveAs)await refreshHome();return refreshFonts();}
  if(action==='prepare-close'){closeCheck=true;return}
  if(action==='resume-close'){closeCheck=false;if(pendingRequested)setTimeout(drainPending,0);if(fontRefreshRequested)setTimeout(refreshFonts,0);return}
  if(action==='pending'){pendingRequested=true;return drainPending()}
  if(closeCheck && action!=='save-close')return;
  if(choosingSaveAs)return;
  if(action==='save-close'){const attemptId=details?.attemptId;if(typeof attemptId!=='string')return;try{if(await save())await eoDesktop.closeSaved(attemptId);}catch(error){fail(error)}finally{closeCheck=false;await eoDesktop.closeCancelled(attemptId).catch(()=>{});if(pendingRequested)setTimeout(drainPending,0);if(fontRefreshRequested)setTimeout(refreshFonts,0)}return}
  if(/^quick-(save|undo|redo|search|save-as|print)$/.test(action)){compactChrome?.perform(action.slice(6));return;}
  ({'tab-limit':()=>status(t('tabLimit')),'backstage-home':()=>backstage?.open().catch(fail),'external-error':()=>status(t('error')),settings:()=>showOptions(),fonts:()=>fontConsent(),'move-menu':()=>eoDesktop.moveMenu().catch(fail),close:()=>info?.capture?returnHome():eoDesktop.closeTab().catch(fail),home:()=>returnHome(),cancel:()=>abort?.abort(),'new-docx':()=>run(()=>eoDesktop.create('docx')),'new-xlsx':()=>run(()=>eoDesktop.create('xlsx')),'new-pptx':()=>run(()=>eoDesktop.create('pptx')),'new-pdf':()=>run(()=>eoDesktop.create('pdf')),open:()=>run(()=>eoDesktop.choose()),save:()=>save(),'save-as':()=>save(true),export:()=>exportCopy(),pdf:()=>openPrint(false),print:()=>openPrint(true)}[action]||(()=>{}))();
});
document.addEventListener('dragover',event=>{if(event.dataTransfer?.types.includes('Files')){event.preventDefault();document.body.classList.add('drag')}});
document.addEventListener('dragleave',()=>document.body.classList.remove('drag'));document.addEventListener('drop',drop,true);
(async()=>{
 Object.defineProperty(window,'EODocumentId',{value:(await eoDesktop.identity()).documentId});
 eoDesktop.onQuickAccess(value=>{showQuickAccess=value===true;applyQuickAccess(false).catch(fail)});
 eoDesktop.onQuickAccessCommands(value=>compactChrome?.setQuickCommands(value));
 compactMode=(await eoDesktop.chromeMode()).compact===true;eoDesktop.onChromeMode(value=>{compactMode=value?.compact===true;compactChrome?.configure(compactMode)});
 info=await eoDesktop.locale();$('message').querySelector('.eo-message-close').setAttribute('aria-label',t('opClose'));window.EODesktopStrings=Object.freeze(info.strings);document.documentElement.lang=info.language;document.documentElement.dir=['ar','he','ur'].includes(info.language)?'rtl':'ltr';
 releaseBanner=EOReleaseBanner.create({document,bridge:eoDesktop,t});
 const stopAppearance=EOAppearance.observe(window,()=>frame);
 window.addEventListener('pagehide',()=>{stopAppearance();releaseBanner?.dispose();},{once:true});
 eoDesktop.onWarmEditor(warmEditor);void eoDesktop.warmEditor();
 if(!info.warm){await refreshHome();pendingRequested=true;await drainPending();}
 window.EODesktopReady=true;await eoDesktop.desktopReady();
 await offerRecovery();
 scheduleRecovery();
 if(info.capture)window.EODesktopCapture={
  locale:async language=>{if(controller)await returnHome();info=await eoDesktop.captureLocale(language);window.EODesktopStrings=Object.freeze(info.strings);document.documentElement.lang=info.language;document.documentElement.dir=['ar','he','ur'].includes(info.language)?'rtl':'ltr';},
  start:async()=>{await returnHome();await refreshHome();},
  document:async()=>{await run(()=>eoDesktop.create('docx'));if(!EOLocalSession||EOLocalFailure)throw Error(EOLocalFailure||'Capture editor unavailable');},
  backstage:async()=>{await backstage.open();},
  validate:async view=>{
   if(view==='start'){
    const empty=$('home').querySelector('.recent-empty');
    if(!empty||empty.textContent!==t('noRecent'))throw Error('Empty Recent message unavailable');
    return {emptyRecent:empty.textContent};
   }
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const visible=el=>el.getBoundingClientRect().width&&el.getBoundingClientRect().height;
   if(frame.Common.UI.FeaturesManager.isFeatureEnabled('featuresTips',true))throw Error('Desktop feature announcements enabled');
   if([...frame.document.querySelectorAll('.asc-synchronizetip')].some(visible))throw Error('Desktop feature tip visible');
   const title=frame.document.querySelector('.elx-docname-text');
   if(!title||title.clientWidth<title.scrollWidth)throw Error('Document title truncated at review width');
   const search=frame.document.querySelector('.elx-search'),avatar=frame.document.querySelector('.btn-current-user,.slot-btn-user-name');
   if(search&&avatar&&visible(avatar)){
    const s=search.getBoundingClientRect(),a=avatar.getBoundingClientRect();
    if(a.left<s.right&&a.right>s.left)throw Error('Header avatar overlaps search');
   }
   const proofing=main.api.asc_getDefaultLanguage();
   const expected=frame.Common.util.LanguageInfo.getDefaultLanguageCode(info.language);
   if(expected && Number(proofing)!==Number(expected))throw Error('New document proofing language differs from UI');
   const result={title:title.textContent,proofingLanguage:proofing,featureTips:0};
   if(view==='file'){
    const ids=[...frame.document.querySelectorAll('.fm-btn')].filter(visible).map(el=>el.id);
    if(ids.indexOf('fm-btn-info')!==ids.indexOf('fm-btn-elx-open')+1||ids.indexOf('fm-btn-info')>=ids.indexOf('fm-btn-save'))throw Error('File Info order incorrect');
    result.infoBetweenOpenAndSave=true;
   }else{
    const bar=frame.document.querySelector('.elx-lf-bar');
    if(bar&&visible(bar)){
     const buttons=[...bar.querySelectorAll('.elx-lf-btn')];
     if(buttons.length<2||buttons.some(el=>!visible(el)||el.getBoundingClientRect().right>frame.innerWidth))throw Error('Font invitation buttons unavailable');
     result.fontButtons=buttons.map(el=>el.textContent);
    }
   }
   return result;
  }
 };
})().catch(fail);

// SDK modified events update the title; close/open query the actual state.

})();
