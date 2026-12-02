// SPDX-License-Identifier: AGPL-3.0-only
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const files=require('../../desktop/files.cjs');
test('a new document gets the OS default permissions (umask applied), an existing file keeps its mode',{skip:process.platform==='win32'},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-mode-'));
 const previous=process.umask(0o022);
 try {
  const fresh=path.join(dir,'new.docx');
  await files.atomic(fresh,Buffer.from('PK new'));
  assert.equal((await fs.stat(fresh)).mode&0o777,0o644);
  process.umask(0o077);
  const privateFresh=path.join(dir,'private.docx');
  await files.atomic(privateFresh,Buffer.from('PK private'));
  assert.equal((await fs.stat(privateFresh)).mode&0o777,0o600);
  const existing=path.join(dir,'existing.docx');
  await fs.writeFile(existing,'PK original',{mode:0o640});
  await fs.chmod(existing,0o640); // Establish the fixture mode independently of the build host umask.
  const original=await files.read(existing);
  await files.atomic(existing,Buffer.from('PK edited'),original);
  assert.equal((await fs.stat(existing)).mode&0o777,0o640);
  assert.equal((await fs.readFile(existing)).toString(),'PK edited');
 }finally{process.umask(previous);await fs.rm(dir,{recursive:true,force:true})}
});
test('app-owned files written with private access stay 0600 whatever the umask',{skip:process.platform==='win32'},async()=>{
 const fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),files=require('../../desktop/files.cjs');
 const root=await fsp.mkdtemp(path.join(os.tmpdir(),'eo-private-mode-')),old=process.umask(0o022);
 try{
  const target=path.join(root,'desktop-settings.json');
  await files.atomic(target,Buffer.from('{}'),undefined,undefined,'private');
  assert.equal((await fsp.stat(target)).mode&0o777,0o600);
 }finally{process.umask(old);await fsp.rm(root,{recursive:true,force:true});}
});
