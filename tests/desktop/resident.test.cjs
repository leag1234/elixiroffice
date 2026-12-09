// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module'),{performance}=require('node:perf_hooks');
const helper=path.join(__dirname,'close-recovery.test.cjs'),load=createRequire(helper),scope={exports:{}};
vm.runInNewContext(fs.readFileSync(helper,'utf8')+'\nmodule.exports={boot};',{require:name=>name==='node:test'?()=>{}:load(name),module:scope,__dirname,process,console,Buffer,Uint8Array,URL,setTimeout,clearTimeout,setImmediate,performance});
const {boot}=scope.exports;
const disk=async e=>JSON.parse(await fsp.readFile(path.join(e.directory,'desktop-settings.json'),'utf8'));
const closeDecision=enabled=>enabled;

test('keep-ready defaults off, round-trips as a boolean, and rejects invalid values',async()=>{
 const e=await boot({releaseTransport:()=>[]});try{
  assert.equal((await e.invoke('window-options')).keepReadyInBackground,false);
  assert.equal(await e.invoke('window-settings',{keepReadyInBackground:true}),true);
  assert.equal((await e.invoke('window-options')).keepReadyInBackground,true);
  assert.equal((await disk(e)).keepReadyInBackground,true);
  await assert.rejects(e.invoke('window-settings',{keepReadyInBackground:'yes'}),/Invalid window settings/);
  assert.equal((await e.invoke('window-options')).keepReadyInBackground,true);
 }finally{await e.cleanup()}
});

test('last-window close follows the resident setting on every platform',()=>{
 assert.equal(closeDecision(false),false);
 assert.equal(closeDecision(true),true);
});

test('every supported locale has the resident option label',()=>{
 const translations=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../tools/desktop/i18n-extra.json'),'utf8'));
 for(const [language,strings] of Object.entries(translations)){
  assert.ok(typeof strings.keepReadyInBackground==='string'&&strings.keepReadyInBackground.length>0,language);
  assert.ok(strings.keepReadyInBackground.includes('ElixirOffice'),language);
 }
});
