// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const position=require('../../desktop/edit-location.js');

function word(lengths){
 const calls=[],callbacks={};let paragraph=1,run=0,offset=0;
 class ParaRun{
  constructor(length){this.length=length;}
  GetElementsCount(){return this.length}
 }
 const para={IsParagraph:()=>true,Content:lengths.map(length=>new ParaRun(length))};
 const doc={
  Content:[{IsParagraph:()=>false},para],GetDocPosType:()=>0,IsSelectionUse:()=>false,
  GetContentPosition:()=>[{Class:doc,Position:paragraph},{Class:para,Position:run},{Class:para.Content[run],Position:offset}],
  SetContentPosition(pos,depth,flag){
   assert.equal(depth,0);assert.equal(flag,0);
   paragraph=pos[0].Position;run=pos[1].Position;offset=pos[2].Position;calls.push('set');
  },
  RecalculateCurPos:()=>calls.push('recalculate'),UpdateSelection:()=>calls.push('selection'),
  UpdateInterface:()=>calls.push('interface'),ScrollToTarget:()=>calls.push('scroll'),
 };
 const h={Index:-1,Points:[]};
 const api={WordControl:{m_oLogicDocument:doc},asc_registerCallback:(name,fn)=>{callbacks[name]=fn}};
 const win={AscCommonWord:{docpostype_Content:0},AscWord:{ParaRun},AscCommon:{History:h}};
 return {win,api,h,para,doc,calls,callbacks,move:(r,o)=>{run=r;offset=o;},point:()=>[paragraph,run,offset]};
}

test('caret is captured as a paragraph-relative offset and restored across regrouped formatting runs',()=>{
 const underway=word([2,6]);underway.move(1,4);
 const saved=position.capture(underway.win,underway.api);
 assert.deepEqual(saved,{paragraph:1,offset:6});
 const reopened=word([4,4]);
 assert.equal(position.restore(reopened.win,reopened.api,saved),true);
 assert.deepEqual(reopened.point(),[1,1,2]);
 assert.deepEqual(reopened.calls,['set','recalculate','selection','interface','scroll']);
 assert.deepEqual(position.capture(reopened.win,reopened.api),saved);
});

test('watch ignores navigation and tracks edits grouped within a single history point',()=>{
 const editor=word([7]),peek=position.watch(editor.win,editor.api,{paragraph:1,offset:2});
 const end=editor.callbacks.asc_onUserActionEnd;
 assert.deepEqual(editor.point(),[1,0,2]);assert.equal(peek(),null);
 editor.move(0,5);end();assert.equal(peek(),null);
 editor.h.Index=0;editor.h.Points.push({Items:[{}]});end();
 assert.deepEqual(peek(),{paragraph:1,offset:5});
 editor.h.Points[0].Items.push({});editor.move(0,6);end();
 assert.deepEqual(peek(),{paragraph:1,offset:6});
 editor.move(0,0);end();assert.deepEqual(peek(),{paragraph:1,offset:6});
});

test('stale, out-of-range, selected and non-body positions fail without moving the caret',()=>{
 const editor=word([2,4]);
 assert.equal(position.restore(editor.win,editor.api,{paragraph:1,offset:99}),false);
 assert.equal(position.restore(editor.win,editor.api,{paragraph:0,offset:0}),false);
 assert.equal(position.restore(editor.win,editor.api,{paragraph:-1,offset:0}),false);
 editor.doc.IsSelectionUse=()=>true;editor.doc.IsSelectionEmpty=()=>false;
 assert.equal(position.capture(editor.win,editor.api),null);
 assert.equal(position.restore(editor.win,editor.api,{paragraph:1,offset:1}),false);
 editor.doc.IsSelectionUse=()=>false;editor.doc.GetDocPosType=()=>1;
 assert.equal(position.capture(editor.win,editor.api),null);
 assert.equal(position.restore(editor.win,editor.api,{paragraph:1,offset:1}),false);
 assert.deepEqual(editor.calls,[]);
});

test('location follows a byte-identical recent only, with no protected or cleared entries recreated',()=>{
 const current={target:'/test/Test.docx',format:'docx',sourceFormat:'docx',hash:'a'.repeat(64),token:'token'};
 const entry={id:'id',name:'Test.docx',target:current.target},entries=[entry];
 const saved={token:current.token,position:{paragraph:4,offset:2,text:'not retained'}};
 assert.equal(position.record(entries,current,{...saved,token:'other'}),false);
 assert.equal(position.record([],current,saved),false);
 assert.equal(position.record(entries,{...current,protected:true},saved),false);
 assert.equal(position.record(entries,{...current,readOnly:true},saved),false);
 assert.equal(position.record(entries,{...current,temporary:true},saved),false);
 assert.equal(position.record(entries,{...current,sourceFormat:'md'},saved),false);
 assert.equal(position.record(entries,current,saved),true);
 assert.equal(position.record(entries,current,saved),false);
 assert.deepEqual(entry.editLocation,{hash:current.hash,position:{paragraph:4,offset:2}});
 assert.deepEqual(position.recalled(entry,current),entry.editLocation.position);
 assert.equal(position.recalled(entry,{...current,hash:'b'.repeat(64)}),null);
 assert.equal(position.recalled(entry,{...current,target:'/test/Other.docx'}),null);
 assert.equal(position.recalled({...entry,editLocation:{hash:current.hash,position:{paragraph:4,offset:Infinity}}},current),null);
});
