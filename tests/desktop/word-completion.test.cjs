// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {dictionaryPath,dictionaryWords,suggestions,completionChoices,personalVocabulary,documentVocabulary,settings,settingsControls,readSettings,writeSettings,automaticAction,caret,same}=require('../../desktop/word-completion.js');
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
test('only enabled renderers use the configurable 3–12-letter threshold',()=>{
 assert.deepEqual(settings(),{enabled:false,minimum:4});
 assert.deepEqual(settings({enabled:true,minimum:8}),{enabled:true,minimum:8});
 assert.deepEqual(settings({enabled:'true',minimum:13}),{enabled:false,minimum:4});
 const data=new Map(),win={localStorage:{setItem:(k,v)=>data.set(k,v),getItem:k=>data.get(k)}};
 assert(writeSettings(win,{enabled:true,minimum:6}));
 assert.deepEqual(readSettings(win),{enabled:true,minimum:6});
 assert.equal(writeSettings({localStorage:{setItem(){throw Error('no storage')}}},{enabled:true}),false);
 assert.deepEqual(readSettings({}),{enabled:false,minimum:4});
 assert.equal(completionChoices(['complete'],[],[],'compl','en',6).length,0);
 assert.deepEqual(completionChoices(['complete'],[],[],'com','en',3),['complete']);
});
test('general Options controls stage preferences until Save',()=>{
 const create=()=>({append(){}}),data=new Map(),elements=[];
 const win={document:{createElement:tag=>{const node={...create(),tag};elements.push(node);return node;},createTextNode:create},
  localStorage:{setItem:(key,value)=>data.set(key,value),getItem:key=>data.get(key)}};
 assert.equal(settingsControls(win,'not-a-language'),null);
 const option=settingsControls(win,'en');
 elements.find(node=>node.tag==='input').checked=true;
 elements.find(node=>node.tag==='select').value='7';
 assert.deepEqual(readSettings(win),{enabled:false,minimum:4});
 assert(option.save());
 assert.deepEqual(readSettings(win),{enabled:true,minimum:7});
});
test('automatic shortcuts accept Enter and navigate suggestions without handling Tab or modified arrows',()=>{
 const key=(key,overrides={})=>({key,...overrides});
 assert.equal(automaticAction(key('Enter')),'accept');
 assert.equal(automaticAction(key('Enter',{altKey:true})),'accept');
 assert.equal(automaticAction(key('Escape')),'dismiss');
 assert.equal(automaticAction(key('ArrowDown')),'next');
 assert.equal(automaticAction(key('ArrowUp')),'previous');
 for(const event of [key('Tab'),key('ArrowLeft'),key('Escape',{altKey:true}),key('Escape',{isComposing:true}),
  key('Enter',{repeat:true}),key('Enter',{keyCode:229}),key('Enter',{shiftKey:true}),
  key('Enter',{metaKey:true}),key('Enter',{ctrlKey:true}),key('Enter',{getModifierState:()=>true}),
  key('ArrowDown',{altKey:true}),key('ArrowUp',{shiftKey:true})]){
  assert.equal(automaticAction(event),null);
 }
});
test('matching local and personal words are found and bounded one-typo alternatives work',()=>{
 const dictionary=['companion','complement','complete','completion'];
 assert.deepEqual(completionChoices(dictionary,['Complementarium'],['Complemint'],'Complem','en',4),
  ['Complemint','Complementarium','Complement']);
 assert.deepEqual(completionChoices(dictionary,[],['comlpe'],'comlpe','en',4),['complete','complement','completion']);
 assert.equal(completionChoices(dictionary,[],[],'datawra','en',4).length,0);
 assert.deepEqual(personalVocabulary({AscWord:{CDocumentSpellChecker:{GetUserDictionary:()=>['Customrock',42,'x','not a word']}}}),['Customrock']);
});
test('document vocabulary samples plain text without changing selection or reading deleted/remote text',()=>{
 const run=(text,removed=false)=>({IsRun:()=>true,GetReviewType:()=>removed?1:0,GetElementsCount:()=>text.length,
  GetElement:i=>({IsText:()=>text[i]!==' ',GetCodePoint:()=>text.codePointAt(i)})});
 const para=(...runs)=>({IsParagraph:()=>true,GetElementsCount:()=>runs.length,GetElement:i=>runs[i]});
 const seen=[];
 const doc={GetElement:i=>{seen.push(i);return [para(run('Sampleword'),run(' Deletedtext',true)),para(run(' Nearbycustom')),para(run('x'.repeat(3000)))][i];}};
 assert.deepEqual(documentVocabulary({doc,parts:[[doc,1]]}),['Nearbycustom','Sampleword']);
 assert(seen.every(i=>i>=0&&i<=25));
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
 assert.match(html,/<script src="\/word-completion.js"><\/script>.*<script src="\/renderer.js"><\/script>/);
 const served=await response(new Request(ORIGIN+'/word-completion.js'),'/test/assets',root);
 assert.equal(served.status,200);
 assert.equal(await served.text(),fs.readFileSync(path.join(root,'word-completion.js'),'utf8'));
 assert.match(source,/settingsControls\(globalThis,info.language\)/);
 assert.match(source,/if\(kind==='word'&&!file\.readOnly&&!info\.capture\)\{\s+const session=window\.EOLocalSession;\s+try\{window\.EOWordCompletion\?\.mount/);
});
