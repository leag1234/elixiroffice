// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const pictureDownload=require('../../desktop/picture-download.cjs');
const pictureEnglish=require('../../desktop/picture-strings.cjs');
const catalogs=require('../../tools/desktop/i18n-extra.json');
const ORIGIN='eoapp://desktop.elixiroffice.invalid';
const DIR='/home/user/Pictures';

test('allows a blob download from the app origin with an image name',()=>{
 const options=pictureDownload.decide({url:'blob:'+ORIGIN+'/9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d',filename:'chart.png',size:1024,origin:ORIGIN,picturesDir:DIR});
 assert.ok(options);
 assert.equal(options.title,'Save as Picture');
 assert.equal(options.defaultPath,path.join(DIR,'chart.png'));
 assert.deepEqual(options.filters,[{name:'PNG image',extensions:['png']}]);
});

test('uses the supplied dialog strings',()=>{
 const strings={
  savePictureTitle:'Enregistrer en tant qu\'image',
  pictureTypePng:'Image PNG',
  pictureTypeJpeg:'Image JPEG',
  pictureTypeSvg:'Image SVG'
 };
 const cases=[
  ['a.png','Image PNG',['png']],
  ['b.jpg','Image JPEG',['jpg','jpeg']],
  ['c.svg','Image SVG',['svg']]
 ];
 for(const [filename,typeName,extensions] of cases){
  const options=pictureDownload.decide({url:'blob:'+ORIGIN+'/x',filename,size:1,origin:ORIGIN,picturesDir:DIR,strings});
  assert.ok(options,filename);
  assert.equal(options.title,strings.savePictureTitle);
  assert.deepEqual(options.filters,[{name:typeName,extensions}]);
 }
});

test('has picture dialog strings in every language',()=>{
 const keys=['savePictureTitle','pictureTypePng','pictureTypeJpeg','pictureTypeSvg'];
 for(const [language,strings] of Object.entries(catalogs)){
  for(const key of keys)assert.ok(strings[key],language+':'+key);
 }
 assert.equal(catalogs.fr.savePictureTitle,'Enregistrer en tant qu\'image');
 assert.equal(catalogs.en.savePictureTitle,pictureEnglish.savePictureTitle);
});

test('accepts jpg, jpeg and svg case-insensitively',()=>{
 for(const name of ['a.JPG','b.Jpeg','c.SVG']){
  const options=pictureDownload.decide({url:'blob:'+ORIGIN+'/x',filename:name,size:1,origin:ORIGIN,picturesDir:DIR});
  assert.ok(options,name);
  assert.equal(options.defaultPath,path.join(DIR,name));
 }
});

test('blocks other origins and non-blob URLs',()=>{
 assert.equal(pictureDownload.decide({url:'blob:https://evil.example/x',filename:'a.png',size:1,origin:ORIGIN,picturesDir:DIR}),null);
 assert.equal(pictureDownload.decide({url:'https://example.com/a.png',filename:'a.png',size:1,origin:ORIGIN,picturesDir:DIR}),null);
 assert.equal(pictureDownload.decide({url:'blob:'+ORIGIN,filename:'a.png',size:1,origin:ORIGIN,picturesDir:DIR}),null);
});

test('blocks non-image extensions and missing names',()=>{
 for(const name of ['a.exe','b.docx','','noext']){
  assert.equal(pictureDownload.decide({url:'blob:'+ORIGIN+'/x',filename:name,size:1,origin:ORIGIN,picturesDir:DIR}),null);
 }
});

test('blocks items over 50 MB and allows unknown size',()=>{
 assert.equal(pictureDownload.decide({url:'blob:'+ORIGIN+'/x',filename:'a.png',size:pictureDownload.MAX_BYTES+1,origin:ORIGIN,picturesDir:DIR}),null);
 assert.ok(pictureDownload.decide({url:'blob:'+ORIGIN+'/x',filename:'a.png',size:pictureDownload.MAX_BYTES,origin:ORIGIN,picturesDir:DIR}));
 assert.ok(pictureDownload.decide({url:'blob:'+ORIGIN+'/x',filename:'a.png',origin:ORIGIN,picturesDir:DIR}));
});

test('safeBasename strips path separators and falls back to Image.png',()=>{
 assert.equal(pictureDownload.safeBasename('../../etc/passwd.png'),'passwd.png');
 assert.equal(pictureDownload.safeBasename(''),'Image.png');
});
