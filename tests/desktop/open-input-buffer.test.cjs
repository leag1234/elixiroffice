// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../desktop/renderer.js'),'utf8');
const helper=source.slice(source.indexOf('function openInputBuffer'),source.indexOf('async function open(selected)'));
const take=vm.runInNewContext(helper+'\nopenInputBuffer;',{Uint8Array,ArrayBuffer});
test('a full span IPC byte view opens without cloning its backing store',()=>{
 const bytes=Uint8Array.of(1,2,3);assert.equal(take(bytes),bytes.buffer);
});
test('offset views copy only the document bytes, not adjacent contents',()=>{
 const all=Uint8Array.of(0xff,0x10,0x20,0xff);const input=take(all.subarray(1,3));
 assert.notEqual(input,all.buffer);assert.deepEqual(new Uint8Array(input),Uint8Array.of(0x10,0x20));
});
test('shared or alternate-realm input gets an ordinary owned buffer',()=>{
 const shared=new Uint8Array(new SharedArrayBuffer(2));shared.set([3,4]);
 const alternate=vm.runInNewContext('Uint8Array.of(3,4)');
 for(const bytes of [shared,alternate]){const input=take(bytes);assert(input instanceof ArrayBuffer);assert.notEqual(input,bytes.buffer);assert.deepEqual(new Uint8Array(input),Uint8Array.of(3,4));}
});
