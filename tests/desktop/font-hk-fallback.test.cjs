// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const resolver=require('../../desktop/font-resolver.js');
const bone=0x9aa8,han=[[0x4e00,0x9fff]];
const aliases=['PingFang HK','Noto Sans CJK HK','Noto Serif CJK HK','MingLiU_HKSCS','PMingLiU_HKSCS'];
const face=(family,source,coverage=han)=>({family,source,coverage,styleCode:0});
const fallback=region=>face('Elixir Fallback CJK '+region,'fallback');
test('unavailable Hong Kong font names resolve to the packaged Hong Kong face',()=>{
 const fonts=resolver.create([face('Noto Sans CJK SC','system'),fallback('SC'),fallback('TC'),fallback('HK')]);
 for(const name of aliases){
  assert.equal(resolver.scriptCandidates(bone,name).at(-1),'Elixir Fallback CJK HK',name);
  assert.equal(fonts.resolve({name,codepoints:[bone]}).family,'Elixir Fallback CJK HK',name);
 }
 assert.equal(fonts.resolve({name:'PingFang HK',codepoints:[65]}),null);
});
test('Hong Kong names still honor exact font availability and script-specific coverage',()=>{
 const fonts=resolver.create([face('PingFang HK','system'),fallback('HK'),fallback('SC')]);
 assert.equal(fonts.resolve({name:'PingFang HK',codepoints:[bone]}).family,'PingFang HK');
 assert.equal(resolver.scriptCandidates(0x3042,'PingFang HK').at(-1),'Elixir Fallback CJK JP');
 assert.equal(resolver.scriptCandidates(0xac00,'PingFang HK').at(-1),'Elixir Fallback CJK KR');
 assert.equal(resolver.scriptCandidates(0x3105,'PingFang HK').at(-1),'Elixir Fallback CJK TC');
 assert.equal(resolver.scriptCandidates(bone,'').at(-1),'Elixir Fallback CJK SC');
});
test('desktop Office font policy selects and preloads the packaged Hong Kong face for the glyph',()=>{
 const families=['SC','TC','HK'].map(fallback);
 const picker={IsUseNoSquaresMode:true,FontsByRange:{},FontsByRangeCount:0,Ranges:[],getFontBySymbol(){return families[0].family;}};
 const app={GetFontFile(name){return {m_wsFontName:name};},GetFontFileWeb(name){return {m_wsFontName:name};}};
 const A={DesktopFontPolicyVersion:1,FontPickerByCharacter:picker,g_fontApplication:app,g_map_font_index:Object.fromEntries(families.map((f,i)=>[f.family,i]))};
 let consent=true;
 const LF={install:()=>true,hasConsent:()=>consent,setConsent:on=>{consent=on;}};
 const window={AscFonts:A,Common:{ElixirLocalFonts:LF},EOFontResolver:resolver};
 vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../desktop/computer-fonts.js'),'utf8'),{window});
 window.EOComputerFonts.install({id:'hk-test',bundled:families,system:[]});
 assert.equal(app.GetFontFile('PingFang HK',0).m_wsFontName,'Elixir Fallback CJK HK');
 assert.equal(A.DesktopFontPolicy.pick({GetFamilyName:()=> 'PingFang HK'},bone,0,'Elixir Fallback CJK SC'),'Elixir Fallback CJK HK');
 picker.getFontBySymbol(bone);
 assert.equal(picker.FontsByRange['Elixir Fallback CJK HK'],'Elixir Fallback CJK HK');
 LF.setConsent(false);
 assert.equal(A.DesktopFontPolicy.pick({GetFamilyName:()=> 'PingFang HK'},bone,0,''),'');
});
