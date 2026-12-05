// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {isBackupBasename,runningAppImage,removeStaleBackups,removeStaleDesktopEntries,createScheduler}=require('../../desktop/appimage-backups.cjs');
const {createEligibility}=require('../../desktop/update-package.cjs');
const roots=[];
const HEX='0123456789abcdef0123456789abcdef';
async function directory(){const p=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'eo-appimage-backups-')));roots.push(p);return p;}
function image(){const b=Buffer.alloc(128);b.set([127,69,76,70,2,1,1]);b.set([65,73,2],8);b.writeUInt16LE(62,18);return b;}
test.after(async()=>{for(const p of roots)await fs.rm(p,{recursive:true,force:true});});
test('backup name pattern matches plain and nested backups only',()=>{
 assert.equal(isBackupBasename('.ElixirOffice.AppImage.eo-backup-'+HEX),true);
 assert.equal(isBackupBasename('..ElixirOffice.AppImage.eo-backup-'+HEX+'.eo-backup-'+HEX),true);
 assert.equal(isBackupBasename('ElixirOffice.AppImage'),false);
 assert.equal(isBackupBasename('.eo-backup-'+HEX),false);
 assert.equal(isBackupBasename('.x.eo-backup-'+HEX.toUpperCase()),false);
 assert.equal(isBackupBasename('.x.eo-backup-'+HEX.slice(0,31)),false);
 assert.equal(isBackupBasename('.x.eo-backup-'+HEX+'x'),false);
});
test('runningAppImage only qualifies a packaged linux AppImage without snap/flatpak',()=>{
 assert.equal(runningAppImage({platform:'linux',packaged:true,appImage:'/opt/ElixirOffice.AppImage'}),'/opt/ElixirOffice.AppImage');
 assert.equal(runningAppImage({platform:'linux',packaged:true,appImage:'/opt/ElixirOffice.AppImage',snap:'/snap/x'}),null);
 assert.equal(runningAppImage({platform:'linux',packaged:true,appImage:'/opt/ElixirOffice.AppImage',flatpak:'org.x'}),null);
 assert.equal(runningAppImage({platform:'linux',packaged:false,appImage:'/opt/ElixirOffice.AppImage'}),null);
 assert.equal(runningAppImage({platform:'win32',packaged:true,appImage:'/opt/ElixirOffice.AppImage'}),null);
 assert.equal(runningAppImage({platform:'linux',packaged:true,appImage:'relative.AppImage'}),null);
});
test('removeStaleBackups deletes only matching stale backups',async()=>{
 const dir=await directory(),running=path.join(dir,'ElixirOffice.AppImage');
 const backup=path.join(dir,'.ElixirOffice.AppImage.eo-backup-'+HEX);
 const nested=path.join(dir,'..ElixirOffice.AppImage.eo-backup-'+HEX+'.eo-backup-'+HEX);
 const other=path.join(dir,'.other-hidden'),link=path.join(dir,'.link.eo-backup-'+HEX),linkTarget=path.join(dir,'target.bin'),sub=path.join(dir,'.sub.eo-backup-'+HEX);
 await fs.writeFile(running,'running');await fs.writeFile(backup,'old');await fs.writeFile(nested,'older');
 await fs.writeFile(other,'keep');await fs.writeFile(linkTarget,'keep');await fs.symlink(linkTarget,link);await fs.mkdir(sub);
 const removed=await removeStaleBackups({appImage:running,uid:process.getuid()});
 assert.deepEqual(removed.sort(),['.ElixirOffice.AppImage.eo-backup-'+HEX,'..ElixirOffice.AppImage.eo-backup-'+HEX+'.eo-backup-'+HEX].sort());
 for(const kept of [running,other,linkTarget,sub])assert.equal(await fs.lstat(kept).then(()=>true,false),true,'kept '+kept);
 assert.equal(await fs.lstat(link).then(s=>s.isSymbolicLink(),()=>false),true,'symlink kept');
});
test('removeStaleBackups keeps files of another owner and never runs from a backup',async()=>{
 const dir=await directory(),running=path.join(dir,'ElixirOffice.AppImage'),backup=path.join(dir,'.ElixirOffice.AppImage.eo-backup-'+HEX);
 await fs.writeFile(running,'running');await fs.writeFile(backup,'old');
 const otherUid=process.getuid()+1;
 assert.deepEqual(await removeStaleBackups({appImage:running,uid:otherUid}),[]);
 assert.equal(await fs.lstat(backup).then(()=>true,false),true,'foreign-owner backup kept');
 const fromBackup=path.join(dir,'.ElixirOffice.AppImage.eo-backup-'+HEX);
 assert.deepEqual(await removeStaleBackups({appImage:fromBackup,uid:process.getuid()}),[]);
 assert.equal(await fs.lstat(backup).then(()=>true,false),true,'no cleanup when running file is a backup');
});
test('removeStaleDesktopEntries removes only entries whose Exec target is a missing backup',async()=>{
 const home=await directory(),apps=path.join(home,'.local','share','applications'),dir=await directory();
 await fs.mkdir(apps,{recursive:true});
 const missing=path.join(dir,'.ElixirOffice.AppImage.eo-backup-'+HEX);
 const existing=path.join(dir,'.ElixirOffice.AppImage.eo-backup-'+HEX.slice(1));
 await fs.writeFile(existing,'still there');
 const good=path.join(dir,'ElixirOffice.AppImage');
 await fs.writeFile(good,'app');
 const write=(name,exec)=>fs.writeFile(path.join(apps,name),'[Desktop Entry]\nType=Application\nExec='+exec+'\n');
 await write('appimagekit_missing.desktop',missing);
 await write('appimagekit_quoted.desktop','"'+missing+'" --arg');
 await write('appimagekit_existing.desktop',existing);
 await write('appimagekit_normal.desktop',good);
 await write('not-a-desktop.txt','Exec='+missing);
 await fs.symlink(missing,path.join(apps,'appimagekit_link.desktop'));
 const removed=await removeStaleDesktopEntries({home,env:{},uid:process.getuid()});
 assert.deepEqual(removed.sort(),['appimagekit_missing.desktop','appimagekit_quoted.desktop']);
 for(const kept of ['appimagekit_existing.desktop','appimagekit_normal.desktop','not-a-desktop.txt'])assert.equal(await fs.lstat(path.join(apps,kept)).then(()=>true,false),true,'kept '+kept);
 assert.equal(await fs.lstat(path.join(apps,'appimagekit_link.desktop')).then(s=>s.isSymbolicLink(),()=>false),true,'symlink kept');
});
test('removeStaleDesktopEntries honours XDG_DATA_HOME',async()=>{
 const home=await directory(),xdg=await directory(),apps=path.join(xdg,'applications'),dir=await directory();
 await fs.mkdir(apps,{recursive:true});
 const missing=path.join(dir,'.x.eo-backup-'+HEX);
 await fs.writeFile(path.join(apps,'a.desktop'),'[Desktop Entry]\nExec='+missing+'\n');
 const removed=await removeStaleDesktopEntries({home,env:{XDG_DATA_HOME:xdg},uid:process.getuid()});
 assert.deepEqual(removed,['a.desktop']);
});
test('scheduler arms only for a packaged AppImage and runs after the delay',async()=>{
 const dir=await directory(),running=path.join(dir,'ElixirOffice.AppImage'),backup=path.join(dir,'.ElixirOffice.AppImage.eo-backup-'+HEX);
 await fs.writeFile(running,'running');await fs.writeFile(backup,'old');
 let fired=false;
 const scheduler=createScheduler({platform:'linux',packaged:true,appImage:running,home:dir,env:{},delayMs:5,setTimeoutFn:fn=>{fired=true;return setTimeout(fn,5);}});
 scheduler.arm();
 assert.equal(fired,true);
 await new Promise(resolve=>setTimeout(resolve,50));
 assert.equal(await fs.lstat(backup).then(()=>true).catch(()=>false),false,'backup removed after delay');
 const backupRunning=path.join(dir,'.ElixirOffice.AppImage.eo-backup-'+HEX);
 await fs.writeFile(backupRunning,'b');
 let armed=false;
 createScheduler({platform:'linux',packaged:true,appImage:backupRunning,home:dir,env:{},delayMs:5,setTimeoutFn:fn=>{armed=true;return setTimeout(fn,5);}}).arm();
 assert.equal(armed,false,'never arms when running file is a backup');
});
test('AppImage eligibility is false when the running file is a backup',async()=>{
 const dir=await directory(),file=path.join(dir,'.ElixirOffice.AppImage.eo-backup-'+HEX),appDir=path.join(dir,'mount'),execPath=path.join(appDir,'elixiroffice');
 await fs.mkdir(appDir);await fs.writeFile(execPath,'synthetic executable');await fs.writeFile(file,image(),{mode:0o755});
 const source=createEligibility({platform:'linux',arch:'x64',packaged:true,appImage:file,appDir,execPath});
 assert.equal(await source.check(),false);
 assert.throws(()=>source.details());
});

test('a pending update lease keeps every backup',async()=>{
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-appbak-lease-'));
 try{
  const app=path.join(dir,'ElixirOffice.AppImage'),backup=path.join(dir,'.ElixirOffice.AppImage.eo-backup-'+'a'.repeat(32));
  await fs.writeFile(app,'x');await fs.writeFile(backup,'y');await fs.writeFile(path.join(dir,'.eo-update-'+'b'.repeat(32)+'.lease'),'');
  const {removeStaleBackups}=require('../../desktop/appimage-backups.cjs');
  assert.deepEqual(await removeStaleBackups({appImage:app,uid:process.getuid()}),[]);
  assert.equal(await fs.readFile(backup,'utf8'),'y');
 }finally{await fs.rm(dir,{recursive:true,force:true});}
});
