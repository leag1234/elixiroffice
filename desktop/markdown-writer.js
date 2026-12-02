"use strict";

const EOMarkdownWriter=(()=>{
function escapeText(value, options = {}) {
  return String(value ?? "")
    .replace(/([*_`[\]<])/g, (match, character, offset, string) => {
      if (character !== "*" && character !== "_") return "\\" + character;
      const before = offset > 0 ? string[offset - 1] : "";
      const after = offset + 1 < string.length ? string[offset + 1] : "";
      const canEmphasize = before !== " " && before !== "\n" && after !== " " && after !== "\n";
      const canUnderscoreEmphasize = character === "_"
        ? before !== "" && after !== "" && !/\w/.test(before) && !/\w/.test(after)
        : canEmphasize;
      return canUnderscoreEmphasize ? "\\" + character : character;
    })
    .replace(/(^|\n)([#>])/g, options.blockStart === false ? "$1$2" : "$1\\$2")
    .replace(/(^|\n)([-+*])/g, options.blockStart === false ? "$1$2" : "$1\\$2")
    .replace(/(^|\n)(\d+)([.)])/g, options.blockStart === false ? "$1$2$3" : "$1$2\\$3");
}

function escapeTableCell(value) {
  return escapeText(value, {blockStart:false}).replace(/\|/g, "\\|");
}

function inlineText(runs, options = {}) {
  const pieces = [];
  const implied = {bold:!!options.paragraph?.bold, italic:!!options.paragraph?.italic, strike:!!options.paragraph?.strike, code:!!options.paragraph?.code};
  let active = {...implied};
  let link = null;
  let linkOpen = false;
  const closeLink = () => {
    if (!link) return;
    pieces.push(`](${link.href})`);
    link = null;
    linkOpen = false;
  };
  const close = next => {
    if (!next.link) closeLink();
    for (const key of ["strike", "code", "italic", "bold"]) {
      if (active[key] && !next[key] && !implied[key]) pieces.push(key === "code" ? "`" : key === "bold" ? "**" : key === "italic" ? "*" : "~~");
    }
  };
  const open = next => {
    for (const key of ["bold", "italic", "code", "strike"]) {
      if (next[key] && !active[key]) pieces.push(key === "code" ? "`" : key === "bold" ? "**" : key === "italic" ? "*" : "~~");
    }
  };
  for (const run of runs) {
    if (run.type === "break") {
      if (pieces.at(-1) === (options.hardBreak === "backslash" ? "\\\n" : "  \n")) {
        pieces[pieces.length - 1] = "\n";
        continue;
      }
      close({});
      active = {...implied};
      pieces.push(options.hardBreak === "backslash" ? "\\\n" : "  \n");
      continue;
    }
    const next = {bold:!!run.bold, italic:!!run.italic, strike:!!run.strike, code:!!run.code, link:!!run.link};
    if (next.link && !link) {
      link = {href:run.link.href};
      linkOpen = false;
    }
    close(next);
    if (link && !linkOpen && next.link) {
      pieces.push("[");
      linkOpen = true;
    }
    open(next);
    active = next;
    let text = options.table ? escapeTableCell(run.text) : escapeText(run.text, options);
    if (next.code) text = String(run.text ?? "").replace(/`/g, "``");
    pieces.push(text);
    if (!next.link) closeLink();
  }
  closeLink();
  close({});
  return pieces.join("");
}

function blockLines(block, options) {
  if (block.type === "heading") return ["#".repeat(Math.min(6, Math.max(1, block.level))) + " " + inlineText(block.runs, options).trim().replace(/^(\d+)\\([.)])/, "$1$2")];
  if (block.type === "paragraph") return inlineText(block.runs, options).split(/\n/);
  if (block.type === "code") {
    const longest = Math.max(0, ...String(block.text ?? "").split("\n").map(line => /^(\s*)```/.exec(line)?.[1].length + 3 || 0));
    const fence = "`".repeat(Math.max(3, longest + 1));
    return [fence + (block.language || ""), ...String(block.text ?? "").split("\n"), fence];
  }
  if (block.type === "blockquote") return block.children.flatMap(child => blockLines(child, options).map(line => line ? "> " + line : ">"));
  if (block.type === "listItem") {
    const indent = " ".repeat(block.ordered ? 3 : 2).repeat(Math.max(0, block.level - 1));
    const marker = block.ordered ? `${block.number || 1}.` : "-";
    const task = block.task ? block.checked ? " [x] " : " [ ] " : " ";
    return [indent + marker + task + inlineText(block.runs, options).trim()];
  }
  if (block.type === "table") {
    const rows = block.rows.map((row, rowIndex) => row.cells.map(cell => inlineText(cell.runs, {...options, table:true, paragraph:{bold:rowIndex === 0, italic:false, strike:false, code:false}}).replace(/\n/g, "<br>")));
    const width = Math.max(...rows.map(row => row.length));
    const normalized = rows.map(row => [...row, ...Array(width - row.length).fill("")]);
    const separator = "|" + Array(width).fill("---").join("|") + "|";
    return ["|" + normalized[0].map(cell => " " + cell + " ").join("|") + "|", separator, ...normalized.slice(1).map(row => "|" + row.map(cell => " " + cell + " ").join("|") + "|")];
  }
  if (block.type === "thematicBreak") return ["---"];
  if (block.type === "image") return [`![${escapeTableCell(block.alt || "")}](${block.src || ""})`];
  return [escapeText(String(block.text ?? ""))];
}

function emit(tree) {
  const options = {hardBreak: tree.hardBreak || "spaces"};
  const groups = [];
  let orderedIndex = 0;
  for (const block of tree.blocks) {
    if (block.type === "paragraph" && !blockLines(block, options).some(line => line.trim())) continue;
    const previous = groups[groups.length - 1];
    const current = blockLines(block.ordered ? {...block, number:block.number || orderedIndex + 1} : block, options);
    if (block.type !== "listItem") {
      const previous = groups[groups.length - 1];
      const continuation = block.type === "paragraph" && block.indentLevel && previous?.type === "listItem" && block.indentLevel <= previous.level;
      if (!continuation) orderedIndex = 0;
      if (block.type === "paragraph" && previous?.type === "paragraph" && previous.lines.at(-1)?.endsWith("  ")) {
        previous.lines.push(...current);
      } else if (continuation) {
        // A further paragraph of a list item (no bullet, aligned with the item text): CommonMark continuation.
        const indent = " ".repeat((previous.ordered ? 3 : 2) * block.indentLevel);
        previous.lines.push("", ...current.map(line => line ? indent + line : line));
        previous.level = block.indentLevel;
      } else groups.push({type:block.type, lines:current});
      continue;
    }
    const sameList = previous?.type === "listItem" && !!block.ordered === !!previous.ordered && !!block.task === !!previous.task && Math.abs(block.level - previous.level) <= 1;
    if (block.ordered) orderedIndex++;
    if (sameList) previous.lines.push(...current);
    else groups.push({type:block.type, ordered:!!block.ordered, level:block.level, task:!!block.task, checked:block.checked, lines:current});
  }
  return groups.map(group => group.lines.join("\n")).join("\n\n") + "\n";
}

function safeCall(value, method, ...args) {
  try { return value?.[method]?.(...args); } catch { return null; }
}

function styleProperties(style) {
  if (!style) return {};
  const textPr = safeCall(style, "GetTextPr") || {};
  const paraPr = safeCall(style, "GetParaPr") || {};
  return {
    name: safeCall(style, "GetName"),
    bold: safeCall(textPr, "GetBold"),
    italic: safeCall(textPr, "GetItalic"),
    strike: safeCall(textPr, "GetStrikeout"),
    fontFamily: safeCall(textPr, "GetFontFamily"),
    fontSize: safeCall(textPr, "GetFontSize"),
    shading: safeCall(paraPr, "GetShade"),
    indent: safeCall(paraPr, "GetIndLeft"),
    outline: safeCall(paraPr, "GetOutlineLvl"),
    borders: safeCall(paraPr, "GetBorders")
  };
}

function textProperties(textPr, style) {
  const stylePr = styleProperties(style);
  return {
    bold: textPr?.GetBold?.() ?? stylePr.bold,
    italic: textPr?.GetItalic?.() ?? stylePr.italic,
    strike: textPr?.GetStrikeout?.() ?? stylePr.strike,
    fontFamily: textPr?.GetFontFamily?.() ?? stylePr.fontFamily,
    fontSize: textPr?.GetFontSize?.() ?? stylePr.fontSize
  };
}

function isMonospace(fontFamily) {
  return /courier|consolas|menlo|mono/i.test(String(fontFamily || ""));
}

function headingFromStyle(style, outline) {
  const name = safeCall(style, "GetName") || "";
  const match = /^Heading ([1-6])$/i.exec(name);
  if (match) return Number(match[1]);
  if (outline >= 0 && outline <= 5) return outline + 1;
  const fontSize = styleProperties(style).fontSize;
  if (fontSize === 32) return 1;
  if (fontSize === 24) return 2;
  if (fontSize === 18) return 3;
  if (fontSize === 16) return 4;
  if (fontSize === 14) return 5;
  if (fontSize === 12) return 6;
  return null;
}

function runsAllItalic(element, paragraphStyle) {
  const count = element.GetElementsCount?.() || 0;
  let saw = false;
  for (let index = 0; index < count; index++) {
    const child = element.GetElement(index);
    const type = safeCall(child, "GetClassType");
    if (type === "hyperlink") {
      const linkCount = child.GetElementsCount?.() || 0;
      for (let linkIndex = 0; linkIndex < linkCount; linkIndex++) {
        const linkChild = child.GetElement(linkIndex);
        if (safeCall(linkChild, "GetClassType") !== "run") continue;
        const text = safeCall(linkChild, "GetText") || "";
        if (!text) continue;
        saw = true;
        const properties = textProperties(safeCall(linkChild, "GetTextPr"), safeCall(linkChild, "GetStyle"));
        if (!(properties.italic || paragraphStyle.italic)) return false;
      }
      continue;
    }
    if (type !== "run") continue;
    const text = safeCall(child, "GetText") || "";
    if (!text) continue;
    saw = true;
    const properties = textProperties(safeCall(child, "GetTextPr"), safeCall(child, "GetStyle"));
    if (!(properties.italic || paragraphStyle.italic)) return false;
  }
  return saw;
}

function extractRuns(element, paragraphStyle) {
  const runs = [];
  const allItalic = !!paragraphStyle.heading && runsAllItalic(element, paragraphStyle);
  const count = element.GetElementsCount?.() || 0;
  for (let index = 0; index < count; index++) {
    const child = element.GetElement(index);
    const type = safeCall(child, "GetClassType");
    if (type === "hyperlink") {
      const href = safeCall(child, "GetLinkedText") || "";
      const screenTip = safeCall(child, "GetScreenTipText") || "";
      const remoteImage = screenTip.startsWith("Remote image: ") ? {alt:safeCall(child, "GetDisplayedText") || "", src:href} : null;
      const count = child.GetElementsCount?.() || 0;
      for (let linkIndex = 0; linkIndex < count; linkIndex++) {
        const linkChild = child.GetElement(linkIndex);
        if (safeCall(linkChild, "GetClassType") !== "run") continue;
        const text = safeCall(linkChild, "GetText") || "";
        if (!text) continue;
        if (remoteImage) continue;
    if (text === "\r") { runs.push({type:"break"}); continue; }
    if (/^[\r\n]+$/.test(text)) continue;
    if (text.startsWith("\r")) { runs.push({type:"break"}); text = text.replace(/^\r+/, ""); }
        const properties = textProperties(safeCall(linkChild, "GetTextPr"), safeCall(linkChild, "GetStyle"));
        const paragraph = {bold:!!paragraphStyle.bold, italic:!!paragraphStyle.italic, strike:!!paragraphStyle.strike, code:isMonospace(paragraphStyle.fontFamily), heading:!!paragraphStyle.heading};
        const effective = {bold:!!properties.bold || !!paragraph.bold, italic:!!properties.italic || !!paragraph.italic, strike:!!properties.strike || !!paragraph.strike, code:isMonospace(properties.fontFamily) || !!paragraph.code};
        const implicit = {bold:!!paragraph.bold, italic:!!paragraph.italic || allItalic, strike:!!paragraph.strike, code:!!paragraph.code};
        const differs = key => effective[key] !== implicit[key] && !(key === "bold" && paragraphStyle.tableHeader);
        runs.push({text:text.replace(/\r\n?/g, "\n"), link:{href}, bold:differs("bold"), italic:differs("italic"), strike:differs("strike"), code:differs("code")});
      }
      if (remoteImage) runs.push(remoteImage);
      continue;
    }
    if (type !== "run") continue;
    if (!safeCall(child, "GetText")) continue;
    let text = safeCall(child, "GetText") || "";
    if (!text) continue;
    if (text.endsWith("\r")) {
      if (text.length > 1) runs.push({text:text.slice(0, -1), bold:false, italic:false, strike:false, code:false});
      runs.push({type: "break"});
      continue;
    }
    if (/^[\r\n]+$/.test(text)) continue;
    if (text.startsWith("\r") && runs.at(-1)?.type === "break") text = text.replace(/^\r+/, "");
    const properties = textProperties(safeCall(child, "GetTextPr"), safeCall(child, "GetStyle"));
    const styleProperties = textProperties(null, safeCall(child, "GetStyle"));
    const paragraph = {bold:!!paragraphStyle.bold, italic:!!paragraphStyle.italic, strike:!!paragraphStyle.strike, code:isMonospace(paragraphStyle.fontFamily), heading:!!paragraphStyle.heading};
    const effective = {bold:!!properties.bold || !!paragraph.bold, italic:!!properties.italic || !!paragraph.italic, strike:!!properties.strike || !!paragraph.strike, code:isMonospace(properties.fontFamily) || !!paragraph.code};
    const implicit = {bold:!!paragraph.bold, italic:!!paragraph.italic || allItalic, strike:!!paragraph.strike, code:!!paragraph.code};
    const differs = key => effective[key] !== implicit[key] && !(key === "bold" && paragraphStyle.tableHeader);
    runs.push({
      text: text.replace(/\r\n?/g, "\n"),
      bold: differs("bold"),
      italic: differs("italic"),
      strike: differs("strike"),
      code: differs("code")
    });
  }
  return runs;
}

function extractParagraph(element, style) {
  const properties = styleProperties(style);
  const paragraphProperties = safeCall(element, "GetParaPr") || {};
  let paragraphJson = safeCall(paragraphProperties, "ToJSON");
  if (typeof paragraphJson === "string") {
    try { paragraphJson = JSON.parse(paragraphJson); } catch { paragraphJson = null; }
  }
  let borders = paragraphJson?.pBdr || paragraphJson?.pPr?.pBdr;
  if (!borders) {
    let elementJson = safeCall(element, "ToJSON", false, false);
    if (typeof elementJson === "string") {
      try { elementJson = JSON.parse(elementJson); } catch { elementJson = null; }
    }
    borders = elementJson?.pPr?.pBdr;
  }
  borders = borders || properties.borders;
  const styleName = safeCall(style, "GetName") || "";
  const text = safeCall(element, "GetText") || "";
  const emptyText = !text.replace(/[\r\n]/g, "");
  const numbering = safeCall(element, "GetNumbering");
  const level = numbering ? (safeCall(numbering, "GetLevelIndex") ?? 0) + 1 : 0;
  const indLeft = Number(safeCall(paragraphProperties, "GetIndLeft") ?? properties.indent ?? 0);
  const indentLevel = !numbering && indLeft >= 720 && indLeft % 720 === 0 ? indLeft / 720 : 0;
  const heading = headingFromStyle(style, properties.outline);
  if (heading) return {type:"heading",level:heading,runs:extractRuns(element, {...properties, heading:true})};
  if (styleName === "HTML Preformatted" || isMonospace(properties.fontFamily)) return {type:"code",text:text.replace(/\r\n?/g, "\n").replace(/\n+$/, "")};
  if (styleName === "Quote" || properties.borders?.Left?.Size || properties.indent > 0) return {type:"blockquote",children:[{type:"paragraph",runs:extractRuns(element, properties).map(run => ({...run, text:run.text ? run.text.replace(/\r\n?/g, "\n") : run.text}))}]};
  if (emptyText && (borders?.Bottom?.Size || borders?.bottom?.sz)) return {type:"thematicBreak"};
  if (numbering) {
    const ordered = /^\s*\d+[.)]\t/.test(text);
    const task = /^\s*[·o]?\t?\s*[☐☑]\s/.test(text);
    const runs = extractRuns(element, properties).map(run => ({...run, text: run.text ? run.text.replace(/^\s*[·o]\t/, "").replace(/^\s*[☐☑]\s/, "").replace(/\r\n?|\n$/, "") : run.text}));
    return {type:"listItem",level,ordered,task,checked:/^\s*[·o]?\t?\s*☑\s/.test(text),runs};
  }
  const runs = extractRuns(element, properties).map(run => ({...run, text:run.text ? run.text.replace(/\r\n?|\n$/, "") : run.text}));
  if (runs.length === 1 && runs[0].src) return {type:"image", alt:runs[0].alt === runs[0].src ? "" : runs[0].alt || "", src:runs[0].src};
  return indentLevel ? {type:"paragraph",runs,indentLevel} : {type:"paragraph",runs};
}

function extractContent(content) {
  const blocks = [];
  const count = content?.GetElementsCount?.() || 0;
  for (let index = 0; index < count; index++) {
    const element = content.GetElement(index);
    const type = safeCall(element, "GetClassType");
    if (type === "paragraph") blocks.push(extractParagraph(element, safeCall(element, "GetStyle")));
    else if (type === "table") blocks.push(extractTable(element));
    else blocks.push({type:"paragraph",runs:[{text:safeCall(element, "GetText") || ""}]});
  }
  let orderedIndex = 0;
  for (let index = 0; index < blocks.length; index++) {
    const block = blocks[index];
    // An indented paragraph (list continuation) does not restart the numbering.
    if (block.type !== "listItem") { if (!block.indentLevel) orderedIndex = 0; continue; }
    if (block.ordered) {
      orderedIndex++;
      block.number = orderedIndex;
    } else orderedIndex = 0;
  }
  return blocks;
}

function extractTable(table) {
  const rows = [];
  const rowCount = table.GetRowsCount?.() || 0;
  for (let rowIndex = 0; rowIndex < rowCount; rowIndex++) {
    const row = table.GetRow(rowIndex);
    const cells = [];
    const cellCount = row.GetCellsCount?.() || 0;
    for (let cellIndex = 0; cellIndex < cellCount; cellIndex++) {
      const cell = row.GetCell(cellIndex);
      const paragraphs = extractContent(safeCall(cell, "GetContent"));
      if (rowIndex === 0) for (const paragraph of paragraphs) for (const run of paragraph.runs || []) run.bold = false;
      cells.push({runs: paragraphs.flatMap(block => block.runs || [])});
    }
    rows.push({cells});
  }
  return {type:"table",rows};
}

function extract(frame, api) {
  const builderApi = api?.getJsApi?.() || frame?.Asc?.editor?.getJsApi?.();
  const document = builderApi?.GetDocument?.();
  if (!document?.GetElementsCount) throw new Error("The document model is not ready.");
  return {blocks: extractContent(document)};
}

return {emit, extract, escapeText};
})();
if(typeof module!=="undefined"&&module.exports)module.exports=EOMarkdownWriter;
if(typeof window!=="undefined")window.EOMarkdownWriter=EOMarkdownWriter;
