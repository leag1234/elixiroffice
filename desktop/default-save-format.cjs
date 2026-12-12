// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const office=Object.freeze({docx:'odt',xlsx:'ods',pptx:'odp'});
const families=Object.freeze(['office','opendocument']);
const strings=Object.freeze({
 defaultSaveFormat:'Default format for new documents',
 defaultSaveFormatDescription:'Applies to new blank documents and built-in templates. Existing files and Personal Word templates keep their usual formats.',
 defaultSaveFormatOffice:'Microsoft Office (.docx, .xlsx, .pptx)',
 defaultSaveFormatOpenDocument:'OpenDocument (.odt, .ods, .odp)'
});
function read(value){return families.includes(value)?value:'office';}
function validate(value){if(!families.includes(value))throw Error('Invalid default save format');return value;}
function forNewDocument(source,value){
 if(!Object.hasOwn(office,source))throw Error('Unsupported template');
 return read(value)==='opendocument'?office[source]:source;
}
module.exports={families,strings,read,validate,forNewDocument};
