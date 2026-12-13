// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module');
const {create,sizes}=require('../../desktop/envelope.cjs'),guard=require('../../desktop/package-guard.cjs');
const build=(size,deliveryAddress='Public & <recipient>\nCity',returnAddress='Public sender\nStreet')=>create({size,deliveryAddress,returnAddress},'fr');
const document=bytes=>guard.readMetadata(bytes,'word/document.xml').toString('utf8');
test('editable envelope has a proper DOCX main part, one landscape envelope section, and real paper sizes',()=>{
 for(const size of sizes){
  const bytes=build(size.id),text=document(bytes);
  assert.match(guard.readMetadata(bytes,'[Content_Types].xml').toString(),/wordprocessingml\.document\.main\+xml/);
  assert.match(guard.readMetadata(bytes,'_rels/.rels').toString(),/Target="word\/document\.xml"/);
  assert.match(text,new RegExp('<w:pgSz w:w="'+size.width+'" w:h="'+size.height+'" w:orient="landscape"'));
  assert.equal((text.match(/<w:sectPr>/g)||[]).length,1);
  assert.match(text,/w:lang w:val="fr"/);
  assert.match(text,/Public &amp; &lt;recipient&gt;/);
  assert.match(text,/Public sender/);
  assert.equal((text.match(/<w:p>/g)||[]).length,4);
  assert.ok(text.indexOf('Public sender')<text.indexOf('recipient'));
 }
});
test('envelope inserts no sender placeholder and treats addresses as text including Unicode',()=>{
 const text=document(build('dl','Élodie & مصطفى <x>\r\n📮 東京', ''));
 assert.match(text,/Élodie &amp; مصطفى &lt;x&gt;/);
 assert.match(text,/📮 東京/);
 assert.equal((text.match(/<w:p>/g)||[]).length,2);
 assert.doesNotMatch(text,/sender|<x>/i);
});
test('rejects unknown sizes, invalid XML values, too many lines and excessively long data',()=>{
 for(const args of [['a4'],['dl',''],['dl','\n '],['dl','a'.repeat(49)],['dl','a\n'.repeat(7)],['dl','x','a\n'.repeat(5)],['dl','bad\u0000x'],['dl','bad\ud800'],['dl','x',{}]]){
  assert.throws(()=>build(...args),{code:'ENVELOPE_INVALID'});
 }
});
const helper=path.join(__dirname,'close-recovery.test.cjs'),req=createRequire(helper),m={exports:{}};
vm.runInNewContext(fs.readFileSync(helper,'utf8')+'\nmodule.exports={boot};',{require:name=>name==='node:test'?()=>{}:req(name),module:m,__dirname,process,console,Buffer,Uint8Array,URL,setTimeout,clearTimeout,setImmediate});
test('main routes typed envelopes from New to a new unsaved DOCX with no implicit destination',async()=>{
 const e=await m.exports.boot({platform:'linux'});
 try{
  const home=await e.invoke('home');assert.deepEqual(Array.from(home.envelopeSizes,row=>row.id),['number10','dl','c5']);
  assert.ok(home.envelopeSizes.every(row=>!Object.hasOwn(row,'width')));
  await assert.rejects(e.invoke('new-envelope',{size:'other'}),/Choose an envelope size/);
  const result=await e.invoke('new-envelope',{size:'dl',returnAddress:'Public sender',deliveryAddress:'Public delivery'});
  assert.equal(result.format,'docx');assert.equal(result.name,'Envelope.docx');
  assert.equal(result.newContent,true);assert.match(document(result.bytes),/Public delivery/);
  assert.equal((await e.invoke('save-as-info',result.token)).defaultFormat,'docx');
  assert.equal((await e.invoke('home')).recents.length,0);
 }finally{await e.cleanup();}
});
const runtime=process.env.EO_X2T_RELEASE;
test('actual x2t roundtrip retains editable envelope addresses and exact paper size',{skip:!runtime},async()=>{
 const converter=require(path.resolve(runtime,'x2t.js'));
 const convert=async(input,from,to)=>{
  const codes={docx:65,doct:8193},mod=await converter({noInitialRun:true,print(){},printErr(){}}),vfs=mod.FS;
  for(const folder of ['/work','/tmp/conversion','/fonts'])vfs.mkdirTree(folder);
  const source='/work/input.'+from,destination='/work/output.'+to;
  vfs.writeFile(source,input);
  vfs.writeFile('/task.xml',`<TaskQueueDataConvert><m_sFileFrom>${source}</m_sFileFrom><m_sFileTo>${destination}</m_sFileTo><m_nFormatFrom>${codes[from]}</m_nFormatFrom><m_nFormatTo>${codes[to]}</m_nFormatTo><m_bIsNoBase64>true</m_bIsNoBase64><m_sTempDir>/tmp/conversion</m_sTempDir><m_sFontDir>/fonts</m_sFontDir></TaskQueueDataConvert>`);
  let status;try{status=mod.callMain(['/task.xml']);}catch(error){if(typeof error.status!=='number')throw error;status=error.status;}
  assert.equal(status,0,from+' to '+to);
  return vfs.readFile(destination);
 };
 for(const size of sizes){
  const input=build(size.id),internal=await convert(input,'docx','doct'),output=await convert(internal,'doct','docx'),text=document(output);
  const page=text.match(/<w:pgSz\b([^>]*)\/?\s*>/)?.[1];assert.ok(page,'Exported Word section has a paper size');
  assert.match(page,new RegExp('w:w="'+size.width+'"'));assert.match(page,new RegExp('w:h="'+size.height+'"'));
  assert.match(text,/Public &amp; &lt;recipient&gt;/);assert.match(text,/Public sender/);
 }
});
