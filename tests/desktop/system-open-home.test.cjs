// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {createRequire}=require('node:module');
const mainPath=path.resolve(__dirname,'../../desktop/main.cjs'),requireDesktop=createRequire(mainPath);
const {DocumentRegistry}=requireDesktop('./document-registry.cjs'),{DocumentFiles}=requireDesktop('./document-files.cjs'),files=requireDesktop('./files.cjs');
const main=fs.readFileSync(mainPath,'utf8');
const part=(start,end)=>{const at=main.indexOf(start),to=main.indexOf(end,at+1);assert(at>=0&&to>at);return main.slice(at,to);};
const source=part('function enqueueFile(','// Lock files next to open documents')+part('async function routedSession(','function newFromBuiltIn(')+part('async function openFile(','const CLOSE_SAVE_TIMEOUT')+part('async function operation(','function operationStage(');
const deferred=()=>Promise.withResolvers();
async function fixture(t,openInTabs){
 const temporary=await fsp.mkdtemp(path.join(os.tmpdir(),'eo-system-home-')),filename=path.join(temporary,'External.txt');
 t.after(()=>fsp.rm(temporary,{recursive:true,force:true}));await fsp.writeFile(filename,'A document opened by the operating system.');
 const firstFileRead=deferred(),finishRead=deferred(),created=[],pending=[];
 const registry=new DocumentRegistry({}),documentFiles=new DocumentFiles();
 const tabHost={setTabbed(owner,enabled){owner.openInTabs=enabled;},createWindow(){
  const owner=registry.registerWindow({isDestroyed:()=>false,show(){},focus(){},contentView:{addChildView(){}},webContents:{}});
  owner.ready=Promise.resolve();return owner;
 }};
 const createSession=id=>{const document=registry.registerDocument(id,{setVisible(){},webContents:{isDestroyed:()=>false,focus(){},send:(...args)=>pending.push([document.id,...args])}},{state:{current:null}});registry.status(document.id,'ready');created.push(document);return document;};
 const owner=tabHost.createWindow(),home=createSession(owner.id);registry.activate(home.id);
 const documentState=()=>registry.context().state;
 const context=vm.createContext({process,path,require:requireDesktop,tabHost,documentFiles,registry,
  perfTrace:{mark(){},span:(_phase,_name,run)=>run()},safety:{log(){}},settings:{openInTabs},documentHandlersReady:true,
  takeWarmEditor:()=>null,warmEditorManager:null,scheduleWarmEditor(){},captureOptions:null,tempLocation:{isTemporaryPath:()=>true},t:key=>key,
  documentState,files:{...files,async read(target){firstFileRead.resolve();await finishRead.promise;return files.read(target);}},
  select:(target)=>{const selection={token:'external',name:path.basename(target)};documentState().current=selection;return selection;},
  lockFor:async()=>{},createSession,loadSession:async document=>registry.activate(document.id),win:null
 });
 vm.runInContext(source,context);
 return {context,filename,home,created,pending,registry,documentFiles,owner,firstFileRead,finishRead};
}
for(const openInTabs of [true,false])test(`system open does not take the in-flight New document's Home slot (tabs=${openInTabs})`,async t=>{
 const f=await fixture(t,openInTabs),newStarted=deferred(),finishNew=deferred();
 const openFromOS=f.context.enqueueFile(f.filename);await f.firstFileRead.promise;
 const makeNew=f.registry.run(f.home,()=>f.context.operation(()=>f.context.prepareDocument(async()=>{
  newStarted.resolve();await finishNew.promise;
  const selection={token:'new',name:'Untitled.docx'};f.home.state.current=selection;return selection;
 })),'new');
 await newStarted.promise;f.finishRead.resolve();
 let homeWhileNew,opened;
 try{opened=await openFromOS;homeWhileNew=f.home.state.current;}
 finally{finishNew.resolve();await makeNew;}
 assert.equal(opened,true);assert.equal(homeWhileNew,null,'a pending New operation still owns its Home slot');
 assert.equal(f.home.state.current.token,'new');assert.equal(f.created.length,2);
 const [external]=f.created.filter(document=>document!==f.home);
 assert.equal(external.state.current.name,'External.txt');
 assert.equal(external.state.initialSelection.name,'External.txt');
 assert.equal((external.windowId===f.home.windowId),openInTabs);
 assert.equal(f.documentFiles.owner(await requireDesktop('./document-files.cjs').identity(f.filename)),external.id);
 assert.equal(f.pending.some(([id,,action])=>id===f.home.id&&action==='pending'),false);
});
test('system open still reuses an idle empty Home slot',async t=>{
 const f=await fixture(t,true);const opened=f.context.enqueueFile(f.filename);
 await f.firstFileRead.promise;f.finishRead.resolve();assert.equal(await opened,true);
 assert.equal(f.created.length,1);assert.equal(f.home.state.initialSelection.name,'External.txt');
 assert.deepEqual(f.pending,[[f.home.id,'eo:action','pending']]);
});
test('File > Open can reuse Home within its own busy operation',async t=>{
 const f=await fixture(t,false);
 const chosen=f.registry.run(f.home,()=>f.context.operation(()=>f.context.openFile(f.filename)),'open');
 await f.firstFileRead.promise;f.finishRead.resolve();
 assert.equal((await chosen).name,'External.txt');assert.equal(f.created.length,1);
});
