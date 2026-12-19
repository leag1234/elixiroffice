// SPDX-License-Identifier: AGPL-3.0-only
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const files=require('../../desktop/files.cjs');
test('atomic save preserves modes, rejects concurrent changes, and leaves original intact',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-files-'));
 try {
  const filename=path.join(dir,'public.docx');await fs.writeFile(filename,'PK original',{mode:0o664});
  await fs.chmod(filename,0o664); // Establish the fixture mode independently of the build host's umask.
  const fixtureMode=(await fs.stat(filename)).mode&0o777;
  if(process.platform==='win32') assert(fixtureMode&0o200,'Windows fixture must be writable');
  else assert.equal(fixtureMode,0o664);
  const original=await files.read(filename),bytes=Buffer.from('PK edited');
  const saved=await files.atomic(filename,bytes,original);
  assert.equal((await fs.stat(filename)).mode&0o777,fixtureMode);assert.equal((await fs.readFile(filename)).toString(),'PK edited');
  await fs.writeFile(filename,'PK external');
  await assert.rejects(files.atomic(filename,Buffer.from('PK stale'),saved),/changed on disk/);
  assert.equal((await fs.readFile(filename)).toString(),'PK external');
  assert.deepEqual(await fs.readdir(dir),['public.docx']);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});
test('symbolic links open their regular document targets but cannot overwrite through a link name',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-links-'));
 try{
  const original=path.join(dir,'original.docx'),link=path.join(dir,'link.docx');await fs.writeFile(original,'PK original');await fs.symlink(original,link);
  const opened=await files.read(link);
  assert.equal(opened.target,await fs.realpath(original));
  assert.equal(opened.hash,files.hash(Buffer.from('PK original')));
  await assert.rejects(files.atomic(link,Buffer.from('PK edited')),/regular file/);
  assert.equal((await fs.readFile(original)).toString(),'PK original');
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('a link is opened by its resolved extension and nested links resolve',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-link-formats-'));
 try{
  const text=path.join(dir,'notes.txt'),xlsxToText=path.join(dir,'document.xlsx');
  await fs.writeFile(text,'plain text');await fs.symlink(text,xlsxToText);
  const opened=await files.read(xlsxToText);
  assert.equal(opened.target,await fs.realpath(text));
  assert.equal(opened.hash,files.hash(Buffer.from('plain text')));

  const document=path.join(dir,'document.docx'),first=path.join(dir,'first.xlsx'),second=path.join(dir,'second.xlsx');
  await fs.writeFile(document,'PK document');await fs.symlink(document,first);await fs.symlink(first,second);
  const nested=await files.read(second);
  assert.equal(nested.target,await fs.realpath(document));
  assert.equal(nested.hash,files.hash(Buffer.from('PK document')));
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('broken links and links to directories are refused',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-bad-links-'));
 try{
  const missing=path.join(dir,'missing.docx'),broken=path.join(dir,'broken.docx');
  await fs.symlink(missing,broken);
  await assert.rejects(files.read(broken),error=>error.code==='ENOENT');

  const folder=path.join(dir,'folder.docx'),folderLink=path.join(dir,'folder-link.docx');
  await fs.mkdir(folder);await fs.symlink(folder,folderLink,process.platform==='win32'?'junction':'dir');
  await assert.rejects(files.read(folderLink),/regular document/);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});
test('unsupported format and oversized document rejected before exposing bytes',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-size-'));
 try {
  await assert.rejects(files.read(path.join(dir,'secret.exe')),/Unsupported/);
  const big=path.join(dir,'big.docx');const f=await fs.open(big,'w');await f.truncate(512*1024*1024+1);await f.close();
  await assert.rejects(files.read(big),/512 MiB/);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('a failed replacement retains a durable original backup',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-backup-')),rename=fs.rename;
 try{
  const target=path.join(dir,'public.docx');await fs.writeFile(target,'PK original');
  fs.rename=async(from,to)=>{if(to===target)throw Object.assign(Error('Injected disk failure'),{code:'EIO'});return rename(from,to)};
  await assert.rejects(files.atomic(target,Buffer.from('PK edited')),/Original backup:/);
  assert.equal(await fs.readFile(target,'utf8'),'PK original');
  const entries=await fs.readdir(dir),backup=entries.find(name=>name.endsWith('.bak'));
  assert(backup);assert.equal(await fs.readFile(path.join(dir,backup),'utf8'),'PK original');assert(!entries.some(name=>name.endsWith('.tmp')));
 }finally{fs.rename=rename;await fs.rm(dir,{recursive:true,force:true})}
});
test('a concurrent edit after copying the backup is preserved',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-race-')),copy=fs.copyFile;
 try{
  const target=path.join(dir,'public.docx');await fs.writeFile(target,'PK original');
  fs.copyFile=async(from,to,flags)=>{await copy(from,to,flags);if(from===target)await fs.writeFile(target,'PK external')};
  await assert.rejects(files.atomic(target,Buffer.from('PK edited')),/changed before replacement.*Original backup:/);
  assert.equal(await fs.readFile(target,'utf8'),'PK external');
  const backup=(await fs.readdir(dir)).find(name=>name.endsWith('.bak'));
  assert.equal(await fs.readFile(path.join(dir,backup),'utf8'),'PK original');
 }finally{fs.copyFile=copy;await fs.rm(dir,{recursive:true,force:true})}
});

test('a refused backup copy falls back to a manual byte copy on mounts that reject chmod',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-copyfallback-')),copy=fs.copyFile;
 const events=[];files.setDiagnostics(event=>events.push(event));
 try{
  const target=path.join(dir,'public.docx');await fs.writeFile(target,'PK original');
  fs.copyFile=async(from,to,flags)=>{if(from===target)throw Object.assign(Error('Injected mount refusal'),{code:'ENOTSUP'});return copy(from,to,flags)};
  const original=await files.read(target);
  const saved=await files.atomic(target,Buffer.from('PK edited'),original);
  assert.equal(await fs.readFile(target,'utf8'),'PK edited');
  assert.equal(saved.hash,files.hash(Buffer.from('PK edited')));
  assert.deepEqual(await fs.readdir(dir),['public.docx']);
  assert(events.some(event=>event.step==='backup-copy-fallback'&&event.outcome==='success'),JSON.stringify(events));
  assert(events.some(event=>event.step==='backup-copy'&&event.outcome==='failure'),JSON.stringify(events));
  // A non-tolerated copy error still fails the save and keeps the original.
  fs.copyFile=async(from,to,flags)=>{if(from===target)throw Object.assign(Error('Injected disk failure'),{code:'EIO'});return copy(from,to,flags)};
  await assert.rejects(files.atomic(target,Buffer.from('PK stale'),saved),/Injected disk failure/);
  assert.equal(await fs.readFile(target,'utf8'),'PK edited');
 }finally{fs.copyFile=copy;files.setDiagnostics(null);await fs.rm(dir,{recursive:true,force:true})}
});
test('a linked destination folder is resolved once and saved through its canonical path',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-folders-'));
 try{
  const actual=path.join(dir,'actual'),linked=path.join(dir,'linked');await fs.mkdir(actual);
  const document=path.join(actual,'public.docx');await fs.writeFile(document,'PK original');
  await fs.symlink(actual,linked,process.platform==='win32'?'junction':'dir');
  const saved=await files.atomic(path.join(linked,'public.docx'),Buffer.from('PK edited'));
  assert.equal((await fs.readFile(document)).toString(),'PK edited');
  assert.equal(saved.target,await fs.realpath(document));
  assert.deepEqual((await fs.readdir(actual)).sort(),['public.docx']);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('a replacement between selection and open cannot return another file',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-open-race-')),open=fs.open;
 const target=path.join(dir,'public.docx'),retained=path.join(dir,'retained.docx');
 try{
  await fs.writeFile(target,'PK selected');
  fs.open=async(filename,...args)=>{
   if(filename===target){await fs.rename(target,retained);await fs.writeFile(target,'PK replacement')}
   return open(filename,...args);
  };
  await assert.rejects(files.read(target),/changed during open/);
  assert.equal(await fs.readFile(retained,'utf8'),'PK selected');
  assert.equal(await fs.readFile(target,'utf8'),'PK replacement');
 }finally{fs.open=open;await fs.rm(dir,{recursive:true,force:true})}
});

test('locked or inaccessible replacement reports recovery and preserves original/backup',async()=>{
 const rename=fs.rename;
 for(const code of ['EPERM','EBUSY']) {
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-locked-'));
  try {
   const target=path.join(dir,'public.docx');await fs.writeFile(target,'PK original');
   fs.rename=async(from,to)=>{if(to===target)throw Object.assign(Error('Replacement refused'),{code});return rename(from,to)};
   const error=await files.atomic(target,Buffer.from('PK edited')).then(()=>assert.fail('Replacement must fail'),error=>error);
   assert.equal(error.code,code);assert.match(error.message,/may be open.*permission.*Save As.*Original backup:/);
   assert.equal(await fs.readFile(target,'utf8'),'PK original');
   const backup=(await fs.readdir(dir)).find(name=>name.endsWith('.bak'));
   assert(backup);assert(error.message.includes(path.join(dir,backup)));
   assert.equal(await fs.readFile(path.join(dir,backup),'utf8'),'PK original');
   assert(!(await fs.readdir(dir)).some(name=>name.endsWith('.tmp')));
  }finally{fs.rename=rename;await fs.rm(dir,{recursive:true,force:true})}
 }
});

test('a volume that refuses chmod (mounted NTFS/FAT) still saves; other chmod errors still fail',{skip:process.platform==='win32'},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-chmod-')),open=fs.open;
 const target=path.join(dir,'sheet.xlsx');
 let code='EPERM';
 try{
  await fs.writeFile(target,'PK original');
  fs.open=async(...args)=>{const handle=await open(...args);if(String(args[0]).endsWith('.tmp'))handle.chmod=async()=>{const error=Error('operation not permitted');error.code=code;throw error};return handle;};
  const before=await files.read(target);
  await files.atomic(target,new TextEncoder().encode('PK saved'),before);
  assert.equal(await fs.readFile(target,'utf8'),'PK saved');
  code='EIO';
  const again=await files.read(target);
  await assert.rejects(files.atomic(target,new TextEncoder().encode('PK lost'),again));
  assert.equal(await fs.readFile(target,'utf8'),'PK saved');
 }finally{fs.open=open;await fs.rm(dir,{recursive:true,force:true})}
});

test('a GVfs-style mount where the removed backup name still collides saves via a fresh backup name',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-gvfs-')),copy=fs.copyFile,open=fs.open,unlink=fs.unlink;
 const events=[];files.setDiagnostics(event=>events.push(event));
 try{
  const target=path.join(dir,'public.docx');await fs.writeFile(target,'PK original');
  let partial=null;
  // copyFile creates the backup, then fails on fchmod (ENOTSUP); the removed name
  // stays visible to an exclusive create (EEXIST), as on a GVfs mount.
  fs.copyFile=async(from,to,flags)=>{if(from===target){await copy(from,to,flags);partial=to;throw Object.assign(Error('Injected fchmod refusal'),{code:'ENOTSUP'});}return copy(from,to,flags)};
  fs.unlink=async(name,...args)=>{if(name===partial)partial='unlinked:'+name;return unlink(name,...args)};
  fs.open=async(name,...args)=>{
   if(name===partial&&args[0]==='wx')throw Object.assign(Error('Injected stale-name collision'),{code:'EEXIST'});
   return open(name,...args);
  };
  const original=await files.read(target);
  const saved=await files.atomic(target,Buffer.from('PK edited'),original);
  assert.equal(await fs.readFile(target,'utf8'),'PK edited');
  assert.equal(saved.hash,files.hash(Buffer.from('PK edited')));
  assert.deepEqual(await fs.readdir(dir),['public.docx']);
  assert(events.some(event=>event.step==='backup-copy'&&event.code==='ENOTSUP'&&event.outcome==='failure'),JSON.stringify(events));
  assert(events.some(event=>event.step==='backup-copy-fallback'&&event.outcome==='success'),JSON.stringify(events));
 }finally{fs.copyFile=copy;fs.open=open;fs.unlink=unlink;files.setDiagnostics(null);await fs.rm(dir,{recursive:true,force:true})}
});

test('text and CSV files decode like Excel when opened',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-text-'));
 try{
  const csv=Buffer.from([0x54,0xf4,0x6c,0x65,0x3b,0xc9,0x70,0x61,0x69,0x73,0x73,0x65,0x75,0x72,0x0d,0x0a]);
  await fs.writeFile(path.join(dir,'cad.csv'),csv);
  const read=await files.read(path.join(dir,'cad.csv'));
  assert.deepEqual(read.bytes,Buffer.from('Tôle;Épaisseur\r\n','utf8'));
  assert.equal(read.hash,files.hash(csv));
  const utf8=Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),Buffer.from('Tôle','utf8')]);
  await fs.writeFile(path.join(dir,'bom.csv'),utf8);
  assert.deepEqual((await files.read(path.join(dir,'bom.csv'))).bytes,utf8);
  const utf16=Buffer.concat([Buffer.from([0xff,0xfe]),Buffer.from('Tôle','utf16le')]);
  await fs.writeFile(path.join(dir,'unicode.csv'),utf16);
  assert.deepEqual((await files.read(path.join(dir,'unicode.csv'))).bytes,Buffer.from('Tôle','utf8'));
  await fs.writeFile(path.join(dir,'note.md'),Buffer.from([0xf4]));
  await assert.rejects(files.read(path.join(dir,'note.md')),/Text documents must use UTF-8/);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('legacy code page follows the locale language',()=>{
 assert.equal(files.systemCodePage('fr-FR'),'windows-1252');
 assert.equal(files.systemCodePage('pl_PL.UTF-8'),'windows-1250');
 assert.equal(files.systemCodePage('ru'),'windows-1251');
 assert.equal(files.systemCodePage('zh-TW'),'big5');
 assert.equal(files.systemCodePage('zh-CN'),'gbk');
 assert.equal(files.systemCodePage('ar-EG'),'windows-1256');
 assert.equal(files.systemCodePage('pt-BR'),'windows-1252');
});
