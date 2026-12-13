// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const {wordPackage,xml,toTwips}=require('./envelope.cjs');
const sizes=Object.freeze([
 Object.freeze({id:'letter-30',label:'US Letter · 30',dimensions:'2⅝ × 1 in · ⅛ in column gap',pageW:12240,pageH:15840,labelW:3780,labelH:1440,columns:3,rows:10,gap:180,maxLines:3,maxChars:32}),
 Object.freeze({id:'letter-10',label:'US Letter · 10',dimensions:'4 × 2 in · ⅛ in column gap',pageW:12240,pageH:15840,labelW:5760,labelH:2880,columns:2,rows:5,gap:180,maxLines:5,maxChars:42}),
 Object.freeze({id:'a4-14',label:'A4 · 14',dimensions:'99.06 × 38.1 mm · 2.5 mm column gap',pageW:toTwips(210),pageH:toTwips(297),labelW:toTwips(99.06),labelH:toTwips(38.1),columns:2,rows:7,gap:toTwips(2.5),maxLines:4,maxChars:40}),
]);
const strings=Object.freeze({
 labels:'Labels',labelSheet:'Label sheet',labelText:'Text on each label',labelsCreate:'Create label sheet',
 labelsInvalid:'Check the label text against the selected sheet’s line and length limits.',
 labelsLimit:'Use 1–{lines} lines and at most {chars} characters per line.',
 labelsPrintHint:'Match the size and spacing to your label stock. When printing, choose actual size (100%).',
});
const invalid=()=>Object.assign(Error('Invalid label options'),{code:'LABELS_INVALID'});
function create(request,language='en'){
 const size=sizes.find(item=>item.id===request?.size),value=request?.labelText;
 if(!size||typeof value!=='string'||value.length>600)throw invalid();
 const text=value.replace(/\r\n?/g,'\n').trim(),lines=text.split('\n').map(line=>line.trim());
 if(!text||/[^\u000a\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(text)||
    lines.length>size.maxLines||lines.some(line=>Array.from(line).length>size.maxChars))throw invalid();
 const lang=/^[a-z]{2,3}(?:-[a-z]{2,4})?$/i.test(language)?language:'en';
 const grid=Array.from({length:2*size.columns-1},(_,index)=>index%2?size.gap:size.labelW);
 const width=grid.reduce((n,w)=>n+w,0),left=Math.floor((size.pageW-width)/2),right=size.pageW-width-left;
 const top=Math.floor((size.pageH-size.rows*size.labelH)/2),bottom=size.pageH-size.rows*size.labelH-top;
 const paragraph=line=>'<w:p><w:pPr><w:widowControl w:val="0"/><w:spacing w:before="0" w:after="0" w:line="220" w:lineRule="exact"/><w:ind w:left="120" w:right="120"/></w:pPr><w:r><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="'+lang+'"/></w:rPr><w:t xml:space="preserve">'+xml(line)+'</w:t></w:r></w:p>';
 const content=lines.map(paragraph).join('');
 const row='<w:tr><w:trPr><w:cantSplit/><w:trHeight w:val="'+size.labelH+'" w:hRule="exact"/></w:trPr>'+grid.map((cellWidth,index)=>{
  if(index%2)return '<w:tc><w:tcPr><w:tcW w:w="'+cellWidth+'" w:type="dxa"/></w:tcPr><w:p/></w:tc>';
  return '<w:tc><w:tcPr><w:tcW w:w="'+cellWidth+'" w:type="dxa"/><w:vAlign w:val="center"/></w:tcPr>'+content+'</w:tc>';
 }).join('')+'</w:tr>';
 const table='<w:tbl><w:tblPr><w:tblW w:w="'+width+'" w:type="dxa"/><w:jc w:val="left"/><w:tblInd w:w="0" w:type="dxa"/><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(edge=>'<w:'+edge+' w:val="nil"/>').join('')+'</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>'+grid.map(cellWidth=>'<w:gridCol w:w="'+cellWidth+'"/>').join('')+'</w:tblGrid>'+row.repeat(size.rows)+'</w:tbl>';
 return wordPackage(table+'<w:sectPr><w:pgSz w:w="'+size.pageW+'" w:h="'+size.pageH+'"/><w:pgMar w:top="'+top+'" w:right="'+right+'" w:bottom="'+bottom+'" w:left="'+left+'" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr>');
}
const publicSizes=()=>sizes.map(({id,label,dimensions,maxLines,maxChars})=>({id,label,dimensions,maxLines,maxChars}));
module.exports={sizes,publicSizes,strings,create};
