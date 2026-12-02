// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// Every shell script or stylesheet that desktop/index.html loads from the app root must be on the eoapp:// allowlist,
// otherwise the page silently runs without it (office-alert.js was missed once).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../../desktop');
test('every root-level file loaded by index.html is served by the desktop protocol',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),resources=fs.readFileSync(path.join(root,'resources.cjs'),'utf8');
 const files=[...html.matchAll(/(?:src|href)="(\/[^"/]+\.(?:js|css))"/g)].map(match=>match[1]);
 assert(files.includes('/office-alert.js')&&files.includes('/renderer.js'));
 for(const file of files){assert(resources.includes("'"+file+"'"),file+' is loaded by index.html but not served');assert(fs.existsSync(path.join(root,file)),file+' is missing');}
});
