// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),vm=require('node:vm'),path=require('node:path'),{createRequire}=require('node:module');
const personal=require('../../desktop/personal-templates.cjs'),{word,regular,marker}=require('./fixtures/word-template.cjs');
const helper=path.join(__dirname,'close-recovery.test.cjs'),load=createRequire(helper),m={exports:{}};
vm.runInNewContext(fs.readFileSync(helper,'utf8')+'\nmodule.exports={boot};',{require:name=>name==='node:test'?()=>{}:load(name),module:m,__dirname,process,console,Buffer,Uint8Array,URL,setTimeout,clearTimeout,setImmediate});
const {boot}=m.exports;
const publicThumbnail=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2x0AAAAASUVORK5CYII=','base64');
test('personal gallery preview uses bounded Word text and an embedded raster thumbnail without exposing paths',()=>{
 const file=path.resolve('user-private-context','Public.dotx'),bytes=word({documentText:'A &amp; B &#x1F680; &lt;literal&gt;',thumbnail:publicThumbnail});
 const entries=personal.add([],file,bytes);
 assert.deepEqual(personal.list(entries),[{id:entries[0].id,name:'Public',preview:'A & B 🚀 <literal>',thumbnail:'data:image/png;base64,'+publicThumbnail.toString('base64')}]);
 const updated=personal.add(entries,file,word());
 assert.equal(updated.length,1);assert.equal(updated[0].id,entries[0].id);assert.equal(updated[0].preview,marker);assert.equal(updated[0].thumbnail,'');
 const normalized=personal.normalize([entries[0],{...entries[0],target:'relative.dotx'},{id:'not-id',target:path.resolve('not-a-template.docx')}]);
 assert.deepEqual(normalized,entries);
 assert.equal(personal.normalize([{...entries[0],thumbnail:'https://example.invalid/private.png'}])[0].thumbnail,'');
 const tooBig=Buffer.from(publicThumbnail);tooBig.writeUInt32BE(900,16);
 assert.equal(personal.add([],file,word({thumbnail:tooBig}))[0].thumbnail,'');
 assert.equal(personal.add([],file,word({documentText:'a'.repeat(400)}))[0].preview.length,320);
});
test('desktop Personal supports native .dotx selection, local persistence, fresh DOCX, and non-destructive removal',async()=>{
 const e=await boot({platform:'linux'});
 try{
  const source=path.join(e.directory,'Agenda.dotx'),untyped=path.join(e.directory,'Wrong.dotx'),data=word({thumbnail:publicThumbnail});
  await fsp.writeFile(source,data);await fsp.writeFile(untyped,word({mime:regular}));
  assert.equal((await e.invoke('home')).personalTemplates.length,0);
  assert.equal(await e.invoke('personal-template-import'),null,'cancel has no side effect');
  assert.deepEqual(Array.from(e.openDialogs[0].filters[0].extensions),['dotx']);
  e.openResponses.push({canceled:false,filePaths:[untyped]});
  await assert.rejects(e.invoke('personal-template-import'),/Choose a valid Word template/);
  e.openResponses.push({canceled:false,filePaths:[source]});
  const gallery=await e.invoke('personal-template-import'),entry=gallery[0];assert.equal(gallery.length,1);
  assert.equal(entry.name,'Agenda');assert.equal(entry.preview,marker);assert(!Object.hasOwn(entry,'target'));
  const preferences=JSON.parse(await fsp.readFile(path.join(e.directory,'desktop-settings.json'),'utf8'));
  assert.equal(preferences.personalTemplates[0].target,source);
  const restarted=await boot({platform:'linux',personalTemplates:preferences.personalTemplates});
  try {
   const listing=(await restarted.invoke('home')).personalTemplates;assert.equal(listing[0].id,entry.id);assert.equal(listing[0].thumbnail,entry.thumbnail);
   await assert.rejects(restarted.invoke('personal-template-open',source),/This template is unavailable/);
   const first=await restarted.invoke('personal-template-open',entry.id);
   assert.equal(first.sourceFormat,'dotx');assert.equal(first.format,'docx');assert.equal(first.name,'Agenda.docx');
   assert.deepEqual(Buffer.from(first.bytes),data);
   assert.equal((await restarted.invoke('save-as-info',first.token)).defaultFormat,'docx');
   assert.equal((await restarted.invoke('home')).recents.length,0);
   assert.equal(await restarted.invoke('return-home'),true);
   const second=await restarted.invoke('personal-template-open',entry.id);assert.notEqual(second.token,first.token);
   await restarted.invoke('return-home');await fsp.rename(source,source+'.moved');
   await assert.rejects(restarted.invoke('personal-template-open',entry.id),/This template is unavailable/);
   await fsp.rename(source+'.moved',source);
   await fsp.writeFile(source,word());await assert.rejects(restarted.invoke('personal-template-open',entry.id),/This template is unavailable/);
   await fsp.writeFile(source,data);
   assert.equal((await restarted.invoke('personal-template-remove',entry.id)).length,0);
   assert.deepEqual(await fsp.readFile(source),data,'removing from Personal never deletes the template');
  }finally{await restarted.cleanup();}
 }finally{await e.cleanup();}
});
test('failed Personal preference write never publishes a listing; a later add is still allowed',async()=>{
 const e=await boot({platform:'linux'});
 try{
  const first=path.join(e.directory,'First.dotx'),second=path.join(e.directory,'Second.dotx');
  await Promise.all([fsp.writeFile(first,word()),fsp.writeFile(second,word())]);
  e.evaluate('globalThis.previousSettingsSave=preferences.save.bind(preferences)');
  const hold=e.holdPreferenceWrites();
  e.openResponses.push({canceled:false,filePaths:[first]});
  const importFirst=e.invoke('personal-template-import');
  // Wait for the actual settings save, not a timer or a synthetic mutation.
  for(let i=0;i<100&&!hold.calls;i++)await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(hold.calls,1);assert.equal((await e.invoke('home')).personalTemplates.length,0);
  const failed=assert.rejects(importFirst,/This template is unavailable/);hold.reject(Error('Injected settings failure'));await failed;
  e.evaluate('preferences.save=previousSettingsSave');
  e.openResponses.push({canceled:false,filePaths:[second]});
  const personal=await e.invoke('personal-template-import');
  assert.deepEqual(Array.from(personal,item=>item.name),['Second']);
  const stored=JSON.parse(await fsp.readFile(path.join(e.directory,'desktop-settings.json'),'utf8'));
  assert.deepEqual(stored.personalTemplates.map(item=>item.target),[second]);
  assert.deepEqual(await fsp.readFile(first),word());
 }finally{await e.cleanup();}
});
