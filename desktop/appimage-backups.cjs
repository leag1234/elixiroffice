// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
// A stale update backup: hidden file whose name ends with ".eo-backup-" plus 32
// lowercase hex chars (the nested "..x.eo-backup-a.eo-backup-b" form matches too).
const BACKUP_NAME=/^\..*\.eo-backup-[0-9a-f]{32}$/;
function isBackupBasename(name){return typeof name==='string'&&BACKUP_NAME.test(name);}
function runningAppImage({platform=process.platform,packaged=false,appImage=process.env.APPIMAGE,snap=process.env.SNAP,flatpak=process.env.FLATPAK_ID}={}){
 if(platform!=='linux'||!packaged||typeof appImage!=='string'||!path.isAbsolute(appImage)||snap||flatpak)return null;
 return appImage;
}
// Delete stale backups next to the running AppImage. Never follows symlinks,
// never recurses, never touches the running file; failures are silent.
async function removeStaleBackups({appImage,io=fs,uid=process.getuid?.(),log=async()=>{}}={}){
 const removed=[];
 try{
  if(typeof appImage!=='string'||!path.isAbsolute(appImage)||isBackupBasename(path.basename(appImage)))return removed;
  const dir=path.dirname(appImage),names=await io.readdir(dir);
  // An update being installed holds a ".eo-update-*.lease" lock next to the AppImage: its backup is live.
  if(names.some(name=>/^\.eo-update-[0-9a-f]{32}\.lease$/.test(name)))return removed;
  for(const name of names){
   try{
    if(!isBackupBasename(name))continue;
    const file=path.join(dir,name),s=await io.lstat(file);
    if(!s.isFile()||s.isSymbolicLink()||s.uid!==uid||s.nlink!==1||file===appImage)continue;
    await io.unlink(file);removed.push(name);
   }catch{}
  }
 }catch(error){await log('appimage-backup-cleanup-failure');}
 return removed;
}
function execTarget(line){
 const value=line.slice(line.indexOf('=')+1).trim();
 const first=value.split(/\s+/)[0]||'';
 if(first.length>=2&&first.startsWith('"')&&first.endsWith('"'))return first.slice(1,-1);
 return first;
}
// Remove menu entries whose Exec target is a backup file that no longer exists.
async function removeStaleDesktopEntries({home=process.env.HOME,env=process.env,io=fs,uid=process.getuid?.(),log=async()=>{}}={}){
 const removed=[];
 try{
  const dataHome=typeof env.XDG_DATA_HOME==='string'&&env.XDG_DATA_HOME?env.XDG_DATA_HOME:path.join(home,'.local','share');
  const dir=path.join(dataHome,'applications');
  for(const name of await io.readdir(dir)){
   try{
    if(!name.endsWith('.desktop'))continue;
    const file=path.join(dir,name),s=await io.lstat(file);
    if(!s.isFile()||s.isSymbolicLink()||s.uid!==uid)continue;
    const text=await io.readFile(file,'utf8');
    const line=text.split(/\r?\n/).find(row=>row.startsWith('Exec='));
    if(!line)continue;
    const target=execTarget(line);
    if(!target||!isBackupBasename(path.basename(target)))continue;
    if(await io.lstat(target).then(()=>true,()=>false))continue;
    await io.unlink(file);removed.push(name);
   }catch{}
  }
 }catch(error){await log('appimage-backup-cleanup-failure');}
 return removed;
}
// Run the cleanup some time after the first editor window finished loading, so a
// broken new version never deletes its rollback before it has started.
function createScheduler({platform,packaged,appImage,snap,flatpak,home,env,io,uid,log,delayMs=60000,setTimeoutFn=setTimeout}={}){
 let armed=false,timer=null;
 function arm(){
  if(armed)return;armed=true;
  const running=runningAppImage({platform,packaged,appImage,snap,flatpak});
  if(!running||isBackupBasename(path.basename(running)))return;
  timer=setTimeoutFn(()=>{
   timer=null;
   void (async()=>{
    await removeStaleBackups({appImage:running,io,uid,log});
    await removeStaleDesktopEntries({home,env,io,uid,log});
   })();
  },delayMs);
  if(typeof timer?.unref==='function')timer.unref();
 }
 return {arm,disarm(){if(timer){clearTimeout(timer);timer=null;}}};
}
module.exports={isBackupBasename,runningAppImage,removeStaleBackups,removeStaleDesktopEntries,createScheduler};
