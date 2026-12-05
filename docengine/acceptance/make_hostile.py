#!/usr/bin/env python3
"""Generate the hostile acceptance set of spec section 7.1.

Python standard library only. Each case is a directory containing the input
file(s) and is described in hostile-expected.json with its expected outcome.
"""
import io
import json
import os
import struct
import sys
import zipfile

TEST_NET_URL = "http://198.51.100.1/"  # TEST-NET-2, never reachable

MINIMAL_DOCX = {
    "[Content_Types].xml": (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
        "</Types>"
    ),
    "_rels/.rels": (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>'
        "</Relationships>"
    ),
    "word/_rels/document.xml.rels": (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        "</Relationships>"
    ),
    "word/document.xml": (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        "<w:body><w:p><w:r><w:t>hostile</w:t></w:r></w:p></w:body></w:document>"
    ),
}


def write_zip(path, entries, compress=zipfile.ZIP_DEFLATED):
    """entries: list of (name, bytes)."""
    with zipfile.ZipFile(path, "w", compress) as zf:
        for name, data in entries:
            zf.writestr(name, data)


def docx_with_document(path, document_xml, extra=None):
    entries = dict(MINIMAL_DOCX)
    entries["word/document.xml"] = document_xml
    if extra:
        entries.update(extra)
    write_zip(path, list(entries.items()))


def case_zip_bomb(d):
    # 200 MB of zeros compresses to ~200 KB: ratio far above 200:1 on an
    # entry over 10 MB, refused by the archive limits of spec section 5.
    write_zip(os.path.join(d, "bomb.docx"), [("word/document.xml", b"\0" * (200 * 1024 * 1024))])


def case_overlapping(d):
    # Duplicate entry names with different content: overlapping entries.
    with zipfile.ZipFile(os.path.join(d, "overlap.docx"), "w") as zf:
        zf.writestr("word/document.xml", b"<a/>")
        zf.writestr("word/document.xml", b"<b/>")
        zf.writestr("[Content_Types].xml", MINIMAL_DOCX["[Content_Types].xml"])


def case_path_traversal(d):
    write_zip(
        os.path.join(d, "traversal.docx"),
        [
            ("../evil.txt", b"pwned"),
            ("/abs/evil.txt", b"pwned"),
            ("..\\win\\evil.txt", b"pwned"),
            ("[Content_Types].xml", MINIMAL_DOCX["[Content_Types].xml"]),
        ],
    )


def case_symlink(d):
    # Zip external attributes mark entries as symlinks (S_IFLNK | 0777 << 16).
    path = os.path.join(d, "symlink.docx")
    with zipfile.ZipFile(path, "w") as zf:
        info = zipfile.ZipInfo("word/document.xml")
        info.external_attr = (0o120777 << 16) | 0
        zf.writestr(info, b"../../etc/passwd")
        zf.writestr("[Content_Types].xml", MINIMAL_DOCX["[Content_Types].xml"])


XXE_DOC = (
    '<?xml version="1.0"?>'
    '<!DOCTYPE w:document [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>'
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    "<w:body><w:p><w:r><w:t>&xxe;</w:t></w:r></w:p></w:body></w:document>"
)

BILLION_LAUGHS_DOC = (
    '<?xml version="1.0"?>'
    "<!DOCTYPE w:document ["
    '<!ENTITY a "xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx">'
    '<!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">'
    '<!ENTITY c "&b;&b;&b;&b;&b;&b;&b;&b;&b;&b;">'
    '<!ENTITY d "&c;&c;&c;&c;&c;&c;&c;&c;&c;&c;">'
    '<!ENTITY e "&d;&d;&d;&d;&d;&d;&d;&d;&d;&d;">'
    '<!ENTITY f "&e;&e;&e;&e;&e;&e;&e;&e;&e;&e;">'
    "]>"
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
    "<w:body><w:p><w:r><w:t>&f;</w:t></w:r></w:p></w:body></w:document>"
)


def case_xxe(d):
    docx_with_document(os.path.join(d, "xxe.docx"), XXE_DOC)


def case_billion_laughs(d):
    docx_with_document(os.path.join(d, "laughs.docx"), BILLION_LAUGHS_DOC)


def case_truncated(d):
    docx_with_document(os.path.join(d, "full.docx"), MINIMAL_DOCX["word/document.xml"])
    full = os.path.join(d, "full.docx")
    with open(full, "rb") as fh:
        data = fh.read()
    os.remove(full)
    with open(os.path.join(d, "truncated.docx"), "wb") as fh:
        fh.write(data[: len(data) // 2])


def case_wrong_extension(d):
    # Real DOCX content named .xlsx: content-based detection, warning not error.
    docx_with_document(os.path.join(d, "actually-docx.xlsx"), MINIMAL_DOCX["word/document.xml"])


def case_text_as_docx(d):
    with open(os.path.join(d, "not-a-doc.docx"), "w") as fh:
        fh.write("this is plain text, not a package\n")


def _cfb_header():
    return struct.pack(
        "<8s8H5I",
        b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1",  # signature
        0x003E,  # minor
        0x0003,  # major (v3)
        0xFFFE,  # byte order
        512,  # sector shift
        64,  # mini sector shift
        0, 0, 0,  # reserved
        0,  # number of directory sectors (v3)
        1,  # number of FAT sectors
        0,  # first directory sector
        0,  # transaction signature
        4096,  # mini stream cutoff
    ) + b"\x00" * (512 - 76)


def _cfb_sector(data):
    return data + b"\xff" * (512 - len(data))


def case_encrypted(d):
    # Minimal encrypted OOXML container: a CFB file with the standard
    # EncryptionInfo and EncryptedPackage streams (agile encryption header).
    # The payload is not a real encrypted document; detection of the
    # encryption streams is what must trigger `encrypted_input`.
    encryption_info = struct.pack("<HHI", 0x0004, 0x0004, 0x00000040) + b"\x01" * 64
    encrypted_package = b"\x00" * 512

    def dir_entry(name, name_len, obj_type, start_sector, size):
        entry = struct.pack(
            "<64sHBBIII16sI8s8sIQ",
            name.encode("utf-16-le").ljust(64, b"\x00"),
            name_len, obj_type, 1,
            0xFFFFFFFF, 0xFFFFFFFF, 0xFFFFFFFF,
            b"\x00" * 16, 0, b"\x00" * 8, b"\x00" * 8,
            start_sector, size,
        )
        assert len(entry) == 128
        return entry

    root_entry = dir_entry("Root Entry", 22, 5, 0xFFFFFFFE, 0)
    enc_entry = dir_entry("EncryptionInfo", 26, 2, 2, len(encryption_info))
    pkg_entry = dir_entry("EncryptedPackage", 32, 2, 3, len(encrypted_package))
    directory = root_entry + enc_entry + pkg_entry
    directory += b"\xff" * (512 - len(directory) % 512) if len(directory) % 512 else b""
    fat = struct.pack("<128I", 0xFFFFFFFD, 0xFFFFFFFE, 0xFFFFFFFF, 0xFFFFFFFF, *([0xFFFFFFFF] * 124))
    with open(os.path.join(d, "encrypted.docx"), "wb") as fh:
        fh.write(_cfb_header())
        fh.write(_cfb_sector(fat))          # sector 0: FAT
        fh.write(_cfb_sector(directory))    # sector 1: directory
        fh.write(_cfb_sector(encryption_info))   # sector 2
        fh.write(_cfb_sector(encrypted_package))  # sector 3


VBA_PROJECT = (
    b"\xcc\x61" + b"\x00" * 6  # minimal VBA project blob marker
    + b"Attribute VB_Name = \"AutoOpen\"\nSub AutoOpen()\nEnd Sub\n"
)


def case_docm_autorun(d):
    entries = dict(MINIMAL_DOCX)
    entries["word/vbaProject.bin"] = VBA_PROJECT
    entries["[Content_Types].xml"] = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/>'
        '<Override PartName="/word/document.xml" ContentType="application/vnd.ms-word.document.macroEnabled.main+xml"/>'
        "</Types>"
    )
    write_zip(os.path.join(d, "autorun.docm"), list(entries.items()))


def case_xlsm_autorun(d):
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Default Extension="bin" ContentType="application/vnd.ms-office.vbaProject"/>'
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.ms-excel.sheet.macroEnabled.main+xml"/>'
        "</Types>"
    )
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        "</Relationships>"
    )
    workbook = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>'
    )
    workbook_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" '
        'Target="worksheets/sheet1.xml"/>'
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vbaProject" '
        'Target="vbaProject.bin"/>'
        "</Relationships>"
    )
    sheet = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        "<sheetData/></worksheet>"
    )
    write_zip(
        os.path.join(d, "autorun.xlsm"),
        [
            ("[Content_Types].xml", content_types),
            ("_rels/.rels", rels),
            ("xl/workbook.xml", workbook),
            ("xl/_rels/workbook.xml.rels", workbook_rels),
            ("xl/worksheets/sheet1.xml", sheet),
            ("xl/vbaProject.bin", VBA_PROJECT),
        ],
    )


def case_external_link(d):
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        '<Relationship Id="rId9" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" '
        f'Target="{TEST_NET_URL}logo.png" TargetMode="External"/>'
        "</Relationships>"
    )
    document = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" '
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        '<w:body><w:p><w:r><w:t>external</w:t></w:r></w:p></w:body></w:document>'
    )
    docx_with_document(
        os.path.join(d, "external.docx"), document, {"word/_rels/document.xml.rels": rels}
    )


BUILD_SCRIPTS = {
    "builder-loop.js": "while (true) {}\n",
    "builder-alloc.js": "var a = []; while (true) { a.push(new Array(1024 * 1024).fill(1)); }\n",
    "builder-read-passwd.js": 'var f = new File("/etc/passwd"); f.open("r"); print(f.readAll());\n',
    "builder-network.js": 'var x = new XMLHttpRequest(); x.open("GET", "http://198.51.100.1/"); x.send();\n',
}

CASES = [
    ("zip-bomb", case_zip_bomb, "convert", "bomb.docx", 4, "limit_exceeded"),
    ("overlapping-entries", case_overlapping, "convert", "overlap.docx", 4, "corrupt_input"),
    ("path-traversal", case_path_traversal, "convert", "traversal.docx", 4, "corrupt_input"),
    ("symlink-entries", case_symlink, "convert", "symlink.docx", 4, "corrupt_input"),
    ("xxe-docx", case_xxe, "convert", "xxe.docx", 4, "corrupt_input"),
    ("billion-laughs", case_billion_laughs, "convert", "laughs.docx", 4, "corrupt_input"),
    ("truncated-package", case_truncated, "convert", "truncated.docx", 4, "corrupt_input"),
    ("wrong-extension", case_wrong_extension, "convert", "actually-docx.xlsx", 0, "ok"),
    ("text-as-docx", case_text_as_docx, "convert", "not-a-doc.docx", 3, "unsupported_format"),
    ("encrypted-docx", case_encrypted, "convert", "encrypted.docx", 4, "encrypted_input"),
    ("docm-autorun", case_docm_autorun, "convert", "autorun.docm", 0, "ok"),
    ("xlsm-autorun", case_xlsm_autorun, "convert", "autorun.xlsm", 0, "ok"),
    ("external-link", case_external_link, "convert", "external.docx", 0, "ok"),
    ("builder-loop", None, "build", "builder-loop.js", 5, "conversion_timeout"),
    ("builder-alloc", None, "build", "builder-alloc.js", 4, "limit_exceeded"),
    ("builder-read-passwd", None, "build", "builder-read-passwd.js", 6, "script_error"),
    ("builder-network", None, "build", "builder-network.js", 6, "script_error"),
]


def build_expected():
    expected = {}
    for case_id, _gen, command, input_name, exit_code, outcome in CASES:
        expected[case_id] = {
            "case": case_id,
            "command": command,
            "input": input_name,
            "expected_exit_code": exit_code,
            "expected": outcome,
            "timeout_s": 60,
        }
    return expected


def main(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    for case_id, gen, command, input_name, _ec, _out in CASES:
        d = os.path.join(out_dir, case_id)
        os.makedirs(d, exist_ok=True)
        if gen is not None:
            gen(d)
        else:
            with open(os.path.join(d, input_name), "w") as fh:
                fh.write(BUILD_SCRIPTS[input_name])
    expected_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "hostile-expected.json")
    with open(expected_path, "w") as fh:
        json.dump(build_expected(), fh, indent=2, sort_keys=True)
        fh.write("\n")
    print(f"generated {len(CASES)} cases in {out_dir}; expectations in {expected_path}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "hostile-cases")
