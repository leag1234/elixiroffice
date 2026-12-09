"""Cheap font reporting from document packages and generated PDFs."""

import os
import re
import shutil
import subprocess
import zipfile

FONT_ATTRIBUTES = (
    "ascii", "hAnsi", "eastAsia", "cs", "asciiTheme", "hAnsiTheme",
    "eastAsiaTheme", "cstheme", "typeface",
)
THEME_FONTS = ("majorFont", "minorFont")
ODF_FONT_TAGS = ("style:font-family", "style:font-family-generic", "style:font-name")
ODF_FONT_ATTRS = ("style:name", "fo:font-family", "style:font-family")
THEME_SLOTS = {
    "majorascii": "majorlatin", "majorhansi": "majorlatin",
    "majoreastasia": "majorea", "majorbidi": "majorcs",
    "minorascii": "minorlatin", "minorhansi": "minorlatin",
    "minoreastasia": "minorea", "minorbidi": "minorcs",
}
IGNORED_FONTS = {"", "none", "minorfont", "majorfont"}
FONT_SUBSTITUTIONS = {"arial": "Liberation Sans", "calibri": "Carlito", "cambria": "Caladea"}


def _add_family(families, value):
    if not value:
        return
    value = str(value).strip().strip("'\"")
    if value and value not in IGNORED_FONTS:
        families.add(value)


def _theme_slots(archive):
    slots = {}
    for name in archive.namelist():
        if not name.endswith(".xml") or "theme" not in name.split("/")[:-1]:
            continue
        try:
            data = archive.read(name).decode("utf-8", "replace")
        except Exception:
            continue
        for scheme in ("major", "minor"):
            match = re.search(r"<(?:\w+:)?" + scheme + r"Font\b[^>]*>(.*?)</(?:\w+:)?" + scheme + r"Font>", data, re.DOTALL)
            if not match:
                continue
            block = match.group(1)
            for part in ("latin", "ea", "cs"):
                value = re.search(r"<(?:\w+:)?" + part + r"\b[^>]*\btypeface=\"([^\"]*)\"", block)
                if value:
                    slots[scheme + part] = value.group(1)
    return slots


def _scan_xml(data, theme_slots=None):
    families = set()
    for attribute in FONT_ATTRIBUTES:
        pattern = r"\b" + re.escape(attribute) + r"=\"([^\"]*)\""
        for value in re.findall(pattern, data):
            slot_key = THEME_SLOTS.get(value.casefold()) if attribute.casefold() in {'asciitheme', 'hansitheme', 'eastasiatheme', 'cstheme'} else None
            slot = theme_slots.get(slot_key) if theme_slots and slot_key else None
            if slot:
                _add_family(families, slot)
            elif attribute.casefold() not in {'asciitheme', 'hansitheme', 'eastasiatheme', 'cstheme'}:
                _add_family(families, value)
    for tag in ODF_FONT_TAGS:
        pattern = r"<" + re.escape(tag) + r"[^>]*>([^<]+)</" + re.escape(tag) + r">"
        for value in re.findall(pattern, data):
            _add_family(families, value)
    for tag in THEME_FONTS:
        pattern = r"<" + re.escape(tag) + r"[^>]*\stypeface=\"([^\"]*)\""
        for value in re.findall(pattern, data):
            _add_family(families, value)
    return families


def requested(input_path, input_format):
    """Return font families named by OOXML or ODF XML parts."""
    if input_format not in ("docx", "xlsx", "pptx", "odt", "ods", "odp"):
        return []
    families = set()
    try:
        with zipfile.ZipFile(input_path) as archive:
            slots = _theme_slots(archive)
            for name in archive.namelist():
                if not name.endswith(".xml") or name.startswith("_rels/"):
                    continue
                try:
                    data = archive.read(name).decode("utf-8", "replace")
                except Exception:
                    continue
                families.update(_scan_xml(data, slots))
    except (OSError, zipfile.BadZipFile):
        return []
    return sorted(families, key=str.casefold)


def _pdf_families(pdf_path):
    executable = shutil.which("pdffonts")
    if not executable or not os.path.isfile(pdf_path):
        return set()
    try:
        result = subprocess.run(
            [executable, pdf_path], stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, timeout=10, check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return set()
    output = result.stdout.decode("utf-8", "replace")
    families = set()
    for line in output.splitlines():
        fields = line.split()
        if not fields or fields[0] in ("name", "font", "----") or set(fields[0]) == {"-"}:
            continue
        _add_family(families, _normalize_pdf_family(" ".join(fields[:2]).replace(" CID", "")))
    return families


def _normalize_pdf_family(value):
    if "+" in value:
        value = value.split("+", 1)[1]
    for suffix in ("-BoldItalic", "-Bold", "-Italic", "-Regular"):
        if value.endswith(suffix):
            value = value[:-len(suffix)]
            break
    return value


def _fc_match(family):
    executable = shutil.which("fc-match")
    if not executable:
        return None
    try:
        result = subprocess.run(
            [executable, "-f", "%{family}", family], stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL, timeout=10, check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return None
    family = result.stdout.decode("utf-8", "replace").strip()
    return family or None


def report(input_path, input_format, pdf_path):
    """Build the manifest font report from requested and PDF families."""
    requested_families = requested(input_path, input_format)
    used = {family if "+" not in family and not family.endswith((
        "-Bold", "-Italic", "-BoldItalic", "-Regular"
    )) else _normalize_pdf_family(family)
        for family in (_pdf_families(pdf_path) if pdf_path else set())}
    substituted = {}
    source = "pdffonts" if used else "fontconfig"
    for family in requested_families:
        if family in used:
            continue
        candidates = [used_family for used_family in used
                      if used_family.casefold() == family.casefold()]
        if candidates:
            substituted[family] = candidates[0]
            continue
        if source == "pdffonts":
            candidates = [used_family for used_family in used
                          if used_family.casefold() != family.casefold()]
            if candidates:
                substituted[family] = candidates[0]
                continue
            source = "fontconfig"
        if source == "fontconfig":
            if family.casefold() in FONT_SUBSTITUTIONS:
                substituted[family] = FONT_SUBSTITUTIONS[family.casefold()]
            else:
                match = _fc_match(family)
                if match and match.casefold() != family.casefold():
                    substituted[family] = match
    return {
        "requested": requested_families,
        "substituted": substituted,
        "missing_glyph_runs": 0,
        "source": source,
    }
