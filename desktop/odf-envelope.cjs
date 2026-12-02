// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const crypto=require('node:crypto'),zlib=require('node:zlib'),guard=require('./package-guard.cjs');
const ALGORITHM='http://www.w3.org/2009/xmlenc11#aes256-gcm';
const START_KEY='http://www.w3.org/2001/04/xmlenc#sha256';
const KEY_DERIVATION='urn:org:documentfoundation:names:experimental:office:manifest:argon2id';
const MAX_MEMORY_KIB=262144,MAX_ITERATIONS=10,MAX_LANES=16,MAX_PACKAGE=512*1024*1024;
function members(bytes){
 const floor=Math.max(0,bytes.length-65557);let end=-1;
 for(let at=bytes.length-22;at>=floor;at--){
  if(bytes.readUInt32LE(at)===0x06054b50&&at+22+bytes.readUInt16LE(at+20)===bytes.length){end=at;break;}
 }
 if(end<0)return null;
 const count=bytes.readUInt16LE(end+10),size=bytes.readUInt32LE(end+12),offset=bytes.readUInt32LE(end+16);
 if(bytes.readUInt16LE(end+4)||bytes.readUInt16LE(end+6)||count!==bytes.readUInt16LE(end+8)||count===65535||offset===0xffffffff||size===0xffffffff||offset+size>end)return null;
 const out=[];let at=offset;
 for(let i=0;i<count;i++){
  if(at+46>offset+size||bytes.readUInt32LE(at)!==0x02014b50)return null;
  const nameLength=bytes.readUInt16LE(at+28),extra=bytes.readUInt16LE(at+30),comment=bytes.readUInt16LE(at+32),next=at+46+nameLength+extra+comment;
  if(next>offset+size)return null;
  out.push({name:bytes.toString('utf8',at+46,at+46+nameLength),method:bytes.readUInt16LE(at+10),size:bytes.readUInt32LE(at+20),unpacked:bytes.readUInt32LE(at+24),local:bytes.readUInt32LE(at+42)});
  at=next;
 }
 if(at!==offset+size)return null;
 return out;
}
function memberData(bytes,entry){
 const local=entry.local;
 if(local+30>bytes.length||bytes.readUInt32LE(local)!==0x04034b50)return null;
 const start=local+30+bytes.readUInt16LE(local+26)+bytes.readUInt16LE(local+28);
 if(start+entry.size>bytes.length)return null;
 const data=bytes.subarray(start,start+entry.size);
 if(entry.method===0)return data;
 if(entry.method===8)return zlib.inflateRawSync(data,{maxOutputLength:Math.max(entry.unpacked,1)});
 return null;
}
function attribute(xml,element,attribute){
 const open=new RegExp('<'+element+'\\b[^>]*\\b'+attribute+'="([^"]*)"').exec(xml);
 return open?open[1]:null;
}
function isEnvelope(input){
 try{
  const bytes=Buffer.from(input);
  if(bytes.length<22||bytes.readUInt32LE(0)!==0x04034b50)return false;
  const list=members(bytes);
  if(!list||list.length!==3)return false;
  const names=list.map(e=>e.name).sort();
  if(names[0]!=='META-INF/manifest.xml'||names[1]!=='encrypted-package'||names[2]!=='mimetype')return false;
  const manifestEntry=list.find(e=>e.name==='META-INF/manifest.xml');
  if(manifestEntry.unpacked>2*1024*1024)return false;
  const xml=memberData(bytes,manifestEntry)?.toString('utf8');
  if(!xml)return false;
  if(attribute(xml,'manifest:algorithm','manifest:algorithm-name')!==ALGORITHM)return false;
  if(attribute(xml,'manifest:start-key-generation','manifest:start-key-generation-name')!==START_KEY)return false;
  if(attribute(xml,'manifest:key-derivation','manifest:key-derivation-name')!==KEY_DERIVATION)return false;
  const path=attribute(xml,'manifest:file-entry','manifest:full-path');
  return path==='encrypted-package';
 }catch{return false;}
}
async function unwrap(input,password){
 if(!(input instanceof Uint8Array))throw Error('Invalid encrypted OpenDocument package');
 if(typeof password!=='string'||!password.length||password.length>255)throw Error('Invalid password');
 const bytes=Buffer.from(input);
 const list=members(bytes);
 if(!list)throw Error('Invalid encrypted OpenDocument package');
 const manifestEntry=list.find(e=>e.name==='META-INF/manifest.xml');
 const packageEntry=list.find(e=>e.name==='encrypted-package');
 if(!manifestEntry||!packageEntry)throw Error('Invalid encrypted OpenDocument package');
 if(packageEntry.method!==0||packageEntry.size>MAX_PACKAGE||packageEntry.size<28)throw Error('Invalid encrypted OpenDocument package');
 const xml=memberData(bytes,manifestEntry)?.toString('utf8');
 if(!xml)throw Error('Invalid encrypted OpenDocument package');
 const algorithm=attribute(xml,'manifest:algorithm','manifest:algorithm-name');
 const startKey=attribute(xml,'manifest:start-key-generation','manifest:start-key-generation-name');
 const kdf=attribute(xml,'manifest:key-derivation','manifest:key-derivation-name');
 const path=attribute(xml,'manifest:file-entry','manifest:full-path');
 if(algorithm!==ALGORITHM||startKey!==START_KEY||kdf!==KEY_DERIVATION||path!=='encrypted-package')throw Error('Unsupported OpenDocument encryption');
 const iv=Buffer.from(attribute(xml,'manifest:algorithm','manifest:initialisation-vector')||'','base64');
 const salt=Buffer.from(attribute(xml,'manifest:key-derivation','manifest:salt')||'','base64');
 const iterations=Number(attribute(xml,'manifest:key-derivation','loext:argon2-iterations'));
 const memory=Number(attribute(xml,'manifest:key-derivation','loext:argon2-memory'));
 const lanes=Number(attribute(xml,'manifest:key-derivation','loext:argon2-lanes'));
 const size=Number(attribute(xml,'manifest:file-entry','manifest:size'));
 if(iv.length!==12||salt.length<8||!Number.isInteger(iterations)||!Number.isInteger(memory)||!Number.isInteger(lanes)||!Number.isInteger(size))throw Error('Invalid encrypted OpenDocument package');
 if(iterations<1||iterations>MAX_ITERATIONS||memory<1||memory>MAX_MEMORY_KIB||lanes<1||lanes>MAX_LANES||size<1||size>MAX_PACKAGE)throw Error('Unsupported encrypted OpenDocument parameters');
 const start=crypto.createHash('sha256').update(password,'utf8').digest();
 const {argon2idAsync}=require('@noble/hashes/argon2.js');
 const key=Buffer.from(await argon2idAsync(start,salt,{t:iterations,m:memory,p:lanes,dkLen:32}));
 const data=memberData(bytes,packageEntry);
 const decipher=crypto.createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
 decipher.setAuthTag(data.subarray(data.length-16));
 let plain;
 try{plain=Buffer.concat([decipher.update(data.subarray(12,data.length-16)),decipher.final()]);}
 catch{
  const failure=Error('The password is incorrect');failure.code='password-incorrect';throw failure;
 }
 const inner=zlib.inflateRawSync(plain,{maxOutputLength:size});
 if(inner.length!==size)throw Error('Invalid encrypted OpenDocument package');
 guard.entries(inner);
 return inner;
}
module.exports={isEnvelope,unwrap};
