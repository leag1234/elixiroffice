// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// Regression: perfBootStart must be module-scoped so the desktop-ready handler can read it.
process.env.EO_TEST_ACCEPT_FAKE_DOCUMENTS='1';
process.env.EO_TEMP_LOCATION_CHECK='0';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire}=require('node:module'),{performance}=require('node:perf_hooks');
const helper=path.join(__dirname,'close-recovery.test.cjs'),load=createRequire(helper),scope={exports:{}};
const sandbox={require:name=>name==='node:test'?()=>{}:load(name),module:scope,exports:scope.exports,__dirname,__filename:helper,process,console,Buffer,Uint8Array,URL,setTimeout,clearTimeout,setImmediate,performance};
vm.runInNewContext(fs.readFileSync(helper,'utf8')+'\nmodule.exports={boot};',sandbox,{filename:helper});
const {boot}=scope.exports;

test('desktop-ready handler does not throw and marks the document ready',async()=>{
 const e=await boot({document:true,releaseTransport:()=>[]});try{
  const result=await e.invoke('desktop-ready');
  assert.equal(result,true);
  assert.equal(e.evaluate('registry.document(registry.authorizeDocument(__testEvent).id).status'),'ready');
 }finally{await e.cleanup()}
});
