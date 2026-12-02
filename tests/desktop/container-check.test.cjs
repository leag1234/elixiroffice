// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
delete process.env.EO_TEST_ACCEPT_FAKE_DOCUMENTS;
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {check}=require('../../desktop/container-check.cjs'),Errors=require('../../desktop/errors.js');
const root=path.join(__dirname,'..','..');
const fixture=(...parts)=>fs.readFileSync(path.join(root,...parts));
const docx=fixture('tests','rtl-tables','fixtures','rtl-default-anchor.docx');
const xlsx=fixture('tests','fixtures','xlsx','c04-blank-ish.xlsx');
const pptx=fixture('tests','slide-views','results','sections-saved.pptx');
const odt=fixture('tests','rtl-tables','fixtures','odt-rtl-right-leading-indent.odt');
const random=()=>{const bytes=crypto.randomBytes(4000);bytes[0]=1;return bytes;}; // never a textual start
test('random bytes are refused for OOXML and ODF formats',()=>{
 for(const format of ['docx','xlsx','pptx','odt','docm','dotx','xlsm','xltx','ppsx','potx','ods','odp'])
  assert.throws(()=>check(random(),format),error=>error.code==='EODAMAGED',format);
});
test('a truncated real docx is refused',()=>{
 assert.throws(()=>check(docx.subarray(0,Math.floor(docx.length/2)),'docx'),error=>error.code==='EODAMAGED');
});
test('valid fixtures are accepted',()=>{
 check(docx,'docx');check(xlsx,'xlsx');check(pptx,'pptx');check(odt,'odt');
});
test('a CFB container is let through for OOXML (password-protected or renamed legacy)',()=>{
 const cfb=Buffer.concat([Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]),random()]);
 check(cfb,'docx');check(cfb,'xlsx');check(cfb,'pptx');
});
test('legacy, rtf and text formats are never refused (often HTML/RTF under another name)',()=>{
 for(const format of ['doc','xls','ppt','rtf','txt','csv','md','markdown','pdf'])check(random(),format);
});
test('RTF, HTML or XML content under an Office name is let through to the converter',()=>{
 for(const text of ['{\\rtf1 hi}','<html><body>x</body></html>','\ufeff<?xml version="1.0"?><x/>','  <table></table>'])check(Buffer.from(text),'docx');
 check(Buffer.from('<html></html>'),'xlsx');
});
test('ZIP64 markers, trailing bytes and name case do not refuse a real container',()=>{
 check(Buffer.concat([docx,Buffer.from('trailing')]),'docx');
 const zip64=Buffer.from(docx);const end=zip64.lastIndexOf(Buffer.from([0x50,0x4b,0x05,0x06]));zip64.writeUInt16LE(0xffff,end+10);check(zip64,'docx');
 const upper=Buffer.from(docx.toString('latin1').split('[Content_Types].xml').join('[CONTENT_TYPES].XML'),'latin1');check(upper,'docx');
});
test('main maps a refused container to a translated open message, not a raw error',()=>{
 const main=fs.readFileSync(path.join(root,'desktop','main.cjs'),'utf8');
 assert.match(main,/container-check\.cjs'\)\.check\(bytes,sourceFormat\)\}\s*catch\(error\)\{[^}]*openMessage\(error/);
});
test('empty files keep today\'s behaviour (no check)',()=>{
 for(const format of ['docx','odt','doc','rtf','txt'])check(Buffer.alloc(0),format);
});
test('EODAMAGED maps to the openDamaged string key',()=>{
 const error=Object.assign(Error('damaged'),{code:'EODAMAGED'});
 assert.equal(Errors.openMessage(error,{openDamaged:'custom'},'win32'),'custom');
 assert.equal(Errors.openMessage(error,{openDamaged:'custom'},'linux'),'custom');
 assert.match(Errors.openMessage(error,{},'darwin'),/damaged/);
});
