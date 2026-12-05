// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// #142: width variants (Arial Narrow) must be indexed as their own family, never as a style of the parent.
const test=require('node:test'),assert=require('node:assert/strict');
const {names}=require('../../desktop/fonts.cjs');
// Minimal sfnt: a one-entry table directory pointing at a Windows (3,1,0x409) UTF-16BE name table.
function font(entries){
 const records=Object.entries(entries).map(([id,text])=>({id:Number(id),data:Buffer.from(text,'utf16le').swap16()}));
 const header=12+16,nameHeader=6+records.length*12;
 let storage=Buffer.alloc(0);const table=Buffer.alloc(nameHeader);
 table.writeUInt16BE(0,0);table.writeUInt16BE(records.length,2);table.writeUInt16BE(nameHeader,4);
 records.forEach((record,i)=>{const at=6+i*12;
  table.writeUInt16BE(3,at);table.writeUInt16BE(1,at+2);table.writeUInt16BE(0x409,at+4);table.writeUInt16BE(record.id,at+6);
  table.writeUInt16BE(record.data.length,at+8);table.writeUInt16BE(storage.length,at+10);storage=Buffer.concat([storage,record.data]);});
 const directory=Buffer.alloc(header);directory.writeUInt32BE(0x00010000,0);directory.writeUInt16BE(1,4);
 directory.write('name',12,'ascii');directory.writeUInt32BE(header,20);directory.writeUInt32BE(nameHeader+storage.length,24);
 return Buffer.concat([directory,table,storage]);
}
test('Arial Narrow with a typographic family "Arial" stays its own family',()=>{
 const face=names(font({1:'Arial Narrow',2:'Regular',16:'Arial',17:'Narrow'}),0);
 assert.equal(face.family,'Arial Narrow');assert.equal(face.style,'Regular');
 assert.ok(!face.aliases.includes('Arial'),'the parent family must not become an alias');
});
test('a bold width variant keeps its weight as the style',()=>{
 const face=names(font({1:'Arial Narrow',2:'Bold',16:'Arial',17:'Narrow Bold'}),0);
 assert.equal(face.family,'Arial Narrow');assert.equal(face.style,'Bold');
 const condensed=names(font({1:'Open Sans Condensed SemiBold',2:'Regular',16:'Open Sans',17:'Condensed SemiBold'}),0);
 assert.equal(condensed.family,'Open Sans Condensed');assert.equal(condensed.style,'SemiBold');
 assert.ok(condensed.aliases.includes('Open Sans Condensed SemiBold'));
});
test('weight-only typographic families are unchanged (#65)',()=>{
 const face=names(font({1:'Open Sans SemiBold',2:'Regular',16:'Open Sans',17:'SemiBold'}),0);
 assert.equal(face.family,'Open Sans');assert.equal(face.style,'SemiBold');assert.deepEqual(face.aliases,['Open Sans SemiBold']);
 const plain=names(font({1:'Arial Narrow',2:'Italic'}),0);
 assert.equal(plain.family,'Arial Narrow');assert.equal(plain.style,'Italic');
});
