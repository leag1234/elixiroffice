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
const runtime=process.env.EO_X2T_RELEASE,labels=require('../../desktop/labels.cjs');
async function convert(input,from,to){
  const converter=require(path.resolve(runtime,'x2t.js'));
  const codes={docx:65,doct:8193},mod=await converter({noInitialRun:true,print(){},printErr(){}}),vfs=mod.FS;
  for(const folder of ['/work','/tmp/conversion','/fonts'])vfs.mkdirTree(folder);
  const source='/work/input.'+from,destination='/work/output.'+to;
  vfs.writeFile(source,input);
  vfs.writeFile('/task.xml',`<TaskQueueDataConvert><m_sFileFrom>${source}</m_sFileFrom><m_sFileTo>${destination}</m_sFileTo><m_nFormatFrom>${codes[from]}</m_nFormatFrom><m_nFormatTo>${codes[to]}</m_nFormatTo><m_bIsNoBase64>true</m_bIsNoBase64><m_sTempDir>/tmp/conversion</m_sTempDir><m_sFontDir>/fonts</m_sFontDir></TaskQueueDataConvert>`);
  let status;try{status=mod.callMain(['/task.xml']);}catch(error){if(typeof error.status!=='number')throw error;status=error.status;}
  assert.equal(status,0,from+' to '+to);
  return vfs.readFile(destination);
}
test('actual x2t roundtrip retains editable envelope addresses and exact paper size',{skip:!runtime},async()=>{
 for(const size of sizes){
  const input=build(size.id),internal=await convert(input,'docx','doct'),output=await convert(internal,'doct','docx'),text=document(output);
  const page=text.match(/<w:pgSz\b([^>]*)\/?\s*>/)?.[1];assert.ok(page,'Exported Word section has a paper size');
  assert.match(page,new RegExp('w:w="'+size.width+'"'));assert.match(page,new RegExp('w:h="'+size.height+'"'));
  assert.match(text,/Public &amp; &lt;recipient&gt;/);assert.match(text,/Public sender/);
 }
});

const labelText='Example Recipient & <mail>\nÉlodie 東京';
const labelDoc=size=>labels.create({size,labelText},'en');
function verifyGrid(text,preset){
 const matches=(pattern,value=text)=>Array.from(value.matchAll(pattern),match=>match[1]);
 const attribute=(element,name)=>element.match(new RegExp('(?:^| )w:'+name+'="([^"]+)"'))?.[1];
 const [page]=matches(/<w:pgSz\b([^>]*)\/?\s*>/g);
 assert.equal(Number(attribute(page,'w')),preset.pageW);assert.equal(Number(attribute(page,'h')),preset.pageH);
 const [table]=matches(/<w:tbl>([\s\S]*?)<\/w:tbl>/g);
 const grid=matches(/<w:gridCol\b([^>]*)\/?\s*>/g,table).map(el=>Number(attribute(el,'w')));
 assert.deepEqual(grid,Array.from({length:2*preset.columns-1},(_,i)=>i%2?preset.gap:preset.labelW));
 const rows=matches(/<w:trHeight\b([^>]*)\/?\s*>/g,table);
 assert.equal(rows.length,preset.rows);
 for(const row of rows){assert.equal(Number(attribute(row,'val')),preset.labelH);assert.equal(attribute(row,'hRule'),'exact');}
 assert.equal((table.match(/Example Recipient/g)||[]).length,preset.columns*preset.rows);
 const insets=matches(/<w:ind\b([^>]*)\/?\s*>/g,table);
 assert.ok(insets.length>=preset.columns*preset.rows);
 for(const inset of insets){assert.equal(attribute(inset,'left'),'120');assert.equal(attribute(inset,'right'),'120');}
 assert.match(table,/&amp; &lt;mail&gt;/);assert.match(table,/Élodie 東京/);
}
test('labels use actual paper dimensions, exact rows, spacer columns, and editable repeated text',()=>{
 for(const size of labels.sizes)verifyGrid(document(labelDoc(size.id)),size);
 assert.deepEqual(labels.publicSizes().map(row=>row.id),['letter-30','letter-10','a4-14']);
});
test('label input rejects unknown layouts, blank strings and overflow based on the preset',()=>{
 for(const [size,labelText] of [['other','x'],['letter-30',''],['letter-30','x'.repeat(33)],['letter-30','a\nb\nc\nd'],['a4-14','bad\u0001x']]){
  assert.throws(()=>labels.create({size,labelText}),{code:'LABELS_INVALID'});
 }
 assert.doesNotThrow(()=>labels.create({size:'letter-10',labelText:'a\nb\nc\nd'}));
});
test('actual x2t label roundtrip preserves all presets’ editable text, paper size and grid geometry',{skip:!runtime},async()=>{
 for(const size of labels.sizes){
  const internal=await convert(labelDoc(size.id),'docx','doct'),output=await convert(internal,'doct','docx');
  verifyGrid(document(output),size);
 }
});
test('main creates unsaved label sheets without changing the default format or Recents',async()=>{
 const e=await m.exports.boot({platform:'linux',fontSettings:{defaultSaveFormat:'opendocument'}});
 try{
  const home=await e.invoke('home');assert.deepEqual(Array.from(home.labelSizes,row=>row.id),['letter-30','letter-10','a4-14']);
  await assert.rejects(e.invoke('new-labels',{size:'unknown',labelText:'Hello'}),/selected sheet/);
  const sheet=await e.invoke('new-labels',{size:'a4-14',labelText});
  assert.equal(sheet.format,'docx');assert.equal(sheet.name,'Labels.docx');assert.equal(sheet.newContent,true);
  assert.equal(await e.invoke('default-save-format'),'opendocument');
  assert.equal((await e.invoke('home')).recents.length,0);
  verifyGrid(document(sheet.bytes),labels.sizes.at(-1));
 }finally{await e.cleanup();}
});
