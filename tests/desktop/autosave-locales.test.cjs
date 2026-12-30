// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const catalogs=require('../../tools/desktop/i18n-extra.json'),translations=require('../../desktop/autosave-strings.cjs'),{load}=require('../../desktop/locale.cjs');
const keys=['autoSaveOriginals','autoSaveDefaultNote','autoSaveSwitch','autoSaveDocumentTip','autoSaveUnavailable','autoSaveFailed'];
test('all supported desktop languages provide six AutoSave strings without an English fallback',async t=>{
 const languages=Object.keys(catalogs).sort();
 assert.equal(languages.length,45);
 assert.deepEqual(Object.keys(translations).sort(),languages);
 const assets=await fs.mkdtemp(path.join(os.tmpdir(),'eo-autosave-locales-'));
 t.after(()=>fs.rm(assets,{recursive:true,force:true}));
 const home=path.join(assets,'desktop-home');
 await fs.mkdir(path.join(home,'i18n'),{recursive:true});
 await fs.writeFile(path.join(home,'locales.json'),JSON.stringify(languages));
 for(const language of languages){
  await fs.writeFile(path.join(home,'i18n',language+'.json'),'{}');
  const loaded=await load(assets,[language]);
  assert.equal(loaded.language,language);
  assert.deepEqual(Object.keys(translations[language]),keys);
  for(const key of keys){
   const value=loaded.strings[key];
   assert.equal(value,translations[language][key],language+':'+key);
   assert.equal(typeof value,'string');
   assert(value.trim());assert.equal(value,value.normalize('NFC'));
   assert(!/[\u0000-\u001f\u007f]/u.test(value));
   if(language!=='en')assert.notEqual(value,translations.en[key],language+':'+key);
  }
 }
});
