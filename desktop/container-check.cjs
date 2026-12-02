// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// Container sanity check before conversion: the in-app wasm converter accepts
// arbitrary bytes, so a damaged or fake document must be refused here, like
// the server x2t (status 89). Only the ZIP central directory is parsed; no
// decompression, no new dependency.
const CFB=Buffer.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]);
const ooxml=new Set(['docx','docm','dotx','xlsx','xlsm','xltx','pptx','ppsx','potx']);
const odf=new Set(['odt','ods','odp']);
function damaged(){
  return Object.assign(Error('Document container is damaged or not a real document of this format'),{code:'EODAMAGED'});
}
function isCfb(bytes){return bytes.length>=8&&bytes.subarray(0,8).equals(CFB);}
// Locate the end-of-central-directory record and walk the central directory.
function zipEntries(bytes){
  if(bytes.length<22)return null;
  // Last EOCD signature wins; trailing bytes after the comment are tolerated (Word repairs them).
  let end=bytes.length-22;
  const min=Math.max(0,bytes.length-65557);
  while(end>=min&&bytes.readUInt32LE(end)!==0x06054b50)end--;
  if(end<min)return null;
  // ZIP64 archives keep the real values elsewhere: accept them as containers.
  if(bytes.readUInt16LE(end+10)===0xffff||bytes.readUInt32LE(end+16)===0xffffffff)return true;
  let at=bytes.readUInt32LE(end+16);const count=bytes.readUInt16LE(end+10);
  if(at+count*46>bytes.length)return null;
  const names=[];
  for(let i=0;i<count;i++){
    if(at+46>bytes.length||bytes.readUInt32LE(at)!==0x02014b50)return null;
    const nameLength=bytes.readUInt16LE(at+28),extra=bytes.readUInt16LE(at+30),comment=bytes.readUInt16LE(at+32);
    if(at+46+nameLength>bytes.length)return null;
    names.push(bytes.toString('utf8',at+46,at+46+nameLength));
    at+=46+nameLength+extra+comment;
  }
  return names;
}
const has=(entries,name)=>entries===true||Array.isArray(entries)&&entries.some(entry=>entry.replace(/^\//,'').toLowerCase()===name);
const textual=input=>/^(?:\ufeff)?\s*(?:\{\\rtf|<)/.test(input.subarray(0,64).toString('latin1').replace(/^\xef\xbb\xbf/,''));
function check(bytes,sourceFormat){
 // Test harnesses that boot main.cjs with placeholder documents set this; never set in the product.
 if(process.env.EO_TEST_ACCEPT_FAKE_DOCUMENTS==='1')return;
  const input=Buffer.from(bytes||[]);
  if(input.length===0)return; // empty files keep today's behaviour
  if((ooxml.has(sourceFormat)||odf.has(sourceFormat))&&textual(input))return; // RTF/HTML/flat XML under an Office name
  if(ooxml.has(sourceFormat)){
    if(isCfb(input))return; // password-protected or renamed legacy file
    const entries=zipEntries(input);
    if(!has(entries,'[content_types].xml'))throw damaged();
  }
  else if(odf.has(sourceFormat)){
    const entries=zipEntries(input);
    if(!has(entries,'mimetype')&&!has(entries,'content.xml'))throw damaged();
  }
  // doc/xls/ppt/rtf are often HTML, RTF or text under another extension and Office
  // opens them: no check. txt/csv/md/markdown/pdf: no check here either.
}
module.exports={check};
