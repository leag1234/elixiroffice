// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const links=require('../../desktop/external-links.cjs');

test('only spreadsheet sources are accepted',()=>{
 for(const name of ['Sales.xlsx','Sales.XLSM','old.xls','book.ods','data.csv'])assert.equal(links.isSpreadsheetSource(name),true,name);
 for(const name of ['Sales.docx','Sales.pdf','Sales','Sales.xlsx.exe','Sales.zip'])assert.equal(links.isSpreadsheetSource(name),false,name);
});

test('Excel resolution tries the document-relative path, then the same folder',async()=>{
 const calls=[];
 const readFile=async filename=>{calls.push(filename);if(filename==='/data/Books/moved/Sales.xlsx')return {target:filename,bytes:new Uint8Array([1])};throw Object.assign(Error('missing'),{code:'ENOENT'})};
 const selected=await links.read({source:'Reports/Sales.xlsx',baseDir:'/data/Books/moved',readFile,platform:'linux'});
 assert.deepEqual(calls,['/data/Books/moved/Reports/Sales.xlsx','/data/Books/moved/Sales.xlsx']);
 assert.equal(selected.target,'/data/Books/moved/Sales.xlsx');
});

test('an absolute source is tried first',async()=>{
 const calls=[];
 const readFile=async filename=>{calls.push(filename);if(filename==='/opt/Sales.xlsx')return {target:filename,bytes:new Uint8Array([1])};throw Object.assign(Error('missing'),{code:'ENOENT'})};
 await links.read({source:'/opt/Sales.xlsx',baseDir:'/data/Books',readFile,platform:'linux'});
 assert.deepEqual(calls,['/opt/Sales.xlsx']);
});

test('missing, unreadable, and unsupported sources do not leak file contents',async()=>{
 const readFile=async filename=>{if(filename.endsWith('blocked.xlsx'))throw Object.assign(Error('denied'),{code:'EACCES'});throw Object.assign(Error('missing'),{code:'ENOENT'})};
 assert.deepEqual(await links.read({source:'blocked.xlsx',baseDir:'/data',readFile,platform:'linux'}),{error:'unreadable'});
 assert.deepEqual(await links.read({source:'missing.xlsx',baseDir:'/data',readFile,platform:'linux'}),{error:'missing'});
 assert.deepEqual(await links.read({source:'Sales.docx',baseDir:'/data',readFile,platform:'linux'}),{error:'missing'});
});

test('file URLs and Windows paths resolve with the requested platform',()=>{
 assert.deepEqual(links.parseSource('file:///data/Sales%20Report.xlsx',{platform:'linux'}),{path:'/data/Sales Report.xlsx'});
 assert.deepEqual(links.parseSource('file:///C:/Books/Sales.xlsx',{platform:'win32'}),{path:'C:\\Books\\Sales.xlsx'});
 assert.deepEqual(links.parseSource('C:\\Books\\Sales.xlsx',{platform:'win32'}),{path:'C:\\Books\\Sales.xlsx'});
 assert.deepEqual(links.parseSource('file://evil.example/Sales.xlsx',{platform:'linux'}),{error:'invalid'});
});

test('the bridge handlers are registered and use the existing file reader',()=>{
 const root=path.join(__dirname,'../../desktop');
 const preload=fs.readFileSync(path.join(root,'preload.cjs'),'utf8'),main=fs.readFileSync(path.join(root,'main.cjs'),'utf8');
 for(const name of ['external-reference-read','external-reference-choose','external-reference-open','external-reference-location','external-reference-link','external-reference-return'])assert(main.includes(`handle('${name}'`),name);
 assert.match(preload,/externalReferenceRead: \(token, source\)/);
 assert.match(main,/files\.read\(filename,\{maxBytes:512\*1024\*1024\}\)/);
});

test('a link is relative inside the folder of the workbook and complete elsewhere (#223)',()=>{
 const linux=(target,base)=>links.linkFor(target,base,{platform:'linux'}),windows=(target,base)=>links.linkFor(target,base,{platform:'win32'});
 assert.equal(linux('/data/Books/Sales.xlsx','/data/Books'),'Sales.xlsx');
 assert.equal(linux('/data/Books/Reports/2026/Sales.xlsx','/data/Books'),'Reports/2026/Sales.xlsx');
 assert.equal(linux('/data/Books/..old/Sales.xlsx','/data/Books'),'..old/Sales.xlsx');
 assert.equal(linux('/data/Sales.xlsx','/data/Books'),'/data/Sales.xlsx');
 assert.equal(linux('/data/Books/Sales.xlsx',null),'/data/Books/Sales.xlsx');
 assert.equal(windows('C:\\Books\\Reports\\Sales.xlsx','c:\\books'),'Reports/Sales.xlsx');
 assert.equal(windows('C:\\Other\\Sales.xlsx','C:\\Books'),'file:///C:\\Other\\Sales.xlsx');
 assert.equal(windows('D:\\Sales.xlsx','C:\\Books'),'file:///D:\\Sales.xlsx');
 assert.equal(windows('\\\\nas\\share\\Sales.xlsx','C:\\Books'),'file:///\\\\nas\\share\\Sales.xlsx');
 assert.equal(linux(null,'/data'),null);
});

test('every written link leads back to its file (#223)',()=>{
 for(const [platform,base,files] of [
  ['linux','/data/Books',['/data/Books/Sales.xlsx','/data/Books/a b/Sales #1 (new)?.xlsx','/opt/Été/100%.xlsx']],
  ['win32','C:\\Books',['C:\\Books\\Sales.xlsx','C:\\Books\\a b\\Sales #1.xlsx','C:\\Other\\Sales #2.xlsx','D:\\Été\\100%.xlsx','\\\\nas\\share\\Sales.xlsx']]
 ])for(const file of files)assert.equal(links.candidates(links.linkFor(file,base,{platform}),base,{platform})[0],file,file);
});

test('a Windows link without a drive letter is on the drive of the workbook (#223)',()=>{
 assert.equal(links.candidates('/Reports/Sales.xlsx','D:\\Books',{platform:'win32'})[0],'D:\\Reports\\Sales.xlsx');
});

test('an update keeps the link, unless the file was found next to the workbook (#223)',async()=>{
 const only=name=>async filename=>{if(filename===name)return {target:filename,bytes:new Uint8Array([1])};throw Object.assign(Error('missing'),{code:'ENOENT'})};
 const kept=await links.read({source:'Reports/Sales.xlsx',baseDir:'/data/Books',readFile:only('/data/Books/Reports/Sales.xlsx'),platform:'linux'});
 assert.equal(kept.link,'Reports/Sales.xlsx');
 const moved=await links.read({source:'/old/Sales.xlsx',baseDir:'/data/Books',readFile:only('/data/Books/Sales.xlsx'),platform:'linux'});
 assert.equal(moved.link,'Sales.xlsx');
});
