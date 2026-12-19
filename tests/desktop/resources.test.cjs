// SPDX-License-Identifier: AGPL-3.0-only
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {response,ORIGIN}=require('../../desktop/resources.cjs');
test('only bundle resources and GET/HEAD can be served, wasm MIME and CSP preserved',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-resources-'));
 try{
  await fs.mkdir(path.join(dir,'sdkjs'),{recursive:true});await fs.writeFile(path.join(dir,'sdkjs/test.wasm'),'wasm');
  const url=ORIGIN+'/example/local-assets/sdkjs/test.wasm';
  const r=await response(new Request(url),dir,dir);assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'application/wasm');assert.match(r.headers.get('content-security-policy'),/object-src 'none'/);
  assert.equal((await response(new Request(url,{method:'POST'}),dir,dir)).status,403);
  assert.equal((await response(new Request('https://example.com/sdkjs/test.wasm'),dir,dir)).status,403);
  assert.equal((await response(new Request(ORIGIN+'/example/local-assets/sdkjs/%2e%2e%2fsecret'),dir,dir)).status,403);
  assert.equal((await response(new Request(ORIGIN+'/etc/passwd'),dir,dir)).status,404);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('native file transport serves only manifest assets and retains bytes and HEAD headers',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-native-'));
 try{
  await fs.writeFile(path.join(dir,'desktop-manifest.json'),JSON.stringify({files:{'sdkjs/test.wasm':{bytes:4}}}));
  const calls=[],handler=await require('../../desktop/resources.cjs').createHandler(dir,dir,async url=>{calls.push(url);return new Response('wasm')});
  const url=ORIGIN+'/example/local-assets/sdkjs/test.wasm';
  const result=await handler(new Request(url));assert.equal(await result.text(),'wasm');assert.equal(result.headers.get('content-length'),'4');assert.equal(calls.length,1);
  const alias=await handler(new Request(ORIGIN+'/example/local-assets/sdkjs//test.wasm'));assert.equal(await alias.text(),'wasm');
  const head=await handler(new Request(url,{method:'HEAD'}));assert.equal(await head.text(),'');assert.equal(head.headers.get('content-length'),'4');
  const before=calls.length;assert.equal((await handler(new Request(ORIGIN+'/example/local-assets/sdkjs/unlisted.js'))).status,404);assert.equal(calls.length,before);
  assert.equal((await handler({url:ORIGIN.replace('://','://attacker@')+'/index.html',method:'GET'})).status,403);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('Help files are served from the archive, other files from the folder',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-help-'));
 try{
  const {createHandler,hasAsset}=require('../../desktop/resources.cjs'),page='web-apps/apps/documenteditor/main/resources/help/fr/index.htm';
  const manifest={files:{'web-apps/apps/documenteditor/main/app.js':{bytes:2},'help.asar':{bytes:9}},packed:{archive:'help.asar',files:{[page]:4}}};
  await fs.writeFile(path.join(dir,'desktop-manifest.json'),JSON.stringify(manifest));
  const calls=[],handler=await createHandler(dir,dir,async url=>{calls.push(url);return new Response('Aide')});
  const result=await handler(new Request(ORIGIN+'/example/local-assets/'+page));
  assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),'text/html');assert.equal(result.headers.get('content-length'),'4');
  assert(calls[0].endsWith('/help.asar/'+page),calls[0]);
  await handler(new Request(ORIGIN+'/example/local-assets/web-apps/apps/documenteditor/main/app.js'));assert(!calls[1].includes('help.asar'));
  assert.equal((await handler(new Request(ORIGIN+'/example/local-assets/'+page.replace('index','missing')))).status,404);
  assert.equal((await handler(new Request(ORIGIN+'/example/local-assets/help.asar'))).status,404);
  assert.equal(hasAsset(manifest,page),true);assert.equal(hasAsset(manifest,page.replace('/fr/','/ja/')),false);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('picked media transport serves only tokenized files and rejects arbitrary paths',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-media-'));
 try{
  const media=await fs.mkdtemp(path.join(os.tmpdir(),'eo-desktop-media-file-'));
  const filename=path.join(media,'sample.mp4');await fs.writeFile(filename,'video');
  const files=new Map([['token',filename]]);
  const url=ORIGIN+'/media/token';
  const result=await response(new Request(url),dir,dir,null,files);
  assert.equal(result.status,200);assert.equal(result.headers.get('content-type'),'video/mp4');assert.equal(await result.text(),'video');
  assert.equal((await response(new Request(url,{method:'POST'}),dir,dir,null,files)).status,403);
  assert.equal((await response(new Request(ORIGIN+'/media/missing'),dir,dir,null,files)).status,404);
  assert.equal((await response(new Request(ORIGIN+'/media/'+encodeURIComponent('/etc/passwd')),dir,dir,null,files)).status,404);
  assert.equal((await response(new Request(ORIGIN+'/media/token'),dir,dir,null,new Map())).status,404);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('thesaurus byte ranges stream exact slices, clamp ends, support suffix and reject invalid ranges',async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'eo-range-'));
 try{
  await fs.mkdir(path.join(dir,'dictionaries/en_US'),{recursive:true});
  await fs.writeFile(path.join(dir,'dictionaries/en_US/test.dat'),'0123456789');
  const url=ORIGIN+'/example/local-assets/dictionaries/en_US/test.dat';
  for(const [value,wanted,contentRange] of [['bytes=2-5','2345','bytes 2-5/10'],['bytes=8-999','89','bytes 8-9/10'],['bytes=-3','789','bytes 7-9/10'],['bytes=7-','789','bytes 7-9/10']]){
   const r=await response(new Request(url,{headers:{Range:value}}),dir,dir);
   assert.equal(r.status,206);assert.equal(await r.text(),wanted);assert.equal(r.headers.get('content-range'),contentRange);assert.equal(r.headers.get('content-length'),String(wanted.length));
  }
  for(const value of ['bytes=10-','bytes=4-2','bytes=-0','bytes=1-2,4-5','bytes=9007199254740993-','units=0-2']){
   const r=await response(new Request(url,{headers:{Range:value}}),dir,dir);assert.equal(r.status,416);assert.equal(r.headers.get('content-range'),'bytes */10');
  }
  const head=await response(new Request(url,{method:'HEAD',headers:{Range:'bytes=2-5'}}),dir,dir);assert.equal(head.status,200);assert.equal(await head.text(),'');assert.equal(head.headers.get('content-length'),'10');
  await fs.symlink('/etc/passwd',path.join(dir,'dictionaries/en_US/link.dat'));
  assert.equal((await response(new Request(url.replace('test.dat','link.dat'),{headers:{Range:'bytes=0-3'}}),dir,dir)).status,403);
 }finally{await fs.rm(dir,{recursive:true,force:true})}
});

test('ordinary resource transport retains its native network session',async()=>{
 const {createFileFetch}=require('../../desktop/resources.cjs');
 let calls=0;
 const net={fetch:async function(url){assert.equal(this,net);calls++;return new Response(url)}};
 const fetch=createFileFetch({net,session:{fromPartition(){throw Error('Ordinary transport must remain unchanged')}},capture:false,identity:'public'});
 assert.equal(await (await fetch('file:///public.wasm')).text(),'file:///public.wasm');assert.equal(calls,1);
});
test('capture resource transport uses an uncached memory session and never falls back to the persistent default',async()=>{
 const {createFileFetch}=require('../../desktop/resources.cjs');
 const partitions=[],calls=[];let reject=false;
 const isolated={fetch:async function(url){assert.equal(this,isolated);calls.push(url);if(reject)throw Error('Injected capture fetch failure');return new Response('public')}};
 const fetch=createFileFetch({net:{fetch(){throw Error('Persistent default transport forbidden')}},session:{fromPartition(name,options){partitions.push({name,options});return isolated}},capture:true,identity:'public'});
 assert.equal(partitions.length,1);assert(!partitions[0].name.startsWith('persist:'));assert.equal(partitions[0].options.cache,false);
 assert.equal(await (await fetch('file:///public.wasm')).text(),'public');
 assert.throws(()=>fetch('https://example.invalid/blocked'),/file transport/);assert.equal(calls.length,1);
 reject=true;await assert.rejects(fetch('file:///unavailable.wasm'),/Injected capture fetch failure/);
 assert.equal(calls.length,2);
});
