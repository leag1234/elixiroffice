"use strict";
const assert = require("node:assert/strict");
const test = require("node:test");
const {emit, escapeText, extract} = require("../../desktop/markdown-writer.js");

test("emits every supported block and inline construct", () => {
  const markdown = emit({hardBreak:"spaces", blocks:[
    {type:"heading",level:1,runs:[{text:"Report"}]},
    {type:"paragraph",runs:[{text:"Bold",bold:true},{text:"italic",italic:true},{text:"strike",strike:true},{text:"code",code:true},{text:"link",link:{href:"https://example.com/a"}},{type:"break"},{text:"after"}]},
    {type:"code",language:"js",text:"console.log(`hi`);\n```"},
    {type:"blockquote",children:[{type:"paragraph",runs:[{text:"Quoted"}]},{type:"listItem",level:1,runs:[{text:"inner"}]}]},
    {type:"listItem",level:1,runs:[{text:"one"}]},
    {type:"listItem",level:2,ordered:true,number:2,runs:[{text:"nested"}]},
    {type:"listItem",level:1,task:true,checked:true,runs:[{text:"done"}]},
    {type:"table",rows:[{cells:[{runs:[{text:"Name"}]},{runs:[{text:"Value"}]}]},{cells:[{runs:[{text:"a|b"}]},{runs:[{text:"emoji ¹✅"}]}]}]},
    {type:"thematicBreak"},
    {type:"image",alt:"Diagram",src:"https://example.com/d.png"}
  ]});
  const expected = [
    "# Report",
    "",
    "**Bold***italic*~~strike~~`code`[link](https://example.com/a)  ",
    "after",
    "",
    "````js",
    "console.log(`hi`);",
    "```",
    "````",
    "",
    "> Quoted",
    "> - inner",
    "",
    "- one",
    "",
    "   2. nested",
    "",
    "- [x] done",
    "",
    "| Name | Value |",
    "|---|---|",
    "| a\\|b | emoji ¹✅ |",
    "",
    "---",
    "",
    "![Diagram](https://example.com/d.png)"
  ].join("\n") + "\n";
  assert.equal(markdown, expected);
});

test("escapes only Markdown-significant characters", () => {
  assert.equal(escapeText("a.b-(c)#d+e!f"), "a.b-(c)#d+e!f");
  assert.equal(escapeText("*_`[]<"), "\\*\\_\\`\\[\\]\\<");
  assert.equal(escapeText("# h\n> q\n- b\n+ c\n1. a\n2) b"), "\\# h\n\\> q\n\\- b\n\\+ c\n1\\. a\n2\\) b");
  assert.equal(escapeText("mid # - + 1. >"), "mid # - + 1. >");
});

test("does not emit formatting implied by the paragraph style", () => {
  const markdown = emit({blocks:[
    {type:"heading",level:4,runs:[{text:"Heading 4"}]},
    {type:"heading",level:6,runs:[{text:"Heading 6"}]},
    {type:"table",rows:[
      {cells:[{runs:[{text:"Item",bold:true}]},{runs:[{text:"Result",bold:true}]}]},
      {cells:[{runs:[{text:"a"}]},{runs:[{text:"b"}]}]}
    ]}
  ]});
  assert.equal(markdown, [
    "#### Heading 4",
    "",
    "###### Heading 6",
    "",
    "| Item | Result |",
    "|---|---|",
    "| a | b |",
    ""
  ].join("\n"));
});

test("keeps adjacent text outside a hyperlink", () => {
  const markdown = emit({blocks:[
    {type:"paragraph",runs:[
      {text:"link",link:{href:"https://example.com/page"}},
      {text:"."}
    ]}
  ]});
  assert.equal(markdown, "[link](https://example.com/page).\n");
});

test("emits consecutive list items as a tight list", () => {
  const markdown = emit({blocks:[
    {type:"listItem",level:1,runs:[{text:"first"}]},
    {type:"listItem",level:1,ordered:true,runs:[{text:"second"}]},
    {type:"listItem",level:1,ordered:true,runs:[{text:"third"}]},
    {type:"listItem",level:1,task:true,checked:false,runs:[{text:"open"}]},
    {type:"listItem",level:1,task:true,checked:true,runs:[{text:"done"}]}
  ]});
  assert.equal(markdown, [
    "- first",
    "",
    "1. second",
    "2. third",
    "",
    "- [ ] open",
    "- [x] done",
    ""
  ].join("\n"));
});

test("does not add a blank line after a hard break", () => {
  const markdown = emit({hardBreak:"spaces", blocks:[
    {type:"paragraph",runs:[{text:"first"},{type:"break"},{text:"second"}]},
    {type:"paragraph",runs:[{text:"third"}]}
  ]});
  assert.equal(markdown, "first  \nsecond\n\nthird\n");
});

test("documents importer limits for fence language and rules", () => {
  const textProperties = () => ({GetBold:() => false, GetItalic:() => false, GetStrikeout:() => false, GetFontFamily:() => "Menlo"});
  const style = {GetName:() => "HTML Preformatted", GetTextPr:() => textProperties(), GetParaPr:() => ({})};
  const code = {GetClassType:() => "paragraph", GetText:() => "print(\"hi\")\r\n", GetStyle:() => style, GetElementsCount:() => 0};
  const rule = {GetClassType:() => "paragraph", GetText:() => "\r\n", GetStyle:() => null, GetElementsCount:() => 0};
  const document = {GetElementsCount:() => 2, GetElement:index => [code, rule][index]};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.deepEqual(tree.blocks, [
    {type:"code", text:"print(\"hi\")"},
    {type:"paragraph", runs:[]}
  ]);
});

test("emits preformatted paragraphs as fenced code blocks", () => {
  const markdown = emit({blocks:[
    {type:"code",language:"",text:"function hello() {\n  return \"hi\";\n}"}
  ]});
  assert.equal(markdown, "```\nfunction hello() {\n  return \"hi\";\n}\n```\n");
});

test("prefixes every quote line", () => {
  const markdown = emit({blocks:[
    {type:"blockquote",children:[
      {type:"paragraph",runs:[{text:"A quoted paragraph."},{type:"break"},{text:"Still the same quote."}]}
    ]}
  ]});
  assert.equal(markdown, "> A quoted paragraph.  \n> Still the same quote.\n");
});

test("extracts inherited paragraph formatting as implicit", () => {
  const textProperties = flags => ({GetBold:() => flags.bold, GetItalic:() => flags.italic, GetStrikeout:() => flags.strike, GetFontFamily:() => flags.fontFamily});
  const paragraphStyle = {GetName:() => "Heading 4", GetTextPr:() => textProperties({bold:true, italic:true}), GetParaPr:() => ({})};
  const runStyle = {GetName:() => "Heading 4 character", GetTextPr:() => textProperties({italic:true}), GetParaPr:() => ({})};
  const run = {GetClassType:() => "run", GetText:() => "Heading 4", GetTextPr:() => textProperties({}), GetStyle:() => runStyle};
  const paragraph = {GetClassType:() => "paragraph", GetText:() => "Heading 4", GetStyle:() => paragraphStyle, GetElementsCount:() => 1, GetElement:() => run};
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.deepEqual(tree.blocks, [{type:"heading", level:4, runs:[{text:"Heading 4", bold:false, italic:false, strike:false, code:false}]}]);
});

test("keeps italic markers for mixed runs inside headings", () => {
  const textProperties = flags => ({GetBold:() => !!flags.bold, GetItalic:() => !!flags.italic, GetStrikeout:() => false, GetFontFamily:() => flags.fontFamily || "Arial"});
  const paragraphStyle = {GetName:() => "Heading 2", GetTextPr:() => textProperties({bold:true}), GetParaPr:() => ({})};
  const plainRun = {GetClassType:() => "run", GetText:() => "Heading with a ", GetTextPr:() => textProperties({}), GetStyle:() => null};
  const boldRun = {GetClassType:() => "run", GetText:() => "bold", GetTextPr:() => textProperties({bold:true}), GetStyle:() => null};
  const italicRun = {GetClassType:() => "run", GetText:() => "italic", GetTextPr:() => textProperties({italic:true}), GetStyle:() => null};
  const codeRun = {GetClassType:() => "run", GetText:() => "code", GetTextPr:() => textProperties({fontFamily:"Courier New"}), GetStyle:() => null};
  const runs = [plainRun, boldRun, italicRun, codeRun];
  const paragraph = {GetClassType:() => "paragraph", GetText:() => "Heading with a bolditaliccode", GetStyle:() => paragraphStyle, GetElementsCount:() => runs.length, GetElement:i => runs[i]};
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.equal(emit(tree), "## Heading with a bold*italic*`code`\n");
});

test("drops italic markers when every heading run is italic", () => {
  const textProperties = flags => ({GetBold:() => !!flags.bold, GetItalic:() => !!flags.italic, GetStrikeout:() => false, GetFontFamily:() => "Arial"});
  const paragraphStyle = {GetName:() => "Heading 2", GetTextPr:() => textProperties({bold:true}), GetParaPr:() => ({})};
  const first = {GetClassType:() => "run", GetText:() => "all ", GetTextPr:() => textProperties({italic:true}), GetStyle:() => null};
  const second = {GetClassType:() => "run", GetText:() => "italic", GetTextPr:() => textProperties({italic:true}), GetStyle:() => null};
  const runs = [first, second];
  const paragraph = {GetClassType:() => "paragraph", GetText:() => "all italic", GetStyle:() => paragraphStyle, GetElementsCount:() => runs.length, GetElement:i => runs[i]};
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.equal(emit(tree), "## all italic\n");
});

test("extracts character-style italics outside headings", () => {
  const textProperties = flags => ({GetBold:() => false, GetItalic:() => flags.italic, GetStrikeout:() => false, GetFontFamily:() => "Arial"});
  const paragraphStyle = {GetName:() => "Normal", GetTextPr:() => textProperties({}), GetParaPr:() => ({})};
  const runStyle = {GetName:() => "Italic", GetTextPr:() => textProperties({italic:true}), GetParaPr:() => ({})};
  const run = {GetClassType:() => "run", GetText:() => "italic", GetTextPr:() => textProperties({}), GetStyle:() => runStyle};
  const paragraph = {GetClassType:() => "paragraph", GetText:() => "italic", GetStyle:() => paragraphStyle, GetElementsCount:() => 1, GetElement:() => run};
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});

  assert.equal(emit(tree), "*italic*\n");
});
test("does not infer a fence language from imported code blocks", () => {
  const style = {GetName:() => "HTML Preformatted", GetTextPr:() => ({}), GetParaPr:() => ({})};
  const paragraph = {GetClassType:() => "paragraph", GetText:() => "print(\"hi\")\r\n", GetStyle:() => style, GetElementsCount:() => 0, GetElement:() => null};
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.equal(tree.blocks[0].language, undefined);
  assert.equal(emit(tree), "```\nprint(\"hi\")\n```\n");
});

test("extracts only hyperlink children as link runs", () => {
  const textProperties = () => ({GetBold:() => false, GetItalic:() => false, GetStrikeout:() => false, GetFontFamily:() => "Arial"});
  const style = {GetTextPr:() => textProperties(), GetParaPr:() => ({})};
  const linkRun = {GetClassType:() => "run", GetText:() => "link.", GetTextPr:() => textProperties(), GetStyle:() => style};
  const hyperlink = {GetClassType:() => "hyperlink", GetLinkedText:() => "https://example.com/page", GetElementsCount:() => 1, GetElement:() => linkRun};
  const afterRun = {GetClassType:() => "run", GetText:() => "", GetTextPr:() => textProperties(), GetStyle:() => style};
  const paragraph = {GetClassType:() => "paragraph", GetText:() => "link.", GetStyle:() => style, GetElementsCount:() => 2, GetElement:index => [hyperlink, afterRun][index]};
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.equal(tree.blocks[0].runs[0].link.href, "https://example.com/page");
  assert.equal(emit(tree), "[link.](https://example.com/page)\n");
  assert.equal(tree.blocks[0].runs[1], undefined);
});

test("emits remote-image hyperlinks as Markdown images", () => {
  const textProperties = () => ({GetBold:() => false, GetItalic:() => false, GetStrikeout:() => false, GetFontFamily:() => "Arial"});
  const style = {GetTextPr:() => textProperties(), GetParaPr:() => ({})};
  const makeHyperlink = (text, url) => ({
    GetClassType:() => "hyperlink",
    GetLinkedText:() => url,
    GetScreenTipText:() => `Remote image: ${url}`,
    GetDisplayedText:() => text,
    GetElementsCount:() => 1,
    GetElement:() => ({GetClassType:() => "run", GetText:() => text, GetTextPr:() => textProperties(), GetStyle:() => style})
  });
  const paragraph = {
    GetClassType:() => "paragraph", GetText:() => "Logo", GetStyle:() => style,
    GetParaPr:() => ({}), GetElementsCount:() => 1, GetElement:() => makeHyperlink("Logo", "https://example.com/logo.png")
  };
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.equal(emit(tree), "![Logo](https://example.com/logo.png)\n");

  paragraph.GetElement = () => makeHyperlink("https://example.com/logo.png", "https://example.com/logo.png");
  assert.equal(emit(extract({}, {getJsApi:() => ({GetDocument:() => document})})), "![](https://example.com/logo.png)\n");
});

test("emits an empty bordered paragraph as a thematic break", () => {
  const style = {GetTextPr:() => ({}), GetParaPr:() => ({})};
  const paragraph = {
    GetClassType:() => "paragraph", GetText:() => "", GetStyle:() => style,
    GetParaPr:() => ({ToJSON:() => JSON.stringify({pBdr:{bottom:{value:"single", sz:6, space:1}}})}),
    GetElementsCount:() => 0
  };
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.deepEqual(tree.blocks, [{type:"thematicBreak"}]);
  assert.equal(emit(tree), "---\n");
});

test("emits a CRLF-only bordered paragraph as a thematic break", () => {
  const style = {GetTextPr:() => ({}), GetParaPr:() => ({})};
  const paragraph = {
    GetClassType:() => "paragraph", GetText:() => "\r\n", GetStyle:() => style,
    GetParaPr:() => ({}),
    ToJSON:() => JSON.stringify({pPr:{pBdr:{bottom:{sz:6, space:1, value:"single"}}}}),
    GetElementsCount:() => 0
  };
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.deepEqual(tree.blocks, [{type:"thematicBreak"}]);
  assert.equal(emit(tree), "---\n");
});

test("extracts task state and suppresses table header bold", () => {
  const textProperties = bold => ({GetBold:() => bold, GetItalic:() => false, GetStrikeout:() => false, GetFontFamily:() => "Arial"});
  const style = {GetTextPr:() => textProperties(false), GetParaPr:() => ({})};
  const run = text => ({GetClassType:() => "run", GetText:() => text, GetTextPr:() => textProperties(true), GetStyle:() => style});
  const numbering = {GetLevelIndex:() => 0};
  const paragraph = text => ({GetClassType:() => "paragraph", GetText:() => text, GetStyle:() => style, GetNumbering:() => numbering, GetElementsCount:() => 1, GetElement:() => run(text)});
  const document = {GetElementsCount:() => 2, GetElement:index => [paragraph("·\t☐ open task\r\n"), paragraph("·\t☑ done task\r\n")][index]};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.deepEqual(tree.blocks.map(block => [block.task, block.checked, block.runs[0].text]), [
    [true, false, "open task"],
    [true, true, "done task"]
  ]);

  const cellContent = {GetElementsCount:() => 1, GetElement:() => ({GetClassType:() => "paragraph", GetText:() => "Item", GetStyle:() => style, GetElementsCount:() => 1, GetElement:() => run("Item")})};
  const row = {GetCellsCount:() => 1, GetCell:() => ({GetContent:() => cellContent})};
  const table = {GetClassType:() => "table", GetRowsCount:() => 1, GetRow:() => row};
  const tableDocument = {GetElementsCount:() => 1, GetElement:() => table};
  const tableTree = extract({}, {getJsApi:() => ({GetDocument:() => tableDocument})});
  assert.equal(tableTree.blocks[0].rows[0].cells[0].runs[0].bold, false);
});

test("normalizes live paragraph breaks and heading numbers", () => {
  const markdown = emit({blocks:[
    {type:"heading",level:2,runs:[{text:"1. App Lounge"}]},
    {type:"blockquote",children:[{type:"paragraph",runs:[{text:"A quoted paragraph."},{type:"break"},{text:"Still the same quote."}]}]},
    {type:"table",rows:[{cells:[{runs:[{text:"Item"}]}]},{cells:[{runs:[{text:"a"}]}]}]}
  ]});
  assert.equal(markdown, [
    "## 1. App Lounge",
    "",
    "> A quoted paragraph.  ",
    "> Still the same quote.",
    "",
    "| Item |",
    "|---|",
    "| a |",
    ""
  ].join("\n"));
});

test("does not duplicate a hard break in a live run", () => {
  const textProperties = () => ({GetBold:() => false, GetItalic:() => false, GetStrikeout:() => false, GetFontFamily:() => "Arial"});
  const style = {GetTextPr:() => textProperties(), GetParaPr:() => ({})};
  const paragraph = {
    GetClassType:() => "paragraph", GetText:() => "Line one\rline two", GetStyle:() => style,
    GetElementsCount:() => 2,
    GetElement:index => [
      {GetClassType:() => "run", GetText:() => "Line one\r", GetTextPr:() => textProperties(), GetStyle:() => style},
      {GetClassType:() => "run", GetText:() => "\rline two", GetTextPr:() => textProperties(), GetStyle:() => style}
    ][index]
  };
  const document = {GetElementsCount:() => 1, GetElement:() => paragraph};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.equal(emit(tree), "Line one  \nline two\n");
});

test("skips empty paragraphs around imported blocks", () => {
  const markdown = emit({blocks:[
    {type:"heading",level:1,runs:[{text:"Table"}]},
    {type:"table",rows:[{cells:[{runs:[{text:"Item"}]}]},{cells:[{runs:[{text:"a"}]}]}]},
    {type:"paragraph",runs:[{text:""}]}
  ]});
  assert.equal(markdown, "# Table\n\n| Item |\n|---|\n| a |\n");
});

test("emits an unnumbered indented paragraph as a list continuation", () => {
  const style = {GetTextPr:() => ({}), GetParaPr:() => ({})};
  const run = text => ({GetClassType:() => "run", GetText:() => text, GetTextPr:() => ({}), GetStyle:() => style});
  const numbering = {GetLevelIndex:() => 0};
  const item = {GetClassType:() => "paragraph", GetText:() => "sign-in fails", GetStyle:() => style, GetNumbering:() => numbering, GetParaPr:() => ({}), GetElementsCount:() => 1, GetElement:() => run("sign-in fails")};
  const continuation = {GetClassType:() => "paragraph", GetText:() => "The details are here.", GetStyle:() => style, GetParaPr:() => ({GetIndLeft:() => 720}), GetElementsCount:() => 1, GetElement:() => run("The details are here.")};
  const document = {GetElementsCount:() => 2, GetElement:index => [item, continuation][index]};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  assert.equal(tree.blocks[1].indentLevel, 1);
  assert.equal(emit(tree), "- sign-in fails\n\n  The details are here.\n");
});

test("emits an ordered list continuation with marker-width indentation", () => {
  const style = {GetTextPr:() => ({}), GetParaPr:() => ({})};
  const run = text => ({GetClassType:() => "run", GetText:() => text, GetTextPr:() => ({}), GetStyle:() => style});
  const numbering = {GetLevelIndex:() => 0};
  const item = {GetClassType:() => "paragraph", GetText:() => "1.\tFirst", GetNumbering:() => ({GetLevelIndex:() => 0, GetClassType:() => "numbering"}), GetStyle:() => style, GetNumbering:() => numbering, GetParaPr:() => ({}), GetElementsCount:() => 1, GetElement:() => run("First")};
  const continuation = {GetClassType:() => "paragraph", GetText:() => "More detail.", GetStyle:() => style, GetParaPr:() => ({GetIndLeft:() => 720}), GetElementsCount:() => 1, GetElement:() => run("More detail.")};
  const document = {GetElementsCount:() => 2, GetElement:index => [item, continuation][index]};
  const tree = extract({}, {getJsApi:() => ({GetDocument:() => document})});
  const ordered = {...tree, blocks: tree.blocks.map((block, index) => index ? block : {...block, ordered:true})};
  assert.equal(emit(ordered), "1. First\n\n   More detail.\n");
});

test("continuation after a nested item attaches to the outer item and the list goes on", () => {
  const tree = {blocks:[
    {type:"listItem", level:1, runs:[{text:"Blocking points:", bold:true}]},
    {type:"listItem", level:2, runs:[{text:"sign-in fails"}]},
    {type:"paragraph", indentLevel:1, runs:[{text:"The details."}]},
    {type:"listItem", level:1, runs:[{text:"Next"}]},
    {type:"paragraph", indentLevel:1, runs:[{text:"Indented but after a plain paragraph"}]}
  ]};
  assert.equal(emit(tree), "- **Blocking points:**\n  - sign-in fails\n\n  The details.\n- Next\n\n  Indented but after a plain paragraph\n");
});

test("an indented paragraph that does not follow a list stays a plain paragraph", () => {
  assert.equal(emit({blocks:[{type:"paragraph", indentLevel:1, runs:[{text:"Indented"}]}]}), "Indented\n");
});

test("ordered numbering goes on after a continuation paragraph", () => {
  const tree = {blocks:[
    {type:"listItem", level:1, ordered:true, runs:[{text:"Step one"}]},
    {type:"paragraph", indentLevel:1, runs:[{text:"Detail."}]},
    {type:"listItem", level:1, ordered:true, runs:[{text:"Step two"}]}
  ]};
  assert.equal(emit(tree), "1. Step one\n\n   Detail.\n2. Step two\n");
});
