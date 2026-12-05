#!/bin/sh
# Run the whole docengine unittest suite inside an image under the spec 3.5
# hardening. Usage: run-in-image.sh IMAGE
set -eu

IMAGE="${1:?usage: run-in-image.sh IMAGE}"
HERE="$(cd "$(dirname "$0")" && pwd)"
CORPUS="${DOCENGINE_CORPUS:-"${EO_CORPUS_PROVISIONAL:-corpus/provisional}"}"

WORK="$(mktemp -d /tmp/docengine-test-work.XXXXXX)"
trap 'docker run --rm -v "$WORK":/t ubuntu:24.04 rm -rf /t >/dev/null 2>&1 || rm -rf "$WORK"' EXIT
mkdir -p "$WORK/in" "$WORK/out"
chmod -R 0777 "$WORK"

# Sample DOCX from the public provisional corpus.
cp "$CORPUS/admin/a05-attestation.docx" "$WORK/in/sample.docx" 2>/dev/null \
  || cp "$(ls "$CORPUS"/admin/*.docx | head -1)" "$WORK/in/sample.docx"

# Generate minimal XLSX and PPTX samples (the corpus has none).
python3 - "$WORK/in" <<'PYEOF'
import sys, zipfile, os
d = sys.argv[1]

xlsx = os.path.join(d, "sample.xlsx")
ct = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      '<Default Extension="xml" ContentType="application/xml"/>'
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
      '</Types>')
rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>')
wb = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
      '<sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>')
wbrels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
          '</Relationships>')
sheet = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
         '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
         '<sheetData>'
         '<row r="1"><c r="A1"><v>10</v></c><c r="B1"><f>A1*2</f><v>20</v></c></row>'
         '<row r="2"><c r="A2"><v>32</v></c><c r="B2"><f>A1+A2</f><v>42</v></c></row>'
         '</sheetData></worksheet>')
with zipfile.ZipFile(xlsx, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", ct)
    z.writestr("_rels/.rels", rels)
    z.writestr("xl/workbook.xml", wb)
    z.writestr("xl/_rels/workbook.xml.rels", wbrels)
    z.writestr("xl/worksheets/sheet1.xml", sheet)

pptx = os.path.join(d, "sample.pptx")
pct = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
       '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
       '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
       '<Default Extension="xml" ContentType="application/xml"/>'
       '<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>'
       '<Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>'
       '</Types>')
prels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
         '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
         '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>'
         '</Relationships>')
pres = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<p:sldIdLst><p:sldId id="256" r:id="rId1"/></p:sldIdLst></p:presentation>')
prerels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
           '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>'
           '</Relationships>')
slide = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
         '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" '
         'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">'
         '<p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:t>Slide 1</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>')
with zipfile.ZipFile(pptx, "w", zipfile.ZIP_DEFLATED) as z:
    z.writestr("[Content_Types].xml", pct)
    z.writestr("_rels/.rels", prels)
    z.writestr("ppt/presentation.xml", pres)
    z.writestr("ppt/_rels/presentation.xml.rels", prerels)
    z.writestr("ppt/slides/slide1.xml", slide)
PYEOF

# Real legacy OLE samples generated by the lead with LibreOffice from public
# corpus documents (never committed to git).
LEGACY="${DOCENGINE_LEGACY:-"${EO_CORPUS_LEGACY:-corpus-public/legacy-generated}"}"
for ext in doc xls ppt; do
  [ -f "$LEGACY/sample.$ext" ] && cp "$LEGACY/sample.$ext" "$WORK/in/sample.$ext"
done

# A generated PPTX has no slide master, which the engine rightly refuses; prefer a real public deck.
PUBLIC="${DOCENGINE_PUBLIC_CORPUS:-"${EO_CORPUS_PUBLIC:-corpus-public/files}"}"
REAL_PPTX="$(ls -S "$PUBLIC"/*.pptx 2>/dev/null | tail -1)"
[ -n "$REAL_PPTX" ] && cp "$REAL_PPTX" "$WORK/in/sample.pptx"

docker run --rm --network none --read-only --tmpfs /tmp:size=512m \
  --user 10001:10001 --cap-drop ALL --security-opt no-new-privileges \
  --memory 2g --entrypoint python3 -v "$WORK:/work" "$IMAGE" \
  -m unittest discover -s /opt/docengine/tests -t /opt/docengine -p "test_*.py" -v 2>&1 || true
