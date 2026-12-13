// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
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

test('a later navigation wins even when a refresh had an explicit initial page',async()=>{
 const {home,requests,renders,refresh}=fixture();
 home.view='open';const result=refresh('home');home.view='new';
 requests[0].resolve({tag:'latest'});await result;
 assert.deepEqual(renders,[['latest','new']]);
});
