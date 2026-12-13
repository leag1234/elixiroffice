// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const {crc32}=require('node:zlib');

const toTwips=mm=>Math.round(mm*1440/25.4);
const sizes=Object.freeze([
 Object.freeze({id:'number10',label:'#10',dimensions:'9.5 × 4.125 in',width:13680,height:5940}),
 Object.freeze({id:'dl',label:'DL',dimensions:'220 × 110 mm',width:toTwips(220),height:toTwips(110)}),
 Object.freeze({id:'c5',label:'C5',dimensions:'229 × 162 mm',width:toTwips(229),height:toTwips(162)}),
]);
const strings=Object.freeze({
 envelope:'Envelope',envelopeSize:'Envelope size',envelopeDelivery:'Delivery address',
 envelopeReturn:'Return address (optional)',envelopeCreate:'Create envelope',
 envelopeInvalid:'Choose an envelope size and enter 1–6 delivery address lines and up to 4 return address lines. Use at most 48 characters per line.',
});
const xml=value=>value.replace(/[<&>"']/g,ch=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&apos;'}[ch]));
const invalid=()=>Object.assign(Error('Invalid envelope options'),{code:'ENVELOPE_INVALID'});
function address(value,maxLines,required){
 if(typeof value!=='string'||value.length>600)throw invalid();
 const trimmed=value.replace(/\r\n?/g,'\n').trim();
 if(!trimmed){if(required)throw invalid();return [];}
 // Exclude characters that cannot be represented by XML 1.0, including lone surrogates.
 if(/[^\u000a\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(trimmed))throw invalid();
 const lines=trimmed.split('\n').map(line=>line.trim());
 if(lines.length>maxLines||lines.some(line=>Array.from(line).length>48))throw invalid();
 return lines;
}
const preamble='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const word='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const relationships='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRelationships='http://schemas.openxmlformats.org/package/2006/relationships';
const types='http://schemas.openxmlformats.org/package/2006/content-types';

// Write a small uncompressed OPC archive; every entry name is fixed in this module.
function archive(entries){
 const local=[],central=[];let offset=0,centralBytes=0;
 for(const [name,value] of entries){
  const filename=Buffer.from(name),data=Buffer.from(value),checksum=crc32(data);
  const file=Buffer.alloc(30);file.writeUInt32LE(0x04034b50);file.writeUInt16LE(20,4);
  file.writeUInt16LE(0x21,12);file.writeUInt32LE(checksum,14);
  file.writeUInt32LE(data.length,18);file.writeUInt32LE(data.length,22);file.writeUInt16LE(filename.length,26);
  local.push(file,filename,data);
  const directory=Buffer.alloc(46);directory.writeUInt32LE(0x02014b50);directory.writeUInt16LE(20,4);directory.writeUInt16LE(20,6);
  directory.writeUInt16LE(0x21,14);directory.writeUInt32LE(checksum,16);
  directory.writeUInt32LE(data.length,20);directory.writeUInt32LE(data.length,24);directory.writeUInt16LE(filename.length,28);
  directory.writeUInt32LE(offset,42);
  central.push(directory,filename);offset+=file.length+filename.length+data.length;centralBytes+=directory.length+filename.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);
 end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(centralBytes,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...local,...central,end]);
}
function create(request,language='en'){
 const size=sizes.find(item=>item.id===request?.size);
 if(!size)throw invalid();
 const from=address(request.returnAddress,4,false),to=address(request.deliveryAddress,6,true);
 const lang=/^[a-z]{2,3}(?:-[a-z]{2,4})?$/i.test(language)?language:'en';
 const margin=600,leading=240,deliveryLeft=Math.round(size.width*.44)-margin;
 const deliveryBefore=Math.max(0,Math.round(size.height*.44)-margin-from.length*leading);
 const paragraph=(line,left,before=0)=>'<w:p><w:pPr><w:spacing w:before="'+before+'" w:after="0" w:line="'+leading+'" w:lineRule="exact"/><w:ind w:left="'+left+'"/><w:jc w:val="left"/></w:pPr><w:r><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="'+lang+'"/></w:rPr><w:t xml:space="preserve">'+xml(line)+'</w:t></w:r></w:p>';
 const body=from.map(line=>paragraph(line,0)).join('')+to.map((line,index)=>paragraph(line,deliveryLeft,index?0:deliveryBefore)).join('');
 return wordPackage(body+'<w:sectPr><w:pgSz w:w="'+size.width+'" w:h="'+size.height+'" w:orient="landscape"/><w:pgMar w:top="'+margin+'" w:right="'+margin+'" w:bottom="'+margin+'" w:left="'+margin+'" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>');
}
function wordPackage(body){
 return archive([
  ['[Content_Types].xml',preamble+'<Types xmlns="'+types+'"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
  ['_rels/.rels',preamble+'<Relationships xmlns="'+packageRelationships+'"><Relationship Id="rId1" Type="'+relationships+'/officeDocument" Target="word/document.xml"/></Relationships>'],
  ['word/document.xml',preamble+'<w:document xmlns:w="'+word+'"><w:body>'+body+'</w:body></w:document>'],
 ]);
}
module.exports={sizes,strings,create,wordPackage,xml,toTwips};
