# SPDX-License-Identifier: AGPL-3.0-only
"""Dependency-free generation of synthetic PDF fixtures for Poppler tests."""

def write_pdf(path, page_count, rgb="0 0 0", width=28, height=42):
    """Write a small PDF with one shared colored rectangle and distinct pages."""
    stream = f"{rgb} rg 0 0 {width} {height} re f\n".encode("ascii")
    pages = [f"{i} 0 R" for i in range(4, page_count + 4)]
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        f"<< /Type /Pages /Count {page_count} /Kids [{' '.join(pages)}] >>".encode("ascii"),
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"endstream",
    ]
    objects += [
        f"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {width} {height}] "
        "/Resources << >> /Contents 3 0 R >>".encode("ascii")
        for _ in pages
    ]
    data = bytearray(b"%PDF-1.4\n")
    offsets = []
    for index, obj in enumerate(objects, 1):
        offsets.append(len(data))
        data.extend(f"{index} 0 obj\n".encode("ascii") + obj + b"\nendobj\n")
    xref_offset = len(data)
    data.extend(f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode("ascii"))
    for offset in offsets:
        data.extend(f"{offset:010d} 00000 n \n".encode("ascii"))
    data.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_offset}\n%%EOF\n".encode("ascii")
    )
    path.write_bytes(data)
