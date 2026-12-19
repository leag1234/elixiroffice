// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// The start code of the Home page once read a variable of the Options dialog: the application opened on an
// error ("releaseOptions is not defined"). Run that code with stubs up to the moment the page is ready.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

test('Home start code reaches the ready state without an undefined name',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../../desktop/renderer.js'),'utf8');
 const start=source.lastIndexOf('\n(async()=>{\n'),end=source.indexOf('window.EODesktopReady=true;',start);
 assert(start>0&&end>start,'start code not found');
 // Names declared at the top level: lines without indentation, split at the top-level ";" and ",".
 const declared=new Set();
 const split=(text,separator)=>{const parts=[''];let depth=0,quote='';for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c==='\\')parts[parts.length-1]+=text[i++];else if(c===quote)quote='';}else if('"\'`'.includes(c))quote=c;else if('([{'.includes(c))depth++;else if(')]}'.includes(c))depth--;else if(c===separator&&depth===0){parts.push('');continue;}parts[parts.length-1]+=text[i];}return parts;};
 for(const line of source.slice(0,start).split('\n'))if(/^\S/.test(line))for(const statement of split(line,';')){
  const fn=/^(?:async )?function\*? ([A-Za-z$_][\w$]*)/.exec(statement);if(fn)declared.add(fn[1]);
  const list=/^(?:let|const|var) (.*)$/s.exec(statement);if(list)for(const item of split(list[1],',')){const n=/^\s*([A-Za-z$_][\w$]*)/.exec(item);if(n)declared.add(n[1]);}
 }
 assert(declared.has('t')&&!declared.has('releaseOptions'),'unexpected top-level names');
 const stub=()=>new Proxy(function(){},{get:(t,k)=>k==='then'?undefined:k===Symbol.toPrimitive?()=>'':stub(),apply:()=>stub(),set:()=>true});
 const window={addEventListener(){}},document=stub();
 const scope={window,document,Object,JSON,Promise,Error,setTimeout,eoDesktop:stub(),EOReleaseBanner:stub(),EOLocalSession:null};
 for(const name of declared)if(!(name in scope))scope[name]=stub();
 scope.info={strings:{},language:'en',warm:true};
 scope.eoDesktop=new Proxy({},{get:(t,k)=>async()=>k==='locale'?{strings:{},language:'en',warm:true}:k==='identity'?{documentId:'1'}:{}});
 await vm.runInNewContext(source.slice(start,end)+'return "ready";})()',scope).then(value=>assert.equal(value,'ready'));
});
