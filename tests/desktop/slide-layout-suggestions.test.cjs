// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const suggestions=require('../../desktop/slide-layout-suggestions.js');
const fmt={phType_title:15,phType_ctrTitle:3,phType_body:0,phType_subTitle:13,phType_obj:9,phType_pic:10};
const shape=(type,empty=false)=>({isPlaceholder:()=>true,getPlaceholderType:()=>type,isEmptyPlaceholder:()=>empty});
const tree=(...spTree)=>({cSld:{spTree}});
test('suggestions match the active slide content, excluding its current layout',()=>{
 const existing=tree(shape(3),shape(13)), titleOnly=tree(shape(15)), picture=tree(shape(15),shape(10)), content=tree(shape(15),shape(9)), two=tree(shape(15),shape(9),shape(9));
 const layouts=[existing,titleOnly,picture,content,two],slide={...tree(shape(3),shape(13),shape(10,true)),Layout:existing};
 assert.deepEqual(suggestions.recommend(slide,layouts,fmt,100).map(x=>x.idx),[3,4,1,2]);
 const image={isPlaceholder:()=>false,getObjectType:()=>100};
 assert.equal(suggestions.recommend({...tree(shape(3),image),Layout:existing},layouts,fmt,100)[0].idx,2);
});
test('only one selected editable slide in normal view can receive a suggestion',()=>{
 const slide={Layout:{}},window={AscFormat:fmt},book={GetCurrentSlide:()=>slide,CanEdit:()=>true};
 const api={WordControl:{m_oLogicDocument:book,Thumbnails:{GetSelectedArray:()=>[1]}},getCurrentPage:()=>1,ChangeLayout(){},isNormalMode:()=>true};
 assert.equal(suggestions.eligible(window,api),slide);
 for(const values of [[0,1],[0],[]]){
  api.WordControl.Thumbnails.GetSelectedArray=()=>values;
  assert.equal(suggestions.eligible(window,api),null);
 }
 api.WordControl.Thumbnails.GetSelectedArray=()=>[1];book.CanEdit=()=>false;
 assert.equal(suggestions.eligible(window,api),null);
});
test('desktop loads suggestions and surfaces the action only for the slides editor',()=>{
 const file=name=>fs.readFileSync(require.resolve('../../desktop/'+name),'utf8');
 assert.match(file('index.html'),/src="\/slide-layout-suggestions.js".*src="\/renderer.js"/);
 assert.match(file('backstage.js'),/win\.PE&&!info\.capture&&!this\.items\['eo-design'\]/);
 assert.match(file('backstage.js'),/action\('slide-design'\)/);
 assert.match(file('renderer.js'),/EOSlideLayoutSuggestions\?\.open/);
 assert.match(file('resources.cjs'),/'\/slide-layout-suggestions.js'/);
});
