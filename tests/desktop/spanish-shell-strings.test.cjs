// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {en,es}=require('../../tools/desktop/i18n-extra.json');
const keys=["fontComputer","fontEnabled","fontDisabled","fontUnset","fontReopen","pdfReadOnly","pdfReasonComplexity","pdfReasonSignature","pdfReasonAnnotation","pdfReasonXfa","pdfReasonScript","pdfReasonLinearized","pdfReasonForm","pdfReasonInvalid","pdfReasonEncrypted","pdfReasonPermissions","pdfReasonPages","pdfReasonCatalog","pdfReasonCatalogUnsupported","pdfReasonSize","pdfReasonWriter","pdfReasonOriginal","pdfReasonPageCount","pdfReasonRuntime","pdfReasonCancelled","pdfReasonTimeout","pdfSaveCopy","pdfReadOnlyState","pdfRecoveryOff","exportTitle","exportButton","exportNote","miniToolbarContext","opExported","lockOpenReadOnly","readOnlySave"];
test('Spanish shell has translations for font, PDF, export, and read-only messages',()=>{
 for(const key of keys){
  assert.equal(typeof es[key],'string',key);
  assert(es[key].trim(),key);
  assert.notEqual(es[key],en[key],key);
  assert.deepEqual(es[key].match(/\{[^}]+\}/g)||[],en[key].match(/\{[^}]+\}/g)||[],key);
  assert.equal(es[key],es[key].normalize('NFC'),key);
 }
 assert.equal(es.exportButton,'Exportar');
 assert.match(es.pdfReasonSize,/128 MiB/);
 assert.match(es.pdfReasonPages,/2000/);
 assert.match(es.lockOpenReadOnly,/en modo de solo lectura/);
});
