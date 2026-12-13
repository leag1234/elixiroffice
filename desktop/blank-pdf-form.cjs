// SPDX-License-Identifier: AGPL-3.0-only
'use strict';

const strings=Object.freeze({
 blankPdfForm:'New PDF form',
 pdfFormTools:'PDF form fields',
 pdfFormFieldName:'Text field name',
 pdfFormAddText:'Add text field',
 pdfFormHelp:'Text fields are stacked down a single page. In the PDF, each field shows its name as a tooltip. Use Text Comment to add visible instructions.',
 pdfFormInvalidName:'Enter a field name of up to 40 characters, with no periods.',
 pdfFormDuplicateName:'A field already has this name.',
 pdfFormPageFull:'This form already has 12 text fields.',
 pdfFormUnavailable:'A text field could not be added. Use the original page orientation and try again.',
 pdfFormAdded:'Text field added.'
});

// A one-page, ordinary PDF with no scripts, attachments, or predefined fields.
// Offsets are computed rather than coupled to the length of a literal template.
function blank(){
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R /AcroForm 5 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents 4 0 R >>',
  '<< /Length 0 >>\nstream\nendstream',
  '<< /Fields [] /NeedAppearances false /DR << /Font << /Helv 6 0 R >> >> /DA (/Helv 12 Tf 0 g) >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'
 ];
 let pdf='%PDF-1.4\n';
 const offsets=[];
 for(const [i,object] of objects.entries()){
  offsets.push(pdf.length);
  pdf+=String(i+1)+' 0 obj\n'+object+'\nendobj\n';
 }
 const xref=pdf.length;
 pdf+='xref\n0 '+String(objects.length+1)+'\n0000000000 65535 f \n';
 for(const offset of offsets)pdf+=String(offset).padStart(10,'0')+' 00000 n \n';
 pdf+='trailer\n<< /Size '+String(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n';
 return Buffer.from(pdf,'ascii');
}
module.exports={blank,strings};
