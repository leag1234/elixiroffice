// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const policy=require('../../desktop/network-policy.cjs');

function fakeSession(){
 const calls=[];
 return {calls,
  setSpellCheckerEnabled(value){calls.push(['enabled',value]);},
  setSpellCheckerLanguages(value){calls.push(['languages',value]);},
  setSpellCheckerDictionaryDownloadURL(value){calls.push(['dictionary',value]);}
 };
}

test('session policy disables Electron spellchecking and dictionary downloads',()=>{
 const ses=fakeSession();
 assert.equal(policy.configureSession(undefined,'linux'),undefined);
 assert.deepEqual(policy.configureSession({},'linux'),{});
 assert.equal(policy.configureSession(ses,'linux'),ses);
 assert.deepEqual(ses.calls,[
  ['dictionary','https://0.0.0.0/'],
  ['enabled',false],
  ['languages',[]]
 ]);
});

test('macOS keeps native spell APIs untouched but still blocks dictionary downloads',()=>{
 const ses=fakeSession();
 policy.configureSession(ses,'darwin');
 assert.deepEqual(ses.calls,[['dictionary','https://0.0.0.0/']]);
});

test('partition sessions are configured at creation',()=>{
 const ses=fakeSession(),electronSession={fromPartition(partition,options){return {...ses,partition,options};}};
 const created=policy.createSession(electronSession,'eo-test',{cache:false},'win32');
 assert.equal(created.partition,'eo-test');
 assert.deepEqual(created.options,{cache:false});
 assert.deepEqual(created.calls,[
  ['dictionary','https://0.0.0.0/'],
  ['enabled',false],
  ['languages',[]]
 ]);
});

test('web preferences always disable Electron spellchecking',()=>{
 assert.deepEqual(policy.webPreferences({sandbox:true}),{sandbox:true,spellcheck:false});
 assert.throws(()=>policy.webPreferences(null),/Invalid web preferences/);
});

test('desktop source cannot create web contents or sessions outside the network policy',()=>{
 const root=path.join(__dirname,'../../desktop');
 const files=[];
 function walk(directory){
  for(const entry of fs.readdirSync(directory,{withFileTypes:true})){
   const full=path.join(directory,entry.name);
   if(entry.isDirectory())walk(full);
   else if(entry.isFile()&&entry.name.endsWith('.cjs'))files.push(full);
  }
 }
 walk(root);
 assert(files.length>0);
 const failures=[];
 for(const file of files){
  const lines=fs.readFileSync(file,'utf8').split(/\r?\n/);
  for(let index=0;index<lines.length;index++){
   const line=lines[index];
   if(/new\s+(?:BrowserWindow|WebContentsView)\s*\(/.test(line)){
    const block=lines.slice(index,index+12).join('\n');
    if(!block.includes('networkPolicy.webPreferences('))failures.push(`${path.relative(root,file)}:${index+1} web contents constructor`);
   }
   if(/webPreferences\s*:/.test(line)&&!line.includes('networkPolicy.webPreferences('))
    failures.push(`${path.relative(root,file)}:${index+1} web preferences`);
   if(line.includes('session.fromPartition')&&!line.includes('networkPolicy.createSession(session,'))
    failures.push(`${path.relative(root,file)}:${index+1} partition session`);
   if(line.includes('session.defaultSession')&&!line.includes('networkPolicy.configureSession(session.defaultSession)'))
    failures.push(`${path.relative(root,file)}:${index+1} default session`);
  }
 }
 assert.deepEqual(failures,[]);
});
