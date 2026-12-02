// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// Cancellations clear the message bar silently; real failures open the single Office-style alert, never the bar.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const errors=require('../../desktop/errors.js');
const source=fs.readFileSync(require.resolve('../../desktop/renderer.js'),'utf8');
function boot(locked=false){
 const text={textContent:'Previous operation'};
 const bar={hidden:false,dataset:{text:'Previous operation'},offsetHeight:36,querySelector:selector=>{assert.equal(selector,'.eo-message-text');return text;}};
 const alerts=[],heights=[];
 const scope={
  document:{body:{style:{setProperty:(name,value)=>heights.push([name,value])}}},
  eoDesktop:{copySaveDiagnostics:()=>Promise.resolve(true)},
  EOOfficeAlert:{show:(_document,options)=>alerts.push(options)},
  window:{EOLocalFailure:'Previous error'},EODesktopErrors:errors,
  $:id=>{assert.equal(id,'message');return bar;},
  controller:{isRecoveryLocked:()=>locked},frame:null,statusOperation:null,file:{name:'Report.docx'},
  info:{strings:{savePermission:'Public permission error',error:'Public unknown error'}}
 };
 const context=vm.createContext(scope);
 const lines=[source.split('\n').find(x=>x.startsWith('const status=')),source.split('\n').find(x=>x.startsWith('function messageHeight(')),source.slice(source.indexOf('const fail='),source.indexOf('function buttons('))];
 assert(lines.every(Boolean),'Actual renderer status and failure handlers available');
 vm.runInContext(lines.join('\n')+'\nwindow.testFailure=fail;',context);
 return {bar,text,alerts,heights,window:scope.window,fail:scope.window.testFailure};
}
for(const [name,error]of [
 ['save dialog',Error('Save cancelled')],
 ['Electron IPC save dialog',Error("Error invoking remote method 'eo:save': Error: Save cancelled")],
 ['PDF output dialog',Error('PDF saving cancelled')],
 ['conversion abort',Object.assign(Error('Conversion cancelled'),{name:'AbortError'})],
 ['structured cancellation',Object.assign(Error('Public cancellation'),{code:'cancelled'})]
])test(name+' cancellation clears stale status and permits a later real error',()=>{
 const h=boot();h.fail(error);assert.equal(h.bar.hidden,true);assert.equal(h.window.EOLocalFailure,null);assert.equal(h.alerts.length,0);
 assert.deepEqual(h.heights.at(-1),['--eo-message-height','0px']);
 h.fail(Object.assign(Error('Public denied output'),{code:'EACCES'}),true);
 assert.equal(h.alerts.length,1);assert.equal(h.alerts[0].message,'Public permission error');assert.equal(h.alerts[0].name,'Report.docx');
 assert.equal(typeof h.alerts[0].diagnostics,'function');assert.equal(h.alerts[0].detail,'Public denied output');assert.equal(h.bar.hidden,true);
 assert.equal(h.window.EOLocalFailure,'Public permission error');
 h.fail(error);assert.equal(h.bar.hidden,true);assert.equal(h.window.EOLocalFailure,null);assert.equal(h.alerts.length,1);
});
test('cancellation retains the existing password-protection recovery warning in the message bar',()=>{
 const h=boot(true);h.fail(Error('Save cancelled'));assert.equal(h.bar.hidden,false);
 assert.equal(h.text.textContent,'AutoRecover is disabled for this session because password protection was used');
 assert.deepEqual(h.heights.at(-1),['--eo-message-height','36px']);assert.equal(h.window.EOLocalFailure,null);assert.equal(h.alerts.length,0);
});
test('open or unrelated errors never offer stale save diagnostics',()=>{
 const h=boot();h.fail(Object.assign(Error('Public open failure'),{code:'EACCES'}));
 assert.equal(h.alerts.at(-1).diagnostics,null);assert.equal(h.alerts.at(-1).message,'Public permission error');
 h.fail(Object.assign(Error('Public save failure'),{code:'EACCES'}),true);
 assert.equal(typeof h.alerts.at(-1).diagnostics,'function');
});
test('an operation event error shows its reason, not an object, in the details',()=>{
 const h=boot();h.fail({phase:'error',kind:'save',reason:'Public permission error'},true);
 assert.equal(h.alerts.at(-1).detail,'Public permission error');assert.equal(h.alerts.at(-1).error,null);
});
