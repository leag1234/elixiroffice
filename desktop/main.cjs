// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const {app, screen, BrowserWindow, WebContentsView, ipcMain, dialog:nativeDialog, Menu, session, protocol, net, shell, clipboard, powerMonitor, systemPreferences, Tray} = require('electron');
const fs = require('node:fs/promises'), path = require('node:path'), crypto = require('node:crypto');

// Match electron-builder's build.appId (desktop/package.json) so Windows groups
// the pinned taskbar shortcut with the running windows (issue 122).
if (process.platform === 'win32') app.setAppUserModelId?.('org.elixiroffice.desktop');
const packageGuard=require('./package-guard.cjs'),password=require('./password.cjs');
const interfaceSize=require('./interface-size.cjs');
let refreshInterfaceMenu=()=>{};
const saveAs=require('./save-as.cjs');
const tempLocation=require('./temp-location.cjs');
const files = require('./files.cjs'), resources = require('./resources.cjs'), {Fonts} = require('./fonts.cjs');
// Keep the existing profile location while correcting the native app identity.
const defaultProfile=app.getPath('userData');
app.setName?.('ElixirOffice');app.setPath('userData',defaultProfile);
if (process.env.EO_DESKTOP_PROFILE) app.setPath('userData',path.resolve(process.env.EO_DESKTOP_PROFILE));
// Hardware graphics acceleration can only change before the app is ready.
const graphicsState=require('./graphics.cjs').decide({argv:process.argv,env:process.env,userData:app.getPath('userData')});
if(graphicsState.disabled)app.disableHardwareAcceleration();
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
// Linux Read Aloud: Chromium needs the switch and a running speech-dispatcher before its first voice request.
// Without the daemon installed, libspeechd autospawns it from a browser thread and the forked child crashes (#89): leave the switch off, Read Aloud then has no voices.
if(process.platform==='linux'&&require('./speech.cjs').daemonAvailable()){app.commandLine.appendSwitch('enable-speech-dispatcher');if(app.isPackaged)void require('./speech.cjs').ensureDaemon();}
protocol.registerSchemesAsPrivileged([{scheme:resources.SCHEME,privileges:{standard:true,secure:true,supportFetchAPI:true,codeCache:true,corsEnabled:true}}]);
const assets = app.isPackaged ? path.join(process.resourcesPath,'assets') : path.join(__dirname,'assets');
let conversionRuntime;
const personalTemplates=require('./personal-templates.cjs');
const envelopes=require('./envelope.cjs');
const labels=require('./labels.cjs');
const defaultSaveFormat=require('./default-save-format.cjs');
const editLocation=require('./edit-location.js');
const quickAccess=require('./quick-access.cjs');
const blankPdfForm=require('./blank-pdf-form.cjs');
let win, settings={recents:[],personalTemplates:[],fontConsent:false},tabHost,appClosing=false,documentHandlersReady=false,updateController,systemExiting=false,updateExitSafe=true,residentTray=null,warmEditorManager=null;
const {DocumentRegistry,MAX_DOCUMENTS}=require('./document-registry.cjs');
const registry=new DocumentRegistry({documentURL:resources.ORIGIN+'/index.html',shellURL:resources.ORIGIN+'/tabs.html',report:()=>safety.log('tab-notification-failure')});
const documentState=()=>registry.context().state;
const docContents=()=>registry.context().contents;
const documentWindow=()=>registry.window(registry.context().windowId).window;
const pendingPaths=require('./launch-paths.cjs').createLaunchQueue({max:MAX_DOCUMENTS});let pendingLimitNotice=false;
registry.on('changed',windowId=>{
 const owner=registry.window(windowId);if(owner.window.isDestroyed())return;
 const document=registry.active(windowId),current=document?.state.current;
 owner.window.setTitle((document?.dirty?'* ':'')+(current?.name?current.name+(current.readOnly?' ('+t('readOnlySuffix')+')':'')+' — ':'')+'ElixirOffice');
});
const fonts = new Fonts({report:error=>{void safety.log('font-error');void safety.log(error?.code)}});
const captureConsoleError=console.error.bind(console);
const safety=require('./safety-log.cjs').create(()=>app.getPath('userData'));
const appImageBackups=require('./appimage-backups.cjs');let backupCleanup=null;
let saveDiagnostics,openDiagnostics,openTrace=0;
safety.install(process,console,async()=>{
 updateController?.dispose();appClosing=true;
 try{
  if(!app.isReady?.()){app.exit(1);return;}
  const options={type:'error',message:t('fatalMessage'),detail:t('fatalDetail'),buttons:[t('close')],normalizeAccessKeys:true,defaultId:0,cancelId:0};
  if(win&&!win.isDestroyed())await nativeDialog.showMessageBox(win,options);else await nativeDialog.showMessageBox(options);
 }catch{await safety.log('fatal-dialog-failure');}
 finally{await safety.flush();app.exit(1);}
});

let preferences,recovery,geometryTimer,releaseNotice,preferenceWriteQueue=Promise.resolve();
const windowState=require('./window-state.cjs');
function chromeOptions(){
 return {platform:process.platform,customTitleBar:settings.customTitleBar===true,
  overlayAvailable:typeof BrowserWindow.prototype.setTitleBarOverlay==='function',
  displayBackend:app.commandLine.getSwitchValue?.('ozone-platform')||process.env.XDG_SESSION_TYPE||(process.env.DISPLAY&&!process.env.WAYLAND_DISPLAY?'x11':'unknown')};
}

function rememberGeometry(window,{flush=false}={}){
 if(captureOptions||settings.rememberWindowPlacement===false)return;
 const value=windowState.capture(window);
 if(value)settings.windowState=value;
 if((!value&&!flush)||!settings.windowState)return;
 clearTimeout(geometryTimer);geometryTimer=null;
 const save=()=>{geometryTimer=null;return persist().catch(()=>safety.log('file-error'));};
 if(flush)return save();else{geometryTimer=setTimeout(save,150);geometryTimer.unref?.();}
}
function restoreGeometry(ordinal){
 const primary=screen?.getPrimaryDisplay?.(),all=screen?.getAllDisplays?.()||[];
 const displays=primary?[primary,...all.filter(display=>display.id!==primary.id)]:all;
 return windowState.restore(settings.rememberWindowPlacement===false?undefined:settings.windowState,displays,ordinal);
}
const locale=require('./locale.cjs'),capture=require('./capture.cjs'),decisions=require('./decisions.cjs'),measurementUnits=require('./measurement-units.cjs');
let captureOptions,captureStartupError;
let languageInfo,defaultDocumentLanguage;
function documentLanguage(){return captureOptions?languageInfo.language:defaultDocumentLanguage;}
const fatalFallback={fatalMessage:'ElixirOffice encountered an unexpected problem and needs to close.',fatalDetail:'Changes not yet saved may be lost. Open the app again to continue.',close:'Close'};
const tabEnglish={...defaultSaveFormat.strings,...envelopes.strings,...labels.strings,...blankPdfForm.strings,...require('./personal-template-strings.cjs'),...require('./tab-strings.json'),...require('./update-strings.cjs'),...require('./display-language-strings.cjs'),...require('./lock-strings.cjs'),...require('./interface-size-strings.json'),compactDocumentTabs:'Use compact document tabs',compactDocumentTabsDesc:'Makes the document tab strip shorter when using the system title bar.',exportTitle:'Export a copy',exportButton:'Export',exportNote:'The document stays open on its original file.',linkMissing:'The file does not exist or cannot be reached.',linkDenied:'A link cannot open programs, scripts or installers.',linkRelative:'This link is relative to the document: save the document first.',linkFailed:'The file could not be opened.',linkConfirm:'Open this file with its default application?',linkOpen:'Open',aiPrivateHttp:'This connection is not encrypted. Use it only on a network you trust.',cancel:'Cancel'};
function localizedStrings(){
 const strings={...languageInfo?.strings};
 for(const [key,value] of Object.entries(tabEnglish))if(typeof strings[key]!=='string'||!strings[key].trim())strings[key]=value;
 return strings;
}
const t=key=>{const value=languageInfo?.strings[key];return typeof value==='string'&&value.trim()?value:tabEnglish[key]||fatalFallback[key]||key;};

// Invalid capture requests fail before startup, without Electron's uncaught-error dialog.
try{
 captureOptions=capture.parse(process.argv.slice(app.isPackaged?1:2));
 if(captureOptions){
  const sync=require('node:fs');sync.mkdirSync(captureOptions.folder,{recursive:true});
  if(sync.readdirSync(captureOptions.folder).length)throw Error('Choose an empty capture output folder');
  captureOptions.profile=sync.mkdtempSync(path.join(captureOptions.folder,'.capture-profile-'));
  app.setPath('userData',captureOptions.profile);
 }
}catch(error){captureStartupError=error;}

// Bind print cleanup only after capture has selected its private profile.
const printer=require('./printing.cjs').create({BrowserWindow,session,root:path.join(app.getPath('userData'),'print-jobs'),log:code=>safety.log(code),allowOffscreenRetry:process.env.EO_PRINT_OFFSCREEN_RETRY==='1'});
const mediaFiles=new Map();

const perfTrace=require('./perf-trace.cjs');
perfTrace.init('main');
const {documentPath}=require('./document-path.cjs');
const {documentPaths}=require('./launch-paths.cjs');
const initialPaths = captureOptions||captureStartupError?[]:documentPaths(process.argv.slice(app.isPackaged?1:2),documentPath); for(const initial of initialPaths)pendingPaths.push(initial);
const perfBootStart=Date.now();
if(captureStartupError){try{captureConsoleError('ElixirOffice capture startup failed:\n'+captureStartupError.stack);}catch{void safety.log('console-error');}app.exit(1);}
else if(!app.requestSingleInstanceLock()){if(captureOptions)cleanupCapture().catch(()=>safety.log('capture-cleanup-failure')).then(()=>app.exit(1)).catch(()=>{void safety.log('capture-cleanup-failure');app.exit(1)});else app.quit();}
else {

app.on('second-instance',(_event,argv)=>{
 if(captureOptions)return;
 for(const file of documentPaths(argv.slice(1),documentPath))enqueueFile(file);
 const window=win;
 if(!window||window.isDestroyed())return;
 // Raising the editor again can compete with its native dialog on Linux (#109).
 const owner=registry.windows().find(item=>item.window===window);
 if(process.platform==='linux'&&owner&&documentDialogs.has(owner.id))return;
 window.show();window.focus();
});
app.on('open-file',(event,file)=>{event.preventDefault();if(captureOptions)return;const selected=documentPath(file);if(selected)enqueueFile(selected);});
app.whenReady().then(async()=>{perfTrace.mark('startup','app-ready',{ms:Date.now()-perfBootStart});await perfTrace.span('startup','start-function',()=>start());perfTrace.mark('startup','first-window-shown');}).catch(async error=>{
 if(captureOptions){console.error(error.message);appClosing=true;if(win&&!win.isDestroyed())win.destroy();try{await cleanupCapture()}catch{await safety.log('capture-cleanup-failure')}finally{app.exit(1)}}
 else {dialog.showErrorBox('ElixirOffice',t('error'));app.quit();}
}).catch(()=>{void safety.log('startup-failure');app.exit(1)});
}
async function cleanupCapture(){
 if(captureOptions?.profile){app.releaseSingleInstanceLock();await fs.rm(captureOptions.profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
}
let showHelpAction,showAboutAction;
function withActive(run){
 let focused=BrowserWindow.getFocusedWindow?.(),owner;
 if(!focused)return false;
 while(focused&&!owner){owner=registry.windows().find(item=>item.window===focused);focused=focused.getParentWindow?.();}
 if(!owner?.activeId)return false;
 const document=registry.document(owner.activeId);return registry.run(document,run);
}
function sendAction(name){
 if(name==='quit')return quitApplication('user');
 if(name==='move-menu')return showMoveMenu(registry.context());
 if(name==='close-tab')return closeDocument(registry.context());
 if(name==='help')return showHelpAction?.();
 if(name==='about')return showAboutAction?.();
 docContents().send('eo:action',name);
}
const documentFiles=new (require('./document-files.cjs').DocumentFiles)({platform:process.platform});
const recoveryRestores=new Map();let recoveryOffered=false;
const documentDialogs=new (require('./document-dialogs.cjs').DocumentDialogs)();
const dialog={showErrorBox:(...args)=>nativeDialog.showErrorBox(...args)};
for(const method of ['showMessageBox','showSaveDialog','showOpenDialog'])dialog[method]=(parent,options)=>{
 const document=registry.context(),validate=registry.capture(document.id);
 if(document.state.moving)throw Error(t('tabMoveBusy'));
 return documentDialogs.run(document.windowId,validate,()=>registry.run(document,()=>{focusDocument(document.id);return nativeDialog[method](parent,options);}));
};

// A click on a link to a file of this computer (the editor asked the user first): the file is opened with the system handler
// when it exists and is not a program; otherwise the user gets a message.
async function openLocalLink(document,url){
 const external=require('./external.cjs'),current=document.state.current;
 const result=await external.resolveLocal(url,{baseDir:current?.target?path.dirname(current.target):null,platform:process.platform});
 let problem=result.error&&(result.error==='invalid'?'failed':result.error);
 if(!problem){
  // the question is asked here, natively, so that no code of the page can open a file without it (default: Cancel)
  const window=registry.window(document.windowId)?.window;
  const ask={type:'question',message:t('linkConfirm'),detail:result.path,buttons:[t('linkOpen'),t('cancel')],defaultId:1,cancelId:1,noLink:true};
  const answer=await (window?nativeDialog.showMessageBox(window,ask):nativeDialog.showMessageBox(ask)).catch(()=>({response:1}));
  if(answer.response!==0)return;
  const failure=await shell.openPath(result.path);if(failure)problem='failed';
 }
 if(problem&&document.live&&!document.contents.isDestroyed()){
  const parsed=external.parseLocal(url,{baseDir:current?.target?path.dirname(current.target):null,platform:process.platform});
  const window=registry.window(document.windowId)?.window;
  const options={type:'warning',message:t({missing:'linkMissing',denied:'linkDenied',relative:'linkRelative',failed:'linkFailed'}[problem]),detail:parsed.path||url,buttons:[t('close')]};
  void (window?nativeDialog.showMessageBox(window,options):nativeDialog.showMessageBox(options)).catch(()=>{});
 }
}
function dispatchDocumentAction(document,name){
 const failed=()=>{void safety.log('tab-action-failure');if(document.live&&!document.contents.isDestroyed())document.contents.send('eo:action','external-error');return false;};
 try{focusDocument(document.id);return Promise.resolve(registry.run(document,()=>sendAction(name))).catch(failed);}
 catch{return Promise.resolve(failed());}
}
function installShellShortcuts(owner){
 installInterfaceZoom(owner.window.webContents);
 require('./shortcuts.cjs').install(owner.window.webContents,process.platform,()=>registry.active(owner.id)?.state.current?.format,name=>{
  const document=registry.active(owner.id);if(document)return dispatchDocumentAction(document,name);
 },()=>!captureOptions&&!!registry.active(owner.id),()=>languageInfo?.language);
}
function createSession(windowId,{pending=[],warm=false}={}){
 const document=tabHost.addDocument(registry.window(windowId),{state:{current:null,dirty:false,busy:false,closing:false,ready:false,pending,closePending:false,finishClosePending:null,destinations:new saveAs.Destinations(),artifacts:new (require('./artifacts.cjs').Artifacts)(),closePromise:null,closeResolve:null,waitingSave:false,closeAttempt:null,initialSelection:null,destinationLease:null,aiJobs:new Map(),openTrace:++openTrace,warm}});
 installInterfaceZoom(document.contents);
 const external=require('./external.cjs'),openExternal=external.handler(url=>shell.openExternal(url),()=>{if(document.live)document.contents.send('eo:action','external-error');},url=>openLocalLink(document,url));
 document.contents.setWindowOpenHandler(details=>external.reporter(details,resources.ORIGIN)||openExternal(details));
 document.contents.on('did-create-window',child=>{
  child.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  // The Presenter View window starts on about:blank and must still load its own page; every other navigation stays blocked.
  child.webContents.on('will-navigate',(event,url)=>{if(!external.reporter({url:event.url||url},resources.ORIGIN))event.preventDefault();});
 });
 require('./shortcuts.cjs').install(document.contents,process.platform,()=>document.state.current?.format,name=>{if(document.live)return dispatchDocumentAction(document,name);},()=>!captureOptions&&document.live,()=>languageInfo?.language);
 return document;
}
async function loadSession(document){
 await registry.run(document,()=>tabHost.loadDocument(document));
 if(document.live)registry.activate(document.id,{focus:false});
 return document;
}
async function moveSession(document,target,{point}={}){
 if(captureOptions)throw Error('Capture mode unavailable');
 const source=registry.window(document.windowId),state=document.state,validate=registry.capture(document.id);
 function available(){
  validate();
  if(state.busy||state.closing||state.closePending||document.closing||source.closeAllPending||documentDialogs.has(source.id)||registry.documents(source.id).some(item=>item.closing))throw Error(t('tabMoveBusy'));
  if(target&&(target.window.isDestroyed()||target.closeAllPending||documentDialogs.has(target.id)||registry.documents(target.id).some(item=>item.closing)))throw Error(t('tabMoveBusy'));
 }
 if(state.moving)throw Error(t('tabMoveBusy'));available();state.moving=true;
 let created=false;
 try{
  const renderer=await registry.run(document,()=>rendererState(false));available();
  if(renderer.opening)throw Error(t('tabMoveBusy'));
  if(!target){
   target=tabHost.createWindow();created=true;await target.ready;available();
   if(point){const area=screen.getDisplayNearestPoint(point).workArea,size=target.window.getBounds();
    target.window.setPosition(Math.round(Math.max(area.x,Math.min(point.x,area.x+Math.max(0,area.width-size.width)))),Math.round(Math.max(area.y,Math.min(point.y,area.y+Math.max(0,area.height-size.height)))));}
  }
  tabHost.moveDocument(document,target);win=target.window;
  target.window.show();target.window.focus();document.contents.focus();
  if(!source.documents.length){
   const documents=registry.windows().reduce((count,owner)=>count+owner.documents.length,0);
   if(process.platform==='darwin'){
    if(documents<MAX_DOCUMENTS)await loadSession(createSession(source.id));
   }else{source.allowClose=true;source.window.destroy();}
  }
  return {documentId:document.id,windowId:document.windowId};
 }catch(error){
  if(created&&target&&!target.window.isDestroyed()&&!target.documents.length){target.allowClose=true;target.window.destroy();}
  throw error;
 }finally{state.moving=false;}
}
const tabDrags=new (require('./tab-drags.cjs').TabDrags)();
function beginTabDrag(owner,document,token){
 if(captureOptions||document.state.busy||document.state.moving||document.closing||owner.closeAllPending||documentDialogs.has(owner.id))throw Error(t('tabMoveBusy'));
 return tabDrags.begin(document.id,owner.id,token);
}
function containsPoint(rect,point){return point.x>=rect.x&&point.x<rect.x+rect.width&&point.y>=rect.y&&point.y<rect.y+rect.height;}
function inTabStrip(owner,point){
 if(owner.window.isDestroyed()||owner.window.isFullScreen?.())return false;
 const rect=owner.window.getContentBounds();return containsPoint({...rect,height:tabHost.contentTop(owner)},point);
}
async function finishTabDrag(caller,token,drop){
 // The destination renderer's drop can arrive on a different IPC connection.
 // Give it time to consume the capability before the source's dragend fallback.
 if(!drop)await new Promise(resolve=>setTimeout(resolve,100));
 const entry=tabDrags.peek(token);if(!entry)return false;
 if(!screen?.getCursorScreenPoint)throw Error('Document drag unavailable');
 const point=screen.getCursorScreenPoint();
 if(!Number.isFinite(point.x)||!Number.isFinite(point.y))throw Error('Invalid document position');
 if(drop&&!inTabStrip(caller,point))return false;
 const consumed=tabDrags.take(token,{callerWindowId:caller.id,targetWindowId:drop?caller.id:undefined});if(!consumed)return false;
 let document,source;
 try{document=registry.document(consumed.documentId);source=registry.window(document.windowId);}catch{return false;}
 if(source.id!==consumed.windowId)return false;
 if(drop)return caller===source?false:moveSession(document,caller);
 if(containsPoint(source.window.getBounds(),point))return false;
 const target=registry.windows().slice().reverse().find(owner=>owner!==source&&inTabStrip(owner,point));
 return moveSession(document,target,{point});
}
function showMoveMenu(document){
 if(captureOptions)throw Error('Capture mode unavailable');
 const source=registry.window(document.windowId);
 const move=target=>{void moveSession(document,target).catch(()=>{if(document.live)document.contents.send('eo:action','external-error');});};
 const display=value=>{const clean=String(value).replace(/[\u0000-\u001f\u007f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').replace(/&/g,'&&');return process.platform==='win32'?clean:'\u2068'+clean+'\u2069';}; // Windows menus draw isolates as boxes (#75)
 const template=[{label:t('tabDetach'),click:()=>move()}];
 for(const owner of registry.windows())if(owner!==source&&!owner.window.isDestroyed()){
  const name=registry.active(owner.id)?.name||t('tabUntitled');
  template.push({label:t('tabMoveWindow').replace('{name}',()=>display(name)),click:()=>move(owner)});
 }
 const menu=Menu.buildFromTemplate(template);menu.popup({window:source.window});return true;
}
function showTabLimit(document){
 pendingLimitNotice=true;
 const owner=registry.windows().find(item=>!item.window.isDestroyed()&&(!document||item.id===document.windowId));
 if(owner&&documentHandlersReady){
  owner.window.show();owner.window.focus();owner.window.webContents.send('eo:tabs-limit');
  if(!owner.openInTabs){const active=registry.active(owner.id);if(active&&!active.contents.isDestroyed())active.contents.send('eo:action','tab-limit');}
  pendingLimitNotice=false;
 }
 return false;
}
function residentEnabled(){return settings.keepReadyInBackground===true||settings.warmEditorInBackground===true;}
function visibleWindows(){return registry.windows().filter(owner=>!owner.window.isDestroyed()&&owner.window.isVisible());}
function createWarmEditor(){
 if(!warmEditorManager)return;
 warmEditorManager.ensure();
}
function takeWarmEditor(){
 const warm=warmEditorManager?.take();
 if(!warm)return null;
 win=warm.owner.window;
 return warm;
}
function disposeWarmEditor(){warmEditorManager?.dispose();}
function scheduleWarmEditor(){
 if(!tabHost||!documentHandlersReady||!residentEnabled())return;
 warmEditorManager?.cancel();
 setTimeout(createWarmEditor,5000);
}
function showOwner(owner){
 win=owner.window;owner.window.show();owner.window.focus();
 const document=registry.active(owner.id)||createSession(owner.id);
 if(document.status==='opening')return loadSession(document);
 return Promise.resolve(document);
}
function refreshResidentTray(){
 if(process.platform==='darwin'||captureOptions)return;
 if(!residentEnabled()){residentTray?.destroy();residentTray=null;return;}
 if(residentTray)return;
 const icon=require('./tray-icon.cjs').create(path.join(__dirname,'icon.png'));
 residentTray=new Tray(icon);
 residentTray.setToolTip('ElixirOffice');
 residentTray.setContextMenu(Menu.buildFromTemplate([
  {label:t('newDocument'),click:()=>{const owner=takeWarmEditor()?.owner||registry.windows().find(item=>!item.window.isDestroyed()&&item.window.isVisible())||tabHost.createWindow();void showOwner(owner).then(document=>{if(document?.live)document.contents.send('eo:action','new');}).catch(()=>safety.log('startup-failure'));}},
  {label:t('open'),click:()=>{const owner=takeWarmEditor()?.owner||registry.windows().find(item=>!item.window.isDestroyed()&&item.window.isVisible())||tabHost.createWindow();void showOwner(owner).then(document=>{if(document?.live)document.contents.send('eo:action','open');}).catch(()=>safety.log('startup-failure'));}},
  {type:'separator'},
  {label:t('quit'),click:()=>void quitApplication('user')}
 ]));
}
function enqueueFile(filename){
 perfTrace.mark('open','open-requested',{name:path.basename(filename)});
 warmEditorManager?.cancel();
 if(!tabHost||!documentHandlersReady){
  const result=pendingPaths.push(filename);
  if(result==='limit')return showTabLimit();
  return true;
 }
 let owner,source,warm=takeWarmEditor();
 const refused=error=>{
  if(error?.code==='DOCUMENT_LIMIT')return showTabLimit(source);
  void safety.log('file-error');
  if(source?.live&&!source.contents.isDestroyed())source.contents.send('eo:action','external-error');
  return false;
 };
 try{
  owner=warm?.owner||registry.windows()[0]||tabHost.createWindow();win=owner.window;
  source=warm?.session||registry.active(owner.id)||createSession(owner.id);
 }catch(error){return refused(error);}
 const ready=source.status==='opening'?loadSession(source):Promise.resolve();
 return ready.then(()=>registry.run(source,()=>openFile(filename,{fromSystem:true}))).then(selection=>{
  if(selection&&source.live){source.state.initialSelection=selection;source.contents.send('eo:action','pending');}
  scheduleWarmEditor();
  return true;
 }).catch(error=>{scheduleWarmEditor();return refused(error);});
}
// Lock files next to open documents (see file-locks.cjs). Never allowed to fail an open or save.
const fileLocks=require('./file-locks.cjs'),lockHandles=new Map(),lockLog=code=>{void safety.log(code);};
const lockMe=()=>({...fileLocks.identity(typeof settings?.author==='string'?settings.author:''),held:file=>[...lockHandles.values()].some(handle=>handle.held.some(item=>item.file===file))});
async function lockFor(document,target,stale){
 if(captureOptions)return;
 try{
  const previous=lockHandles.get(document.id);
  if(previous&&previous.filename===target)return;
  lockHandles.delete(document.id);fileLocks.releaseSync(previous);
  if(!target)return;
  const handle=await fileLocks.acquire(target,lockMe(),{stale,log:lockLog});
  if(document.live===false){fileLocks.releaseSync(handle);return;}
  lockHandles.set(document.id,handle);
 }catch{lockLog('lock-failure');}
}
function releaseLocks(){for(const handle of lockHandles.values())fileLocks.releaseSync(handle);lockHandles.clear();}
process.on('exit',releaseLocks);
function releaseSession(document){
 const lock=lockHandles.get(document.id);lockHandles.delete(document.id);fileLocks.releaseSync(lock);
 documentFiles.forget(document.id);
 for(const [id,entry] of recoveryRestores)if(entry.documentId===document.id)recoveryRestores.delete(id);
 for(const job of document.state.aiJobs.values())job.abort();document.state.aiJobs.clear();
}
function focusDocument(id){
 const document=registry.document(id),owner=registry.window(document.windowId);
 registry.activate(id);owner.window.show();owner.window.focus();return document;
}
async function restoreRecovery(id){
 if(captureOptions)throw Error('Capture mode unavailable');
 let entry=recoveryRestores.get(id);
 if(entry){if(entry.promise)await entry.promise;focusDocument(entry.documentId);return null;}
 entry={documentId:null,promise:null};recoveryRestores.set(id,entry);
 entry.promise=prepareDocument(async()=>{
  const restored=await recovery.read(id);
  const token=crypto.randomUUID(),document=registry.context(),validate=registry.capture(document.id);
  documentState().current={token,recoveryId:token,restoredFrom:id,name:restored.name,format:restored.format,target:null,embeddedObjects:['odt','ods','odp'].includes(restored.format)?packageGuard.embeddedObjects(restored.data):0};
  documentState().current.protected=password.encrypted(restored.data,restored.format);documentState().current.recoveryLocked=documentState().current.protected;
  documentState().dirty=true;title();entry.documentId=document.id;recoveryRestores.set(token,entry);
  // A restored copy has its own durable recovery identity. Do not let it share
  // the original editor's AutoRecover file when both documents remain open.
  await files.scoped({scope:token,id:'recovery-restore'},options=>recovery.save({id:token,name:restored.name,format:restored.format},restored.data,options));validate();
  const otherOwner=registry.windows().some(owner=>registry.documents(owner.id).some(other=>other!==document&&other.state.current&&(other.state.current.recoveryId||other.state.current.token)===id));
  if(!otherOwner){await recovery.remove(id);validate();}
  return {token:documentState().current.token,name:documentState().current.name,format:documentState().current.format,bytes:restored.data,recovered:true,runtime:conversionRuntime};
 });
 try{return await entry.promise;}
 catch(error){for(const [key,value] of recoveryRestores)if(value===entry)recoveryRestores.delete(key);throw error;}
 finally{entry.promise=null;}
}
function clearDestination(){
 const state=documentState();state.destinations.clear();documentFiles.release(state.destinationLease);state.destinationLease=null;
}
async function withDestination(target,{copy=false,adopt=false}={},run){
 const document=registry.context(),state=documentState(),validate=registry.capture(document.id);
 if(state.destinationLease&&state.destinationLease.target!==path.resolve(target)){documentFiles.release(state.destinationLease);state.destinationLease=null;}
 const lease=state.destinationLease?.target===path.resolve(target)?state.destinationLease:await documentFiles.reserve(document.id,target);
 try{
  validate();const destination=await documentFiles.validate(lease,{pin:true});validate();
  if(copy){
   const source=state.current?.sourceTarget||state.current?.target;
   if(source){
    let original;
    try{original=await require('./document-files.cjs').identity(source,{platform:process.platform});}
    catch(error){if(error.code!=='ENOENT')throw error;}
    if(original?.keys.some(key=>destination.keys.includes(key)))throw Error('Export to a different file. Your original file was not changed.');
   }
  }
  validate();const saved=await run();validate();
  if(adopt){
   // Keep path ownership immediately after a committed save even if a scanner
   // briefly refuses metadata access; exact alias identity is refreshed below.
   documentFiles.claimPending(document.id,{target:saved.target,keys:lease.keys.filter(key=>key.startsWith('path:'))});
   try{documentFiles.claim(document.id,await require('./document-files.cjs').identity(saved.target,{platform:process.platform}));}
   catch(error){await safety.log('file-error');await safety.log(error?.code);}
  }
  return saved;
 }catch(error){if(error.code==='DOCUMENT_DESTINATION_OPEN')throw Error(t('tabDestinationBusy'));throw error;}
 finally{documentFiles.release(lease);if(state.destinationLease===lease)state.destinationLease=null;}
}
// Navigation preferences affect future documents; existing editors retain their owners.
async function routedSession(source){
 registry.assertCapacity(t('tabLimit'));
 const validate=registry.capture(source.id);
 let owner=registry.window(source.windowId),created=false;
 if(settings.openInTabs!==true){owner=tabHost.createWindow();created=true;}
 try{
  await owner.ready;validate();
  if(settings.openInTabs===true)tabHost.setTabbed(owner,true);
  const document=createSession(owner.id);
  return document;
 }catch(error){
  if(created&&!owner.window.isDestroyed()&&!owner.documents.length){owner.allowClose=true;owner.window.destroy();}
  throw error;
 }
}
function removeFailedSession(document){
 const owner=registry.window(document.windowId);
 if(document.live)tabHost.removeDocument(document);
 if(!owner.documents.length&&!owner.window.isDestroyed()){owner.allowClose=true;owner.window.destroy();}
}
async function prepareDocument(prepare){
 const source=registry.context(),validate=registry.capture(source.id);
 if(captureOptions)return prepare();
 if(!source.state.current){tabHost.setTabbed(registry.window(source.windowId),settings.openInTabs===true);return prepare();}
 const document=await routedSession(source);
 try{
  const selection=await registry.run(document,prepare);validate();
  document.state.initialSelection=selection;await loadSession(document);
  const owner=registry.window(document.windowId);win=owner.window;owner.window.show();owner.window.focus();return null;
 }catch(error){documentFiles.forget(document.id);removeFailedSession(document);throw error;}
}
function newFromBuiltIn(source,bytes,name,{stagedOffice=false}={}){
 const format=defaultSaveFormat.forNewDocument(source,captureOptions||stagedOffice?'office':settings.defaultSaveFormat);
 const current={token:crypto.randomUUID(),name:name+'.'+format,format,target:null};
 clearDestination();documentState().current=current;documentState().dirty=stagedOffice;title();
 // These shipped inputs are still OOXML and preserve their localized content.
 // Only the renderer's open payload carries the seed format for local conversion;
 // the working document and its first Save already have the selected format.
 return {token:current.token,name:current.name,format,bytes:files.documentIpcBytes(bytes),runtime:conversionRuntime,
   ...(source===format?{}:{sourceFormat:source}),...(stagedOffice?{newContent:true}:{})};
}
async function newBlank(format){
 return prepareDocument(async()=>{
  if(format==='pdf'&&!captureOptions){
   const current={token:crypto.randomUUID(),name:t('untitled')+'.pdf',format,target:null};
   clearDestination();documentState().current=current;documentState().dirty=false;title();
   return {token:current.token,name:current.name,format,bytes:new Uint8Array(blankPdfForm.blank()),newPdfForm:true,blankStart:true};
  }
  defaultSaveFormat.forNewDocument(format,'office');
  const bytes=await fs.readFile(format==='docx'?path.join(assets,'desktop-home/blanks',documentLanguage()+'.docx'):path.join(assets,'templates','new.'+format));
  return {...newFromBuiltIn(format,bytes,t('untitled')),blankStart:true};
 });
}
async function openFile(filename,{fromSystem=false}={}){
 const source=registry.context(),validate=registry.capture(source.id);
 // An OS launch is not the renderer's current file command. Recheck Home's
 // ownership after asynchronous reads and prompts, instead of reserving a
 // stale idle result while File > New (or a template) is preparing there.
 const canReuse=()=>!source.state.current&&(!fromSystem||!source.state.busy);
 let result;
 try{
 result=await documentFiles.open(filename,async file=>{
  if(!canReuse())registry.assertCapacity(t('tabLimit'));
  let opened;
  try{opened=await perfTrace.span('open','file-read',()=>files.read(file.target),{name:path.basename(file.target)});}
  catch(error){await safety.log('file-error');await safety.log(error?.code);throw Error(require('./errors.js').openMessage(error,languageInfo?.strings,process.platform));}
  validate();
  const after=await require('./document-files.cjs').identity(file.target,{platform:process.platform});
  if(!file.keys.every(key=>after.keys.includes(key)))throw Error('The file changed while opening. Choose it again.');
  validate();
  // Another user or application may have the file open (Office ~$ file, LibreOffice lock): ask, or open read-only.
  let readOnly=false,stale;
  if(!captureOptions&&files.extension(file.target)!=='pdf'&&!tempLocation.isTemporaryPath(file.target)){
   if(!await fileLocks.writable(file.target))readOnly=true;
   else{
    const found=await fileLocks.inspect(file.target,lockMe());validate();stale=found.stale;
    if(found.locked){
     const answer=await dialog.showMessageBox(documentWindow(),{type:'warning',title:'ElixirOffice',modal:true,message:t('lockedMessage').replace('{file}',()=>path.basename(file.target)).replace('{user}',()=>found.user||t('lockedUnknownUser')),buttons:[t('lockOpenReadOnly'),t('lockEditAnyway'),t('cancel')],normalizeAccessKeys:true,defaultId:0,cancelId:2});
     validate();
     if(answer.response===2)throw Object.assign(Error('Open cancelled'),{code:'OPEN_CANCELLED'});
     readOnly=answer.response===0;
    }
   }
  }
  const document=canReuse()?source:await routedSession(source);
  try{
   const selection=await registry.run(document,()=>perfTrace.span('open','select-prepare',()=>select(file.target,opened,{readOnly}),{name:path.basename(file.target)}));validate();
   if(!readOnly&&registry.run(document,()=>documentState().current?.target))await lockFor(document,file.target,stale);
   if(document!==source){document.state.initialSelection=selection;await loadSession(document);}
   return {documentId:document.id,selection};
  }catch(error){if(document!==source)removeFailedSession(document);throw error;}
 });
 }catch(error){if(error?.code==='OPEN_CANCELLED')return null;if(error.code==='DOCUMENT_LIMIT')throw Object.assign(Error(t('tabLimit')),{code:error.code});if(error.code==='DOCUMENT_DESTINATION_OPEN')throw Error(t('tabDestinationBusy'));if(error?.code){await safety.log('file-error');await safety.log(error.code);throw Error(require('./errors.js').openMessage(error,languageInfo?.strings,process.platform));}throw error;}
 validate();
 const document=registry.document(result.documentId),owner=registry.window(document.windowId);
 registry.activate(document.id);owner.window.show();owner.window.focus();
 return !result.existing&&document===source?result.selection:null;
}
const CLOSE_SAVE_TIMEOUT=30000;
function settleClose(document,result){
 const state=document.state,resolve=state.closeResolve;
 clearTimeout(state.closeSaveTimer);state.closeSaveTimer=null;
 state.closeResolve=null;state.closePromise=null;state.closePending=false;state.waitingSave=false;state.closeAttempt=null;document.closing=false;
 if(document.live&&!document.contents.isDestroyed()){
  try{document.contents.send('eo:action','resume-close');registry.changed(document.windowId);}catch{void safety.log('close-notification-failure');}
 }
 resolve?.(result);return result;
}
function waitForCloseSave(document){
 const state=document.state,attempt=state.closeAttempt;
 clearTimeout(state.closeSaveTimer);
 state.closeSaveTimer=setTimeout(()=>{
  if(state.closeAttempt!==attempt||!state.waitingSave)return;
  if(!document.live||document.contents.isDestroyed()){settleClose(document,true);return;}
  // Release only this close attempt. A still-running atomic write keeps its
  // own busy/rollback protection, and a late save acknowledgement cannot close.
  settleClose(document,false);
  try{
   void registry.run(document,()=>dialog.showMessageBox(documentWindow(),{type:'warning',title:'ElixirOffice',message:t('tabSaveWaitTimeout'),buttons:['OK'],defaultId:0,cancelId:0})).catch(()=>safety.log('close-save-timeout-dialog'));
  }catch{void safety.log('close-save-timeout-dialog');}
 },CLOSE_SAVE_TIMEOUT);
 state.closeSaveTimer.unref?.();
}
function pauseCloseSave(document){
 const state=document.state;
 clearTimeout(state.closeSaveTimer);state.closeSaveTimer=null;
 return state.closePending&&state.waitingSave?state.closeAttempt:null;
}
function finishCloseSaveChooser(document,attempt,selected){
 const state=document.state;
 if(typeof attempt!=='string'||state.closeAttempt!==attempt||!state.closePending||!state.waitingSave)return;
 if(selected)waitForCloseSave(document);
 else settleClose(document,false);
}
function matchesCloseAttempt(attemptId){
 const state=documentState();
 return typeof attemptId==='string'&&state.closeAttempt===attemptId&&state.closePending&&state.waitingSave;
}
function closeDocument(document){
 if(!document.live||document.contents.isDestroyed()){if(quitPending)updateExitSafe=false;return Promise.resolve(true);}
 return registry.run(document,()=>{
  const state=documentState();if(state.moving)return Promise.resolve(false);if(state.closePromise)return state.closePromise;
  const owner=registry.window(document.windowId);
  if(registry.documents(owner.id).some(other=>other!==document&&other.closing))return Promise.resolve(false);
  registry.activate(document.id);
  state.closeAttempt=crypto.randomUUID();state.closePending=true;document.closing=true;registry.changed(document.windowId);
  state.closePromise=new Promise(resolve=>{state.closeResolve=resolve;});
  performClose(document).catch(()=>{if(document.live)closeReason('dialog-failure');settleClose(document,false);}).finally(()=>{
   if(owner.writeBarrier){owner.writeBarrier=false;files.resumeWrites();}
  }).catch(()=>{settleClose(document,false);void safety.log('window-close-failure');});
  return state.closePromise;
 });
}
async function performClose(document){
 const validate=registry.capture(document.id);
 try{
  const state=await rendererState();validate();
  if(documentState().busy||state.opening)throw Error('close-busy');
  await closeDeadline(flushPreferences());validate();
  const confirmed=await rendererState(false);validate();
  if(documentState().busy||confirmed.opening)throw Error('close-busy');
  documentState().dirty=confirmed.dirty===true;title();
  if(!documentState().dirty){
   if(documentState().current)await closeDeadline(recovery.remove(documentState().current.recoveryId||documentState().current.token));
   validate();await finishClose(confirmed.editLocation);return;
  }
  const result=await dialog.showMessageBox(documentWindow(),decisions.unsaved(t,true,documentState().current?.name,process.platform));validate();
  if(result.response===0){documentState().waitingSave=true;waitForCloseSave(document);docContents().send('eo:action','save-close',{attemptId:documentState().closeAttempt});return;}
  if(decisions.discard(result,true,process.platform)){
   if(documentState().current){documentState().current.recoveryVersion=(documentState().current.recoveryVersion||0)+1;await closeDeadline(recovery.remove(documentState().current.recoveryId||documentState().current.token));}
   validate();await finishClose();return;
  }
  settleClose(document,false);
 }catch(error){
  clearTimeout(document.state.closeSaveTimer);document.state.closeSaveTimer=null;document.state.waitingSave=false;
  if(!document.live||document.contents.isDestroyed()){settleClose(document,true);return;}
  closeReason(error.message==='close-busy'?'busy-choice':'state-or-cleanup-failure');
  documentWindow().show();
  const result=await dialog.showMessageBox(documentWindow(),decisions.busy(t,documentState().current?.name));validate();
  if(result.response===1){await cancelRendererOperation();validate();await finishClose();}
  else settleClose(document,false);
 }
}
function closeWindow(owner){
 if(owner.replacingFrame)return owner.nativeRecoveryPromise.then(()=>closeWindow(owner),()=>false);
 if(owner.closePromise)return owner.closePromise;
 owner.closeAllPending=true;registry.syncThrottle(owner.id);
 owner.closePromise=(async()=>{
  await rememberGeometry(owner.window,{flush:true});
  for(const id of [...owner.documents]){
   let document;
   try{document=registry.document(id);}catch{
    if(quitPending)updateExitSafe=false;
    const unavailable=registry.remove(id);
    if(unavailable){
     try{releaseSession(unavailable);settleClose(unavailable,true);owner.window.contentView.removeChildView(unavailable.view);}
     catch{void safety.log('window-close-failure');}
    }
    continue;
   }
   try{if(!await closeDocument(document)&&document.live&&!document.contents.isDestroyed())return false;}
   catch{
    if(!document.live||document.contents.isDestroyed())continue;
    settleClose(document,false);void safety.log('window-close-failure');return false;
   }
  }
  if(!owner.window.isDestroyed()){owner.allowClose=true;owner.window.destroy();}
  return true;
 })().catch(()=>{owner.allowClose=false;void safety.log('window-close-failure');return false;}).finally(()=>{owner.closePromise=null;owner.closeAllPending=false;if(registry.windows().includes(owner))registry.syncThrottle(owner.id);if(registry.windows().includes(owner)&&!owner.window.isDestroyed())registry.changed(owner.id);});
 return owner.closePromise;
}
let quitPending;
function markSystemExit(){
 systemExiting=true;updateExitSafe=false;updateController?.dispose();releaseNotice?.dispose();
}
async function restoreAfterExitFailure(){
 appClosing=false;files.resumeWrites();
 const live=registry.windows().find(owner=>!owner.window.isDestroyed());
 if(live){live.allowClose=false;live.window.show();return;}
 if(!tabHost)return;
 const owner=tabHost.createWindow();win=owner.window;
 await owner.ready;await loadSession(createSession(owner.id));
}
function quitApplication(reason='unknown',{restart=false}={}){
 if(quitPending)return quitPending;
 quitPending=(async()=>{
  const barrier=async({installing=false}={})=>{
   updateExitSafe=true;
   disposeWarmEditor();
   for(const owner of registry.windows())if(!await closeWindow(owner))return false;
   if(registry.windows().some(owner=>!owner.window.isDestroyed()))return false;
   if(installing||restart){
    if(!updateExitSafe||systemExiting)return false;
    await closeDeadline(preferenceWriteQueue);await closeDeadline(preferences.barrier());await closeDeadline(recovery.barrier());
    await closeDeadline(files.cancelPending({deadline:Date.now()+3000}));
    await closeDeadline(files.cleanupBackups());
    await closeDeadline(Promise.all([preferences.barrier(),recovery.barrier(),saveDiagnostics.flush()]));
    if(!updateExitSafe||systemExiting||registry.windows().some(owner=>!owner.window.isDestroyed()))return false;
   }
   return true;
  };
  const quit=()=>{
   if(restart){if(systemExiting)throw Error('System exit pending');app.relaunch({args:require('./display-language.cjs').restartArguments(process.argv.slice(1))});}
   disposeWarmEditor();residentTray?.destroy();residentTray=null;appClosing=true;app.quit();
  };
  if(updateController)return updateController.exit({reason:systemExiting?'shutdown':reason,barrier,quit,restore:restoreAfterExitFailure});
  if(!await barrier())return false;quit();return true;
 })().catch(async()=>{appClosing=false;if(restart)try{await restoreAfterExitFailure();}catch{}void safety.log('application-quit-failure');return false;}).finally(()=>{quitPending=null;});
 return quitPending;
}
function refreshReleaseNotice(){if(!appClosing&&!systemExiting)void releaseNotice?.check();}
function broadcastReleaseNotice(){
 let notice=captureOptions?null:releaseNotice?.notice()||null;
 if(notice&&updateController)notice=updateController.decorate(notice);
 for(const owner of registry.windows())for(const document of registry.documents(owner.id)){
  try{if(document.live&&!document.contents.isDestroyed())document.contents.send('eo:release-notice',notice);}catch{}
 }
}

// Show Quick Access Toolbar (default on): pushed live to every open document, in every window and tab.
function broadcastQuickAccess(){
 const visible=settings.showQuickAccess!==false;
 for(const owner of registry.windows())for(const document of registry.documents(owner.id)){
  try{if(document.live&&!document.contents.isDestroyed())document.contents.send('eo:quick-access',visible);}catch{}
 }
}
function broadcastQuickAccessCommands(){
 const commands=quickAccess.read(settings.quickAccessCommands);
 for(const owner of registry.windows())for(const document of registry.documents(owner.id)){
  try{if(document.live&&!document.contents.isDestroyed())document.contents.send('eo:quick-access-commands',commands);}catch{}
 }
}

function authorize(event) {
 if(safety.failed)throw Error(t('fatalMessage'));
 return registry.authorizeDocument(event);
}
function preferenceWrite(run){
 const saved=preferenceWriteQueue.catch(()=>{}).then(run);preferenceWriteQueue=saved;return saved;
}
function persist(){return preferenceWrite(()=>preferences.save(settings))}
function flushPreferences(){return preferenceWriteQueue.catch(()=>{}).then(()=>preferences.flush())}
function interfaceOptions(){return {value:captureOptions?100:interfaceSize.read(settings.interfaceSize),levels:interfaceSize.levels};}
function applyInterfaceZoom(contents){
 if(!contents||contents.isDestroyed())return;
 contents.setZoomFactor?.(interfaceOptions().value/100);
}
function installInterfaceZoom(contents){
 applyInterfaceZoom(contents);
 contents.on('did-finish-load',()=>applyInterfaceZoom(contents));
}
function setInterfaceSize(value){
 if(captureOptions)throw Error('Interface size unavailable in capture mode');
 if(quitPending||appClosing||systemExiting)throw Error('Application close is pending');
 const selected=interfaceSize.validate(value);
 return preferenceWrite(async()=>{
  // Do not publish or apply a preference until its atomic write succeeds.
  await preferences.save({...settings,interfaceSize:selected});
  settings.interfaceSize=selected;
  for(const owner of registry.windows()){
   applyInterfaceZoom(owner.window.webContents);
   for(const document of registry.documents(owner.id))applyInterfaceZoom(document.contents);
   tabHost.bounds(owner);registry.changed(owner.id);
  }
  refreshInterfaceMenu();return interfaceOptions();
 });
}



function title(){
 const document=registry.context(),owner=registry.window(document.windowId);
 tabHost.bounds(owner);
 registry.update(document.id,{name:documentState().current?.name||'',dirty:documentState().dirty});
 if(owner.activeId===document.id)owner.window.setTitle((documentState().dirty?'* ':'')+(documentState().current?.name?documentState().current.name+(documentState().current.readOnly?' '+t('readOnlySuffix'):'')+' — ':'')+'ElixirOffice');
}

function finishClose(location){
 const document=registry.context(),state=documentState(),validate=registry.capture(document.id);
 if(state.finishClosePending)return state.finishClosePending;
 state.finishClosePending=(async()=>{
  const token=state.current?.token;
  for(const warning of files.writeWarnings()){
   const scope=JSON.parse(warning.key)[0];if(!token||scope!==token)continue;
   const error={rollbackUncertain:true,message:'SAVE_RESTORE_UNCERTAIN:'+JSON.stringify(warning.backupName)};
   await dialog.showMessageBox(documentWindow(),{type:'warning',title:'ElixirOffice',message:require('./errors.js').message(error,languageInfo?.strings),buttons:[t('close')],normalizeAccessKeys:true,defaultId:0,cancelId:0});
   validate();files.acknowledgeWriteWarning(warning.key);
  }
  await files.cleanupBackups();validate();await saveDiagnostics.flush();validate();
  await rememberEditLocation(location);validate();
  const owner=registry.window(document.windowId);state.closing=true;
  releaseSession(document);tabHost.removeDocument(document);
  // A retained Home must accept new writes only after cancellation cleanup completed.
  if(!owner.closeAllPending&&owner.writeBarrier){owner.writeBarrier=false;files.resumeWrites();}
  if(!owner.documents.length){
   if(owner.closeAllPending){owner.allowClose=true;owner.window.destroy();}
   else await loadSession(createSession(owner.id));
  }
  settleClose(document,true);
 })().finally(()=>{state.finishClosePending=null;});
 return state.finishClosePending;
}
let closeLogWrite=Promise.resolve();
function closeReason(reason) {
  if(quitPending)updateExitSafe=false;
  // Fixed reason codes only; serialize writes and retain at most 64 KiB.
  closeLogWrite=closeLogWrite.then(async()=>{
    const flags=require('node:fs').constants;
    const handle=await fs.open(path.join(app.getPath('userData'),'desktop-close.log'),flags.O_WRONLY|flags.O_CREAT|flags.O_APPEND|flags.O_NOFOLLOW,0o600);
    try{
      await handle.chmod(0o600);
      const line=Buffer.from(new Date().toISOString()+' '+reason+'\n');
      if((await handle.stat()).size+line.length>64*1024)await handle.truncate(0);
      await handle.write(line);
    }finally{await handle.close()}
  }).catch(async error=>{await safety.log('font-list-error');await safety.log(error?.code);});
  return closeLogWrite;
}
async function closeDeadline(work,deadline=Date.now()+3000) {
  let timer;
  try{return await Promise.race([work,new Promise((_resolve,reject)=>{timer=setTimeout(()=>reject(Error('Close state unavailable')),Math.max(0,deadline-Date.now()))})])}
  finally{clearTimeout(timer)}
}
async function cancelRendererOperation(){
  const deadline=Date.now()+3000,token=documentState().current?.token;
  const owner=registry.window(registry.context().windowId);
  const lastDocument=registry.windows().reduce((count,item)=>count+item.documents.length,0)===1;
  const stopAll=lastDocument&&(owner.closeAllPending||process.platform!=='darwin');
  if(stopAll)owner.writeBarrier=true;
  const settled=stopAll?files.cancelPending({deadline}):token?files.cancelPending({scope:token,deadline}):Promise.resolve(0);
  try{await closeDeadline(docContents().executeJavaScript('globalThis.EODesktopCancelOperation?.()'),deadline);}
  catch{closeReason('operation-cancel-unavailable');}
  // A timeout keeps the window alive; rollback/backup cleanup must settle first.
  await closeDeadline(settled,deadline);
}
async function savedTarget(id){
  try{return await documentState().artifacts.resolve(id,documentState().current?.token);}
  catch{throw Error('Saved file unavailable');}
}
async function rendererState(lock=true) {
  const state=await closeDeadline(docContents().executeJavaScript('globalThis.EODesktopState ? globalThis.EODesktopState(false) : {dirty:true,opening:true}'));
  if(lock)docContents().send('eo:action','prepare-close');return state;
}
async function discard(allowSave=false) {
  if(!documentState().current)return true;
  try{
  let state=await rendererState();
  if(state.opening)throw Error('Wait for the document to finish opening');
  documentState().dirty=state.dirty===true;
  await flushPreferences();
  if(allowSave){
   state=await rendererState(false);
   if(state.opening)throw Error('Wait for the document to finish opening');
   documentState().dirty=state.dirty===true;
  }
  if(!documentState().dirty){
   if(documentState().current)await recovery.remove(documentState().current.recoveryId||documentState().current.token);
   await rememberEditLocation(state.editLocation);
   return true;
  }
  const result=await dialog.showMessageBox(documentWindow(),decisions.unsaved(t,allowSave,documentState().current?.name,process.platform));
  // Choose the shared destination-ticket path before saving a document without a target.
  if(allowSave&&result.response===0)return documentState().current.target?'save':'save-as';
  const discarded=decisions.discard(result,allowSave,process.platform);
  if(discarded&&documentState().current){documentState().current.recoveryVersion=(documentState().current.recoveryVersion||0)+1;await recovery.remove(documentState().current.recoveryId||documentState().current.token);}
  return discarded;
  }finally{docContents().send('eo:action','resume-close')}
}
async function rememberEditLocation(location){
  if(!location||captureOptions||documentState().dirty||!editLocation.record(settings.recents,documentState().current,location))return;
  try{await closeDeadline(persist());}
  catch(error){void safety.log('file-error');void safety.log(error?.code);}
}
async function remember(target) {
  const current=documentState().current,previous=settings.recents.find(item=>item.target===target);
  const position=editLocation.recalled(previous,current);
  settings.recents=settings.recents.filter(item=>item.target!==target);
  settings.recents.unshift({id:crypto.randomUUID(),target,name:path.basename(target),...(position?{editLocation:{hash:current.hash,position}}:{})});settings.recents=settings.recents.slice(0,15);
  try{await persist();return true}
  catch(error){await safety.log('file-error');await safety.log(error?.code);return false}
}
async function select(filename,prepared,{readOnly=false,rememberRecent=true}={}) {
  let opened;
  try{opened=prepared||await files.read(filename)}
  catch(error){
    await safety.log('file-error');await safety.log(error?.code);
    throw Error(require('./errors.js').openMessage(error,languageInfo?.strings,process.platform));
  }
  const {bytes,...metadata}=opened;
  const sourceExtension=files.extension(opened.target),sourceFormat=sourceExtension==='markdown'?'md':sourceExtension,format=require('./formats.cjs').canonical[sourceFormat]||sourceFormat;
  try{require('./container-check.cjs').check(bytes,sourceFormat)}
  catch(error){await safety.log('file-error');throw Error(require('./errors.js').openMessage(error,languageInfo?.strings,process.platform));}
  documentState().artifacts.clear();clearDestination();
  documentState().current={...metadata,sourceTarget:opened.target,token:crypto.randomUUID(),name:path.basename(opened.target),format,sourceFormat,temporary:tempLocation.isTemporaryPath(opened.target),readOnly:readOnly===true};
  documentState().current.protected=password.encrypted(bytes,sourceFormat);documentState().current.recoveryLocked=documentState().current.protected;
  if(format!==sourceFormat){documentState().current.target=null;documentState().current.name=path.basename(opened.target).replace(/\.[^.]+$/,'.'+format)}
  const position=!captureOptions&&editLocation.recalled(settings.recents.find(item=>item.target===opened.target),documentState().current);
  documentState().dirty=false;title();if(rememberRecent)await remember(opened.target);
  return {token:documentState().current.token,name:documentState().current.name,bytes:files.documentIpcBytes(bytes),format:documentState().current.format,sourceFormat,temporary:documentState().current.temporary,readOnly:documentState().current.readOnly,...(!captureOptions&&format==='pdf'&&!documentState().current.protected&&!readOnly&&settings.openUnsupportedPdfCopies===true?{autoPdfDraft:true}:{}),runtime:conversionRuntime,...(position?{editLocation:position}:{})};
}
let homeFontDiscovery,homeFontGeneration;
let openFontTimer;
function scheduleFontDiscovery(){
 if(homeFontDiscovery||openFontTimer||captureOptions||settings.fontConsent!==true)return;
 openFontTimer=setTimeout(()=>{
  openFontTimer=null;
  const busy=registry.windows().some(owner=>registry.documents(owner.id).some(document=>document.status!=='ready'||document.state.busy||document.state.moving));
  if(busy){scheduleFontDiscovery();return;}
  discoverFontsInBackground();
 },5000);
}
function discoverFontsInBackground(){
 const generation=fonts.generation||0;
 if(homeFontDiscovery&&homeFontGeneration===generation)return;
 homeFontGeneration=generation;
 const started=Date.now();perfTrace?.mark('fonts','font-scan-start');homeFontDiscovery=fonts.index();
 homeFontDiscovery.then(()=>{
  perfTrace?.record('fonts','font-scan',Date.now()-started);
  if(typeof openDiagnostics!=='undefined')void openDiagnostics.record({trace:0,stage:'font-discovery',durationMs:Date.now()-started,outcome:'ok'});
  if(!captureOptions&&settings.fontConsent===true&&generation===(fonts.generation||0)&&win&&!win.isDestroyed())
   for(const owner of registry.windows())for(const document of registry.documents(owner.id))document.contents.send('eo:action','font-index-ready');
 }).catch(()=>{if(typeof openDiagnostics!=='undefined')void openDiagnostics.record({trace:0,stage:'font-discovery',durationMs:Date.now()-started,outcome:'failed'});});
}
function templateFonts(templates,language,defer=false){
 if(defer||!templates.some(template=>template.systemLocales?.includes(language))||captureOptions||settings.fontConsent!==true)return {};
 const index=fonts.peek();
 if(index)return {index};
 discoverFontsInBackground();
 return {};
}
function active(token) { if(!documentState().current||typeof token!=='string'||documentState().current.token!==token)throw Error('No active document handle'); }
function output(input,pdf=false) {
  if(!(input instanceof Uint8Array)||input.byteLength>512*1024*1024)throw Error('Invalid document output');
  const bytes=Buffer.from(input);
  if(pdf ? bytes.subarray(0,5).toString()!=='%PDF-' : bytes[0]!==80||bytes[1]!==75)throw Error('Invalid document output');
  return bytes;
}
async function operation(run){
 const state=documentState(),command=registry.command();
 if(state.closePending&&command==='recovery-save')return false;
 if(state.busy||state.moving)throw Error('Another file operation is running');
 const closeSave=['save','save-as-choose','save-as-info','save-as-cancel','password-lock','recovery-clear','export','pdf'];
 if(state.closePending&&!(state.waitingSave&&closeSave.includes(command)))throw Error('Document close is pending');
 const document=registry.context(),validate=registry.capture(document.id);
 state.busy=true;registry.syncThrottle(document);try{const result=await run();validate();return result;}catch(error){if(['save','save-as-choose','export','pdf','rename'].includes(command))clearDestination();if(error.code==='DOCUMENT_DESTINATION_OPEN')throw Error(t('tabDestinationBusy'));throw error;}finally{state.busy=false;if(document.live)registry.changed(document.windowId);}
}
function operationStage(scope,id,phase){
 if(typeof id==='string'&&/^local-operation-[0-9]+$/.test(id))docContents().send('eo:operation-stage',{scope,id,phase});
}
async function takeDestination(ticket,format,route){
  try{return await documentState().destinations.take(ticket,documentState().current,format,route)}
  catch(error){if(error.code==='SAVE_AS_SELECTION')throw Error(t('saveDestinationChanged'));throw error;}
}
function handle(name,run){
 ipcMain.handle('eo:'+name,perfTrace.wrapIpc('main','eo:'+name,(event,...args)=>{
  const document=authorize(event);
  return registry.run(document,async()=>{
   try{return await run(...args);}
   catch(error){if(/^(?:E[A-Z0-9_]+|UNKNOWN)$/.test(error?.code||'')){await safety.log('file-error');await safety.log(error.code);}throw error;}
  },name);
 }));
}
async function start() {
  saveDiagnostics=require('./save-diagnostics.cjs').create(()=>app.getPath('userData'),{version:app.getVersion(),electron:process.versions?.electron,node:process.versions?.node,platform:process.platform,windowsBuild:require('node:os').release()});
  openDiagnostics=require('./open-diagnostics.cjs').create(()=>app.getPath('userData'),{version:app.getVersion(),electron:process.versions?.electron,platform:process.platform});
  files.setDiagnostics(event=>saveDiagnostics.record(event));
  await printer.cleanup().catch(()=>safety.log('print-cleanup-failure'));
  preferences=require('./settings-store.cjs')(app.getPath('userData'));
  recovery=new (require('./recovery.cjs').Recovery)(app.getPath('userData'));
  try{settings=JSON.parse(await fs.readFile(path.join(app.getPath('userData'),'desktop-settings.json'),'utf8'));settings.recents=require('./recent-files.cjs').normalize(settings.recents);settings.personalTemplates=personalTemplates.normalize(settings.personalTemplates);settings.fontConsent=settings.fontConsent===true;}
  catch(error){if(error.code!=='ENOENT')throw error}
  const preferred=captureOptions?captureOptions.locales:[...(app.getPreferredSystemLanguages?.()||[]),app.getLocale()];
  languageInfo=await locale.load(assets,preferred,captureOptions?undefined:{argv:process.argv.slice(app.isPackaged?1:2),setting:settings.displayLanguage});
  // Display preferences never rewrite document content or default proofing language.
  defaultDocumentLanguage=locale.choose(preferred,languageInfo.supported);
  let buildIdentity;
  try{const buildInfoPath=path.join(__dirname,'build-info.json');if(require('node:fs').existsSync(buildInfoPath))buildIdentity=require('./build-identity.cjs').validate(JSON.parse(require('node:fs').readFileSync(buildInfoPath,'utf8')));}
  catch(error){if(app.isPackaged||error.code!=='ENOENT')throw error;}
  const aboutText=buildIdentity?require('./build-identity.cjs').label(buildIdentity):'Development';
  app.setAboutPanelOptions(buildIdentity?require('./build-identity.cjs').aboutOptions(buildIdentity):{applicationName:'ElixirOffice',applicationVersion:aboutText});
  const showAbout=()=>process.platform==='darwin'?app.showAboutPanel():dialog.showMessageBox(documentWindow(),{type:'info',title:t('about')+' ElixirOffice',message:'ElixirOffice',detail:aboutText+'\n\n'+require('./graphics.cjs').summary(graphicsState,t,chromeOptions().displayBackend),buttons:['OK'],defaultId:0,cancelId:0});

  if(captureOptions&&captureOptions.locales.some(value=>!languageInfo.supported.includes(value)))throw Error('Unsupported capture locale');

  settings=require('./font-preferences.cjs').migrate(settings,{capture:!!captureOptions});
  settings.keepReadyInBackground=settings.keepReadyInBackground===true||settings.warmEditorInBackground===true;
  releaseNotice=require('./release-notice.cjs').create({
   version:app.getVersion(),state:settings.releaseNotice,
   save:value=>{settings.releaseNotice=value;return persist();},
   open:url=>shell.openExternal(url),
   changed:notice=>{
    if(captureOptions)return;
    if(updateController)void updateController.offer(notice).catch(()=>safety.log('update-state-failure'));
    else broadcastReleaseNotice();
   }
  });
  const policy=require('./update-policy.cjs').production;
  const eligibility=require('./update-package.cjs').createEligibility({
   platform:process.platform,arch:process.arch,electronVersion:process.versions?.electron,versions:process.versions,packaged:app.isPackaged,
   windowsStore:process.windowsStore,execPath:process.execPath,appImage:process.env.APPIMAGE,appDir:process.env.APPDIR,snap:process.env.SNAP,flatpak:process.env.FLATPAK_ID
  });
  // Capture the packaged startup destination before discovery, but never probe
  // files/registry or load the library while production qualification is closed.
  const eligible=!captureOptions&&policy.capability(eligibility.target).enabled?perfTrace.span('startup','updater-eligibility-check',()=>eligibility.check()):Promise.resolve(false);
  require('./update-lock.cjs').registerProfileAuthority(app.getPath('userData'),()=>app.hasSingleInstanceLock?.()===true);
  updateController=require('./update-controller.cjs').createController({
   version:app.getVersion(),runtime:eligibility.target,policy,eligible:()=>eligible,
   initial:{enabled:releaseNotice.options().enabled,automatic:settings.updateAutomatic===true},
   persist:async value=>{
    await releaseNotice.configure(value.enabled);
    const previous=settings.updateAutomatic;settings.updateAutomatic=value.automatic;
    try{await persist();}catch(error){if(previous===undefined)delete settings.updateAutomatic;else settings.updateAutomatic=previous;throw error;}
   },
   changed:broadcastReleaseNotice,report:code=>safety.log(code),
   createSession:context=>require('./update-runtime.cjs').createRuntimeSession({...context,app,version:app.getVersion(),eligibility,cacheRoot:path.join(app.getPath('userData'),'signed-updates-v1')})
  });
  if(!captureOptions)void updateController.offer(releaseNotice.notice()).catch(()=>safety.log('update-state-failure'));
  if(!captureOptions){await persist();}
  const manifestBytes=await fs.readFile(path.join(assets,'desktop-manifest.json'));
  const manifest=JSON.parse(manifestBytes);
  if(!/^[a-zA-Z0-9-]+$/.test(manifest.conversion.artifact_version))throw Error('Invalid bundled conversion runtime');
  conversionRuntime=resources.ORIGIN+'/example/local-assets/sdkjs/common/wasm-convert/runtime/'+manifest.conversion.artifact_version+'/';
  const assetIdentity=crypto.createHash('sha256').update(manifestBytes).digest('hex').slice(0,16);
  fonts.configure({cacheDir:path.join(app.getPath('userData'),'font-index'),bundled:assets,bundleIdentity:assetIdentity});
  const ses=session.fromPartition((captureOptions?'elixiroffice-capture-':'persist:elixiroffice-desktop-')+assetIdentity);
  ses.protocol.handle(resources.SCHEME,await resources.createHandler(assets,__dirname,resources.createFileFetch({net,session,capture:!!captureOptions,identity:assetIdentity}),mediaFiles));
  ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*','ws://*/*','wss://*/*','ftp://*/*','file://*/*']},(_details,callback)=>callback({cancel:true}));
  // Only HTML fullscreen (slideshow) is granted, and only to our own pages; every other permission stays denied (#140).
  const ownFullscreen=(permission,url)=>{try{const u=new URL(String(url));return permission==='fullscreen'&&u.protocol+'//'+u.host===resources.ORIGIN;}catch{return false;}};
  ses.setPermissionCheckHandler((_wc,permission,origin)=>ownFullscreen(permission,origin));
  ses.setPermissionRequestHandler((_wc,permission,callback,details)=>callback(ownFullscreen(permission,details?.requestingUrl)));
  ses.on('will-download',(event,item)=>{
   const options=require('./picture-download.cjs').decide({url:item.getURL(),filename:item.getFilename(),size:item.getTotalBytes(),origin:resources.ORIGIN,picturesDir:app.getPath('pictures')});
   if(!options){event.preventDefault();return;}
   item.setSaveDialogOptions(options);
  });
  tabHost=require('./tabs-host.cjs').createTabHost({
   BrowserWindow,WebContentsView,ipcMain,registry,platform:process.platform,session:ses,root:__dirname,shellURL:resources.ORIGIN+'/tabs.html',
   geometry:{restore:restoreGeometry,changed:rememberGeometry},
   interfaceScale:()=>interfaceOptions().value/100,
   navigation:()=>({openInTabs:settings.openInTabs===true,showHomeTab:settings.showHomeTab===true,compactDocumentTabs:!captureOptions&&settings.compactDocumentTabs===true,autoRevealFullScreenTitleBar:!captureOptions&&settings.autoRevealFullScreenTitleBar===true,quickAccessCommands:quickAccess.read(settings.quickAccessCommands)}),
   chrome:chromeOptions,
   strings:localizedStrings,language:()=>languageInfo.language,direction:()=>['ar','he','ur'].includes(languageInfo.language)?'rtl':'ltr',
   actions:{
    windowCreated:installShellShortcuts,
    windowReplaced:(owner,previous)=>{if(win===previous)win=owner.window;},
    disableCompact:()=>{settings.customTitleBar=false;return persist();},
    frameFailure:()=>safety.log('window-frame-failure'),
    quickAction:(document,name)=>{document.contents.send('eo:action','quick-'+name);return true;},
    home:owner=>{const document=registry.active(owner.id);if(document)document.contents.send('eo:action','backstage-home');return true;},
    detach:document=>moveSession(document),moveMenu:showMoveMenu,beginDrag:beginTabDrag,finishDrag:finishTabDrag,
    create:async owner=>{
     const document=registry.active(owner.id);if(!document)return null;
     const format=require('./formats.cjs').kind(document.state.current?.format);
     await registry.run(document,()=>operation(()=>newBlank(({word:'docx',cell:'xlsx',slide:'pptx'})[format]||'docx')));
     return registry.active(owner.id)?.id;
    },
    close:closeDocument,closeWindow,destroyed:document=>{releaseSession(document);settleClose(document,false);},failure:()=>safety.log('window-close-failure')
   },diagnostics:event=>openDiagnostics.record({trace:0,...event})
  });
  warmEditorManager=require('./warm-editor.cjs').create({enabled:residentEnabled,createWindow:options=>tabHost.createWindow(options),createSession,loadSession,onReady:()=>perfTrace.mark('warm-editor','warm-editor-ready'),log:code=>void safety.log(code),delayMs:1000});
  const owner=tabHost.createWindow();win=owner.window;await owner.ready;
  const initialDocument=createSession(owner.id,{pending:pendingPaths.drain()});

  handle('chrome-mode',()=>({compact:registry.window(registry.context().windowId).frame?.effectiveFrame==='compact'}));
  handle('chrome-state',value=>{const state=require('./compact-state.cjs').normalize(value),document=registry.context();document.state.chromeState=state;registry.changed(document.windowId);return true;});
  handle('identity',()=>({documentId:registry.context().id,windowId:registry.context().windowId}));
  handle('desktop-ready',()=>{perfTrace.mark('startup','home-ready',{ms:Date.now()-perfBootStart});const document=registry.context();registry.status(document.id,'ready');if(pendingLimitNotice)showTabLimit(document);backupCleanup??=appImageBackups.createScheduler({platform:process.platform,packaged:app.isPackaged,appImage:process.env.APPIMAGE,snap:process.env.SNAP,flatpak:process.env.FLATPAK_ID,home:app.getPath('home'),env:process.env,log:code=>safety.log(code)});backupCleanup.arm();const warmSession=warmEditorManager?.status().session;if(warmSession&&warmSession.id===document.id){perfTrace.mark('warm-editor','requested');document.contents.send('eo:warm-editor');}return true;});
  handle('warm-editor',async()=>{const document=registry.context();const status=warmEditorManager?.status();if(!status?.session||status.session.id!==document.id)return false;document.contents.send('eo:warm-editor');return true;});
  handle('warm-ready',()=>{warmEditorManager?.ready(registry.context().id);return true;});
  handle('warm-runtime',()=>conversionRuntime||null);
  handle('perf-trace',event=>{if(event&&typeof event==='object')perfTrace.record(event.phase||'renderer',String(event.name||'event').slice(0,120),Number(event.ms)||0,event.meta);return true;});
  handle('open-performance',async event=>{await openDiagnostics.record({...event,trace:documentState().openTrace});if(event?.stage==='document-ready')scheduleWarmEditor();if(event?.stage==='first-paint')scheduleFontDiscovery();if(['renderer-ready','first-paint'].includes(event?.stage))await openDiagnostics.flush();return true;});
  handle('move-menu',()=>showMoveMenu(registry.context()));
  handle('close-tab',()=>{if(captureOptions)throw Error('Capture mode unavailable');return closeDocument(registry.context());});
  handle('close-cancelled',attemptId=>matchesCloseAttempt(attemptId)?settleClose(registry.context(),false):false);
  handle('initial',()=>operation(async()=>{
    documentState().ready=true;if(documentState().initialSelection){const selected=documentState().initialSelection;documentState().initialSelection=null;return selected;}if(!documentState().pending.length)return null;
    const selected=await openFile(documentState().pending.shift());return {...selected,morePending:documentState().pending.length>0};
  }));
  handle('author',()=>typeof settings.author==='string'&&settings.author.trim()?settings.author:'ElixirOffice');
  handle('author-save',async value=>{if(typeof value!=='string'||!value.trim()||value.length>200||/[\u0000-\u001f\u007f]/.test(value))throw Error('Invalid author name');settings.author=value.trim();await persist();return settings.author;});
  handle('help',()=>help());
  // Printer names for the print panel's combo box; always resolves (empty list without a print system).
  handle('printers',()=>require('./printers.cjs').list(docContents()));
  const pastedImages=require('./pasted-image.cjs').create({session});
  handle('pasted-image',url=>pastedImages.fetch(url));
  handle('odf-envelope',(bytes,password)=>require('./odf-envelope.cjs').unwrap(bytes,password));
  // local file links of the editor: Chromium never lets the page open a file: URL itself; the native question is asked in openLocalLink
  handle('open-local-link',url=>{const document=registry.context();if(!document||!require('./external.cjs').isLocalLink(url))return false;void openLocalLink(document,url).catch(()=>safety.log('local-link-failure'));return true;});
  handle('about',()=>showAbout());
  handle('quit',()=>quitApplication('user'));
  handle('restart',()=>{if(captureOptions||quitPending||systemExiting)return false;return quitApplication('restart',{restart:true});});
  // Authorized top-frame action, with no renderer-supplied clipboard text.
  handle('copy-save-diagnostics',async()=>{await Promise.all([saveDiagnostics.flush(),openDiagnostics.flush()]);clipboard.writeText(saveDiagnostics.text()+'\n'+openDiagnostics.text());return true;});
  handle('locale',async()=>{const document=registry.context();return {...languageInfo,documentLanguage:documentLanguage(),strings:localizedStrings(),capture:!!captureOptions,region:captureOptions?undefined:locale.region(app.getSystemLocale?.()||app.getPreferredSystemLanguages?.()?.[0]),measurementUnit:(()=>{try{return measurementUnits.systemMeasurementUnit(process.platform,(key,type)=>systemPreferences.getUserDefault(key,type))}catch{return null}})(),warm:document.state.warm===true};});
  handle('capture-locale',async language=>{
    if(!captureOptions||!captureOptions.locales.includes(language))throw Error('Capture locale unavailable');
    languageInfo=await locale.load(assets,[language]);return {...languageInfo,documentLanguage:documentLanguage(),strings:localizedStrings(),capture:true};
  });
  const personalList=()=>captureOptions?[]:personalTemplates.list(settings.personalTemplates);
  const personalAvailable=()=>{if(captureOptions)throw Error(t('personalTemplateUnavailable'));};
  function updatePersonalTemplates(change){
    return preferenceWrite(async()=>{
      const updated=change(settings.personalTemplates);
      await preferences.save({...settings,personalTemplates:updated});
      settings.personalTemplates=updated;
      return personalList();
    });
  }
  handle('personal-template-import',()=>operation(async()=>{
    personalAvailable();
    const document=registry.context(),validate=registry.capture(document.id);
    const result=await dialog.showOpenDialog(documentWindow(),{title:t('addPersonalTemplate'),properties:['openFile'],filters:saveAs.filters({format:'docx'},t,'dotx')});
    validate();if(result.canceled)return null;
    let file;
    try{file=await personalTemplates.read(result.filePaths[0]);}catch{throw Error(t('personalTemplateInvalid'));}
    validate();
    try{return await updatePersonalTemplates(entries=>personalTemplates.add(entries,file.target,file.bytes,file.hash));}
    catch(error){throw Error(t(error.message==='personalTemplateLimit'?'personalTemplateLimit':'personalTemplateUnavailable'));}
  }));
  handle('personal-template-remove',id=>operation(async()=>{
    personalAvailable();
    if(typeof id!=='string'||!settings.personalTemplates.some(item=>item.id===id))return personalList();
    try{return await updatePersonalTemplates(entries=>entries.filter(item=>item.id!==id));}
    catch{throw Error(t('personalTemplateUnavailable'));}
  }));
  handle('personal-template-open',id=>operation(async()=>{
    personalAvailable();
    const item=settings.personalTemplates.find(entry=>entry.id===id);
    if(!item)throw Error(t('personalTemplateUnavailable'));
    let opened;
    try{opened=await personalTemplates.read(item.target);if(opened.hash!==item.hash)throw Error('Template changed');}
    catch{throw Error(t('personalTemplateUnavailable'));}
    // Never adopt the template as the new document's destination.
    return prepareDocument(()=>select(item.target,opened,{rememberRecent:false}));
  }));
  handle('home',async()=>{
    const recents=await require('./recent-files.cjs').metadata(settings.recents,async error=>{
      await safety.log('file-error');await safety.log(error?.code);
    });
    const templates=JSON.parse(await fs.readFile(path.join(assets,'desktop-home/templates.json'),'utf8'));
    const fontOptions=await templateFonts(templates,documentLanguage(),documentState().pending.length>0||!!documentState().initialSelection);
    return {templates:templates.map(item=>require('./templates.cjs').resolve(item,documentLanguage(),fontOptions)),personalTemplates:captureOptions?undefined:personalList(),envelopeSizes:captureOptions?undefined:envelopes.sizes.map(({id,label,dimensions})=>({id,label,dimensions})),labelSizes:captureOptions?undefined:labels.publicSizes(),recents};
  });
  handle('return-home',()=>operation(async()=>{
    const decision=await discard(true);if(decision!==true)return decision;
    releaseSession(registry.context());clearDestination();documentState().current=null;documentState().dirty=false;documentState().chromeState=null;title();return true;
  }));
  handle('template',id=>operation(()=>prepareDocument(async()=>{
    const templates=JSON.parse(await fs.readFile(path.join(assets,'desktop-home/templates.json'),'utf8'));
    const selected=templates.find(item=>item.id===id);if(!selected)throw Error('Unknown template');
    const fontOptions=await templateFonts([selected],documentLanguage());
    const template=require('./templates.cjs').resolve(selected,documentLanguage(),fontOptions);
    const bytes=await fs.readFile(path.join(assets,'desktop-home/templates',template.file));
    return newFromBuiltIn(template.format,bytes,template.title||t(template.titleKey));
  })));
  handle('open',()=>operation(async()=>{
    if(captureOptions)throw Error('Capture mode uses generated documents only');
    const result=await dialog.showOpenDialog(documentWindow(),{title:t('open'),properties:['openFile'],filters:[{name:t('file'),extensions:files.formats}]});
    return result.canceled?null:openFile(result.filePaths[0]);
  }));
  handle('media-choose',kind=>operation(async()=>{
    if(captureOptions)throw Error('Capture mode uses generated documents only');
    const media={video:{title:'Select video',extensions:['mp4','webm','ogv','mov','mkv']},audio:{title:'Select audio',extensions:['mp3','wav','ogg','m4a','flac']}}[kind];
    if(!media)throw Error('Unsupported media type');
    const result=await dialog.showOpenDialog(documentWindow(),{title:media.title,properties:['openFile'],filters:[{name:media.title,extensions:media.extensions}]});
    if(result.canceled)return null;
    const filename=result.filePaths[0],token=crypto.randomUUID();
    mediaFiles.set(token,filename);
    return {filename,token};
  }));
  handle('media-url',token=>operation(async()=>{
    if(typeof token!=='string'||!mediaFiles.has(token))throw Error('Choose a media file');
    return resources.ORIGIN+'/media/'+encodeURIComponent(token);
  }));
  handle('mail-merge-recipients',token=>operation(async()=>{
    active(token);
    if(captureOptions)throw Error('Mail merge is unavailable in capture mode');
    const result=await dialog.showOpenDialog(documentWindow(),{title:'Select recipients',properties:['openFile'],filters:[{name:'CSV or Excel',extensions:['csv','xlsx','xls']}]});
    active(token);if(result.canceled)return null;
    const format=files.extension(result.filePaths[0]);
    if(!['csv','xlsx','xls'].includes(format))throw Error('Choose a CSV or Excel recipient file');
    const selected=await files.read(result.filePaths[0],{maxBytes:20*1024*1024});
    if(selected.bytes.length>20*1024*1024)throw Error('Choose a recipient file under 20 MiB');
    active(token);return {name:path.basename(result.filePaths[0]),fileType:format,data:files.documentIpcBytes(selected.bytes)};
  }));
  handle('drop',filename=>operation(async()=>{if(captureOptions)throw Error('Capture mode uses generated documents only');if(typeof filename!=='string'||!filename)throw Error('Drop a file from this computer');return openFile(filename)}));
  // After Save As from a read-only document the copy becomes a normal editable document.
  handle('reopen-saved',token=>operation(async()=>{active(token);const target=documentState().current.target;if(!target||documentState().current.readOnly)throw Error('No saved copy to reopen');return select(target);}));
  handle('saved-open',(id)=>operation(async()=>{
    if(captureOptions)throw Error('Capture mode unavailable');
    const target=await savedTarget(id);
    await savedTarget(id);return openFile(target);
  }));
  handle('saved-show',async id=>{
    if(captureOptions)throw Error('Capture mode unavailable');
    const target=await savedTarget(id);shell.showItemInFolder(target);return true;
  });
  handle('recents',()=>settings.recents.map(({id,name})=>({id,name})));
  handle('recent-remove',async id=>{
    if(typeof id!=='string'||!id)return settings.recents.map(({id,name})=>({id,name}));
    settings.recents=settings.recents.filter(item=>item.id!==id);
    await persist();return settings.recents.map(({id,name})=>({id,name}));
  });
  handle('recents-clear',async()=>{
    settings.recents=[];await persist();return [];
  });
  handle('recent',id=>operation(async()=>{if(captureOptions)throw Error('Capture mode uses generated documents only');const file=settings.recents.find(item=>item.id===id);if(!file)throw Error('Unknown recent file');return openFile(file.target)}));
  handle('new',format=>operation(()=>newBlank(format)));
  handle('new-envelope',request=>operation(()=>{
    if(captureOptions)throw Error('Envelope creation is unavailable in capture mode');
    let bytes;
    try{bytes=envelopes.create(request,documentLanguage());}catch(error){
      if(error?.code==='ENVELOPE_INVALID')throw Error(t('envelopeInvalid'));throw error;
    }
    return prepareDocument(()=>newFromBuiltIn('docx',bytes,t('envelope'),{stagedOffice:true}));
  }));
  handle('new-labels',request=>operation(()=>{
    if(captureOptions)throw Error('Label creation is unavailable in capture mode');
    let bytes;
    try{bytes=labels.create(request,documentLanguage());}catch(error){
      if(error?.code==='LABELS_INVALID')throw Error(t('labelsInvalid'));throw error;
    }
    return prepareDocument(()=>newFromBuiltIn('docx',bytes,t('labels'),{stagedOffice:true}));
  }));
  handle('state',(token,modified)=>{
   const state=documentState();if(!state.current||token!==state.current.token)return false;
   const dirty=modified===true;
   if(state.dirty!==dirty){state.dirty=dirty;title();}
   return true;
  });
  handle('pdf-begin-draft',token=>operation(async()=>{
    active(token);
    if(captureOptions||settings.openUnsupportedPdfCopies!==true)throw Error('Automatic PDF copies are disabled');
    documentState().current=require('./pdf-policy.cjs').beginDraft(documentState().current);
    clearDestination();title();return {name:documentState().current.name};
  }));
  handle('pdf-draft-setting',value=>{
    if(typeof value!=='boolean'||captureOptions)throw Error('Invalid PDF editing preference');
    if(quitPending||appClosing||systemExiting)throw Error('Application close is pending');
    return preferenceWrite(async()=>{await preferences.save({...settings,openUnsupportedPdfCopies:value});settings.openUnsupportedPdfCopies=value;return value;});
  });
  handle('rename',(token,name)=>operation(async()=>{
    active(token);if(captureOptions)throw Error('Rename is unavailable in capture mode');
    if(documentState().current.readOnly)throw Error(t('readOnlySave'));
    if(documentState().current.target){
      const previous=documentState().current.target;
      const target=path.join(path.dirname(previous),files.renameName(name,path.extname(previous)));
      await require('./pdf-policy.cjs').assertDraftDestination(documentState().current,target);
      const {bytes,...renamed}=await withDestination(target,{adopt:true},()=>files.rename(documentState().current,name));
      documentState().current={...documentState().current,...renamed,sourceTarget:renamed.target};
      settings.recents=settings.recents.filter(item=>item.target!==previous);
      await remember(documentState().current.target);await lockFor(registry.context(),documentState().current.target);
    }else documentState().current.name=files.renameName(name,'.'+documentState().current.format);
    documentState().current.recoveryVersion=(documentState().current.recoveryVersion||0)+1;title();
    return {name:documentState().current.name,recoveryVersion:documentState().current.recoveryVersion};
  }));
  handle('password-lock',async token=>{
    active(token);const collided=documentState().busy,version=await password.lock(documentState().current,recovery);active(token);
    if(collided)throw Error('Another file operation is running');return {recoveryVersion:version};
  });
  handle('save',(token,input,as,protection,operationId,ticket)=>operation(()=>files.scoped({scope:token,id:operationId},async writeOptions=>{
    active(token);if(documentState().current.format==='pdf'&&protection?.protected)throw Error('PDF password protection is unavailable');const bytes=documentState().current.format==='pdf'?output(input,documentState().current.format):password.validate(input,documentState().current.format,protection||{protected:documentState().current.protected===true,remove:false},documentState().current);let target=documentState().current.target,copy=false;
    const selected=ticket?await takeDestination(ticket,documentState().current.format,'save'):null;
    try{packageGuard.protect(bytes,documentState().current.format,documentState().current.embeddedObjects)}
    catch(error){
      if(error.code!=='OBJECT_LOSS')throw error;
      operationStage(token,operationId,'awaiting-user');
      const result=await dialog.showMessageBox(documentWindow(),{type:'warning',message:t('objectsWarning'),detail:t('saveError'),buttons:[t('cancel'),t('saveCopy')],normalizeAccessKeys:true,defaultId:0,cancelId:0});
      if(result.response!==1)throw Error('Save cancelled: embedded objects could not be preserved');
      copy=true;
    }
    if(selected&&!copy)target=selected.target;
    else if(as||!target||copy||documentState().current.temporary){
      const defaultPath=copy?(target||documentState().current.name).replace(/\.[^.]+$/, '-copy.'+documentState().current.format):documentState().current.temporary&&!target?path.join(app.getPath('documents'),documentState().current.name):(target||documentState().current.name);
      operationStage(token,operationId,'awaiting-user');
      const closingDocument=registry.context(),closingAttempt=pauseCloseSave(closingDocument);let destinationSelected=false;
      try{
       const result=await dialog.showSaveDialog(documentWindow(),{defaultPath,filters:[{name:t('file'),extensions:[documentState().current.format]}]});
       if(result.canceled)throw Error('Save cancelled');target=result.filePath;
       if(files.extension(target)!==documentState().current.format)throw Error('Save with the current document extension');
       destinationSelected=true;
      }finally{finishCloseSaveChooser(closingDocument,closingAttempt,destinationSelected)}
    }
    if(copy&&documentState().current.target){
      if(path.resolve(target)===documentState().current.target)throw Error('Save the copy to a different file. Your original file was not changed.');
      try{
        const destination=await fs.lstat(target);
        if(destination.dev===documentState().current.device&&destination.ino===documentState().current.inode)throw Error('Save the copy to a different file. Your original file was not changed.');
        const original=await fs.lstat(documentState().current.target);
        if(destination.dev===original.dev&&destination.ino===original.ino)throw Error('Save the copy to a different file. Your original file was not changed.');
      }catch(error){if(error.code!=='ENOENT')throw error}
    }
    const pdfPolicy=require('./pdf-policy.cjs');
    await pdfPolicy.assertDraftDestination(documentState().current,target);
    if(documentState().current.pdfDraftOriginal&&!documentState().current.target){
      if(!await pdfPolicy.confirmCopy(documentState().current,dialog,documentWindow(),t))throw Object.assign(Error('Save cancelled'),{code:'cancelled'});
      active(token);
    }
    if(documentState().current.readOnly&&await fileLocks.isOriginal(documentState().current,target))throw Error(t('readOnlySave'));
    const wasReadOnly=documentState().current.readOnly===true;
    operationStage(token,operationId,'writing');
    const saved=await withDestination(target,{adopt:true},()=>perfTrace.span('save','atomic-write',()=>password.write(files,target,bytes,selected&&!copy?selected.state||{absent:true}:!as&&!copy&&documentState().current.target?documentState().current:undefined,writeOptions),{target:path.basename(target)}));
    documentState().current={...documentState().current,...saved,sourceTarget:target,sourceFormat:documentState().current.format,readOnly:false,protected:password.encrypted(bytes,documentState().current.format),name:path.basename(target),temporary:false,embeddedObjects:['odt','ods','odp'].includes(documentState().current.format)?packageGuard.embeddedObjects(bytes):0};const preferencesSaved=await remember(target);title();await lockFor(registry.context(),documentState().current.target||target);
    documentState().current.recoveryVersion=(documentState().current.recoveryVersion||0)+1;
    return {reopen:wasReadOnly,artifactId:documentState().artifacts.register(saved,documentState().current.token),name:documentState().current.name,bytes:saved.bytes,recoveryVersion:documentState().current.recoveryVersion,preferencesSaved,durabilityUnconfirmed:saved.durabilityUnconfirmed===true,backupName:saved.backupName||null};
  })));
  handle('save-source',(token,input,operationId)=>operation(()=>files.scoped({scope:token,id:operationId},async writeOptions=>{
    active(token);const current=documentState().current;
    if(current.sourceFormat!=='md'||current.format!=='docx')throw Error('Only Markdown originals use source save');
    if(current.readOnly)throw Error(t('readOnlySave'));
    const bytes=require('./formats.cjs').output(input,'md'),target=current.sourceTarget;
    if(!target)throw Error('The Markdown original is no longer selected');
    if(!current.markdownWarningShown){
      operationStage(token,operationId,'awaiting-user');
      const result=await dialog.showMessageBox(documentWindow(),{type:'warning',message:t('saveLossMd'),buttons:[t('cancel'),t('save')],normalizeAccessKeys:true,defaultId:1,cancelId:0});
      if(result.response!==1)throw Error('Save cancelled: Markdown formatting cannot be fully preserved');
      current.markdownWarningShown=true;
    }
    const saved=await withDestination(target,{adopt:true},()=>files.atomic(target,bytes,current,writeOptions));
    current.name=path.basename(saved.target);current.hash=saved.hash;current.inode=saved.inode;current.device=saved.device;current.mode=saved.mode;
    current.recoveryVersion=(current.recoveryVersion||0)+1;
    return {artifactId:documentState().artifacts.register(saved,current.token),name:path.basename(target),bytes:saved.bytes,recoveryVersion:current.recoveryVersion,preferencesSaved:true,durabilityUnconfirmed:saved.durabilityUnconfirmed===true,backupName:saved.backupName||null};
  })));
  handle('write-cancel',async(token,id)=>{
    active(token);
    if(typeof id!=='string'||!/^local-operation-[0-9]+$/.test(id))throw Error('Invalid save operation');
    return (await files.cancelPending({scope:token,id,deadline:Date.now()+3000}))>0;
  });
  handle('save-as-info',token=>{
    active(token);
    return {formats:saveAs.choices(documentState().current).map(value=>({value,name:saveAs.label(value,t),description:saveAs.label(value,t,'Desc')})),
      defaultFormat:saveAs.preferred(documentState().current),nativeFormats:saveAs.nativeFormats(process.platform,process.env.EO_NATIVE_SAVE_AS),platform:process.platform};
  });
  handle('save-as-cancel',token=>{active(token);clearDestination();return true});
  handle('save-as-choose',(token,format,pdfCopy=false,exportCopy=false)=>operation(async()=>{
    active(token);clearDestination();
    const closingDocument=registry.context(),closingAttempt=pauseCloseSave(closingDocument);let destinationSelected=false;
    try{
     if(captureOptions)throw Error('Save As is unavailable in capture mode');
     const multi=saveAs.nativeFormats(process.platform,process.env.EO_NATIVE_SAVE_AS);
     if(!multi&&!saveAs.available(documentState().current).includes(format))throw Error('Choose a Save As format');
     if(typeof pdfCopy!=='boolean'||typeof exportCopy!=='boolean')throw Error('Invalid PDF copy selection');
     const exclude=exportCopy&&multi&&documentState().current.format!=='pdf'?documentState().current.format:undefined;
     let defaultPath=saveAs.suggestion(documentState().current,format||(exclude?saveAs.choices(documentState().current).find(value=>value!==exclude):saveAs.preferred(documentState().current)),t('saveCopy'));
     for(;;){
      const result=await dialog.showSaveDialog(documentWindow(),{title:t(exportCopy?'exportTitle':'saveAs'),...(exportCopy?{buttonLabel:t('exportButton'),message:t('exportNote')}:{}),defaultPath,
        filters:saveAs.filters(documentState().current,t,multi?undefined:format,multi?exclude:undefined),properties:['showOverwriteConfirmation']});
      active(token);if(result.canceled)return null;
      let selectedFormat;
      try{selectedFormat=saveAs.extension(result.filePath,documentState().current,multi?undefined:format,multi?exclude:undefined)}
      catch(error){
        if(error.code!=='SAVE_AS_EXTENSION')throw error;
        await dialog.showMessageBox(documentWindow(),{type:'warning',message:t('saveError'),
          detail:t('saveFormat')+': '+(multi?error.formats:[format]).map(value=>'*.'+value).join(', '),
          buttons:[t('ok')],defaultId:0,cancelId:0});
        active(token);defaultPath=result.filePath;continue;
      }
      const route=selectedFormat==='pdf'&&(documentState().current.format!=='pdf'||pdfCopy)?'pdf':selectedFormat===documentState().current.format?'save':'export';
      await require('./pdf-policy.cjs').assertDraftDestination(documentState().current,result.filePath);
      if(route==='pdf')await require('./pdf-policy.cjs').assertCopyDestination(documentState().current,result.filePath);
      documentState().destinationLease=await documentFiles.reserve(registry.context().id,result.filePath);
      const selected=await documentState().destinations.issue(documentState().current,result.filePath,selectedFormat,route);
      active(token);
      // GTK overwrite prompts vary with the native backend. Bind an explicit
      // Linux confirmation to the destination snapshot before conversion.
      if(process.platform==='linux'&&documentState().destinations.pending.state){
        const accepted=await dialog.showMessageBox(documentWindow(),{type:'warning',message:t('saveReplace'),detail:path.basename(result.filePath),
          buttons:[t('cancel'),t('replace')],normalizeAccessKeys:true,defaultId:0,cancelId:0});
        active(token);if(accepted.response!==1){clearDestination();return null;}
      }
      const warning=saveAs.warning(documentState().current,selectedFormat);
      if(warning){
        const accepted=await dialog.showMessageBox(documentWindow(),{type:'warning',message:t(warning),
          buttons:[t('cancel'),t('saveCopy')],normalizeAccessKeys:true,defaultId:0,cancelId:0});
        active(token);if(accepted.response!==1){clearDestination();return null;}
      }
      if(route==='pdf'&&!await require('./pdf-policy.cjs').confirmCopy(documentState().current,dialog,documentWindow(),t)){clearDestination();return null;}
      active(token);destinationSelected=true;return selected;
     }
    }finally{finishCloseSaveChooser(closingDocument,closingAttempt,destinationSelected)}
  }));
  handle('export-formats',token=>{active(token);return require('./formats.cjs').exports[require('./formats.cjs').kind(documentState().current.format)]});
  handle('export',(token,input,format,protection,operationId,ticket)=>operation(()=>files.scoped({scope:token,id:operationId},async writeOptions=>{
    active(token);const formats=require('./formats.cjs');
    if(!formats.exports[formats.kind(documentState().current.format)]?.includes(format)||format==='pdf')throw Error('Unsupported export format');
    if(documentState().current.protected&&protection?.protected!==true&&protection?.remove!==true)throw Error('Confirm an unprotected export copy');
    if(format==='dotx'&&protection?.protected===true)throw Error('Word template exports do not support password protection');
    const bytes=['docx','xlsx','pptx','odt','ods','odp'].includes(format)?password.validate(input,format,protection||{protected:false,remove:false},documentState().current):formats.output(input,format);
    if(['odt','ods','odp'].includes(format))packageGuard.protect(bytes,format,documentState().current.embeddedObjects);
    if(!ticket)operationStage(token,operationId,'awaiting-user');
    const selected=ticket?await takeDestination(ticket,format,'export'):null;
    const result=selected?{filePath:selected.target}:await dialog.showSaveDialog(documentWindow(),{defaultPath:saveAs.suggestion(documentState().current,format,t('saveCopy')),filters:saveAs.filters(documentState().current,t,format)});
    if(result.canceled)throw Error('Save cancelled');
    if(files.extension(result.filePath)!==format)throw Error('Choose the selected format extension');
    if(documentState().current.target){
      if(path.resolve(result.filePath)===documentState().current.target)throw Error('Export to a different file');
      try{const stat=await fs.stat(result.filePath);if(stat.dev===documentState().current.device&&stat.ino===documentState().current.inode)throw Error('Export to a different file');}catch(error){if(error.code!=='ENOENT')throw error;}
    }
    operationStage(token,operationId,'writing');
    const saved=await withDestination(result.filePath,{copy:true},()=>files.atomic(result.filePath,bytes,selected?(selected.state||{absent:true}):undefined,writeOptions));
    let personalTemplateWarning;
    if(format==='dotx'&&!captureOptions){
      try{await updatePersonalTemplates(entries=>personalTemplates.add(entries,saved.target,bytes,saved.hash));}
      catch(error){personalTemplateWarning=t(error.message==='personalTemplateLimit'?'personalTemplateSavedFull':'personalTemplateSavedNotListed');}
    }
    return {artifactId:documentState().artifacts.register(saved,documentState().current.token),name:path.basename(saved.target),bytes:saved.bytes,format,durabilityUnconfirmed:saved.durabilityUnconfirmed===true,backupName:saved.backupName||null,...(personalTemplateWarning?{personalTemplateWarning}:{})};
  })));
  handle('recovery-failure',()=>safety.log('recovery-failure').then(()=>true));
  handle('release-state',()=>captureOptions?null:updateController.decorate(releaseNotice.notice()));
  handle('release-options',()=>updateController.options());
  handle('release-settings',async value=>{
   if(captureOptions)throw Error('Release settings unavailable in capture mode');
   require('./update-controller.cjs').validateSettings(value);
   await updateController.configure(value);
   if(value.enabled)void releaseNotice.check();
   return true;
  });
  handle('release-action',async(name,expectedVersion)=>{
   if(captureOptions)return false;
   if(name!=='install')return releaseNotice.action(name,expectedVersion);
   const result=await updateController.request(expectedVersion);
   if(result.exitRequested)return quitApplication('user');
   return result.accepted;
  });
  const displayLanguage=require('./display-language.cjs');
  const languageOptions=()=>({
   value:displayLanguage.supportedLocale(settings.displayLanguage,languageInfo.supported)||'',
   active:languageInfo.language,
   system:locale.choose([...(app.getPreferredSystemLanguages?.()||[]),app.getLocale()],languageInfo.supported),
   next:locale.choose([displayLanguage.supportedLocale(settings.displayLanguage,languageInfo.supported),...(app.getPreferredSystemLanguages?.()||[]),app.getLocale()].filter(Boolean),languageInfo.supported),
   locales:displayLanguage.choices(languageInfo.supported)
  });
  handle('default-save-format',()=>defaultSaveFormat.read(captureOptions?'office':settings.defaultSaveFormat));
  handle('default-save-format-set',value=>{
   if(captureOptions)throw Error('Default save format unavailable in capture mode');
   if(quitPending||appClosing||systemExiting)throw Error('Application close is pending');
   const selected=defaultSaveFormat.validate(value);
   return preferenceWrite(async()=>{
    if(selected!==defaultSaveFormat.read(settings.defaultSaveFormat)){
     await preferences.save({...settings,defaultSaveFormat:selected});
     settings.defaultSaveFormat=selected;
    }
    return selected;
   });
  });
  handle('interface-size',interfaceOptions);
  handle('interface-size-set',setInterfaceSize);
  handle('language-options',languageOptions);
  handle('language-settings',value=>{
   if(captureOptions)throw Error('Display language unavailable in capture mode');
   if(quitPending||appClosing||systemExiting)throw Error('Application close is pending');
   const selected=displayLanguage.validate(value,languageInfo.supported);
   return preferenceWrite(async()=>{
    // Publish the choice only after durable success. Other preference writes
    // share this queue and cannot persist a tentative or rejected language.
    await preferences.save({...settings,displayLanguage:selected});
    settings.displayLanguage=selected;return languageOptions();
   });
  });
  handle('window-options',()=>({
    openUnsupportedPdfCopies:!captureOptions&&settings.openUnsupportedPdfCopies===true,
    customTitleBar:settings.customTitleBar===true,
    autoRevealFullScreenTitleBar:!captureOptions&&settings.autoRevealFullScreenTitleBar===true,
    showQuickAccess:settings.showQuickAccess!==false,quickAccessCommands:quickAccess.read(settings.quickAccessCommands),
    quickAccessCustomized:Array.isArray(settings.quickAccessCommands),
    rememberWindowPlacement:settings.rememberWindowPlacement!==false,
    openInTabs:settings.openInTabs===true,showHomeTab:settings.showHomeTab===true,
    compactDocumentTabs:!captureOptions&&settings.compactDocumentTabs===true,
    keepReadyInBackground:settings.keepReadyInBackground===true||settings.warmEditorInBackground===true,
    hardwareAcceleration:settings.hardwareAcceleration!==false,hardwareAccelerationActive:!graphicsState.disabled,
    customTitleBarAvailable:tabHost.compactAvailable(),
    effectiveFrame:registry.window(registry.context().windowId).frame?.effectiveFrame||'native'
  }));
  handle('auto-reveal-full-screen-title-bar',value=>{
   if(typeof value!=='boolean'||captureOptions)throw Error('Invalid full-screen title bar setting');
   if(quitPending||appClosing||systemExiting)throw Error('Application close is pending');
   return preferenceWrite(async()=>{
    if(value===(settings.autoRevealFullScreenTitleBar===true))return value;
    await preferences.save({...settings,autoRevealFullScreenTitleBar:value});
    settings.autoRevealFullScreenTitleBar=value;
    for(const owner of registry.windows()){tabHost.bounds(owner);registry.changed(owner.id);}
    return value;
   });
  });
  handle('window-settings',async value=>{
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid window settings');
    const windowKeys=['showQuickAccess','customTitleBar','openInTabs','showHomeTab','rememberWindowPlacement','keepReadyInBackground','hardwareAcceleration','compactDocumentTabs'];
    for(const key of windowKeys)if(key in value&&typeof value[key]!=='boolean')throw Error('Invalid window settings');
    const commands='quickAccessCommands' in value?quickAccess.validate(value.quickAccessCommands):undefined;
    if(commands===undefined&&!windowKeys.some(key=>key in value))throw Error('Invalid window settings');
    if(value.customTitleBar&&settings.customTitleBar!==true&&!tabHost.compactAvailable())throw Error(t('nativeTitleBarUnavailable'));
    for(const key of windowKeys)if(key!=='compactDocumentTabs'&&key in value)settings[key]=value[key];
    if('rememberWindowPlacement' in value){
      clearTimeout(geometryTimer);geometryTimer=null;
      if(!value.rememberWindowPlacement)delete settings.windowState;
      else {
        const placement=windowState.capture(registry.window(registry.context().windowId).window);
        if(placement)settings.windowState=placement;
      }
    }
    if(!captureOptions&&('compactDocumentTabs' in value||commands!==undefined)){
     const next={
      ...('compactDocumentTabs' in value?{compactDocumentTabs:value.compactDocumentTabs}:{}),
      ...(commands===undefined?{}:{quickAccessCommands:commands})
     };
     await preferenceWrite(async()=>{
      await preferences.save({...settings,...next});
      Object.assign(settings,next);
     });
     if('compactDocumentTabs' in next)for(const owner of registry.windows())tabHost.bounds(owner);
    }else await persist();
    for(const owner of registry.windows())registry.changed(owner.id);if('showQuickAccess' in value)broadcastQuickAccess();if(commands!==undefined&&!captureOptions)broadcastQuickAccessCommands();if('keepReadyInBackground' in value){refreshResidentTray();if(!value.keepReadyInBackground)disposeWarmEditor();else if(!visibleWindows().length)scheduleWarmEditor();}return true;
  });
  handle('recovery-options',()=>({enabled:settings.recoveryEnabled!==false,seconds:[15,30,60,120,300].includes(settings.recoverySeconds)?settings.recoverySeconds:60}));
  handle('recovery-settings',async(value)=>{
    if(!value||typeof value.enabled!=='boolean'||![15,30,60,120,300].includes(value.seconds))throw Error('Invalid recovery settings');
    settings.recoveryEnabled=value.enabled;settings.recoverySeconds=value.seconds;await persist();return true;
  });
  handle('recovery-list',()=>captureOptions?[]:recovery.list());
  handle('recovery-offer',async()=>{
    if(captureOptions||recoveryOffered)return [];
    recoveryOffered=true;
    try{return await recovery.list();}
    catch(error){recoveryOffered=false;throw error;}
  });
  handle('recovery-save',(token,version,input)=>operation(()=>files.scoped({scope:token,id:'recovery-'+version},async writeOptions=>{
    active(token);
    if(documentState().current.format==='pdf')return false;
    if(captureOptions||documentState().closing||documentState().closePending||settings.recoveryEnabled===false||documentState().current.recoveryLocked)return false;
    if(version!==(documentState().current.recoveryVersion||0))return false;
    const state=await rendererState(false);if(state.opening||!state.dirty||documentState().current.recoveryLocked||version!==(documentState().current.recoveryVersion||0))return false;
    const bytes=output(input);packageGuard.protect(bytes,documentState().current.format,documentState().current.embeddedObjects);
    return recovery.save({id:documentState().current.recoveryId||documentState().current.token,name:documentState().current.name,format:documentState().current.format},bytes,writeOptions);
  })));
  handle('recovery-clear',token=>operation(async()=>{
    active(token);const state=await rendererState(false);
    if(state.dirty||state.opening)return false;await recovery.remove(documentState().current.recoveryId||documentState().current.token);return true;
  }));
  handle('recovery-remove',id=>operation(async()=>{
    if(captureOptions)throw Error('Capture mode unavailable');
    if(recoveryRestores.has(id)||registry.windows().some(owner=>registry.documents(owner.id).some(document=>document.state.current&&(document.state.current.recoveryId||document.state.current.token)===id)))throw Error(t('tabRecoveryOpen'));
    await recovery.remove(id);return true;
  }));
  handle('recovery-restore',id=>operation(()=>restoreRecovery(id)));
  const ai=require('./ai.cjs'),aiJobs=()=>documentState().aiJobs;
  const cancelAllAI=()=>{for(const owner of registry.windows())for(const document of registry.documents(owner.id))for(const job of document.state.aiJobs.values())job.abort();};
  const publicAI=()=>{if(!settings.ai)return {};const {encryptedKey,...value}=settings.ai;return {...value,hasKey:!!encryptedKey}};
  handle('ai-settings',()=>captureOptions?{}:publicAI());
  handle('ai-configure',value=>operation(async()=>{
    if(captureOptions)throw Error('Capture mode cannot configure AI');
    const config=ai.configuration(value);
    if(!config){cancelAllAI();settings.ai=null;await persist();return {};}
    const selected=ai.endpoint(config.endpoint);
    const result=await dialog.showMessageBox(documentWindow(),{type:'question',message:t('aiConsent'),detail:config.endpoint+'\n\n'+t(selected.local?'aiLocal':'aiRemote')+(selected.insecure?'\n\n'+t('aiPrivateHttp'):''),buttons:decisions.buttons([t('cancel'),t('allow')]),normalizeAccessKeys:true,defaultId:0,cancelId:0});
    if(result.response!==1)return false;
    if(value.apiKey){
      const storage=require('electron').safeStorage;
      if(!storage.isEncryptionAvailable()||storage.getSelectedStorageBackend?.()==='basic_text')throw Error('Encrypted AI key storage unavailable');
      config.encryptedKey=storage.encryptString(value.apiKey).toString('base64');
    }else if(config.endpoint===settings.ai?.endpoint)config.encryptedKey=settings.ai.encryptedKey;
    cancelAllAI();settings.ai=config;await persist();return publicAI();
  }));
  handle('ai-request',async(id,body)=>{
    if(captureOptions||!settings.ai?.consented||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||aiJobs().size>=2||aiJobs().has(id))throw Error('AI request unavailable');
    const abort=new AbortController(),config={...settings.ai},jobs=aiJobs();jobs.set(id,abort);
    try{
      const key=config.encryptedKey?require('electron').safeStorage.decryptString(Buffer.from(config.encryptedKey,'base64')):'';
      return await ai.request(config,body,key,abort.signal);
    }finally{jobs.delete(id)}
  });
  handle('ai-cancel',id=>{aiJobs().get(id)?.abort();return true});
  handle('font-choice',async()=>{await flushPreferences();return settings.fontConsent===true?'granted':settings.fontChoice==='declined'?'declined':'unset'});
  handle('font-dismiss',async()=>{settings.fontChoice='declined';await persist();return true});
  handle('font-disable',async()=>{settings.fontChoice='declined';settings.fontConsent=false;fonts.clear();homeFontDiscovery=null;await persist();return true});
  handle('font-permission',async()=>!captureOptions&&settings.fontConsent===true);
  handle('font-consent',()=>operation(async()=>{
    if(captureOptions)throw Error('Capture mode does not read computer fonts');
    const retryDiscovery=()=>{
      if(settings.fontConsent!==true||!fonts.retryFailedDiscovery())return;
      homeFontDiscovery=null;
      discoverFontsInBackground();
    };
    if(settings.fontConsent===true){retryDiscovery();return true;}
    const result=await dialog.showMessageBox(documentWindow(),{type:'question',title:'ElixirOffice',message:t('fontAsk'),detail:t('fontDetail'),buttons:decisions.buttons([t('cancel'),t('allow')]),normalizeAccessKeys:true,defaultId:0,cancelId:0});
    if(result.response!==1){settings.fontChoice='declined';await persist();return false;}
    settings.fontChoice='granted';settings.fontConsent=true;await persist();retryDiscovery();return true;
  }).catch(async error=>{await safety.log('font-consent-error');throw error}));
  handle('fonts',async()=>{
    try{return !captureOptions&&settings.fontConsent===true?await fonts.enumerate():[]}
    catch(error){await safety.log('font-list-error');throw error}
  });
  handle('font-index',async (readyOnly,defer=false)=>{
    if(captureOptions||settings.fontConsent!==true)throw Error('Computer fonts are disabled');
    if(readyOnly!==undefined&&typeof readyOnly!=='boolean'||typeof defer!=='boolean')throw Error('Invalid font index request');
    const index=fonts.peek();
    if(readyOnly===true&&!index){if(!defer)discoverFontsInBackground();return null;}
    try{return index||await fonts.index()}catch(error){await safety.log('font-list-error');throw error}
  });
  handle('font',async id=>{
    if(captureOptions||settings.fontConsent!==true)throw Error('Font permission required');
    try{return await fonts.read(id)}catch(error){await safety.log('font-read-error');throw error}
  });
  handle('pdf',(token,input,print,plainCopy,operationId,ticket)=>operation(()=>files.scoped({scope:token,id:operationId},async writeOptions=>{
    active(token);if(documentState().current.protected&&plainCopy!==true)throw Error('Confirm an unprotected PDF copy');const bytes=output(input,true);
    if(print){operationStage(token,operationId,'awaiting-user');return printer.print(bytes,{parent:documentWindow(),signal:writeOptions.signal,title:t('print')+' PDF'});}
    const policy=require('./pdf-policy.cjs');
    if(!ticket)operationStage(token,operationId,'awaiting-user');
    const selected=ticket?await takeDestination(ticket,'pdf','pdf'):null;
    if(!selected&&!await policy.confirmCopy(documentState().current,dialog,documentWindow(),t))return null;
    const result=selected?{filePath:selected.target}:await dialog.showSaveDialog(documentWindow(),{defaultPath:policy.defaultPath(documentState().current),filters:[{name:'PDF',extensions:['pdf']}]});
    if(result.canceled)return null;
    if(files.extension(result.filePath)!=='pdf')throw Error('Choose a PDF destination');
    await policy.assertCopyDestination(documentState().current,result.filePath);
    await policy.assertDraftDestination(documentState().current,result.filePath);
    operationStage(token,operationId,'writing');
    const saved=await withDestination(result.filePath,{copy:true},()=>files.atomic(result.filePath,bytes,selected?(selected.state||{absent:true}):undefined,writeOptions));
    return {artifactId:documentState().artifacts.register(saved,documentState().current.token),name:path.basename(saved.target),bytes:saved.bytes,durabilityUnconfirmed:saved.durabilityUnconfirmed===true,backupName:saved.backupName||null};
  })));
  handle('closed-saved',async attemptId=>{
    if(!matchesCloseAttempt(attemptId))return false;
    const document=registry.context(),validate=registry.capture(document.id);
    // Recheck edits and pending pictures after the save snapshot.
    const state=await rendererState(false);validate();
    if(!matchesCloseAttempt(attemptId))return false;
    documentState().dirty=state.dirty===true;
    if(!documentState().dirty&&!documentState().busy&&!state.opening){
      documentState().waitingSave=false;
      try{await finishClose(state.editLocation);return true;}
      catch(error){settleClose(document,!document.live);throw error;}
    }
    return settleClose(document,false);
  });
  const action=name=>()=>dispatchDocumentAction(registry.context(),name);
  const help=async()=>{
    const editor=['xlsx','ods'].includes(documentState().current?.format)?'spreadsheeteditor':['pptx','odp'].includes(documentState().current?.format)?'presentationeditor':'documenteditor';
    const base=path.join(assets,'web-apps/apps',editor,'main/resources/help');
    let language=languageInfo.language;
    try{await fs.access(path.join(base,language,'index.htm'))}catch{language='en'}
    const prefix=resources.ORIGIN+'/example/local-assets/web-apps/apps/'+editor+'/main/resources/help/'+language+'/';
    const helpWindow=new BrowserWindow({parent:documentWindow(),width:1000,height:800,title:'ElixirOffice '+t('help'),webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false}});
    if(process.platform!=="darwin")helpWindow.setMenuBarVisibility(false);
    helpWindow.webContents.setWindowOpenHandler(()=>({action:'deny'}));
    helpWindow.webContents.on('will-navigate',(event,url)=>{if(!url.startsWith(prefix))event.preventDefault()});
    await helpWindow.loadURL(prefix+'index.htm');
  };
  showHelpAction=help;showAboutAction=showAbout;
  const interfaceAction=name=>()=>Promise.resolve().then(()=>setInterfaceSize(name==='interface-zoom-reset'?100:interfaceSize.step(interfaceOptions().value,name==='interface-zoom-in'?1:-1))).catch(()=>dialog.showErrorBox(t('interfaceSize'),t('error')));
  refreshInterfaceMenu=()=>Menu.setApplicationMenu(Menu.buildFromTemplate(require('./menu.cjs').template(process.platform,name=>name.startsWith('interface-zoom-')?interfaceAction(name):name==='quit'?()=>quitApplication('user'):()=>withActive(name==='about'?showAbout:action(name)),()=>withActive(()=>help().catch(()=>dialog.showErrorBox(t('help'),t('error')))),t,{interfaceSize:interfaceOptions().value,interfaceSizeEnabled:!captureOptions,language:languageInfo?.language})));
  refreshInterfaceMenu();
  if(process.platform!=="darwin")win.setMenuBarVisibility(false);

  documentHandlersReady=true;
  initialDocument.state.pending.push(...pendingPaths.drain());
  await tabHost.loadDocument(initialDocument);registry.activate(initialDocument.id);
  if(!captureOptions){void releaseNotice.start();powerMonitor?.on('resume',refreshReleaseNotice);}
  if(!pendingPaths.length)scheduleWarmEditor();
  if(captureOptions){
    (async()=>{
      for(let i=0;i<600;i++){if(await docContents().executeJavaScript('!!window.EODesktopCapture'))break;await new Promise(resolve=>setTimeout(resolve,200));if(i===599)throw Error('Capture shell did not become ready')}
      const document=registry.context(),owner=registry.window(document.windowId),validate=registry.capture(document.id);
      const target={webContents:document.contents,window:owner.window,view:document.view,getStripHeight:()=>tabHost.contentTop(owner),validate:()=>{const live=validate();return [live.id,live.generation,live.windowId,registry.window(live.windowId).revision].join(':')}};
      owner.window.setContentSize(1360,944);await capture.run(target,captureOptions);
    })().then(async()=>{
      documentState().closing=true;win.destroy();try{await cleanupCapture();app.exit(0)}catch(error){console.error('Capture profile cleanup: '+error.message);app.exit(1)}
    },async error=>{
      console.error(error.message);documentState().closing=true;win.destroy();try{await cleanupCapture()}catch{await safety.log('capture-cleanup-failure')}finally{app.exit(1)}
    }).catch(()=>{void safety.log('capture-cleanup-failure');app.exit(1)});
  }

  }
app.on('window-all-closed',()=>{if(quitPending||captureOptions)return;if(residentEnabled()){scheduleWarmEditor();return;}app.quit();});
app.on('before-quit',event=>{if(appClosing||captureOptions)return;event.preventDefault();void updateController?.cancel();void quitApplication('unknown');});
powerMonitor?.on('shutdown',markSystemExit);
app.on('browser-window-created',(_event,window)=>{window.on('query-session-end',markSystemExit);window.on('session-end',markSystemExit);});
app.on('render-process-gone',(_event,_contents,details)=>{if(details?.reason==='clean-exit')return;updateExitSafe=false;void updateController?.cancel();});
app.on('activate',()=>{if(!tabHost)return;const warm=takeWarmEditor();if(warm){warm.owner.window.show();warm.owner.window.focus();return;}if(!registry.windows().length){const owner=tabHost.createWindow();win=owner.window;owner.ready.then(()=>loadSession(createSession(owner.id))).catch(()=>safety.log('startup-failure'));}});

app.on('will-quit',()=>{powerMonitor?.removeListener('resume',refreshReleaseNotice);releaseLocks();updateController?.dispose();releaseNotice?.dispose();});
