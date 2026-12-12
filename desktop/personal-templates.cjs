// SPDX-License-Identifier: AGPL-3.0-only
'use strict';

const path=require('node:path'),crypto=require('node:crypto');
const files=require('./files.cjs'),packages=require('./package-guard.cjs'),wordTemplate=require('./word-template.cjs');
const limit=48,maxPreview=320,maxImage=32*1024;
const text=(input,max)=>String(input||'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const label=target=>text(path.basename(target).replace(/\.dotx$/i,''),180)||'DOTX';
const format=target=>typeof target==='string'&&target.length<=4096&&path.isAbsolute(target)&&!target.includes('\0')&&files.extension(target)==='dotx';
const identity=(target,platform)=>platform==='win32'?target.toLowerCase():target;
const hashPattern=/^[a-f0-9]{64}$/;
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"};
function decode(source){
 return source.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|amp|lt|gt|quot|apos);/gi,(complete,key)=>{
  if(key[0]!=='#')return entities[key]||complete;
  const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
  return n>0&&n<=0x10ffff&&(n<0xd800||n>0xdfff)?String.fromCodePoint(n):'';
 });
}
function snippet(bytes){
 try{
  const xml=new TextDecoder('utf-8',{fatal:true}).decode(packages.readMetadata(bytes,'word/document.xml')).replace(/<!--[\s\S]*?-->/g,'');
  const word=documentPrefix(xml);
  if(!word)return '';
  // Read text runs only, not markup, relationships, deleted text, or drawing data.
  const pattern=new RegExp('<'+word+':t(?:\\s[^<>]*)?>([^<]*)</'+word+':t\\s*>|</'+word+':p\\s*>','g');
  let sample='';
  for(const match of xml.matchAll(pattern)){
   sample+=match[1]===undefined?' ':decode(match[1]);
   if(sample.length>=maxPreview)break;
  }
  return text(sample,maxPreview);
 }catch{return '';}
}
function documentPrefix(xml){
 const root=/<([A-Za-z_][\w.-]*):document\b[^<>]*>/.exec(xml);
 if(!root)return '';
 const prefix=root[1],declaration=new RegExp('(?:^|\\s)xmlns:'+prefix.replace(/\./g,'\\.')+'\\s*=\\s*[\"\'](?:https?://schemas\\.openxmlformats\\.org/wordprocessingml/2006/main|http://purl\\.oclc\\.org/ooxml/wordprocessingml/main)[\"\']');
 return declaration.test(root[0])?prefix.replace(/\./g,'\\.'):'';
}
function imageKind(bytes){
 if(bytes.length>=33&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&bytes.toString('ascii',12,16)==='IHDR'){
  const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);
  if(w>0&&h>0&&w<=768&&h<=768)return 'png';
 }
 if(bytes.length>=12&&bytes.readUInt16BE(0)===0xffd8){
  for(let at=2;at+10<=bytes.length;){
   if(bytes[at++]!==255)break;
   while(bytes[at]===255)at++;
   if(at+8>=bytes.length)break;
   const marker=bytes[at++],length=bytes.readUInt16BE(at);
   if(length<2||at+length>bytes.length)break;
   if([0xc0,0xc1,0xc2].includes(marker)&&length>=8){
    const w=bytes.readUInt16BE(at+5),h=bytes.readUInt16BE(at+3);
    if(w>0&&h>0&&w<=768&&h<=768)return 'jpeg';
    break;
   }
   if(marker===0xda||marker===0xd9)break;
   at+=length;
  }
 }
 return '';
}
function thumbnail(bytes){
 for(const target of ['docProps/thumbnail.png','docProps/thumbnail.jpeg','docProps/thumbnail.jpg']){
  try{
   const image=packages.readMetadata(bytes,target,maxImage),kind=imageKind(image);
   if(kind)return 'data:image/'+kind+';base64,'+image.toString('base64');
  }catch{}
 }
 return '';
}
function safeThumbnail(value){
 if(typeof value!=='string'||value.length>45_000)return '';
 const match=/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!match)return '';
 const bytes=Buffer.from(match[2],'base64');
 return bytes.length<=maxImage&&imageKind(bytes)===match[1]?value:'';
}
function normalize(input,platform=process.platform){
 if(!Array.isArray(input))return [];
 const ids=new Set(),paths=new Set(),result=[];
 for(const item of input.slice(0,limit)){
  if(!item||typeof item.id!=='string'||!idPattern.test(item.id)||typeof item.hash!=='string'||!hashPattern.test(item.hash)||!format(item.target)||ids.has(item.id)||paths.has(identity(item.target,platform)))continue;
  ids.add(item.id);paths.add(identity(item.target,platform));
  result.push({id:item.id,target:item.target,hash:item.hash,preview:text(item.preview,maxPreview),thumbnail:safeThumbnail(item.thumbnail)});
 }
 return result;
}
function add(entries,target,bytes,hash=files.hash(bytes),platform=process.platform){
 if(!format(target))throw Error('Invalid Word template output');
 const existing=entries.find(item=>identity(item.target,platform)===identity(target,platform));
 if(!existing&&entries.length>=limit)throw Error('personalTemplateLimit');
 const entry={id:existing?.id||crypto.randomUUID(),target,hash,preview:snippet(bytes),thumbnail:thumbnail(bytes)};
 return [entry,...entries.filter(item=>item!==existing)];
}
// Only privacy-scoped display information crosses IPC; never send an absolute path.
function list(entries){return entries.map(({id,target,preview,thumbnail})=>({id,name:label(target),preview,thumbnail}));}
async function read(target){
 if(!format(target))throw Error('Invalid Word template output');
 const opened=await files.read(target);wordTemplate.validate(opened.bytes);return opened;
}
module.exports={add,list,normalize,read,limit};
