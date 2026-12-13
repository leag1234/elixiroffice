// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {dictionaryPath,dictionaryWords,suggestions,automaticAction,caret,same}=require('../../desktop/word-completion.js');
const delimiter='/example/local-assets/dictionaries/';
test('dictionary paths are bundled and allowlisted, never based on typed words',()=>{
 assert.equal(dictionaryPath('es'),delimiter+'es_ES/es_ES.dic');
 assert.equal(dictionaryPath('pt-pt'),delimiter+'pt_PT/pt_PT.dic');
 for(const invalid of ['../en_US','toString','__proto__','https://example.com','zh'])assert.equal(dictionaryPath(invalid),null);
});
test('Hunspell stems produce bounded exact-prefix suggestions and preserve typing case',()=>{
 const words=dictionaryWords('8\ncomplete/S\tfoo\ncomplete\ncompletion/D\ncomplicate/FG\ncomputer\ncompress\ncomprende\ncompression\ncompromise\n3/x\n', 'en');
 assert.deepEqual(suggestions(words,'comple','en'),['complete','completion']);
 assert.deepEqual(suggestions(words,'Comple','en'),['Complete','Completion']);
 assert.deepEqual(suggestions(words,'COMPLE','en'),['COMPLETE','COMPLETION']);
 assert.deepEqual(suggestions(words,'comp','en').length,6);
 for(const invalid of ['col','coMple','comple ','com.ple','../../comple','complete'])assert.deepEqual(suggestions(words,invalid,'en'),[]);
});
test('automatic shortcuts preserve plain Enter, Tab, arrows, IME and modifier combinations',()=>{
 const key=(key,overrides={})=>({key,...overrides});
 assert.equal(automaticAction(key('Enter',{altKey:true})),'accept');
 assert.equal(automaticAction(key('Escape')),'dismiss');
 for(const event of [key('Enter'),key('Tab'),key('ArrowLeft'),key('Escape',{altKey:true}),key('Escape',{isComposing:true}),
  key('Enter',{altKey:true,repeat:true}),key('Enter',{altKey:true,keyCode:229}),key('Enter',{altKey:true,shiftKey:true}),
  key('Enter',{altKey:true,metaKey:true}),key('Enter',{altKey:true,ctrlKey:true}),key('Enter',{altKey:true,getModifierState:()=>true})]){
  assert.equal(automaticAction(event),null);
 }
});
test('a matching prefix cannot be applied to a changed selection, caret, paragraph or document',()=>{
 let before='comple',after='',selected=false,composing=false,body=1,index=5;
 let para={IsParagraph:()=>true},run={};
 const doc={GetDocPosType:()=>body,IsSelectionUse:()=>selected,GetContentPosition:()=>[{Class:doc,Position:0},{Class:para,Position:0},{Class:run,Position:index}]};
 const win={AscCommon:{g_inputContext:{isCompositionProcess:()=>composing}},AscCommonWord:{docpostype_Content:1}};
 const api={WordControl:{m_oLogicDocument:doc},asc_GetCurrentWord:sign=>sign<0?before:after};
 const prior=caret(win,api);assert.equal(prior.prefix,'comple');
 assert(same(prior,caret(win,api)));
 for(const [change,reset] of [
  [()=>selected=true,()=>selected=false],[()=>composing=true,()=>composing=false],[()=>after='te',()=>after=''],
  [()=>body=2,()=>body=1],[()=>index=9,()=>index=5],[()=>before='compla',()=>before='comple'],
  [()=>run={},()=>{}]
 ]){change();assert.equal(same(prior,caret(win,api)),false);reset();}
});
test('desktop entrypoint loads the completion helper over the existing shell route',async()=>{
 const root=path.resolve(__dirname,'../../desktop'),{response,ORIGIN}=require(path.join(root,'resources.cjs'));
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),source=fs.readFileSync(path.join(root,'renderer.js'),'utf8');
 assert.match(html,/<script src="\/word-completion.js"><\/script><script src="\/renderer.js"><\/script>/);
 const served=await response(new Request(ORIGIN+'/word-completion.js'),'/test/assets',root);
 assert.equal(served.status,200);
 assert.equal(await served.text(),fs.readFileSync(path.join(root,'word-completion.js'),'utf8'));
 assert.match(source,/if\(kind==='word'&&!file\.readOnly&&!info\.capture\)\{\s+const session=window\.EOLocalSession;\s+try\{window\.EOWordCompletion\?\.mount/);
});
