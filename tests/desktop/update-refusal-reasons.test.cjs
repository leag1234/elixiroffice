// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {fixture}=require('./fixtures/update-test-kit.cjs');
const {storeTest}=require('./fixtures/updater-platform.cjs');
const {createEligibility}=require('../../desktop/update-package.cjs');
const {createController}=require('../../desktop/update-controller.cjs');
const {createCache}=require('../../desktop/update-cache.cjs');
const {createCandidate}=require('../../desktop/update-candidate.cjs');
const {createTransport}=require('../../desktop/update-transport.cjs');
const {createAdapter,completeHandoff}=require('../../desktop/update-handoff.cjs');
const roots=[];
async function directory(){const p=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'eo-update-reasons-')));roots.push(p);return p;}
async function group(name){const groups=(await fs.readFile('/etc/group','utf8')).trim().split('\n');return groups.find(line=>line.split(':')[0]===name)?.split(':')[2];}
function image(){const b=Buffer.alloc(128);b.set([127,69,76,70,2,1,1]);b.set([65,73,2],8);b.writeUInt16LE(62,18);return b;}
async function appImage(kind){
 const dir=await directory(),file=path.join(dir,'app.AppImage'),appDir=path.join(dir,'mount'),execPath=path.join(appDir,'elixiroffice');
 await fs.mkdir(appDir);await fs.writeFile(execPath,'synthetic');await fs.writeFile(file,image(),{mode:0o755});
 if(kind==='read-only')await fs.chmod(file,0o444);
 if(kind==='parent')await fs.chmod(dir,0o777);
 if(kind==='private-parent'){await fs.chmod(dir,0o775);await fs.chown(dir,process.getuid(),process.getgid());}
 if(kind==='shared-parent'){const shared=await group('users');await fs.chmod(dir,0o775);try{await fs.chown(dir,process.getuid(),Number(shared));}catch{return null;}}
 return {dir,file,appDir,execPath};
}
async function reason(options){const source=createEligibility(options);assert.equal(await source.check(),false);return source.reason;}
test.after(async()=>{for(const p of roots)await fs.rm(p,{recursive:true,force:true});});

test('each eligibility refusal exposes its distinct reason',async()=>{
 const writable=await appImage();
 assert.equal(await reason({platform:'linux',arch:'x64',packaged:false,appImage:writable.file,appDir:writable.appDir,execPath:writable.execPath}),'not-packaged');
 assert.equal(await reason({platform:'darwin',arch:'x64',packaged:true}),'not-packaged');
 assert.equal(await reason({platform:'linux',arch:'arm64',packaged:true,appImage:writable.file,appDir:writable.appDir,execPath:writable.execPath}),'unsupported-arch');
 assert.equal(await reason({platform:'linux',arch:'x64',packaged:true,appImage:writable.file}),'appimage-env-missing');
 await fs.writeFile(path.join(writable.appDir,'not-elixiroffice'),'synthetic');
 assert.equal(await reason({platform:'linux',arch:'x64',packaged:true,appImage:writable.file,appDir:writable.appDir,execPath:path.join(writable.appDir,'not-elixiroffice')}),'appimage-path-mismatch');
 const readonly=await appImage('read-only');
 assert.equal(await reason({platform:'linux',arch:'x64',packaged:true,appImage:readonly.file,appDir:readonly.appDir,execPath:readonly.execPath}),'appimage-not-writable');
 const parent=await appImage('parent');
 assert.equal(await reason({platform:'linux',arch:'x64',packaged:true,appImage:parent.file,appDir:parent.appDir,execPath:parent.execPath}),'appimage-parent-not-owned');
 const privateParent=await appImage('private-parent');
 // Needs the user's private group in /etc/group (absent in build containers run with --user uid:gid); skipped otherwise.
 if(require('../../desktop/update-store.cjs').privateGroup(process.getgid()))assert.equal(await createEligibility({platform:'linux',arch:'x64',packaged:true,appImage:privateParent.file,appDir:privateParent.appDir,execPath:privateParent.execPath}).check(),true);
 const sharedParent=await appImage('shared-parent');
 // Needs membership of a shared group ('users') to build the case; skipped otherwise.
 if(sharedParent)assert.equal(await reason({platform:'linux',arch:'x64',packaged:true,appImage:sharedParent.file,appDir:sharedParent.appDir,execPath:sharedParent.execPath}),'appimage-parent-not-owned');
 const dir=await directory(),exe=path.join(dir,'ElixirOffice.exe'),uninstaller=path.join(dir,'Uninstall ElixirOffice.exe');
 await fs.writeFile(exe,'MZ synthetic');await fs.writeFile(uninstaller,'MZ synthetic');
 assert.equal(await reason({platform:'win32',arch:'x64',packaged:true,execPath:exe,security:{async installed(){return false;},async verify(){return true;}}}),'nsis-not-registered');
 assert.equal(await reason({platform:'win32',arch:'x64',packaged:true,execPath:exe,security:{async installed(){return true;},async verify(){return false;}}}),'folder-not-writable');
 await fs.unlink(uninstaller);await fs.symlink(exe,uninstaller);
 assert.equal(await reason({platform:'win32',arch:'x64',packaged:true,execPath:exe,security:{async installed(){return true;},async verify(){return true;}}}),'nsis-folder-mismatch');
});

test('Windows paths that only differ in case are the same folder; links and other folders are not',async()=>{
 const {samePath}=require('../../desktop/update-store.cjs');
 const real='C:\\Users\\a\\AppData\\Local\\Programs\\ElixirOffice';
 assert.equal(samePath(real,real.replace('ElixirOffice','elixiroffice'),'win32'),true);
 assert.equal(samePath(real,real+'2','win32'),false);
 assert.equal(samePath('/opt/ElixirOffice','/opt/elixiroffice','linux'),false);
 // A folder reached through a link is still refused.
 const dir=await directory(),target=path.join(dir,'target'),link=path.join(dir,'link');
 await fs.mkdir(target);await fs.symlink(target,link);
 for(const name of ['ElixirOffice.exe','Uninstall ElixirOffice.exe'])await fs.writeFile(path.join(target,name),'MZ synthetic');
 const security={async installed(){return true;},async verify(){return true;}};
 assert.equal(await reason({platform:'win32',arch:'x64',packaged:true,execPath:path.join(link,'ElixirOffice.exe'),security}),'nsis-folder-mismatch');
 assert.equal(await createEligibility({platform:'win32',arch:'x64',packaged:true,execPath:path.join(target,'ElixirOffice.exe'),security}).check(),true);
});

test('controller reports each failing prepare step once',async()=>{
 const notice=Object.freeze({version:'0.4.0',url:'https://github.com/leag1234/elixiroffice/releases/tag/v0.4.0'});
 const logged=[];
 const make=(options={})=>createController({version:'0.3.2',runtime:fixture().runtime,policy:options.policy||fixture().policy,eligible:options.eligible||(async()=>true),report:code=>{logged.push(code);},createSession:options.createSession,initial:{enabled:true,automatic:false}});
 const failing=make({createSession:async()=>({async prepare(){const error=Error('refused');error.reason='download';throw error;},dispose(){}})});
 await failing.offer(notice);await failing.request(notice.version);
 assert.deepEqual(logged,['update-refused-download']);failing.dispose();
});

storeTest('cache, transport, library, handoff and spawn failures expose their step reason',async()=>{
 const f=fixture(),dir=await directory(),root=path.join(dir,'cache'),c=createCandidate(f);
 const cache=createCache({...f,root,currentVersion:'0.3.2',now:()=>f.now});
 const first=await cache.begin(c),second=cache.begin(c),rejected=assert.rejects(second,error=>error.reason==='cache-lock');
 await rejected;await first.abort();
 const noSpace=createCache({...f,root,currentVersion:'0.3.2',now:()=>f.now,availableBytes:async()=>0});
 await assert.rejects(noSpace.begin(c),error=>error.reason==='cache-lock');
 const transport=createTransport({...f,now:()=>f.now,lookup:async()=>[]});
 await assert.rejects(transport.getCandidate(f.selectedTag),error=>error.reason==='candidate');
 const sink={write(){},finish(){},abort(){}};
 await assert.rejects(transport.download(c,sink),error=>error.reason==='download');
 const libraryBridge=require('../../desktop/update-library-bridge.cjs').createLibraryBridge({cache,provider:{candidateFor:()=>c},download:async()=>{const error=Error('download');error.reason='download';throw error;}});
 const updater={install(){}};libraryBridge.attach(updater,{baseCachePath:root});
 await assert.rejects(libraryBridge.download({updater,options:{updateInfoAndProvider:{info:{}},cancellationToken:null},candidate:c,execute(){}}),error=>error.reason==='download');
 const logged=[];const adapter=createAdapter({launch(){const error=Error('spawn');error.reason='spawn';throw error;}});
 assert.equal(await completeHandoff({adapter,barrier:async()=>true,revalidate:async()=>true,quit(){},restore:async()=>{},report:code=>{logged.push(code);}}),false);
 assert.deepEqual(logged,['update-refused-spawn']);
});
