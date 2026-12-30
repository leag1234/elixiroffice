// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'..','..','desktop','unified-titlebar.js'),'utf8');

// A read-only editor page: the header row is hidden and the ribbon tabs take its place.
function run(){
 let writes=0,tick;const classes=new Set(),frames=[];
 const style=()=>{const values=new Map();return {getPropertyValue:name=>values.get(name)||'',setProperty:(name,value)=>values.set(name,value)};};
 const box={left:10,right:110,top:0,width:100,height:32};
 const tabs={style:style(),getBoundingClientRect:()=>box,querySelectorAll:()=>[],contains:()=>false,
  classList:{add:name=>{writes++;classes.add(name)},contains:name=>classes.has(name)}};
 const page={body:{},head:{append(){}},getElementById:id=>id==='app-title'?{offsetHeight:0}:null,querySelector:()=>tabs,elementFromPoint:()=>null,
  createElement:()=>({}),defaultView:{location:{pathname:'/presentationeditor/'}}};
 const frame={contentDocument:page,getBoundingClientRect:()=>({left:0,top:0})},workspace={hidden:false,querySelector:()=>frame};
 const node=()=>({style:style(),classList:{add(){},toggle(){}},append(){},replaceChildren(){}});
 const document={body:node(),head:node(),createElement:node,querySelector:()=>frame,getElementById:id=>id==='workspace'?workspace:null};
 const window={document,innerWidth:1000,MutationObserver:class{observe(){}disconnect(){}},addEventListener(){},setInterval:fn=>{tick=fn},requestAnimationFrame:fn=>frames.push(fn),
  eoDesktop:{chromeMode:()=>({then:fn=>fn({macTitleBar:true,inset:80})})}};
 vm.runInNewContext(source,{window,document});
 // The interval asks for the next frame, as it does in the app.
 return {paint:()=>{tick();assert.equal(frames.length,1);frames.shift()();},writes:()=>writes,classes};
}

test('the ribbon tab row of a read-only document becomes the title row with a single class write',()=>{
 const page=run();
 for(let i=0;i<6;i++)page.paint();
 assert.ok(page.classes.has('eo-title-row'));
 assert.equal(page.writes(),1);
});

test('the scrolling tab list stays out of the drag area, which keeps a space of its own',()=>{
 const css=fs.readFileSync(path.join(__dirname,'..','..','desktop','tabs.css'),'utf8');
 assert.match(css,/\.unified #tabs\{[^}]*app-region:no-drag/);
 assert.match(css,/\.unified #drag-space\{[^}]*display:block;flex:1;min-width:32px;app-region:drag/);
});
