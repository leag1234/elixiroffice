// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),
 vm=require('node:vm'),path=require('node:path'),{createRequire}=require('node:module');
const {blank,strings}=require('../../desktop/blank-pdf-form.cjs');
const formats=require('../../desktop/formats.cjs');
const helper=path.join(__dirname,'close-recovery.test.cjs'),load=createRequire(helper),scope={exports:{}};
vm.runInNewContext(fs.readFileSync(helper,'utf8')+'\nmodule.exports={boot};',{
 require:name=>name==='node:test'?()=>{}:load(name),module:scope,__dirname,process,console,Buffer,Uint8Array,URL,setTimeout,clearTimeout,setImmediate
});
test('blank PDF form has a single valid page, an empty AcroForm and correct cross-reference offsets',()=>{
 const bytes=blank(),source=bytes.toString('ascii');
 assert.deepEqual(formats.output(bytes,'pdf'),bytes);
 assert.match(source,/\/Type \/Pages \/Kids \[3 0 R\] \/Count 1/);
 assert.match(source,/\/AcroForm 5 0 R/);assert.match(source,/\/Fields \[\]/);
 assert.doesNotMatch(source,/\/JavaScript|\/AA\b|\/Annots\b|\/OpenAction/);
 const xref=Number(source.match(/startxref\n(\d+)/)[1]);
 const entries=source.slice(xref).split('\n');
 assert.equal(entries[0],'xref');
 assert.equal(entries[1],'0 7');
 for(let object=1;object<=6;object++){
  const offset=Number(entries[object+2].slice(0,10));
  assert(source.slice(offset).startsWith(object+' 0 obj\n'));
 }
});
test('New PDF form enters the real main draft flow and uses the standard PDF destination',async()=>{
 const e=await scope.exports.boot({platform:'linux',fontSettings:{defaultSaveFormat:'opendocument'}});
 try{
  assert.equal((await e.invoke('locale')).strings.blankPdfForm,strings.blankPdfForm);
  const draft=await e.invoke('new','pdf');
  assert.equal(draft.newPdfForm,true);assert.equal(draft.blankStart,true);assert.equal(draft.format,'pdf');assert.equal(path.extname(draft.name),'.pdf');
  assert.deepEqual(Buffer.from(draft.bytes),blank());
  assert.equal((await e.invoke('save-as-info',draft.token)).defaultFormat,'pdf');
  const dest=path.join(e.directory,'Public synthetic draft.pdf');
  e.saveResponses.push({canceled:false,filePath:dest});
  await e.invoke('save',draft.token,draft.bytes);
  assert.deepEqual(await fsp.readFile(dest),blank());
  assert.deepEqual(Array.from(e.saveDialogs.at(-1).filters[0].extensions),['pdf']);
  await e.invoke('return-home');
  const reopened=await e.invoke('drop',dest);
  assert.equal(reopened.format,'pdf');assert.equal(reopened.newPdfForm,undefined);assert.equal(reopened.blankStart,undefined);
 }finally{await e.cleanup();}
});
