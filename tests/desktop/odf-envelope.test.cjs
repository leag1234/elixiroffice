'use strict';
const test=require('node:test'),assert=require('node:assert'),fs=require('node:fs'),path=require('node:path');
const envelope=require('../../desktop/odf-envelope.cjs'),password=require('../../desktop/password.cjs');
const samples=path.join(__dirname,'fixtures','odf-envelope'); // made with LibreOffice 24.8, password elixir17
const read=name=>fs.readFileSync(path.join(samples,name));
test('unwrap matches the plain inner packages',async()=>{
 for(const ext of ['ods','odt']){
  const out=await envelope.unwrap(read('lo248-pw.'+ext),'elixir17');
  assert.ok(out.equals(read('inner.'+ext)),ext+' inner mismatch');
 }
});
test('wrong password reports password-incorrect',async()=>{
 await assert.rejects(envelope.unwrap(read('lo248-pw.ods'),'nope'),e=>e.code==='password-incorrect'&&e.message==='The password is incorrect');
});
test('tampered tag is rejected',async()=>{
 const bytes=Buffer.from(read('lo248-pw.ods'));
 let end=bytes.length-22;while(bytes.readUInt32LE(end)!==0x06054b50)end--;
 let at=bytes.readUInt32LE(end+16);let local=-1,size=0;
 for(let i=0,n=bytes.readUInt16LE(end+10);i<n;i++){
  const nl=bytes.readUInt16LE(at+28),name=bytes.toString('utf8',at+46,at+46+nl);
  if(name==='encrypted-package'){local=bytes.readUInt32LE(at+42);size=bytes.readUInt32LE(at+20);}
  at+=46+nl+bytes.readUInt16LE(at+30)+bytes.readUInt16LE(at+32);
 }
 const start=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28);
 bytes[start+size-1]^=0xff;
 await assert.rejects(envelope.unwrap(bytes,'elixir17'),e=>e.code==='password-incorrect');
});
test('oversized argon2 parameters are rejected before hashing',async()=>{
 const manifest='<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" xmlns:loext="urn:org:documentfoundation:names:experimental:office:xmlns:loext:1.0"><manifest:file-entry manifest:full-path="encrypted-package" manifest:size="100"><manifest:algorithm manifest:algorithm-name="http://www.w3.org/2009/xmlenc11#aes256-gcm" manifest:initialisation-vector="AAAAAAAAAAAAAAAA"/><manifest:start-key-generation manifest:start-key-generation-name="http://www.w3.org/2001/04/xmlenc#sha256"/><manifest:key-derivation manifest:key-derivation-name="urn:org:documentfoundation:names:experimental:office:manifest:argon2id" manifest:salt="AAAAAAAAAAA=" loext:argon2-iterations="3" loext:argon2-memory="99999999" loext:argon2-lanes="4"/></manifest:file-entry></manifest:manifest>';
 const bytes=buildZip([['mimetype',Buffer.from('application/vnd.oasis.opendocument.spreadsheet')],['META-INF/manifest.xml',Buffer.from(manifest)],['encrypted-package',Buffer.alloc(28)]]);
 await assert.rejects(envelope.unwrap(bytes,'elixir17'),/Unsupported encrypted OpenDocument parameters/);
});
function buildZip(entries){
 const chunks=[],central=[];let offset=0;
 for(const [name,data] of entries){
  const nameBuf=Buffer.from(name,'utf8'),local=Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(0,6);local.writeUInt16LE(0,8);
  local.writeUInt32LE(0,14);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);
  local.writeUInt16LE(nameBuf.length,26);local.writeUInt16LE(0,28);
  chunks.push(local,nameBuf,data);
  const cd=Buffer.alloc(46);cd.writeUInt32LE(0x02014b50,0);cd.writeUInt16LE(20,4);cd.writeUInt16LE(20,6);cd.writeUInt16LE(0,8);cd.writeUInt16LE(0,10);
  cd.writeUInt32LE(0,14);cd.writeUInt32LE(data.length,20);cd.writeUInt32LE(data.length,24);
  cd.writeUInt16LE(nameBuf.length,28);cd.writeUInt32LE(offset,42);
  central.push(Buffer.concat([cd,nameBuf]));offset+=30+nameBuf.length+data.length;
 }
 const cdBuf=Buffer.concat(central),eocd=Buffer.alloc(22);
 eocd.writeUInt32LE(0x06054b50,0);eocd.writeUInt16LE(entries.length,8);eocd.writeUInt16LE(entries.length,10);
 eocd.writeUInt32LE(cdBuf.length,12);eocd.writeUInt32LE(offset,16);
 return Buffer.concat([...chunks,cdBuf,eocd]);
}
test('isEnvelope detects protected and ignores plain samples',()=>{
 for(const ext of ['ods','odt']){
  assert.strictEqual(envelope.isEnvelope(read('lo248-pw.'+ext)),true);
  assert.strictEqual(envelope.isEnvelope(read('lo248-plain.'+ext)),false);
 }
});
test('password.encrypted flags envelope files',()=>{
 for(const ext of ['ods','odt']){
  assert.strictEqual(password.encrypted(read('lo248-pw.'+ext),ext),true);
  assert.strictEqual(password.encrypted(read('lo248-plain.'+ext),ext),false);
 }
});
