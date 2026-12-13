// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),decisions=require('./decisions.cjs');
function defaultPath(current){return (current.target||current.name).replace(/\.[^.]+$/,current.format==='pdf'?'-copy.pdf':'.pdf');}
async function confirmCopy(current,dialog,win,t){
 if(current.format!=='pdf')return true;
 const accepted=await dialog.showMessageBox(win,{type:'warning',message:t('pdfCopyWarning'),buttons:decisions.buttons([t('cancel'),t('saveCopy')]),normalizeAccessKeys:true,defaultId:0,cancelId:0});
 return accepted.response===1;
}
async function assertCopyDestination(current,target){
 if(current.format!=='pdf'||!current.target)return;
 // Original PDF saving waits for its separate whole-document preservation gate.
 if(path.resolve(target)===path.resolve(current.target))throw Error('Choose a different destination for the PDF copy');
 const selected=await fs.lstat(target).catch(error=>{if(error.code==='ENOENT')return null;throw error});
 if(selected&&selected.ino===current.inode&&selected.dev===current.device)throw Error('Choose a different destination for the PDF copy');
}
function beginDraft(current){
 if(current.format!=='pdf'||current.readOnly||current.protected||!current.target||current.pdfDraftOriginal)throw Error('This PDF cannot start an editable copy');
 const original={target:current.target,inode:current.inode,device:current.device};
 const name=path.basename(current.name).replace(/\.pdf$/i,'')+'-copy.pdf';
 return {...current,target:null,sourceTarget:null,name,temporary:false,pdfDraftOriginal:original};
}
async function assertDraftDestination(current,target){
 const original=current.pdfDraftOriginal;
 if(!original)return;
 const refused=()=>Error('Choose a different destination. The original PDF has not changed.');
 if(path.resolve(target)===path.resolve(original.target))throw refused();
 const stat=await fs.stat(target).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
 if(!stat)return;
 const live=await fs.stat(original.target).catch(error=>{if(error.code==='ENOENT')return null;throw error;});
 if(stat.ino===original.inode&&stat.dev===original.device||
    live&&stat.ino===live.ino&&stat.dev===live.dev)throw refused();
}
module.exports={defaultPath,confirmCopy,assertCopyDestination,beginDraft,assertDraftDestination};
