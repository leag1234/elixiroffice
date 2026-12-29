// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..','..','desktop'),source=fs.readFileSync(path.join(root,'system-theme.js'),'utf8');
function run(stored){const values=new Map(stored===undefined?[]:[['ui-theme-id',stored]]);vm.runInNewContext(source,{localStorage:{getItem:key=>values.has(key)?values.get(key):null,setItem:(key,value)=>values.set(key,value)}});return values.get('ui-theme-id');}

test('without a chosen theme the editors follow the system',()=>assert.equal(run(),'theme-system'));
test('a chosen theme is kept',()=>{for(const id of ['theme-white','theme-night','theme-system'])assert.equal(run(id),id);});
test('unavailable storage does not stop the window',()=>assert.doesNotThrow(()=>vm.runInNewContext(source,{localStorage:{getItem(){throw Error('denied')}}})));
test('the window loads the script and the server serves it',()=>{
 const page=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(page.indexOf('/system-theme.js')>0&&page.indexOf('/system-theme.js')<page.indexOf('/renderer.js'));
 assert.match(fs.readFileSync(path.join(root,'resources.cjs'),'utf8'),/'\/system-theme\.js'/);
});
