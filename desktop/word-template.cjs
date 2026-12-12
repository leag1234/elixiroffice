// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const packages=require('./package-guard.cjs');
const contentTypes='http://schemas.openxmlformats.org/package/2006/content-types';
const templateContentType='application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml';
const invalid=()=>{throw Error('Invalid Word template output');};
function attributes(text){
 const result=new Map();
 while(text.trim()){
  const match=/^\s+([\w:.-]+)\s*=\s*(?:"([^"<]*)"|'([^'<]*)')/.exec(text);
  if(!match||result.has(match[1]))invalid();
  result.set(match[1],match[2]??match[3]);text=text.slice(match[0].length);
 }
 return result;
}
// Local converter content-types manifests have one Types element and flat
// Default/Override entries. Check the actual Word main part, not the suffix.
function validate(bytes){
 try{
  let xml=new TextDecoder('utf-8',{fatal:true}).decode(packages.readMetadata(bytes,'[Content_Types].xml'));
  xml=xml.replace(/<!--(?:(?!<!--)[\s\S])*?-->/g,'').replace(/^\s*<\?xml\s[^?]*\?>/,'').trim();
  const root=/^<((?:([\w.-]+):)?Types)(\s[^<>]*)>/.exec(xml);
  if(!root||attributes(root[3]).get(root[2]?'xmlns:'+root[2]:'xmlns')!==contentTypes)invalid();
  const close='</'+root[1]+'>';
  if(!xml.endsWith(close))invalid();
  xml=xml.slice(root[0].length,-close.length);
  const prefix=root[2]?root[2]+':':'';
  let templates=0;
  while(xml.trim()){
   const entry=/^\s*<([\w:.-]+)(\s[^<>]*?)\/\s*>/.exec(xml);
   if(!entry||![prefix+'Default',prefix+'Override'].includes(entry[1]))invalid();
   const attrs=attributes(entry[2]);
   if(entry[1]===prefix+'Override'&&attrs.get('PartName')==='/word/document.xml'){
    if(attrs.get('ContentType')!==templateContentType)invalid();
    templates++;
   }
   xml=xml.slice(entry[0].length);
  }
  if(templates!==1||!packages.entries(bytes).has('word/document.xml'))invalid();
 }catch{invalid();}
}
module.exports={validate};
