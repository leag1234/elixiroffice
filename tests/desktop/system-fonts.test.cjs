// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const {migrate}=require('../../desktop/font-preferences.cjs'),resolver=require('../../desktop/font-resolver.js'),sfnt=require('../../desktop/font-sfnt.cjs'),{Fonts,names}=require('../../desktop/fonts.cjs');
const root=path.resolve(__dirname,'../..'),assets=path.join(root,'desktop/assets');
const face=(family,source,styleCode=0,coverage=[[32,126]])=>({family,source,styleCode,coverage,style:['Regular','Bold','Italic','Bold Italic'][styleCode]});
test('default-on applies to unset desktop only and preserves explicit decline without mutating settings',()=>{
 for(const initial of [{},{fontConsent:false},{fontConsent:false,fontChoice:'unset'}]){const snapshot={...initial},next=migrate(initial);assert.equal(next.fontConsent,true);assert.equal(next.fontChoice,'default');assert.deepEqual(initial,snapshot);}
 for(const initial of [{fontConsent:false,fontChoice:'declined'},{fontConsent:true,fontChoice:'declined'}])assert.equal(migrate(initial).fontConsent,false);
 assert.deepEqual(migrate({fontConsent:true,fontChoice:'granted'}),{fontConsent:true,fontChoice:'granted'});
 assert.equal(migrate({fontConsent:true},{capture:true}).fontConsent,false);
});
test('priority is exact bundled, exact system, bundled metric, regional system, then packaged fallback',()=>{
 const policy=resolver.create([face('Carlito','bundled'),face('Calibri','system'),face('Noto Sans CJK JP','system',0,[[0x3040,0x30ff]]),face('Noto Sans CJK KR','system',0,[[0x3040,0x30ff]]),face('Elixir Fallback CJK JP','fallback',0,[[0x3040,0x30ff]]),face('Emergency','fallback',0,[[0x600,0x6ff]])],{substitutes:{Calibri:['Carlito']}});
 assert.equal(policy.resolve({name:'Calibri'}).family,'Calibri');
 assert.equal(resolver.create([face('Carlito','bundled')],{substitutes:{Calibri:['Carlito']}}).resolve({name:'Calibri'}).family,'Carlito');
 assert.equal(resolver.create([face('Exact','bundled'),face('Exact','system')]).resolve({name:'Exact'}).source,'bundled');
 assert.equal(policy.resolve({name:'Unknown',codepoints:[0x3042],locale:'ja'}).family,'Noto Sans CJK JP');
 assert.equal(policy.resolve({name:'Unknown',codepoints:[0x3042],locale:'ja'}).source,'system');
 assert.equal(policy.resolve({name:'Unknown',codepoints:[0x3042],locale:'ko'}).family,'Noto Sans CJK KR');
 assert.equal(policy.resolve({name:'Calibri',codepoints:[0x600],candidates:['Emergency']}).source,'fallback');
 assert.equal(policy.resolve({name:'Unknown',codepoints:[0x600]}),null);
 const italic=policy.resolve({name:'Calibri',style:2});assert.equal(italic.family,'Calibri');assert.equal(italic.syntheticItalic,true);
 assert.throws(()=>policy.resolve({name:'Calibri',style:4}),/style/);
 const packaged=resolver.create([face('Elixir Fallback CJK JP','fallback',0,[[0x3040,0x30ff]])]).resolve({name:'Unknown',style:2,codepoints:[0x3042],locale:'ja',candidates:['Noto Sans CJK JP','Elixir Fallback CJK JP']});
 assert.equal(packaged.source,'fallback');assert.equal(packaged.syntheticItalic,true);
});
test('exact normalized Unicode names preserve punctuation and do not collide across scripts',()=>{
 const policy=resolver.create([face('Font-A','bundled'),face('Font A','system'),face('خط','system'),face('글꼴','system')]);
 for(const name of ['Font-A','Font A','خط','글꼴'])assert.equal(policy.resolve({name}).family,name);
 assert.equal(policy.resolve({name:'font a'}).family,'Font A');
});
test('font-name normalization reuses repeated values and stays correct after bounded eviction',async()=>{
 const source=await fs.readFile(path.join(root,'desktop/font-resolver.js'),'utf8');
 const context={module:{exports:{}},exports:{}};vm.createContext(context);
 vm.runInContext("let calls=0;const original=String.prototype.normalize;String.prototype.normalize=function(){calls++;return original.apply(this,arguments)};"+source+";globalThis.normalizeCalls=()=>calls",context);
 const isolated=context.module.exports;
 assert.equal(isolated.normalize('Repeated Name'),'repeated name');
 assert.equal(isolated.normalize('Repeated Name'),'repeated name');
 assert.equal(context.normalizeCalls(),1);
 for(let i=0;i<5000;i++)isolated.normalize('Unique '+i);
 assert.equal(isolated.normalize('E\u0301cole'),isolated.normalize('\u00c9cole'));
});
test('private index caches real SFNT coverage, exposes no paths and rejects changed handle bytes',async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'eo-system-fonts-'));try{
  const directory=path.join(temp,'fonts');await fs.mkdir(directory);
  const raw=Buffer.from(await fs.readFile(path.join(assets,'fonts/000'))),wire=[160,102,214,32,20,150,71,250,149,105,184,80,176,65,73,72];for(let i=0;i<32;i++)raw[i]^=wire[i%16];
  const filename=path.join(directory,'fixture.ttf');await fs.writeFile(filename,raw);
  const actual=sfnt.inspect(raw);assert(actual.coverage.length>0);assert.equal(typeof names(raw,0).family,'string');
  const fonts=new Fonts();fonts.allowed=[directory];const options={cacheDir:path.join(temp,'cache'),bundleIdentity:'fixture'};fonts.configure(options);
  const first=await fonts.index();assert.equal(first.system.length,1);assert.equal(first.stats.files,1);assert.equal(first.stats.cacheHits,0);assert(!JSON.stringify(first).includes(directory));assert.deepEqual(Buffer.from(await fonts.read(first.system[0].id)),raw);
  fonts.clear();const second=await fonts.index();assert.equal(second.id,first.id);assert.equal(second.stats.cacheHits,1);assert.equal(second.system[0].id,first.system[0].id);
  const mode=(await fs.stat(path.join(temp,'cache/index-v6.json'))).mode&511;assert.equal(mode,384);
  raw[raw.length-1]^=1;await fs.writeFile(filename,raw);await assert.rejects(fonts.read(second.system[0].id),/changed/);
  let refreshed;fonts.onRefresh=()=>refreshed?.();const third=await fonts.index();assert.equal(third.id,first.id,'the complete cache answers before the changed file is validated');
  await new Promise(resolve=>{refreshed=resolve});const validated=fonts.peek();assert.notEqual(validated.id,first.id);assert.notEqual(validated.system[0].id,second.system[0].id);await assert.rejects(fonts.read(second.system[0].id),/Unknown font handle/);
  await fs.writeFile(path.join(directory,'broken.ttf'),Buffer.from([0,1,2]));fonts.clear();let brokenRefreshed;fonts.onRefresh=()=>brokenRefreshed?.();const broken=await fonts.index();assert.equal(broken.system.length,1,'the cache answers before the broken file is validated');
  await new Promise(resolve=>{brokenRefreshed=resolve});const validatedBroken=fonts.peek();assert.equal(validatedBroken.system.length,1);assert.equal(validatedBroken.stats.skipped,1);
 }finally{await fs.rm(temp,{recursive:true,force:true});}
});
test('SFNT and TTC bounds fail closed for malformed tables and collections',()=>{
 for(const bytes of [Buffer.alloc(2),Buffer.alloc(12),Buffer.from('ttcf0000ffffffff','ascii')])assert.throws(()=>{for(const offset of sfnt.offsets(bytes))sfnt.inspect(bytes,offset);});
});
test('desktop policy selects present exact system faces and absent metric aliases in both registration load orders',async()=>{
 const core=await fs.readFile(process.env.EO_FONT_CORE||path.join(assets,'desktop-home/localfonts-Core.js'),'utf8');
 const adapter=await fs.readFile(path.join(root,'desktop/computer-fonts.js'),'utf8');
 for(const present of [false,true])for(const late of [false,true]){
  const store=new Map(),files=[],infos=[{name:'Carlito'},{name:'Font-A'}];
  const app={g_fontDictionary:{FD_Substitutes:{Calibri:['Carlito']}},GetSubstituteList:name=>name==='Calibri'?['Carlito']:[],GetFontFile:name=>({m_wsFontName:name}),GetFontFileWeb:name=>({m_wsFontName:name})};
  const A={DesktopFontPolicyVersion:1,g_map_font_index:{Carlito:0,'Font-A':1},g_font_infos:infos,g_font_files:files,g_fontApplication:app,CFontFileLoader:function(id){this.Id=id;},CFontInfo:function(name){this.name=name;}};
  const window={AscFonts:A,AscCommon:{g_font_loader:{LoadDocumentFonts(){}}},Common:{},EOFontResolver:resolver,performance:{now:()=>0},localStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},parent:{eoDesktop:{fontConsent(){}}}};
  const context={window,AscCommon:window.AscCommon,performance:window.performance,define:(_deps,fn)=>fn(),setInterval:()=>0,clearInterval(){},setTimeout,clearTimeout,Blob,Uint8Array,ArrayBuffer};
  vm.runInNewContext(core,context);const LF=window.Common.ElixirLocalFonts;
  if(!late)LF.install();
  vm.runInNewContext(adapter,context);
  const exact=present?[0,1,2].map(style=>face('Calibri','system',style)):[];
  const index={id:'fixture-'+present+'-'+late,bundled:[face('Carlito','bundled'),face('Carlito','bundled',1),face('Carlito','bundled',2),face('Font-A','bundled')],system:[...exact,face('Font A','system'),face('خط','system'),face('글꼴','system')]};
  A.DesktopFontPolicyVersion=0;assert.throws(()=>window.EOComputerFonts.install(index),/engine update/);A.DesktopFontPolicyVersion=1;
  const policy=window.EOComputerFonts.install(index);LF.fonts=index.system.map(f=>({...f,postscriptName:f.family,fullName:f.family,blob(){}}));LF.register();
  assert.equal(policy.resolve('Calibri',1).styleCode,1);assert.equal(policy.resolve('Calibri',2).styleCode,2);
  assert.equal(A.g_map_font_index.Calibri===undefined,!present,'Only an exact bundled-name collision may block system registration');
  assert.equal(app.GetFontFileWeb('Calibri').m_wsFontName,present?'Calibri':'Carlito');
  assert.equal(app.GetFontFileWeb('Font-A').m_wsFontName,'Font-A');
  assert.equal(LF.resolveName('خط'),'خط');assert.equal(LF.resolveName('글꼴'),'글꼴');assert.equal(LF.resolveName('not-installed'),null);
  assert.equal(app.GetFontFileWeb('Font A').m_wsFontName,'Font A');
  LF.register();assert.equal(app.GetFontFileWeb('Calibri').m_wsFontName,present?'Calibri':'Carlito');assert.equal(window.EOComputerFonts.install(index),policy);
 }
});

test('computer-font registration relayouts and repaints the document editor',async()=>{
 const core=await fs.readFile(process.env.EO_FONT_CORE||path.join(assets,'desktop-home/localfonts-Core.js'),'utf8');
 const adapter=await fs.readFile(path.join(root,'desktop/computer-fonts.js'),'utf8');
 const calls=[],frames=[];let completeLoad;
 const app={g_fontDictionary:{FD_Substitutes:{}},GetSubstituteList:()=>[],GetFontFile:name=>({m_wsFontName:name}),GetFontFileWeb:name=>({m_wsFontName:name})};
 const A={DesktopFontPolicyVersion:1,g_map_font_index:{},g_font_infos:[],g_font_files:[],g_fontApplication:app,CFontFileLoader:function(id){this.Id=id;},CFontInfo:function(name){this.name=name;}};
 const editorWindow={AscFonts:A,AscCommon:{g_font_loader:{LoadDocumentFonts(){},LoadFonts:(_names,callback)=>{completeLoad=callback;}}},
  Asc:{editor:{WordControl:{m_oLogicDocument:{GetAllParagraphs:()=>[{Recalc_CompiledPr(){},Recalc_RunsCompiledPr(){}}],RecalculateFromStart(){calls.push('recalculate');}},
   m_oDrawingDocument:{ClearCachePages(){calls.push('pages');}}}}},Common:{},EOFontResolver:resolver,performance:{now:()=>0},
  localStorage:new Map(),requestAnimationFrame:callback=>{frames.push(callback);return frames.length;},setTimeout,clearTimeout};
 editorWindow.localStorage.getItem=editorWindow.localStorage.get.bind(editorWindow.localStorage);editorWindow.localStorage.setItem=editorWindow.localStorage.set.bind(editorWindow.localStorage);editorWindow.localStorage.removeItem=editorWindow.localStorage.delete.bind(editorWindow.localStorage);
 const context={window:editorWindow,AscCommon:editorWindow.AscCommon,performance:editorWindow.performance,define:(_deps,fn)=>fn(),setInterval:()=>0,clearInterval(){},setTimeout,clearTimeout,Blob,Uint8Array,ArrayBuffer};
 vm.runInNewContext(core,context);const LF=editorWindow.Common.ElixirLocalFonts;LF.install();
 vm.runInNewContext(adapter,context);
 const index={id:'repaint',bundled:[],system:[]};editorWindow.EOComputerFonts.install(index);
 let painted=0;editorWindow.Asc.editor.WordControl.OnRePaintAttack=()=>painted++;
 LF.fonts=[];LF.register();
 // Nothing left to load: the document is laid out again at once, then repainted two frames later.
 assert.deepEqual(calls,['pages','recalculate']);
 assert.equal(frames.length,1,'relayout must request a paint after recalculation');
 frames[0]();assert.equal(frames.length,2,'the paint request must survive one animation frame');
 assert.equal(painted,0);frames[1]();assert.equal(painted,1,'the editor repaints');
});

test('readList uses the cached desktop index without calling the legacy font IPC',async()=>{
 const core=await fs.readFile(process.env.EO_FONT_CORE||path.join(assets,'desktop-home/localfonts-Core.js'),'utf8');
 const window={Common:{},AscCommon:{},AscFonts:{},performance:{now:()=>0},localStorage:new Map()};
 window.localStorage.getItem=window.localStorage.get.bind(window.localStorage);window.localStorage.setItem=window.localStorage.set.bind(window.localStorage);window.localStorage.removeItem=window.localStorage.delete.bind(window.localStorage);
 const context={window,AscCommon:window.AscCommon,AscFonts:window.AscFonts,performance:window.performance,define:(_deps,fn)=>fn(),setInterval:()=>0,clearInterval(){},setTimeout,clearTimeout};
 vm.runInNewContext(core,context);const LF=window.Common.ElixirLocalFonts;
 const cached=[face('Cached System','system')];LF.desktopIndex={system:cached};
 let legacy=false;LF.desktopBridge=()=>({fontConsent:async()=>true,fonts:async()=>{legacy=true;return[];}});
 const list=await LF.readList();assert.equal(list.length,1);assert.equal(list[0].family,cached[0].family);assert.equal(typeof list[0].blob,'function');assert.equal(legacy,false);
});

test('presentation invalidation measures every text again, recalculates and repaints',async()=>{
 const core=await fs.readFile(process.env.EO_FONT_CORE||path.join(assets,'desktop-home/localfonts-Core.js'),'utf8');
 const adapter=await fs.readFile(path.join(root,'desktop/computer-fonts.js'),'utf8');
 const calls=[];const app={g_fontDictionary:{FD_Substitutes:{}},GetSubstituteList:()=>[],GetFontFile:name=>({m_wsFontName:name}),GetFontFileWeb:name=>({m_wsFontName:name})};
 const A={DesktopFontPolicyVersion:1,g_map_font_index:{},g_font_infos:[],g_font_files:[],g_fontApplication:app,CFontFileLoader:function(id){this.Id=id;},CFontInfo:function(name){this.name=name;},ClearGraphemesCache:()=>calls.push('graphemes')};
 // The drawing document of the real slide editor has no ClearCacheAttack: waiting for it skipped the whole branch (#222).
 const drawingDocument={OnEndRecalculate:()=>calls.push('repaint')};
 const page=name=>({cSld:{forEachSp:callback=>callback({handleUpdateTheme:()=>calls.push(name)})},recalcText:()=>calls.push(name+' text')});
 const presentation={slideMasters:[{...page('master'),sldLayoutLst:{0:page('layout')}}],GetAllSlides:()=>[{...page('slide'),notesShape:{handleUpdateTheme:()=>calls.push('notes')}}],Recalculate:options=>calls.push(['recalculate',options])};
 const editorWindow={AscFonts:A,AscCommon:{c_oEditorId:{Presentation:'presentation'},g_font_loader:{LoadDocumentFonts(){},LoadFonts:(_names,callback)=>callback()}},Asc:{editor:{editorId:'presentation',isPresentationEditor:true,WordControl:{m_oDrawingDocument:drawingDocument,m_oLogicDocument:presentation,OnRePaintAttack:()=>calls.push('paint')}}},Common:{},EOFontResolver:resolver,performance:{now:()=>0},localStorage:new Map(),setTimeout,clearTimeout};
 editorWindow.localStorage.getItem=editorWindow.localStorage.get.bind(editorWindow.localStorage);editorWindow.localStorage.setItem=editorWindow.localStorage.set.bind(editorWindow.localStorage);editorWindow.localStorage.removeItem=editorWindow.localStorage.delete.bind(editorWindow.localStorage);
 const context={window:editorWindow,AscCommon:editorWindow.AscCommon,AscFonts:A,performance:editorWindow.performance,define:(_deps,fn)=>fn(),setInterval:()=>0,clearInterval(){},setTimeout,clearTimeout,Blob,Uint8Array,ArrayBuffer};
 vm.runInNewContext(core,context);const LF=editorWindow.Common.ElixirLocalFonts;LF.install();
 vm.runInNewContext(adapter,context);editorWindow.EOComputerFonts.install({id:'slide',bundled:[],system:[]});
 LF.fonts=[];LF.register();
 assert.deepEqual(calls.slice(0,7),['graphemes','master','master text','layout','layout text','slide','notes']);
 assert.equal(calls[7][0],'recalculate');assert.equal(calls[7][1].Drawings.All,true);assert.deepEqual(Object.keys(calls[7][1].Drawings.Map),[]);assert.equal(calls[8],'repaint');assert.equal(calls[9],'paint');
});

test('revocation during private discovery rejects the pending index and leaves no handles',async()=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'eo-font-revoke-'));try{
  const fonts=new Fonts();fonts.allowed=[];fonts.configure({cacheDir:path.join(temp,'cache'),bundleIdentity:'revoke'});
  const pending=fonts.index();fonts.clear();await assert.rejects(pending,/stopped|changed/);assert.equal(fonts.files.size,0);
 }finally{await fs.rm(temp,{recursive:true,force:true});}
});
test('actual bundled metadata preserves all55 shared families and129 faces plus the exact desktop fallbacks',async()=>{
 const fonts=new Fonts();fonts.allowed=[];fonts.configure({bundled:assets,bundleIdentity:'actual-pack'});
 try{
  const index=await fonts.index(),profile=require('./fixtures/shared-font-profile.json'),sha=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
  const styles={regular:0,italic:2,bold:1,'bold-italic':3},expected=new Map();
  for(const [family,variants] of Object.entries(profile.variants))for(const [style,[file,faceIndex]] of Object.entries(variants)){
   if(file>=0)expected.set(family+'|'+styles[style]+'|'+faceIndex,profile.files[String(file).padStart(3,'0')]);
  }
  assert.equal(expected.size,129);assert.equal(Object.keys(profile.faces).length,55);
  const shared=index.bundled.filter(f=>Object.hasOwn(profile.faces,f.family)),extra=index.bundled.filter(f=>!Object.hasOwn(profile.faces,f.family));
  assert.equal(new Set(shared.map(f=>f.family)).size,55);assert.equal(shared.length,129);
  for(const f of shared){
   const key=f.family+'|'+f.styleCode+'|'+f.faceIndex;assert(expected.has(key),key);
   assert.equal(sha(await fs.readFile(path.join(assets,'fonts',f.file))),expected.get(key),key);
   expected.delete(key);
  }
  assert.equal(expected.size,0);
  assert.equal(extra.length,28,'Eight small-script faces (Arabic, Sinhala, Devanagari, Emoji) plus twenty pan-CJK collection faces are required');
  {
   const fallbacks=require('../../tools/desktop/fallback-fonts.json'),seen=new Set(),wire=[160,102,214,32,20,150,71,250,149,105,184,80,176,65,73,72];
   for(const f of extra){
    const spec=fallbacks.find(item=>item.family===f.family||item.aliases&&item.aliases.includes(f.family)),style=['Regular','Bold'][f.styleCode];assert(spec&&style);assert.equal(f.source,'fallback');
    const key=f.family+'|'+style;assert(!seen.has(key));seen.add(key);
    const raw=Buffer.from(await fs.readFile(path.join(assets,'fonts',f.file)));for(let i=0;i<Math.min(32,raw.length);i++)raw[i]^=wire[i%16];
    if(spec.mode==='copy'){
     assert.equal(f.faceIndex,spec.aliases.indexOf(f.family));
     assert.equal(sha(raw),spec.fonts.find(item=>item.style===style).sha256);
    }else{
     assert.equal(f.faceIndex,0);assert.equal(sha(raw),spec.outputs.find(item=>item.style===style).sha256);
    }
   }
   assert.equal(seen.size,28);assert.equal(new Set(index.bundled.map(f=>f.family)).size,69);assert.equal(index.bundled.length,157);
  }
  const info=shared.find(f=>f.family==='Carlito'&&f.styleCode===0);assert(info);assert(resolver.covers(info,[65]));assert.equal(info.faceIndex,0);assert(!resolver.covers(info,[0x3042]));
  for(const family of ['Elixir Fallback CJK JP','Elixir Fallback CJK SC','Elixir Fallback CJK TC','Elixir Fallback CJK KR']){
   const cjk=extra.find(f=>f.family===family&&f.styleCode===0);assert(cjk&&resolver.covers(cjk,[0x4e00]));
  }
 }finally{fonts.clear();}
});

test('Arabic italic rejects the actual missing Oblique slot and synthesizes italic in a different covering family',()=>{
 const policy=resolver.create([face('Arabic','bundled',0,[[0x600,0x6ff]]),face('Arabic','bundled',2,[[32,126]]),face('Noto Sans Arabic','system',0,[[0x600,0x6ff]])]);
 assert.equal(policy.resolve({name:'Arabic',style:2,codepoints:[0x633]}),null);
 const selected=policy.resolve({name:'Arabic',style:2,codepoints:[0x633],candidates:['Noto Sans Arabic']});
 assert.equal(selected.family,'Noto Sans Arabic');assert.equal(selected.styleCode,0);assert.equal(selected.syntheticItalic,true);assert.equal(selected.syntheticBold,false);
 assert.equal(policy.resolve({name:'Arabic',style:0,codepoints:[0x633]}).source,'bundled');
});

test('variant slots match local-font registration instead of treating Semibold or Thin Italic as physical styles',()=>{
 const regular={...face('Variants','system'),styleCode:undefined,style:'Regular',id:'regular'};
 const semibold={...regular,style:'Semibold',id:'semibold'},thinItalic={...regular,style:'Thin Italic',id:'thin-italic'};
 const policy=resolver.create([regular,semibold,thinItalic]);
 assert.equal(policy.resolve({name:'Variants',style:1}).id,'regular');assert.equal(policy.resolve({name:'Variants',style:1}).syntheticBold,true);
 assert.equal(policy.resolve({name:'Variants',style:2}).id,'regular');assert.equal(policy.resolve({name:'Variants',style:2}).syntheticItalic,true);
 const lone=resolver.create([semibold]);assert.equal(lone.resolve({name:'Variants',style:0}).id,'semibold');assert.equal(lone.resolve({name:'Variants',style:1}).syntheticBold,true);
});

test('optional index failure resolves a recoverable renderer state with a visible warning',async()=>{
 const source=await fs.readFile(path.join(root,'desktop/renderer.js'),'utf8');
 const functions=source.slice(source.indexOf('async function installFonts('),source.indexOf('async function drainPending('));
 let consent=true,state;const messages=[],LF={setConsent:v=>consent=v,setStatus:v=>state=v},window={Common:{ElixirLocalFonts:LF}};
 const context={eoDesktop:{fontPermission:async()=>true,fontIndex:async()=>{throw Error('Private cache unavailable');}},script:async()=>{},t:key=>key,status:value=>messages.push(value)};
 vm.createContext(context);vm.runInContext(functions,context);
 assert.equal(await context.installFonts(window),false);
 assert.equal(consent,false);assert.equal(state,'error');assert.equal(window.EOComputerFontWarning,'fontFailed');assert.equal(messages.length,1);
});

test('variable system fonts expose only default instances and prefer eligible static slots',()=>{
 const regular={...face('Ubuntu Sans','system'),styleCode:undefined,id:'default',fullName:'Ubuntu Sans Regular',variable:true,faceIndex:0};
 const medium={...regular,id:'medium',style:'Medium',fullName:'Ubuntu Sans Medium',faceIndex:5<<16,instanceDefault:false};
 const bold={...regular,id:'bold',style:'Bold',fullName:'Ubuntu Sans Bold',faceIndex:7<<16,instanceDefault:false};
 const namedDefault={...regular,faceIndex:(4<<16)|3,instanceDefault:true};
 assert.equal(resolver.prepare([namedDefault])[0].faceIndex,3,'Default named aliases must normalize to the collection face for native embedding');
 const defaults=resolver.create([regular,medium,bold]);
 assert.equal(defaults.resolve({name:'Ubuntu Sans',style:0}).id,'default');
 assert.equal(defaults.resolve({name:'Ubuntu Sans',style:1}).id,'default');assert.equal(defaults.resolve({name:'Ubuntu Sans',style:1}).syntheticBold,true);
 assert.equal(defaults.resolve({name:'Ubuntu Sans Medium'}).id,'default');
 const otherBold={...face('Static Alternative','system',1),id:'other-bold',variable:false};
 const alternatives=resolver.create([regular,medium,bold,otherBold]);
 assert.equal(alternatives.resolve({name:'Ubuntu Sans',style:1,candidates:['Static Alternative']}).id,'default','An exact installed family keeps its identity when the requested style needs synthesis');
 const staticR={...regular,id:'static-regular',variable:false},staticB={...bold,id:'static-bold',variable:false,faceIndex:0};
 const statics=resolver.create([regular,medium,bold,staticR,staticB]);
 assert.equal(statics.resolve({name:'Ubuntu Sans',style:0}).id,'static-regular');
 assert.equal(statics.resolve({name:'Ubuntu Sans',style:1}).id,'static-bold');assert.equal(statics.resolve({name:'Ubuntu Sans',style:1}).syntheticBold,false);
 assert.deepEqual(resolver.prepare([bold,regular,medium,staticB,staticR]).map(f=>f.id),['static-bold','static-regular','default']);
});

test('small packaged fallbacks work without system consent, follow system priority and reserve their family namespace',()=>{
 const arabic=resolver.fallbackFamilies[0],sinhala=resolver.fallbackFamilies[1];
 const small=[face(arabic,'fallback',0,[[0x600,0x6ff]]),face(arabic,'fallback',1,[[0x600,0x6ff]]),face(sinhala,'fallback',0,[[0xd80,0xdff]])];
 const bundled=[face('DejaVu Sans','bundled',0,[[0x600,0x6ff]]),face('DejaVu Sans','bundled',2,[[32,126]]),face('Carlito','bundled')];
 const off=resolver.create([...bundled,...small],{substitutes:{Calibri:['Carlito']}});
 const request={name:'DejaVu Sans',style:2,codepoints:[0x633],candidates:resolver.scriptCandidates(0x633)};
 assert.equal(off.resolve(request).family,arabic);assert.equal(off.resolve(request).syntheticItalic,true);
 assert.equal(off.resolve({...request,style:0}).family,'DejaVu Sans');
 assert.equal(off.resolve({name:'Calibri'}).family,'Carlito');
 assert.equal(off.resolve({name:'Missing',style:3,codepoints:[0xd85],candidates:resolver.scriptCandidates(0xd85)}).family,sinhala);
 const realSystem=face('Noto Sans Arabic','system',0,[[0x600,0x6ff]]);
 const collision=face(arabic.toUpperCase(),'system',2,[[0x600,0x6ff]]);
 assert.equal(resolver.eligible(collision),false);
 assert.equal(resolver.create([...bundled,...small,collision]).resolve(request).family,arabic);
 assert.equal(resolver.create([...bundled,...small,collision,realSystem]).resolve(request).family,'Noto Sans Arabic');
});

test('opening with pending discovery uses packaged fonts immediately and explicit font enable can wait',async()=>{
 const source=await fs.readFile(path.join(root,'desktop/renderer.js'),'utf8');
 const functions=source.slice(source.indexOf('async function installFonts('),source.indexOf('async function drainPending('));
 let consent,statusValue,installed=0;
 const LF={setConsent:value=>{consent=value;},setStatus:value=>{statusValue=value;},readList:async()=>{},register(){}};
 const window={Common:{ElixirLocalFonts:LF},EOComputerFonts:{install(){installed++;LF.desktopPolicy={};}}};
 const readyOnly=[],context={eoDesktop:{fontPermission:async()=>true,fontIndex:async value=>{readyOnly.push(value);return value?null:{bundled:[],system:[]};}},script:async()=>{},t:key=>key,status(){}};
 vm.createContext(context);vm.runInContext(functions,context);
 assert.equal(await context.installFonts(window),false);assert.equal(consent,false);assert.equal(statusValue,'loading');assert.equal(installed,0);
 assert.equal(await context.installFonts(window,true),true);assert.deepEqual(readyOnly,[true,false]);assert.equal(installed,1);
});
