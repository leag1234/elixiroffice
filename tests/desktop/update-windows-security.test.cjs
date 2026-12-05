// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const network=require('./fixtures/deny-update-network.cjs')();
const {createWindowsSecurity}=require('../../desktop/update-windows-security.cjs');
test.after(()=>assert.equal(network.calls,0));
test('native ACL and durable move use fixed encoded source and data-only paths',async()=>{
 const calls=[],security=createWindowsSecurity({platform:'win32',systemRoot:'C:\\Windows',execFileSync(...args){calls.push(args);return 'OK';}});
 const secretPath='C:\\Users\\Synthetic\\quote\';$(echo danger)';assert.equal(await security.verify(secretPath,true),true);
 assert.equal(await security.replace(secretPath,secretPath+'-dest'),true);
 for(const [exe,args,options]of calls){assert.equal(exe,'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.deepEqual(args.slice(0,3),['-NoProfile','-NonInteractive','-EncodedCommand']);
  const source=Buffer.from(args[3],'base64').toString('utf16le');assert(!source.includes(secretPath));assert(source.includes('GetAccessRules')||source.includes('MoveFileEx'));
  assert.equal(options.shell,false);assert.equal(options.timeout,15000);assert.equal(options.maxBuffer,8192);assert(!('PATH' in options.env));assert(!('OPENAI_API_KEY' in options.env));}
 assert.equal(calls[0][2].env.EO_UPDATE_SOURCE,secretPath);
});
test('native security failure, noisy output and unsupported host fail closed',async()=>{
 for(const result of ['NO','OK\nunexpected']){const s=createWindowsSecurity({platform:'win32',systemRoot:'C:\\Windows',execFileSync:()=>result});assert.equal(await s.verify('C:\\safe',true),false);}
 const s=createWindowsSecurity({platform:'win32',systemRoot:'C:\\Windows',execFileSync(){throw Error('private path');}});assert.equal(await s.verify('C:\\safe',true),false);
 assert.throws(()=>createWindowsSecurity({platform:'linux'}));assert.throws(()=>createWindowsSecurity({platform:'win32',systemRoot:'relative'}));
});
test('NSIS registration checks only the pinned product GUID and exact install/uninstall paths',async()=>{
 const calls=[],s=createWindowsSecurity({platform:'win32',systemRoot:'C:\\Windows',execFileSync(exe,args,options){calls.push({source:Buffer.from(args[3],'base64').toString('utf16le'),options});return 'OK';}});
 assert.equal(await s.installed('C:\\Users\\Synthetic\\ElixirOffice'),true);
 const source=calls[0].source;
 assert(source.includes('5fa5daf2-a61b-5cb4-8b40-2391c8734adc'));
 assert(source.includes("Software\\5fa5daf2-a61b-5cb4-8b40-2391c8734adc"));
 assert(!source.includes('GetSubKeyNames'),'Never enumerate unrelated installed applications');
 assert(source.includes('InstallLocation'));assert(source.includes('UninstallString'));
 assert(!source.includes('C:\\Users\\Synthetic'));assert.equal(calls[0].options.env.EO_UPDATE_SOURCE,'C:\\Users\\Synthetic\\ElixirOffice');
 const {createRequire}=require('node:module'),path=require('node:path'),load=createRequire(path.resolve(__dirname,'../../desktop/package.json')),{UUID}=load('builder-util-runtime'),pkg=load('./package.json');
 assert.equal(UUID.v5(pkg.build.appId,UUID.parse('50e065bc-3134-11e6-9bab-38c9862bdaf3')),'5fa5daf2-a61b-5cb4-8b40-2391c8734adc');
 assert(!pkg.build.nsis.guid,'A configured NSIS GUID requires explicit eligibility migration');
});
test('NSIS DisplayName accepts the electron-builder product-plus-version form (issue 74)',async()=>{
 let source='';const s=createWindowsSecurity({platform:'win32',systemRoot:'C:\\Windows',execFileSync(exe,args){source=Buffer.from(args[3],'base64').toString('utf16le');return 'OK';}});
 await s.installed('C:\\Users\\Synthetic\\ElixirOffice');
 assert(!source.includes("'DisplayName') -ceq"),'exact DisplayName match rejects every default installation');
 const m=/-cmatch '([^']+)'/.exec(source);assert(m,'DisplayName regex present');const re=new RegExp(m[1]);
 for(const ok of ['ElixirOffice','ElixirOffice 0.9.7','ElixirOffice 0.9.3-rc.90'])assert(re.test(ok),ok);
 for(const bad of ['elixiroffice 0.9.7','ElixirOffice Evil','OtherApp 0.9.7','ElixirOffice 1.0 x','ElixirOffice  1'])assert(!re.test(bad),bad);
});

test('VERIFY accepts any allowed owner SID, not only the current user (issue 122)',async()=>{
 let source='';const s=createWindowsSecurity({platform:'win32',systemRoot:'C:\\Windows',execFileSync(exe,args){source=Buffer.from(args[3],'base64').toString('utf16le');return 'OK';}});
 await s.verify('C:\\Users\\Synthetic\\ElixirOffice');
 assert(source.includes("$allowed=@($sid,'S-1-5-18','S-1-5-32-544','S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464')"),'allowed owner list present');
 assert(source.includes('$allowed -notcontains $acl.GetOwner([Security.Principal.SecurityIdentifier]).Value'),'owner rule uses the allowed list');
 assert(!source.includes('GetOwner([Security.Principal.SecurityIdentifier]).Value -ne $sid'),'owner rule no longer compares only to the current user');
});

test('VERIFY accepts read-only access for other SIDs on all-users installs (issues 122 and 74)',async()=>{
 let source='';const s=createWindowsSecurity({platform:'win32',systemRoot:'C:\\Windows',execFileSync(exe,args){source=Buffer.from(args[3],'base64').toString('utf16le');return 'OK';}});
 await s.verify('C:\\Program Files\\ElixirOffice');
 assert(source.includes("'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464'"),'TrustedInstaller is an allowed owner');
 assert(source.includes('$write=0x500D0156'),'write-capable rights mask is present');
 // The mask must cover every right that lets another account change the installation: write data, append,
 // write extended attributes, delete children, write attributes, delete, change permissions, take ownership,
 // GENERIC_ALL and GENERIC_WRITE.
 const mask=Number(source.match(/\$write=(0x[0-9A-Fa-f]+);/)[1]);
 for(const bit of [0x2,0x4,0x10,0x40,0x100,0x10000,0x40000,0x80000,0x10000000,0x40000000])assert.equal(mask&bit,bit,'write-capable bit 0x'+bit.toString(16)+' is checked');
 assert.equal(mask&0x1200a9,0,'read and execute rights stay accepted');
 assert(source.includes('([int]$r.FileSystemRights -band $write)'),'rights are checked numerically');
 assert(source.includes("$r.IdentityReference.Value -eq 'S-1-3-0' -and $r.PropagationFlags.ToString().Contains('InheritOnly')"),'inherit-only CREATOR OWNER exception is present');
 assert(!source.includes('$allowed -notcontains $r.IdentityReference.Value'),'read-only SIDs are not rejected solely by identity');
});
