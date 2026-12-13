// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {parse,merge,commit}=require('../../desktop/ris-import.js');
const sample=[
 'TY  - JOUR','AU  - García, María','AU  - Smith, Jane','TI  - Native bibliography','  with a wrapped title',
 'JF  - Journal of Local Tests','PY  - 2026/01/05/','VL  - 10','SP  - 5','EP  - 12','DO  - 10.1234/test','ER  -',
 'TY  - BOOK','A1  - Ortiz, Ana','T1  - A Local Book','PB  - Public Press','ER  -',
 'TY  - ELEC','TI  - A Public Web Source','UR  - https://example.org/page','ER  -',
 'TY  - CONF','TI  - Unsupported record type','ER  -'
].join('\r\n');
test('parses real Zotero RIS field conventions without pretending incompatible types fit the citation model',()=>{
 const {entries,skipped}=parse('\uFEFF'+sample);assert.equal(skipped,1);
 const [article,book,web]=entries;
 assert.deepEqual(article,{type:'article',author:'García, María; Smith, Jane',title:'Native bibliography with a wrapped title',
  year:'2026',container:'Journal of Local Tests',publisher:'',volume:'10',pages:'5–12',url:'https://doi.org/10.1234/test'});
 assert.equal(book.type,'book');assert.equal(book.author,'Ortiz, Ana');assert.equal(book.publisher,'Public Press');
 assert.equal(web.type,'web');assert.equal(web.url,'https://example.org/page');
 assert.equal(parse('TY  - ELEC\nTI  - A\nUR  - javascript:alert(1)\nER  -').entries[0].url,'');
});
test('rejects complete-file parse errors and hard limits before touching the document',()=>{
 for(const input of ['', 'TY  - BOOK\nTI  - Unclosed','TI  - Stray\nER  -','TY  - \nER  -','TY  - BOOK\nTY  - ELEC\nER  -','TY  - BOOK\n# arbitrary\nER  -']){
  assert.throws(()=>parse(input),/invalid/);
 }
 assert.throws(()=>parse('x'.repeat(1024*1024+1)),/limit/);
 assert.throws(()=>parse('TY  - BOOK\nTI  - Public\nER  -\n'.repeat(501)),/limit/);
 assert.equal(parse('TY  - BOOK\nER  -').skipped,1);
});
test('merge preserves legacy entries and cite tags, handles existing and in-file duplicates and never corrupts bad metadata',()=>{
 const {entries}=parse(sample),legacy={tag:'zotero-ris-1',type:'book',title:'Legacy title',extra:'preserved'};
 const start=JSON.stringify([legacy,{tag:'native-citation',...entries[0]}]);
 const r=merge(start,[...entries,entries[1]]),items=JSON.parse(r.value);
 assert.equal(r.added,2);assert.equal(r.duplicates,2);
 assert.deepEqual(items[0],legacy);assert.equal(items[1].tag,'native-citation');
 assert.deepEqual(items.slice(2).map(x=>x.tag),['zotero-ris-2','zotero-ris-3']);
 assert.equal(merge(r.value,entries).added,0);
 for(const raw of ['{bad}', '{}','[{}]', '[null]',42])assert.throws(()=>merge(raw,entries),/storage/);
});
test('uses one native custom-property action, leaving locks and duplicate-only imports non-mutating',()=>{
 let raw=null,calls=0,changed=0,locked=false;
 const win={AscCommon:{c_oVariantTypes:{vtLpwstr:22}}},entries=parse(sample).entries;
 const props={Get:()=>raw},api={getJsApi:()=>({GetDocument:()=>({GetCustomProperties:()=>props})}),
  CheckChangedDocument:()=>changed++,
  asc_addCustomProperty:(key,type,value)=>{assert.equal(key,'ElixirSources');assert.equal(type,22);calls++;if(!locked)raw=value;}};
 assert.equal(commit(win,api,entries).added,3);assert.equal(calls,1);assert.equal(changed,1);
 assert.equal(commit(win,api,entries).added,0);assert.equal(calls,1);
 locked=true;assert.throws(()=>commit(win,api,[{...entries[0],title:'Unwritten'}]),/storage/);
 assert.equal(JSON.parse(raw).length,3);assert.equal(calls,2);assert.equal(changed,1);
 api.isViewMode=true;assert.throws(()=>commit(win,api,entries),/storage/);assert.equal(calls,2);
});
test('the isolated desktop shell serves the local source and mounts only in editable DOCX',async()=>{
 const root=path.resolve(__dirname,'../../desktop'),{response,ORIGIN}=require(path.join(root,'resources.cjs'));
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),renderer=fs.readFileSync(path.join(root,'renderer.js'),'utf8');
 assert.doesNotMatch(html,/ris-import/);
 assert.match(renderer,/format==='docx'&&\(!file\.sourceFormat\|\|file\.sourceFormat==='docx'\)&&!file\.readOnly&&!info\.capture/);
 const result=await response(new Request(ORIGIN+'/ris-import.js'),'/not-used',root);
 assert.equal(result.status,200);assert.equal(await result.text(),fs.readFileSync(path.join(root,'ris-import.js'),'utf8'));
});
