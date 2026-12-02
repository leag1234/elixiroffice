'use strict';
// #108: editors get the OS regional format as region, not only the display language.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {region}=require('../../desktop/locale.cjs');
test('region normalizes OS locales to editor region names',()=>{
 assert.equal(region('fr-CH'),'fr-CH');
 assert.equal(region('fr_CH'),'fr-CH');
 assert.equal(region('de-ch'),'de-CH');
 assert.equal(region('en-US'),'en-US');
 assert.equal(region('fr_CH.UTF-8'),'fr-CH');
 assert.equal(region('de_CH@euro'),'de-CH');
 assert.equal(region('sr-Latn-RS'),'sr-Latn-RS');
 assert.equal(region('es-419'),'es-419');
});
test('region is undefined without a country',()=>{
 for(const value of ['fr','', undefined,null,'C','POSIX','zh-Hans'])assert.equal(region(value),undefined,String(value));
});
test('main passes the system region and renderer forwards it to the editors',()=>{
 const main=fs.readFileSync(path.join(__dirname,'../../desktop/main.cjs'),'utf8');
 const renderer=fs.readFileSync(path.join(__dirname,'../../desktop/renderer.js'),'utf8');
 assert.match(main,/region:captureOptions\?undefined:locale\.region\(app\.getSystemLocale/);
 assert.match(renderer,/lang:info\.language,\.\.\.\(info\.region\?\{region:info\.region\}:\{\}\)/);
});
