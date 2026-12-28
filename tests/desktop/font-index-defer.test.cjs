// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// A document open asks for the font index in deferred mode: it must never start a cold scan,
// which competes with the first window on slow computers; a cached index may answer at once (#222).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {Fonts}=require('../../desktop/fonts.cjs');
test('hasCachedIndex is true only when a previous start left index-v6.json',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'eo-font-defer-'));
 try{
  const fonts=new Fonts();assert.equal(fonts.hasCachedIndex(),false);
  fonts.configure({cacheDir:dir,bundled:dir,bundleIdentity:'x'});assert.equal(fonts.hasCachedIndex(),false);
  fs.writeFileSync(path.join(dir,'index-v6.json'),'{}');assert.equal(fonts.hasCachedIndex(),true);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('deferred ready-only font index requests never start a cold scan',()=>{
 const main=fs.readFileSync(path.join(__dirname,'../../desktop/main.cjs'),'utf8');
 const start=main.indexOf("handle('font-index'"),body=main.slice(start,main.indexOf('});',start));
 assert(start>0);
 assert.match(body,/if\(readyOnly===true&&!index\)\{if\(defer&&!fonts\.hasCachedIndex\(\)\)return null;discoverFontsInBackground\(\);/);
});
