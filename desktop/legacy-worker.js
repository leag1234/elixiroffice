/*
 * SPDX-FileCopyrightText: 2026 ElixirOffice contributors
 * SPDX-License-Identifier: AGPL-3.0-only
 * One worker and one module instance per conversion. Cancellation terminates both.
 */
'use strict';
var preparation,seed,observer;
// Bound staged JavaScript data separately from the native WASM heap. Includes
// document bytes, fonts, resources and the two live copies of returned files.
var stagedBudget=1024*1024*1024;
function addBytes(total,bytes,copies){
 if(!Number.isSafeInteger(bytes)||bytes<0||bytes>Math.floor((stagedBudget-total)/copies)){
  var error=new Error('The document, fonts and media exceed the conversion memory budget.');error.code='memory-budget';throw error;
 }
 return total+bytes*copies;
}
function stagedInput(job){
 var total=0,seen=new Set();
 function claim(data){
  if(!(data instanceof Uint8Array)||!(data.buffer instanceof ArrayBuffer))throw new Error('Invalid conversion bytes');
  var buffer=data.buffer;
  if(seen.has(buffer))return;
  // A short view can keep the entire cloned backing buffer alive in MEMFS.
  seen.add(buffer);total=addBytes(total,buffer.byteLength,1);
 }
 claim(job.bytes);job.files.forEach(function(f){claim(f.bytes);});
 (job.resources||[]).forEach(function(f){claim(f.bytes);});
 return total;
}
function directCompile(runtime){
 return (async function(){
  var fetchAt=performance.now(),response=await fetch(runtime+'x2t.wasm',{credentials:'same-origin',cache:'force-cache'});
  if(!response.ok)throw new Error('Cannot load conversion runtime');
  var fetchMs=performance.now()-fetchAt,compileAt=performance.now(),compiled=await WebAssembly.compileStreaming(response);
  return {compiled:compiled,fetchMs:fetchMs,compileMs:performance.now()-compileAt,cached:false};
 })();
}
function prepare(runtime){
 if(!preparation||preparation.runtime!==runtime){
  importScripts(runtime+'x2t.js');
  var reused=seed?.runtime===runtime&&seed.compiled instanceof WebAssembly.Module?seed.compiled:null;
  seed=null;
  preparation={runtime:runtime,promise:reused?Promise.resolve({compiled:reused,fetchMs:0,compileMs:0,cached:true}):directCompile(runtime)};
  if(observer){
   var port=observer;observer=null;
   preparation.promise.then(function(result){port.postMessage({runtime:runtime,compiled:result.compiled});},function(){}).finally(function(){port.close();}).catch(function(){});
  }
  // Early preparation reports any failure through the conversion job.
  preparation.promise.catch(function(){});
 }
 return preparation.promise;
}
self.onmessage=async function(event){
 var job=event.data;
 if(job?.type==='eo-converter-compiled-module'){
  if(job.compiled instanceof WebAssembly.Module)seed={runtime:job.runtime,compiled:job.compiled};
  return;
 }
 if(job?.type==='eo-observe-converter-compile'){
  observer=event.ports?.[0];return;
 }
 if(job.prepare){prepare(job.runtime);return;}
 var start=performance.now(),nativeStatus;
 function progress(stage){self.postMessage({progress:{stage:stage}});}
 try{
  importScripts('/example/local-assets/sdkjs/common/wasm-convert/password-options.js');
  self.EOWasmPasswordOptions.check(job);
  var staged=stagedInput(job);
  progress('loading-runtime');
  var prepared=await prepare(job.runtime),compiled=prepared.compiled,instantiateMs=0;
  progress('initializing');
  var mod=await createX2t({noInitialRun:true,print:function(){},printErr:function(){},
   instantiateWasm:function(imports,receive){var at=performance.now(),instance=new WebAssembly.Instance(compiled,imports);instantiateMs=performance.now()-at;receive(instance,compiled);return instance.exports;}
  });
  var FS=mod.FS,codes={docx:65,doc:66,odt:67,rtf:68,txt:69,md:92,markdown:92,docm:75,dotx:76,pptx:129,ppt:130,odp:131,ppsx:132,potx:135,xlsx:257,xls:258,ods:259,csv:260,xlsm:261,xltx:262,json:2056,doct:8193,xlst:8194,pptt:8195};
  if(!codes[job.from]||!codes[job.to])throw new Error('Unsupported conversion format');
  ['/work/media','/fonts','/tmp/conversion'].forEach(function(p){FS.mkdirTree(p);});
  // The worker owns these transferred or cloned buffers. MEMFS can adopt them
  // instead of copying the document, fonts and resources once more.
  var own={canOwn:true};
  FS.writeFile('/work/input.'+job.from,job.bytes,own);
  job.files.forEach(function(f){if(f.path!=='/font_selection.bin'&&!/^\/fonts\/font\d+\.ttf$/.test(f.path))throw new Error('Invalid font path');FS.writeFile(f.path,f.bytes,own);});
  (job.resources||[]).forEach(function(f){
   if(!/^(media|themes)\/[a-zA-Z0-9_./ -]+$/.test(f.path)||f.path.split('/').some(function(p){return !p||p==='.'||p==='..';}))throw new Error('Invalid resource path');
   var path='/work/'+f.path;FS.mkdirTree(path.slice(0,path.lastIndexOf('/')));FS.writeFile(path,f.bytes,own);
  });
  var output='/work/output.'+job.to;
  FS.writeFile('/task.xml','<?xml version="1.0" encoding="utf-8"?><TaskQueueDataConvert>'+
   '<m_sFileFrom>/work/input.'+job.from+'</m_sFileFrom><m_sFileTo>'+output+'</m_sFileTo>'+
   '<m_nFormatFrom>'+codes[job.from]+'</m_nFormatFrom><m_nFormatTo>'+codes[job.to]+'</m_nFormatTo>'+
   '<m_bIsNoBase64>true</m_bIsNoBase64><m_sFontDir>/fonts</m_sFontDir>'+
   '<m_nCsvTxtEncoding>46</m_nCsvTxtEncoding><m_nCsvDelimiter>4</m_nCsvDelimiter>'+
   '<m_sTempDir>/tmp/conversion</m_sTempDir>'+self.EOWasmPasswordOptions.tags(job)+'</TaskQueueDataConvert>');
  var initMs=performance.now()-start,at=performance.now();progress('converting');
  try{nativeStatus=mod.callMain(['/task.xml']);}catch(e){if(typeof e.status==='number')nativeStatus=e.status;else throw e;}
  if(nativeStatus===90||nativeStatus===91)throw self.EOWasmPasswordOptions.nativeError(nativeStatus);
  if(nativeStatus!==0)throw new Error('Native conversion failed: '+nativeStatus);
  var size=FS.stat(output).size;if(!size&&!['txt','csv'].includes(job.to))throw new Error('Conversion produced no output');
  staged=addBytes(staged,size,2);
  var outputFiles=[];
  function walk(path){FS.readdir(path).forEach(function(n){
   if(n==='.'||n==='..')return;
   var p=path+'/'+n,stat=FS.stat(p);
   if(FS.isDir(stat.mode))walk(p);
   else{staged=addBytes(staged,stat.size,2);outputFiles.push(p);}
  });}
  ['media','themes'].forEach(function(p){try{walk('/work/'+p);}catch(e){if(e.code!=='ENOENT'&&e.errno!==44)throw e;}});
  // Check all outputs before any readFile() creates a copy of a MEMFS entry.
  var bytes=FS.readFile(output),resources=outputFiles.map(function(p){return {path:p.slice('/work/'.length),bytes:FS.readFile(p)};});
  self.postMessage({bytes:bytes,resources:resources,stats:{initMs:Math.round(initMs),convertMs:Math.round(performance.now()-at),heapBytes:mod.HEAPU8.length,wasmFetchMs:Math.round(prepared.fetchMs*100)/100,wasmCompileMs:Math.round(prepared.compileMs*100)/100,wasmInstantiateMs:Math.round(instantiateMs*100)/100,wasmCached:prepared.cached===true}},
   [bytes.buffer].concat(resources.map(function(f){return f.bytes.buffer;})));
 }catch(e){self.postMessage(e?.code==='memory-budget'?{error:e.message,code:e.code}:self.EOWasmPasswordOptions?self.EOWasmPasswordOptions.failure(e,job,nativeStatus):{error:'Cannot load document password support',code:'runtime'});}
 finally{job.openPassword=undefined;job.savePassword=undefined;}
};
