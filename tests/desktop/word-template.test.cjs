// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const formats=require('../../desktop/formats.cjs'),{readMetadata}=require('../../desktop/package-guard.cjs');
const {word,marker,template,regular}=require('./fixtures/word-template.cjs');
test('Word template export accepts typed stored and deflated DOTX, not a renamed DOCX',()=>{
 for(const method of [0,8]){const bytes=word({method});assert.deepEqual(formats.output(bytes,'dotx'),bytes);}
 assert.throws(()=>formats.output(word({mime:regular,note:`<!-- <Override PartName="/word/document.xml" ContentType="${template}"/> -->`}),'dotx'),/Invalid Word template output/);
 assert.throws(()=>formats.output(word({includeWordPart:false}),'dotx'),/Invalid Word template output/);
});
async function convert(create,input,from,to){
 const mod=await create({noInitialRun:true,print(){},printErr(){}}),fs=mod.FS;
 for(const folder of ['/work','/tmp/conversion','/fonts'])fs.mkdirTree(folder);
 const source='/work/input.'+from,destination='/work/output.'+to;
 fs.writeFile(source,input);
 fs.writeFile('/task.xml',`<TaskQueueDataConvert><m_sFileFrom>${source}</m_sFileFrom><m_sFileTo>${destination}</m_sFileTo><m_nFormatFrom>${formats.codes[from]||8193}</m_nFormatFrom><m_nFormatTo>${formats.codes[to]||8193}</m_nFormatTo><m_bIsNoBase64>true</m_bIsNoBase64><m_sTempDir>/tmp/conversion</m_sTempDir><m_sFontDir>/fonts</m_sFontDir></TaskQueueDataConvert>`);
 let status;
 try{status=mod.callMain(['/task.xml']);}catch(error){if(typeof error.status!=='number')throw error;status=error.status;}
 assert.equal(status,0,from+' → '+to);
 return fs.readFile(destination);
}
const runtime=process.env.EO_X2T_RELEASE;
test('real x2t exports the editor snapshot as a typed template and reopens it as DOCX',{skip:!runtime},async()=>{
 const create=require(path.resolve(runtime,'x2t.js'));
 const doct=await convert(create,word({mime:regular}),'docx','doct');
 const dotx=formats.output(await convert(create,doct,'doct','dotx'),'dotx');
 assert(readMetadata(dotx,'[Content_Types].xml').includes(template));
 const docx=Buffer.from(await convert(create,dotx,'dotx','docx'));
 assert(readMetadata(docx,'[Content_Types].xml').includes(regular));
 assert(readMetadata(docx,'word/document.xml').includes(marker));
});
