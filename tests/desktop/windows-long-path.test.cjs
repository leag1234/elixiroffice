// SPDX-License-Identifier: AGPL-3.0-only
'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),io=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),{createRequire}=require('node:module');

function modules(proxy){
 const cache=new Map();
 function load(name){
  if(cache.has(name))return cache.get(name);
  const filename=path.join(__dirname,'../..','desktop',name),real=createRequire(filename),scope={exports:{}};
  const requireModule=n=>n==='node:fs/promises'?proxy:['./files.cjs','./file-policy.cjs','./windows-io.cjs','./replace-fallback.cjs'].includes(n)?load(n.slice(2)):real(n);
  vm.runInNewContext(fs.readFileSync(filename,'utf8'),{module:scope,require:requireModule,process:{platform:'win32',env:process.env},Buffer,Uint8Array,TextDecoder,setTimeout,clearTimeout});
  cache.set(name,scope.exports);return scope.exports;
 }
 return {load};
}

test('a Windows path at Word-compatible length saves without helper-name rejection',async()=>{
  const directory=await io.mkdtemp(path.join(os.tmpdir(),'eo-long-path-')),previous=process.cwd();
  // On the POSIX test host the win32 path is a relative name: keep it inside the temporary folder.
  process.chdir(directory);
  try{
    const suffix='\\x\\document.docx';
    // The POSIX host resolves the relative name under the temporary folder: size it so the resolved path is 230 characters, as on Windows.
    const target='C:\\'+ 'd'.repeat(230-(process.cwd().length+1)-3-suffix.length)+suffix;
    assert.equal(path.resolve(target).length,230);
    await io.mkdir(path.dirname(target),{recursive:true});

    const files=modules(Object.create(io)).load('files.cjs');
    await files.atomic(target,Buffer.from('PKoriginal'));
    const original=await files.read(target);
    await files.atomic(target,Buffer.from('PKedited'),original);

    assert.equal(await io.readFile(target,'utf8'),'PKedited');
    assert.equal(await io.readFile(target,'utf8'),'PKedited');
  }finally{
    process.chdir(previous);
    await io.rm(directory,{recursive:true,force:true});
  }
});
