// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),vm=require('node:vm'),path=require('node:path'),{createRequire}=require('node:module');
const defaults=require('../../desktop/default-save-format.cjs'),formats=require('../../desktop/formats.cjs'),{readMetadata}=require('../../desktop/package-guard.cjs');
const {word}=require('./fixtures/word-template.cjs');
const helper=path.join(__dirname,'close-recovery.test.cjs'),load=createRequire(helper),mock={exports:{}};
vm.runInNewContext(fs.readFileSync(helper,'utf8')+'\nmodule.exports={boot};',{require:name=>name==='node:test'?()=>{}:load(name),module:mock,__dirname,process,console,Buffer,Uint8Array,URL,setTimeout,clearTimeout,setImmediate});
const {boot}=mock.exports;
const pairs=[['docx','odt','doct','text'],['xlsx','ods','xlst','spreadsheet'],['pptx','odp','pptt','presentation']];
test('format preference is strictly validated and maps all three editor families',()=>{
 assert.equal(defaults.read(undefined),'office');
 assert.equal(defaults.read('bogus'),'office');
 for(const [source,destination] of pairs){
  assert.equal(defaults.forNewDocument(source,'office'),source);
  assert.equal(defaults.forNewDocument(source,'opendocument'),destination);
 }
 for(const invalid of [{},[],null,true,'odt','../../file'])assert.throws(()=>defaults.validate(invalid),/Invalid default save format/);
 assert.throws(()=>defaults.forNewDocument('__proto__','office'),/Unsupported template/);
 const fr=require('../../tools/desktop/i18n-extra.json').fr;
 for(const key of Object.keys(defaults.strings))assert(fr[key]?.trim(),key);
});
test('real main persists the chosen default and starts new blanks and built-in templates in that format only',async()=>{
 const e=await boot({platform:'linux'});
 try{
  assert.equal(await e.invoke('default-save-format'),'office');
  await assert.rejects(e.invoke('default-save-format-set','odt'),/Invalid default save format/);
  const original=await e.invoke('new','docx');
  assert.equal(original.sourceFormat,undefined);
  assert.equal(original.format,'docx');
  assert.equal(original.blankStart,true);
  assert.equal(await e.invoke('default-save-format-set','opendocument'),'opendocument');
  assert.equal((await e.invoke('save-as-info',original.token)).defaultFormat,'docx','an existing editor keeps its format');
  const existingDest=path.join(e.directory,'keep-office.docx');
  e.saveResponses.push({canceled:false,filePath:existingDest});
  await e.invoke('save',original.token,new Uint8Array(Buffer.from('PKpublic')));
  assert.equal(await fsp.readFile(existingDest,'utf8'),'PKpublic');
  assert.deepEqual(Array.from(e.saveDialogs.at(-1).filters[0].extensions),['docx']);
  await e.invoke('return-home');
  for(const [source,destination] of pairs){
   const selection=await e.invoke('new',source);
   assert.equal(selection.sourceFormat,source);assert.equal(selection.format,destination);assert.equal(selection.blankStart,true);
   assert.equal(path.extname(selection.name),'.'+destination);
   const options=await e.invoke('save-as-info',selection.token);
   assert.equal(options.defaultFormat,destination);assert.equal(options.formats[0].value,destination);
   assert(options.formats.some(x=>x.value===source));
   await e.invoke('return-home');
  }
  const data=await e.invoke('home'),template=await e.invoke('template',data.templates[0].id);
  assert.equal(template.format,'odt');assert.equal(template.sourceFormat,'docx');assert.equal(template.blankStart,undefined);
  await e.invoke('return-home');
  const stored=JSON.parse(await fsp.readFile(path.join(e.directory,'desktop-settings.json'),'utf8'));
  assert.equal(stored.defaultSaveFormat,'opendocument');
  const restarted=await boot({platform:'linux',fontSettings:{defaultSaveFormat:stored.defaultSaveFormat}});
  try{
   assert.equal(await restarted.invoke('default-save-format'),'opendocument');
   const reopened=await restarted.invoke('drop',existingDest);
   assert.equal(reopened.format,'docx');assert.equal(reopened.blankStart,undefined);await restarted.invoke('return-home');
   const personal=path.join(restarted.directory,'Public template.dotx');await fsp.writeFile(personal,word());
   restarted.openResponses.push({canceled:false,filePaths:[personal]});
   const [entry]=await restarted.invoke('personal-template-import');
   const opened=await restarted.invoke('personal-template-open',entry.id);
   assert.equal(opened.format,'docx');assert.equal(opened.sourceFormat,'dotx');
   assert.equal((await restarted.invoke('save-as-info',opened.token)).defaultFormat,'docx');
   assert.equal(await restarted.invoke('default-save-format-set','office'),'office');
   await restarted.invoke('return-home');assert.equal((await restarted.invoke('new','pptx')).format,'pptx');
  }finally{await restarted.cleanup();}
 }finally{await e.cleanup();}
});
test('a failed settings write does not activate the uncommitted format',async()=>{
 const e=await boot({platform:'linux',fontSettings:{defaultSaveFormat:'unrecognized'}});
 try{
  assert.equal(await e.invoke('default-save-format'),'office');
  e.evaluate('globalThis.previousSettingsSave=preferences.save.bind(preferences)');
  const hold=e.holdPreferenceWrites(),change=e.invoke('default-save-format-set','opendocument');
  for(let i=0;i<100&&!hold.calls;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(hold.calls,1);assert.equal(await e.invoke('default-save-format'),'office');
  const failed=assert.rejects(change,/Injected format preference failure/);
  hold.reject(Error('Injected format preference failure'));await failed;
  e.evaluate('preferences.save=previousSettingsSave');
  assert.equal(await e.invoke('default-save-format'),'office');
  assert.equal((await e.invoke('new','docx')).format,'docx');
  assert.equal(await e.invoke('default-save-format-set','opendocument'),'opendocument');
 }finally{await e.cleanup();}
});
async function convert(create,input,from,to){
 const codes={...formats.codes,doct:8193,xlst:8194,pptt:8195};
 const mod=await create({noInitialRun:true,print(){},printErr(){}}),fs=mod.FS;
 for(const folder of ['/work','/tmp/conversion','/fonts'])fs.mkdirTree(folder);
 const source='/work/input.'+from,destination='/work/output.'+to;
 fs.writeFile(source,input);
 fs.writeFile('/task.xml',`<TaskQueueDataConvert><m_sFileFrom>${source}</m_sFileFrom><m_sFileTo>${destination}</m_sFileTo><m_nFormatFrom>${codes[from]}</m_nFormatFrom><m_nFormatTo>${codes[to]}</m_nFormatTo><m_bIsNoBase64>true</m_bIsNoBase64><m_sTempDir>/tmp/conversion</m_sTempDir><m_sFontDir>/fonts</m_sFontDir></TaskQueueDataConvert>`);
 let status;try{status=mod.callMain(['/task.xml']);}catch(error){if(typeof error.status!=='number')throw error;status=error.status;}
 assert.equal(status,0,from+' to '+to);
 return fs.readFile(destination);
}
const runtime=process.env.EO_X2T_RELEASE;
test('actual x2t opens and saves real ODT, ODS and ODP using the first Save entry point',{skip:!runtime},async()=>{
 const create=require(path.resolve(runtime,'x2t.js')),e=await boot({platform:'linux',fontSettings:{defaultSaveFormat:'opendocument'}});
 try{
  for(const [source,destination,internal,kind] of pairs){
   const current=await e.invoke('new',source);
   const seed=await convert(create,current.bytes,current.sourceFormat,destination);
   const binary=await convert(create,seed,destination,internal);
   const bytes=await convert(create,binary,internal,destination);
   // Explicit Save As still offers and writes the alternative as a copy.
   const officeCopy=path.join(e.directory,'Explicit Office copy.'+source);
   e.saveResponses.push({canceled:false,filePath:officeCopy});
   const copyTicket=await e.invoke('save-as-choose',current.token,source);
   assert.equal(copyTicket.format,source);
   const officeBytes=await convert(create,binary,internal,source);
   await e.invoke('export',current.token,officeBytes,source,{protected:false,remove:false},undefined,copyTicket.ticket);
   assert(readMetadata(await fsp.readFile(officeCopy),'[Content_Types].xml').includes('openxmlformats'));
   assert.equal((await e.invoke('save-as-info',current.token)).defaultFormat,destination);
   const file=path.join(e.directory,'Public document.'+destination);
   e.saveResponses.push({canceled:false,filePath:file});
   const saved=await e.invoke('save',current.token,bytes,false,{protected:false,remove:false});
   const native=e.saveDialogs.at(-1);
   assert.equal(path.extname(native.defaultPath),'.'+destination);
   assert.deepEqual(Array.from(native.filters[0].extensions),[destination]);
   assert.equal(saved.name,path.basename(file));
   const disk=await fsp.readFile(file);
   assert.equal(readMetadata(disk,'mimetype').toString(),'application/vnd.oasis.opendocument.'+kind);
   assert(readMetadata(disk,'content.xml').includes('office:'+kind));
   await e.invoke('return-home');
   const reopened=await e.invoke('drop',file);
   assert.equal(reopened.format,destination);assert.equal(reopened.sourceFormat,destination);
   await e.invoke('return-home');
  }
 }finally{await e.cleanup();}
});
