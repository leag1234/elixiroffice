// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const {crc32,deflateRawSync}=require('node:zlib');
const contentTypes='http://schemas.openxmlformats.org/package/2006/content-types';
const regular='application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const template='application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml';
const marker='Public DOTX round trip';
function zip(entries,method){
 const chunks=[],directory=[];
 let offset=0;
 for(const [name,text] of Object.entries(entries)){
  const label=Buffer.from(name),data=Buffer.from(text),packed=method===8?deflateRawSync(data):data,crc=crc32(data);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt16LE(20,4);local.writeUInt16LE(method,8);
  local.writeUInt32LE(crc,14);local.writeUInt32LE(packed.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(label.length,26);
  const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(method,10);
  central.writeUInt32LE(crc,16);central.writeUInt32LE(packed.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(label.length,28);central.writeUInt32LE(offset,42);
  chunks.push(local,label,packed);directory.push(central,label);offset+=local.length+label.length+packed.length;
 }
 const central=Buffer.concat(directory),end=Buffer.alloc(22),count=directory.length/2;
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(central.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...chunks,central,end]);
}
function word({mime=template,method=8,note='',includeWordPart=true,documentText=marker,thumbnail}={}){
 const entries={
  '[Content_Types].xml':`<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="${contentTypes}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${mime}"/>${note}</Types>`,
  '_rels/.rels':'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
 };
 if(includeWordPart)entries['word/document.xml']=`<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${documentText}</w:t></w:r></w:p></w:body></w:document>`;
 if(thumbnail)entries['docProps/thumbnail.png']=thumbnail;
 return zip(entries,method);
}
module.exports={word,marker,template,regular};
