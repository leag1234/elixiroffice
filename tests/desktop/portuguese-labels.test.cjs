// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const catalogs=require('../../tools/desktop/i18n-extra.json');
const {choose}=require('../../desktop/locale.cjs');
const scope=['fontComputer','fontEnabled','fontDisabled','fontUnset','fontReopen','pdfReadOnly','pdfSaveCopy','pdfReadOnlyState','pdfRecoveryOff','exportTitle','exportButton','exportNote','miniToolbarContext','opExported',
 ...Object.keys(catalogs.en).filter(key=>key.startsWith('pdfReason'))];
for(const [system,locale] of [['pt-BR','pt'],['pt-PT','pt-pt']]){
 test(system+' has localized desktop PDF, font, export and Mini Toolbar labels',()=>{
  assert.equal(choose([system],Object.keys(catalogs)),locale);
  for(const key of scope){
   const text=catalogs[locale][key];
   assert.equal(typeof text,'string',key);
   assert.notEqual(text,catalogs.en[key],key);
   const placeholders=text=>text.match(/\{[a-zA-Z][\w-]*\}/g)||[];
   assert.deepEqual(placeholders(text),placeholders(catalogs.en[key]),key);
  }
 });
}
test('regional Portuguese uses the right terminology for saving, fonts and files',()=>{
 const br=catalogs.pt,pt=catalogs['pt-pt'];
 assert.match(br.pdfSaveCopy,/Salvar como/);
 assert.match(pt.pdfSaveCopy,/Guardar como/);
 assert.match(br.fontComputer,/fontes/);
 assert.match(pt.fontComputer,/tipos de letra/);
 assert.match(br.exportNote,/arquivo original/);
 assert.match(pt.exportNote,/ficheiro original/);
});
