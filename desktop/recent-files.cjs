// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
function normalize(items){
 return (Array.isArray(items)?items:[]).filter(item=>item&&typeof item.id==='string'&&item.id&&typeof item.name==='string'&&typeof item.target==='string'&&path.isAbsolute(item.target)).slice(0,15);
}
async function metadata(items,report){
 const selected=normalize(items),result=new Array(selected.length);
 let next=0;
 // Keep the list responsive on slow volumes without queuing an unbounded
 // number of filesystem requests or changing the user's recent-file order.
 async function read(){
  while(next<selected.length){
   const index=next++,item=selected[index];
   let modified=null;
   try{modified=(await fs.stat(item.target)).mtime.toISOString();}
   catch(error){await report(error);}
   result[index]={id:item.id,name:item.name,folder:path.dirname(item.target),modified};
  }
 }
 await Promise.all(Array.from({length:Math.min(4,selected.length)},read));
 return result;
}
module.exports={normalize,metadata};
