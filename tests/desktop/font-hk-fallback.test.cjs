// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const resolver=require('../../desktop/font-resolver.js'),bone=0x9aa8;
const face=(family,source,coverage=[[bone,bone]])=>({family,source,coverage,styleCode:0});
test('unavailable Hong Kong families select the already-bundled regional glyph face',()=>{
 const fonts=resolver.create([
  face('Noto Sans CJK SC','system'),face('Elixir Fallback CJK SC','fallback'),face('Elixir Fallback CJK HK','fallback')
 ]);
 for(const name of ['PingFang HK','Noto Sans CJK HK','PMingLiU_HKSCS']){
  assert.equal(resolver.scriptCandidates(bone,name).at(-1),'Elixir Fallback CJK HK');
  assert.equal(fonts.resolve({name,codepoints:[bone]}).family,'Elixir Fallback CJK HK',name);
 }
 assert.equal(fonts.resolve({name:'Unknown',locale:'zh-Hant-HK',codepoints:[bone]}).family,'Elixir Fallback CJK HK');
 assert.equal(fonts.resolve({name:'Unknown',locale:'zh-HK',codepoints:[65]}),null);
});
test('Hong Kong fonts still honor exact local availability and checked coverage',()=>{
 const fonts=resolver.create([
  face('PingFang HK','system'),face('Noto Sans CJK HK','system'),face('Elixir Fallback CJK HK','fallback'),face('Noto Sans CJK SC','system')
 ]);
 assert.equal(fonts.resolve({name:'PingFang HK',codepoints:[bone]}).family,'PingFang HK');
 assert.equal(fonts.resolve({name:'Unknown',locale:'zh-MO',codepoints:[bone]}).family,'Noto Sans CJK HK');
 assert.equal(fonts.resolve({name:'PingFang HK',locale:'zh-HK',codepoints:[0x9aa9]}),null);
});
test('script shape continues to distinguish Japanese, Korean, Bopomofo and ordinary Han',()=>{
 assert.equal(resolver.scriptCandidates(0x3042,'PingFang HK').at(-1),'Elixir Fallback CJK JP');
 assert.equal(resolver.scriptCandidates(0xac00,'PingFang HK').at(-1),'Elixir Fallback CJK KR');
 assert.equal(resolver.scriptCandidates(0x3105,'PingFang HK').at(-1),'Elixir Fallback CJK TC');
 assert.equal(resolver.scriptCandidates(bone,'').at(-1),'Elixir Fallback CJK SC');
});
