// SPDX-License-Identifier: AGPL-3.0-only
(function(window){
 'use strict';
 window.EOComputerFonts={
  install(index){
   const LF=window.Common?.ElixirLocalFonts,A=window.AscFonts,app=A?.g_fontApplication;
   if(!LF||!A||!app)throw Error('Font engine is not ready');
   if(A.DesktopFontPolicyVersion!==1)throw Error('Computer font engine update is required');
   if(!LF.install())throw Error('Font engine is not ready');
   if(LF.desktopPolicy)return LF.desktopPolicy;
   // Freeze packaged inventory before registration. The web font path is untouched.
   const bundled=index.bundled.filter(face=>A.g_map_font_index[face.family]!==undefined);
   const options={substitutes:app.g_fontDictionary?.FD_Substitutes||{}};
   const preliminary=window.EOFontResolver.create(bundled,options);
   const system=index.system.filter(face=>!preliminary.protectedName(face.family));
   const resolver=window.EOFontResolver.create([...bundled,...system],options);
   // Full names of packaged faces ("Open Sans Bold", "Open Sans Bold Italic") exist only in the resolver; the
   // engine knows the family "Open Sans". Returning such a name to the engine made it fall back to the
   // document altName or a substitute (regular text, or Carlito). Give the engine a family of that name whose
   // slots hold the packaged faces, as LF.register does for computer faces.
   const packagedFullNames=new Set();
   const SLOT_KEYS=['R','B','I','BI'];// index = SDK style bits (bold=1, italic=2)
   for(const faces of resolver.families.values()){
    const named=faces.filter(face=>face.source==='bundled'&&face.baseFamily);
    if(!named.length)continue;
    const name=named[0].family;
    if(A.g_map_font_index[name]!==undefined||packagedFullNames.has(name))continue;
    const engineSlot=face=>{
     const info=A.g_font_infos[A.g_map_font_index[face.baseFamily]],key=SLOT_KEYS[face.baseStyleCode];
     return info&&key&&info['index'+key]>=0?{index:info['index'+key],faceIndex:info['faceIndex'+key]}:null;
    };
    // The face named exactly by the full name fills the regular slot (Word draws "Open Sans Bold" bold without w:b).
    const own=named.find(face=>window.EOFontResolver.normalize(face.fullName)===window.EOFontResolver.normalize(name))||named[0];
    const slot=bits=>engineSlot(named.find(face=>face.styleCode===bits)||(own.styleCode===(own.styleCode|bits)?own:null)||{});
    const R=engineSlot(own);
    if(!R)continue;
    const B=slot(1),I=slot(2),BI=slot(3),none={index:-1,faceIndex:0};
    const info=new A.CFontInfo(name,0,R.index,R.faceIndex,(I||none).index,(I||none).faceIndex,(B||none).index,(B||none).faceIndex,(BI||none).index,(BI||none).faceIndex);
    // Text shaping looks the face up again by a family name: without an identity it takes the one inside the
    // file ("Open Sans") and draws the regular face over the bold widths. CFontInfo.LoadFont passes this
    // info's own name as identity for local faces only, so present it as one while it loads (the PDF export
    // still sees a packaged, not a computer, face).
    const load=info.LoadFont;
    info.LoadFont=function(){this.isLocalFont=true;try{return load.apply(this,arguments);}finally{this.isLocalFont=false;}};
    A.g_font_infos.push(info);A.g_map_font_index[name]=A.g_font_infos.length-1;
    packagedFullNames.add(name);
   }
   const picker=A.FontPickerByCharacter,originalRanges=picker?.Ranges?.slice()||[];
   const candidates=window.EOFontResolver.scriptCandidates;
   function fallback(name,style,cp,baseline){
    if(!LF.hasConsent()||!picker?.IsUseNoSquaresMode||!Number.isInteger(cp)||cp<=0||cp>=0xe000&&cp<=0xf8ff||cp>=0xf0000)return null;
    const selected=resolver.resolve({name,style,codepoints:[cp],candidates:candidates(cp,name)});
    if(selected&&A.g_map_font_index[selected.family]!==undefined)return selected;
    const previous=baseline&&resolver.resolve({name:baseline,style,codepoints:[cp]});
    return previous&&A.g_map_font_index[previous.family]!==undefined?previous:null;
   }
   function invalidateRenderedText(){
    try{
     const editor=window.Asc?.editor;
     const presentationId=window.AscCommon?.c_oEditorId?.Presentation;
     const isPresentation=(presentationId!==undefined&&editor?.editorId===presentationId)||editor?.isPresentationEditor===true;
     if(isPresentation){
      const drawingDocument=editor.WordControl?.m_oDrawingDocument;
      const presentation=editor.WordControl?.m_oLogicDocument;
      if(presentation?.Recalculate){
       // Glyphs shaped with the face that stood behind the name before must not be drawn with the new face (#224).
       window.AscFonts?.ClearGraphemesCache?.();
       // Recalculating alone keeps the letter widths measured with the font that stood behind the name before:
       // the new glyphs were drawn with the old spacing (#222). A theme change measures every text again.
       const remeasure=item=>item?.handleUpdateTheme?.();
       for(const master of Object.values(presentation.slideMasters||{}))for(const page of [master,...Object.values(master?.sldLayoutLst||{})]){page?.cSld?.forEachSp?.(remeasure);page?.recalcText?.();}
       for(const slide of presentation.GetAllSlides?.()||[]){slide?.cSld?.forEachSp?.(remeasure);remeasure(slide?.notesShape);}
       presentation.Recalculate({Drawings:{All:true,Map:{}}});
       drawingDocument?.OnEndRecalculate?.();
       editor.WordControl.OnRePaintAttack?.();
      }
      return;
     }
     const documentEditor=editor?.WordControl?.m_oLogicDocument;
     if(documentEditor){
      // Lay the document out again with the loaded faces, then repaint: without it the old glyphs stay until the cursor moves.
      if(LF.relayout(editor))window.requestAnimationFrame(()=>window.requestAnimationFrame(()=>editor.WordControl.OnRePaintAttack?.()));
      return;
     }
     const views=editor?.wb?.wsViews;
     if(!views)return;
     // The cell drawing contexts skip a font load when the name, size and style are those of the last call: the
     // face drawn for "Calibri" stays the packaged substitute while shaping now gives the computer face glyph
     // ids, and every cell draws as gibberish (#112). Forget that last font so the next draw loads the new face.
     window.AscCommonExcel?.resetDrawingContextFonts?.();
     for(const key in views)views[key]?.cache?.reset?.();
     editor.wb.drawWorksheet?.();
    }catch{}
   }
   function selectedLocalFontsToLoad(){
    const names=new Set((picker?.Ranges||[]).map(range=>range.Name).filter(name=>LF.isLocal(name)));
    // The document fonts were loaded before this policy existed (LoadDocumentFonts runs at open, consent comes
    // later): a name it now sends to another family ("Open Sans SemiBold" -> packaged "Open Sans Semibold",
    // "Open Sans Bold" -> its bold face) has files nobody loaded, and the editor then measures and draws with
    // whatever face was loaded last (overlapping glyphs, wrong font in the PDF). Load what the policy picks.
    for(const name of LF.docFonts||[])for(let style=0;style<4;style++){
     try{const picked=app.GetFontFileWeb(name,style)?.m_wsFontName;if(picked)names.add(picked);}catch{}
    }
    const result=[];
    for(const name of names){
     const info=A.g_font_infos[A.g_map_font_index[name]];
     if(!info)continue;
     for(const key of ['indexR','indexI','indexB','indexBI']){
      const loader=A.g_font_files?.[info[key]];
      if(loader&&loader.Status!==0){result.push(name);break;}
     }
    }
    return result;
   }
   function invalidateAfterSelectedFontsLoad(){
    const names=selectedLocalFontsToLoad();
    if(!names.length)return invalidateRenderedText();
    const loader=window.AscCommon?.g_font_loader;
    if(!loader?.LoadFonts)return;
    setTimeout(()=>loader.LoadFonts(names,()=>invalidateRenderedText()),0);
   }
   function rebuildRanges(){
    if(!picker||!originalRanges.length&&!system.length)return;
    const relevant=new Set(originalRanges.map(range=>window.EOFontResolver.normalize(range.Name)));
    for(const cp of [0x633,0xd85,0x5d0,0xe01,0x915,0xe81,0x3042,0x3105,0x4e00,0xac00])
     for(const name of candidates(cp))relevant.add(window.EOFontResolver.normalize(name));
    // Regional alternatives remain available for explicit document names.
    for(const region of ['JP','SC','TC','KR','HK'])
     for(const name of candidates(0x4e00,'Noto Sans CJK '+region))relevant.add(window.EOFontResolver.normalize(name));
    const boundaries=new Set([0x590,0x600,0x900,0x980,0xd80,0xe00,0xe80,0xf00,0x1100,0x1200,0x2e80,0x3040,0x3100,0x3130,0x3190,0x3400,0xa000,0xa960,0xa980,0xac00,0xd800,0xe000,0xf900,0xfb00,0xfb1d,0xfb50,0xfe00,0xfe70,0xff00,0x1ee00,0x1ef00,0x20000,0x323b0]);
    for(const range of originalRanges){boundaries.add(range.Start);boundaries.add(range.End+1);}
    for(const faces of resolver.families.values())for(const face of faces)
     if(relevant.has(window.EOFontResolver.normalize(face.family)))
      for(const [start,end] of face.coverage){boundaries.add(start);boundaries.add(end+1);}
    const points=Array.from(boundaries).sort((a,b)=>a-b),ranges=[];
    let oldIndex=0;
    for(let i=0;i+1<points.length;i++){
     const start=points[i],end=points[i+1]-1;
     while(oldIndex<originalRanges.length&&originalRanges[oldIndex].End<start)oldIndex++;
     const previous=originalRanges[oldIndex],baseline=previous?.Start<=start?previous.Name:'';
     let name=baseline;
     const safe=baseline&&!window.EOFontResolver.fallbackFamilies.includes(baseline)&&[0,1,2,3].every(style=>resolver.resolve({name:baseline,style,codepoints:[start,end]}));
     if(!safe){
      name='';
      for(const candidate of candidates(start,baseline)){
       if(A.g_map_font_index[candidate]===undefined)continue;
       if([0,1,2,3].every(style=>resolver.resolve({name:candidate,style,codepoints:[start,end]}))){name=candidate;break;}
      }
      if(!name)name=baseline;
     }
     if(!name)continue;
     // Do not merge cmap/script boundaries: getFontsByString skips the picker inside LastRange.
     ranges.push({Start:start,End:end,Name:name});
    }
    picker.Ranges=ranges;picker.UsedRanges=[];picker.LastRange=null;
    picker.FontsByRange={};picker.FontsByRangeCount=0;picker.ExtendFontsByRangeCount=0;
   }
   A.DesktopFontPolicy=Object.freeze({id:index.id,pick:(file,cp,style,baseline)=>{
    if(!LF.hasConsent())return baseline&&!A.g_font_infos[A.g_map_font_index[baseline]]?.isLocalFont?baseline:'';
    return fallback(file.eoFamily||file.GetFamilyName(),style,cp,baseline)?.family||'';
   }});
   if(picker){
    const originalPick=picker.getFontBySymbol;
    picker.getFontBySymbol=function(cp){
     const base=originalPick.call(this,cp);
     if(!this.IsUseNoSquaresMode||!cp||cp>=0xe000&&cp<=0xf8ff||cp>=0xf0000)return base;
     // Preload every style-specific choice before synchronous glyph lookup.
     const sources=cp>=0x3400&&cp<=0x9fff||cp>=0xf900&&cp<=0xfaff||cp>=0x20000&&cp<=0x323af?
      ['','Noto Sans CJK JP','Noto Sans CJK SC','Noto Sans CJK TC','Noto Sans CJK KR','Noto Sans CJK HK']:[''];
     for(const source of sources)for(let style=0;style<4;style++){
      const selected=fallback(source,style,cp,base),name=selected?.family;
      if(name&&!this.FontsByRange[name]){this.FontsByRange[name]=name;this.FontsByRangeCount++;}
     }
     return base;
    };
   }
   let epoch=0,cachedBytes=0;
   const sharedStreams=new Map(),byteCache=new Map(),originalConsent=LF.setConsent,originalReadList=LF.readList;
   LF.setConsent=function(on){epoch++;byteCache.clear();cachedBytes=0;const result=originalConsent.apply(this,arguments);if(!on&&picker){picker.Ranges=originalRanges.slice();picker.UsedRanges=[];picker.LastRange=null;picker.FontsByRange={};picker.FontsByRangeCount=0;picker.ExtendFontsByRangeCount=0;}return result;};
   LF.readList=function(){
    return originalReadList.apply(this,arguments).then(faces=>{
     const bridge=LF.desktopBridge();
     if(!bridge)return faces;
     for(const fd of faces){
      if(!fd.fileId||fd.eoSharedBytes)continue;
      fd.eoSharedBytes=true;
      fd.blob=async function(){
       const current=epoch;
       if(!LF.hasConsent()||!await bridge.fontPermission())throw Error('Computer font access changed');
       let entry=byteCache.get(fd.fileId);
       if(!entry){
        const size=fd.bytes;
        if(!Number.isSafeInteger(size)||size<=0||size>128*1024*1024)throw Error('Computer font exceeds 128 MiB');
        while(cachedBytes+size>192*1024*1024){
         const key=Array.from(byteCache.keys()).find(key=>byteCache.get(key).ready);
         if(key===undefined)throw Error('Selected computer fonts exceed 192 MiB');
         cachedBytes-=byteCache.get(key).size;byteCache.delete(key);
        }
        entry={size,ready:false,promise:null};cachedBytes+=size;
        entry.promise=Promise.resolve().then(()=>bridge.font(fd.id)).then(bytes=>{
         if(epoch!==current||!LF.hasConsent())throw Error('Computer font access changed');
         const data=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes);
         if(data.byteLength!==size)throw Error('Computer font changed; reopen the document');
         entry.ready=true;
         return data.byteOffset===0&&data.byteLength===data.buffer.byteLength?data.buffer:data.slice().buffer;
        }).catch(error=>{if(byteCache.get(fd.fileId)===entry){byteCache.delete(fd.fileId);cachedBytes-=entry.size;}throw error;});
        byteCache.set(fd.fileId,entry);
       }else{byteCache.delete(fd.fileId);byteCache.set(fd.fileId,entry);}
       const buffer=await entry.promise;
       if(epoch!==current||!LF.hasConsent()||!await bridge.fontPermission())throw Error('Computer font access changed');
       // Core's loader accepts this Blob-like read interface, avoiding one TTC copy per face.
       return {arrayBuffer:async()=>{if(epoch!==current||!LF.hasConsent())throw Error('Computer font access changed');return buffer;}};
      };
     }
     return faces;
    });
   };
   // Registered names only grow (LF.count); rebuilding this map per lookup froze sheets on Macs with many fonts.
   let registeredMap=null,registeredCount=-1;
   const registered=()=>{
    if(registeredCount!==LF.count||!registeredMap){
     registeredMap=new Map(LF.localNames().map(name=>[window.EOFontResolver.normalize(name),name]));
     registeredCount=LF.count;
    }
    return registeredMap;
   };
   LF.resolveName=name=>registered().get(window.EOFontResolver.normalize(name))||null;
   LF.isLocal=name=>!!LF.resolveName(name);
   const originalRegister=LF.register;
   LF.register=function(){
    const list=LF.fonts;
    if(list)LF.fonts=window.EOFontResolver.prepare(list).filter(face=>resolve(face.family)?.source!=='bundled');
    try{
     const result=originalRegister.apply(this,arguments);
     for(const loader of A.g_font_files||[]){
      const fd=loader.localFontData;
      if(!fd||fd.faceIndex===undefined||loader.eoPhysicalIdentity)continue;
      loader.eoPhysicalIdentity=true;
      const originalData=loader.LoadFontFromData;
      loader.LoadFontFromData=function(data){
       let result;
       const existing=fd.fileId&&sharedStreams.get(fd.fileId);
       if(existing!==undefined&&A.g_fonts_streams?.[existing]){
        this.SetStreamIndex(existing);this.Status=0;
       }else{
        result=originalData.call(this,data);
        if(fd.fileId)sharedStreams.set(fd.fileId,this.stream_index);
       }
       // The private index is authoritative; duplicate PostScript names cannot select another instance.
       for(const owner of this.owners||[])owner.info['faceIndex'+owner.slot]=fd.faceIndex;
       return result;
      };
     }
     return result;
    }finally{LF.fonts=list;installPolicy();rebuildRanges();invalidateAfterSelectedFontsLoad();}
   };
   function resolve(name,style){
    const aliases=app.GetSubstituteList?.(name)||[];
    const alternate=app.DocumentAltNames?.[name];
    return resolver.resolve({name,style:style===undefined?0:style,aliases:[...aliases,...(alternate?[alternate]:[])]});
   }
   function installPolicy(){
    for(const key of ['GetFontFile','GetFontFileWeb']){
     const original=app[key];if(original?.eoDesktopPolicy)continue;
     const wrapped=function(name,style){
      const chosen=resolve(name,style);
      // Not in the SDK font selection list: its dictionary lookup would answer the base family instead.
      if(chosen&&packagedFullNames.has(chosen.family))return {m_wsFontName:chosen.family};
      return original.call(this,chosen?.family||name,style);
     };
     wrapped.eoDesktopPolicy=true;app[key]=wrapped;
    }
    app.FontPickerMap={};
   }
   installPolicy();
   LF.desktopPolicy=Object.freeze({id:index.id,resolver,resolve,epoch:()=>epoch,fallback,rebuildRanges,nativeRanges:fonts=>{
    const selected=new Set(fonts.map(font=>font.name));
    return (picker?.Ranges||[]).filter(range=>selected.has(range.Name)).map(range=>({name:range.Name,start:range.Start,end:range.End}));
   }});
   return LF.desktopPolicy;
  }
 };
})(window);
