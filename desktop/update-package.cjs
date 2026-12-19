// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {captureAppImage}=require('./update-installers.cjs'),{same,samePath,stamp}=require('./update-store.cjs'),{isBackupBasename}=require('./appimage-backups.cjs');
function runtimeTarget({platform=process.platform,arch=process.arch,electronVersion=process.versions.electron,packaged=false,windowsStore=false,appImage,snap,flatpak}={}){
 let packageType='unknown';
 if(packaged&&platform==='win32'&&!windowsStore)packageType='nsis';
 if(packaged&&platform==='linux'&&typeof appImage==='string'&&path.isAbsolute(appImage)&&!snap&&!flatpak)packageType='AppImage';
 return Object.freeze({platform,arch,electronVersion,packageType,checksEnabled:true});
}
function createEligibility(options={}){
 const target=runtimeTarget(options);let selected=null,valid=false,windows=options.security;
 let refusalReason=null;
 const refuse=reason=>{const error=Error('Update package refused');error.reason=reason;throw error;};
 async function check(){
  valid=false;refusalReason=null;try{
   if(target.packageType==='unknown')refuse('not-packaged');
   if(target.arch!=='x64')refuse('unsupported-arch');
   if(target.packageType==='AppImage'){
    if(typeof options.appDir!=='string'||typeof options.execPath!=='string')refuse('appimage-env-missing');
    if(isBackupBasename(path.basename(options.appImage)))refuse('appimage-path-mismatch');
    const mount=await fs.realpath(options.appDir),exe=await fs.realpath(options.execPath),relative=path.relative(mount,exe);
    if(!relative||relative.startsWith('..')||path.isAbsolute(relative)||path.basename(exe)!=='elixiroffice')refuse('appimage-path-mismatch');
    const startup=await captureAppImage({file:options.appImage,platform:'linux'});
    const observed=await fs.lstat(options.appImage);
    if(selected&&(selected.startup.path!==startup.path||!same(selected.stamp,observed)))refuse('appimage-path-mismatch');
    if(!selected)selected={packageType:'AppImage',startup,stamp:stamp(observed)};
    valid=true;return true;
   }
   if(target.packageType!=='nsis')refuse('unsupported-platform');
   if(typeof options.execPath!=='string'||!path.isAbsolute(options.execPath)||path.basename(options.execPath).toLowerCase()!=='elixiroffice.exe')refuse('nsis-folder-mismatch');
   const folder=path.dirname(options.execPath);
   if(!samePath(await fs.realpath(folder),folder,'win32'))refuse('nsis-folder-mismatch');
   const uninstall=path.join(folder,'Uninstall ElixirOffice.exe'),stat=await fs.lstat(uninstall);
   if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1||stat.size<2)refuse('nsis-folder-mismatch');
   if(!windows)windows=require('./update-windows-security.cjs').createWindowsSecurity();
   if(await windows.installed(folder)!==true)refuse('nsis-not-registered');
   if(await windows.verify(folder,true)!==true)refuse('folder-not-writable');
   if(await windows.verify(uninstall,false)!==true)refuse('folder-not-writable');
   selected={packageType:'nsis'};valid=true;return true;
  }catch(error){refusalReason=error?.reason||'unknown';return false;}
 }
 return Object.freeze({target,check,details(){if(!selected||!valid)throw Error('Update package unavailable');return Object.freeze({packageType:selected.packageType,...(selected.startup?{startup:selected.startup}:{})});},get reason(){return refusalReason;}});
}
module.exports={runtimeTarget,createEligibility};
