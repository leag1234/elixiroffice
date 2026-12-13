// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const renderer=fs.readFileSync(require.resolve('../../desktop/renderer.js'),'utf8');
const begin=renderer.indexOf('async function refreshHome('),end=renderer.indexOf('async function returnHome(',begin);
function fixture(){
 const requests=[],renders=[];
 const home={hidden:false,view:'home',querySelector(){return {dataset:{view:this.view}}}};
 const context={$:()=>home,eoDesktop:{home:()=>{const task=Promise.withResolvers();requests.push(task);return task.promise}},
  EODesktopHome:{render:(_node,data,_action,view)=>renders.push([data.tag,view])},desktopAction(){},info:{}};
 vm.runInNewContext('let homeRefresh=0;\n'+renderer.slice(begin,end),context);
 return {home,requests,renders,refresh:context.refreshHome};
}
test('a recent-list refresh leaves users in the view they chose while waiting',async()=>{
 const {home,requests,renders,refresh}=fixture();
 home.view='open';const result=refresh();home.view='new';
 requests[0].resolve({tag:'new-list'});await result;
 assert.deepEqual(renders,[['new-list','new']]);
});
test('late or hidden Home responses cannot overwrite the latest view',async()=>{
 const {home,requests,renders,refresh}=fixture();
 home.view='open';const old=refresh(),latest=refresh();
 requests[1].resolve({tag:'latest'});await latest;
 requests[0].resolve({tag:'old'});await old;
 const closed=refresh();home.hidden=true;requests[2].resolve({tag:'hidden'});await closed;
 assert.deepEqual(renders,[['latest','open']]);
});
test('returning Home can still request the default page explicitly',async()=>{
 const {home,requests,renders,refresh}=fixture();
 home.view='open';const result=refresh('home');requests[0].resolve({tag:'default'});await result;
 assert.deepEqual(renders,[['default','home']]);
});
test('recent metadata reads are bounded, preserve order, and survive a missing file',async()=>{
 const source=fs.readFileSync(require.resolve('../../desktop/recent-files.cjs'),'utf8'),pending=[],errs=[];
 const module={exports:{}};
 vm.runInNewContext(source,{require:id=>id==='node:fs/promises'?{stat(file){const task=Promise.withResolvers();pending.push({file,...task});return task.promise}}:require(id),module});
 const instant=new Date(Date.UTC(2026,0,1));
 const input=Array.from({length:6},(_,i)=>({id:String(i),name:'Public '+i,target:path.resolve('fixture',String(i))}));
 const result=module.exports.metadata(input,async e=>{errs.push(e.code)});
 assert.equal(pending.length,4);
 pending[3].resolve({mtime:instant});pending[1].reject(Object.assign(Error('not found'),{code:'ENOENT'}));
 await new Promise(setImmediate);assert.equal(pending.length,6);
 for(const i of [5,2,4,0])pending[i].resolve({mtime:instant});
 const entries=JSON.parse(JSON.stringify(await result));
 assert.deepEqual(entries.map(x=>x.id),input.map(x=>x.id));assert.equal(entries[1].modified,null);
 assert.equal(entries[3].modified,instant.toISOString());assert.deepEqual(errs,['ENOENT']);
});
