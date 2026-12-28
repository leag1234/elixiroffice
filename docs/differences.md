# ElixirOffice compared with LibreOffice and ONLYOFFICE

ElixirOffice is an open source office suite that looks and behaves like Microsoft Office. It is based on Euro-Office, itself based on ONLYOFFICE by Ascensio System SIA, and adds its own interface, fonts, privacy choices and optional AI. This page lists the differences a user is likely to notice. Each table compares the same feature in the three suites; a dash (—) means we make no claim. Descriptions of other products reflect what we know and may be out of date: this page is kept up to date as ElixirOffice evolves, and it only describes features that are in published releases (up to desktop 0.4.0). If you find something inaccurate, please [open an issue](https://github.com/leag1234/ElixirOffice/issues).

## In one minute

- **Office habits keep working.** Ribbon, KeyTips, mini toolbar, contextual tabs and the Word, Excel and PowerPoint keyboard shortcuts.
- **Fidelity is measured.** Layout is compared with Microsoft Word on a corpus of public documents, with free metric-compatible fonts and, if you allow it, the fonts installed on your computer.
- **Private by design.** No telemetry and no account. The desktop app converts and edits documents entirely on your computer.
- **AI only if you want it.** Off by default, with the service of your choice (including your own), and nothing is sent without your consent and an explicit request.
- **International.** 45 interface languages, 49 spelling dictionaries, a thesaurus in 17 languages, and Chinese, Japanese and Korean text.
- **Two ways to run it.** A desktop app for Windows, macOS (Apple Silicon) and Linux, or a server version with Murena Workspace and Nextcloud integration.

## Interface and habits

| Feature | ElixirOffice | LibreOffice | ONLYOFFICE |
|---|---|---|---|
| Interface model | The ribbon of Microsoft Word, with the same tabs, groups, contextual tabs, KeyTips and backstage. | Its own menus and toolbars, with an optional tabbed interface. | A ribbon with its own structure and vocabulary. |
| Familiar title bar and mini toolbar | Word's title bar (AutoSave switch, saved state, command search, Share) and a mini toolbar in table cells in Word's order. | Own layout, no mini toolbar in tables. | Mini toolbar without table commands, no AutoSave switch. |
| Keyboard shortcuts | Every Word shortcut the editor can support works on Windows and macOS, including Repeat (F4), Spike and AutoText. | Partial, with its own defaults. | Partial. |
| Shortcuts the browser reserves | The server version offers alternatives that reach the page, a Keyboard Lock in full screen and a dialog listing them. | Desktop application: no such conflict. | No documented alternatives. |
| Editing objects from the ribbon | Charts, tables, pictures, shapes and equations are edited in their own ribbon tabs; the side panel opens only on request. | Sidebar decks. | A properties panel on the right for most objects. |
| Interface size | 80% to 200%, separate from the document zoom. | — | — |

Learn more: [Keyboard shortcuts](shortcuts.md) and [Interface notes](ui.md).

## Word documents

| Feature | ElixirOffice | LibreOffice | ONLYOFFICE |
|---|---|---|---|
| Comments | Word-style balloons in the right margin with reply, resolve, edit and delete; a Comments pane on demand. | Comments in the margin (desktop app). | A Comments pane or a floating bubble on the text. |
| Document views | Read Mode, Print Layout, Outline view with level controls, and Draft view, with Word's keys. | Print, Web and outline views (Navigator); no Read Mode. | Print Layout and a read-only mode; no outline or draft view. |
| Focus mode | Like Word: View > Focus or the status-bar button shows only the document, full screen; the ribbon appears when the pointer reaches the top edge; Esc restores the previous view. | Full Screen (Ctrl+Shift+J). | — |
| Fields | Insert an empty field (Ctrl+F9), show codes (Alt+F9), update (F9) and lock fields; locks are saved in .docx. | A Fields dialog. | A field dialog with a code toggle; no empty field or lock. |
| Task panes | Reveal Formatting (Shift+F1), Selection pane (Alt+F10) and an offline Thesaurus (Shift+F7). | A sidebar (Properties, Navigator) and a thesaurus dialog. | No Reveal Formatting or Selection pane; the thesaurus is a plugin. |
| Read Aloud | Review > Read Aloud (Ctrl+Alt+Space) reads the selection, or the document from the cursor, with the voices of the operating system; Pause, Stop, speed and voice in a bar. Nothing leaves the computer. | Needs an extension or a text-to-speech service. | A plugin. |
| Design tab | Themes, Style Sets, theme colors and fonts, paragraph spacing, watermark, page color and page borders. | Page and paragraph styles with limited document themes. | Color schemes and watermark only. |
| References | Cover pages, Quick Tables, citations and bibliography (APA, MLA), and an index. | A bibliography database and an index with its own interface. | No citations and no index. |
| AutoCorrect | Word's "Replace text as you type" with a typo list per language, plus capitals, TWo INitial CApitals, quotes, dashes and symbols, and AutoFormat as you type: `---` + Enter draws a border line, `+---+---+` + Enter creates a table; Ctrl+Z restores what you typed. | An AutoCorrect replacement table. | First letter, quotes and dashes; no typo list. |
| Block selection and split window | Column selection (Alt+drag) and a split window with its own scroll (Ctrl+Alt+S). | Block selection and Window > New Window. | No block selection and no split view. |
| Mail merge | The Mailings tab: recipients from a CSV or XLSX file, preview, and merge to one document, one PDF or one PDF per recipient (server version). | A Mail Merge wizard and toolbar (database or spreadsheet). | Mail merge in the right panel. |
| Font sizes and text boundaries | Font sizes up to 1638 pt (4000 pt in presentations, 409 pt in spreadsheets), the limits of Word, PowerPoint and Excel; File > Options > Show text boundaries draws dotted lines around the text area of each page column, on screen only, like Word. | Font sizes up to 999.9 pt; text boundaries in Options. | Font sizes up to 300 pt; no text boundaries. |

Learn more: [Interface notes](ui.md) and [Keyboard shortcuts](shortcuts.md).

## Spreadsheets

| Feature | ElixirOffice | LibreOffice | ONLYOFFICE |
|---|---|---|---|
| Errors inside a range | MEDIAN, STDEV, CORREL, SLOPE, NPV, IRR and similar functions return an error found in their range, like Excel; about 60 functions were measured against desktop Excel with errors, text, blanks and booleans in their arguments. | Not compared. | Several of these functions skip the error and return a number (sdkjs of May 2026). |
| Unusual argument values | 8,909 formulas of 290 functions compared with desktop Excel; the differences that matter are fixed, including the fast search of XMATCH and XLOOKUP, CHAR 128 to 159 and calculations that never ended. Known limits: dates of January and February 1900 and a few extreme values. | Not compared. | The fast search of XMATCH has the same fault (sdkjs of May 2026). |
| Typed array formulas and @ | A typed formula with one result that needs dynamic arrays (`=MAX(A1:A5*B1:B5)`) is calculated and saved as Excel does. In files from older versions of Excel, @ is shown only where Excel shows it, so editing a formula keeps its result. VLOOKUP and HLOOKUP accept wildcards; approximate text searches follow the order of texts of Excel. Known limits: the order of accented letters follows English rules; INDEX and VLOOKUP return all values of an array constant, where Excel uses only the first one |
| LET and LAMBDA formulas | LET, inline LAMBDA calls such as `=LAMBDA(x,x+1)(A1)` and LAMBDA functions defined in the Name Manager (`=ADDONE(A1)`) calculate like Excel and are saved in Excel's own form, so files from Excel keep working after an edit. A named LAMBDA that calls itself gives #NUM! instead of a value. | LET from version 24.8; no LAMBDA. | Neither function (#NAME?). |
| Excel shortcuts | Every Excel shortcut the editor can serve works on Windows and macOS, including Repeat (F4), End mode, Extend and Add modes, Point mode and Paste Special. | Its own defaults, with partial Excel keys. | Partial, without Repeat, End or Extend modes. |
| Flash Fill and Quick Analysis | Ctrl+E fills a column from examples; Ctrl+Q offers data bars, color scales, icon sets, charts and totals. | No Flash Fill, no Quick Analysis. | None. |
| Auto Fill Options | After a drag, a button next to the filled cells offers Copy Cells, Fill Series, Fill Formatting Only and more. | The fill handle uses the default, with no options button. | None. |
| Chart galleries | Insert > Charts has one gallery button per chart family, with previews by sub-type. | A single Chart button with one long gallery. | — |
| Chart Design ribbon | Chart Design (Word, Excel, PowerPoint) has Add Chart Element (axes, titles, labels, error bars, gridlines, legend, trendline), Quick Layout, Change Colors (Colorful and six Monochromatic palettes) and Chart Styles, as in Office. | Chart elements by menu and dialogs. | Chart elements in the side panel and a floating button. |
| Sort in Word | Sort (Home > Paragraph and Table Layout > Data) orders paragraphs or table rows by up to three keys, as text, number or date, ascending or descending, with a header-row choice, tab or comma separated fields and a case option; one undo step, formatting stays with each paragraph or row. | Sort in Writer for selected paragraphs and tables, no field separators. | No sort for paragraphs or tables. |
| Review tab | Review has Spelling (F7), an offline Thesaurus for the text of the active cell, Workbook Statistics, and New, Delete, Previous, Next and Show Comments, like Excel. | Spelling and Thesaurus under Tools; no workbook statistics. | A spell-check pane and a Comments pane; no thesaurus or statistics. |
| PivotTable grouping | PivotTable Analyze > Group Selection, Ungroup and Group Field: dates by days, months, quarters and years, numbers by ranges, or items by hand. | Group in the PivotTable context menu. | Group in the context menu; no ribbon buttons. |

Learn more: [Excel shortcuts](shortcuts-excel.md).

## Presentations

| Feature | ElixirOffice | LibreOffice | ONLYOFFICE |
|---|---|---|---|
| Selection pane | Alt+F10 lists the objects of a slide; you can select, hide, show and rename them. | No Selection pane. | — |
| Sections | Add, rename, collapse and remove sections, in the thumbnails and in the Slide Sorter; saved in PowerPoint files. | No sections: the slides are one list. | — |
| Slide Sorter and Presenter View | A thumbnail grid with drag reorder, and a Presenter View that shows the next slide beside the notes. | Impress has a Slide Sorter. | Neither the sorter nor the next-slide preview. |
| PowerPoint keyboard | PowerPoint keys in text, regroup, pane cycling, and pen, eraser and laser during the show. | Its own defaults. | Several PowerPoint keys missing. |
| Table ribbon | Table Design and Layout tabs with Borders (presets, pen weight and color), Cell Size (row height, column width, distribute), Cell Margins presets and Text Direction. | A table toolbar with border and cell dialogs. | Table properties in a side panel. |
| Design: Fonts and Background Styles | Design > Fonts (the Office list of theme font pairs) and Background Styles (12 solid and gradient styles of the theme colors), applied to all slides. | Master Slide fonts and backgrounds by hand. | Colors only. |
| WordArt Styles | Shape Format (PowerPoint, Word) has Quick Styles, Text Fill, Text Outline and Text Effects (Transform), like Office. | Fontwork gallery and toolbar. | Text Art settings in a side panel. |

Learn more: [PowerPoint shortcuts](shortcuts.md) and [Interface notes](ui.md).

## Fonts and fidelity

| Feature | ElixirOffice | LibreOffice | ONLYOFFICE |
|---|---|---|---|
| Layout fidelity | Measured against Microsoft Word on a corpus of public documents, and tracked as changes land. | Not measured publicly. | — |
| Metric-compatible fonts | Substitutes with the metrics of Verdana, Tahoma and Calibri Light (the Office headings font, in its light weight), the real Noto Sans and Ubuntu families are bundled, so documents in these fonts keep their line breaks and page count without the original fonts. | Carlito and Caladea for Calibri and Cambria; DejaVu for the rest. | Carlito, Caladea and the DejaVu fonts. |
| Fonts of your computer | With your consent, documents are laid out with the fonts installed on your computer (Calibri, Cambria, school fonts); nothing is uploaded. | Desktop app only. | Server fonts only in the web editor. |
| School fonts | The Marelle fonts and Seyes-ruled school cursive are included, so teachers' documents show the real letterforms. | Not shipped. | Not shipped. |
| PDF export | The PDF is written on your computer (browser or desktop) with the same fonts as on screen, selectable text and embedded fonts; no upload. | Desktop export with its own layout engine. | The server writes the PDF with its own fonts. |

Learn more: [Fidelity measurement](fidelity.md), [Fonts](fonts.md), [Computer fonts](localfonts.md) and [PDF made in the browser](client-pdf.md).

## Privacy and AI

| Feature | ElixirOffice | LibreOffice | ONLYOFFICE |
|---|---|---|---|
| Telemetry | None, and no account. Nothing goes to the publisher. | No telemetry by default. | The upstream code has telemetry hooks (disabled in ElixirOffice). |
| Password-protected files | Open, save, change and remove passwords on Word, Excel and PowerPoint files and their OpenDocument equivalents, locally, including OpenDocument files protected by LibreOffice 24.2 or later. | — | — |
| Ask Elixir (AI) | Optional. Ask from the search box, right-click or the mini toolbar; edits are proposed and can be undone in one step. | No built-in AI. | An AI plugin, oriented to text. |
| AI configuration | Off by default. You pick any compatible service, including your own; keys are never sent to the browser and consent is requested first. | No AI, or a service chosen by the build. | An AI plugin with a provider list. |

Learn more: [AI features](ai-features.md) and [Passwords](local-passwords.md).

## Desktop app

| Feature | ElixirOffice | LibreOffice | ONLYOFFICE |
|---|---|---|---|
| Local editing | Documents are converted and edited on your computer, with no server and no account. | A desktop application. | — |
| Save As | On Windows and macOS one native Save dialog with the type list preset to the current format, like Microsoft Office; on Linux a dialog that describes each format; both warn before anything is lost or overwritten, in 45 languages; text documents open and save Markdown (.md), written back from the document itself: headings, lists, task lists, tables, links, code blocks and quotes stay Markdown. | Native format and destination controls. | A format-button chooser. |
| Errors and notices | One Office-style place each: a single ElixirOffice dialog for failures (plain sentence naming the document, Show details, Copy diagnostics) and one closable message bar at the top for notices; never a bare "Error". | Native message boxes. | In-editor alert windows and notifications. |
| Mail attachments | A document opened from a temporary folder (mail attachment) shows a notice, and its first Save goes to Save As in Documents so changes are not lost. | Saves in place. | Saves in place. |
| Recent files | Remove one file from the Home list, or clear the list, without touching the files. | Remove from list; clear the list. | A recent list on the start page. |
| Windows and tabs | One window per document by default, with optional tabs. | — | One document per window. |
| PDF files | Open, annotate, fill forms and save PDFs. | — | — |
| External links between workbooks | Data > External Links lists the linked workbooks and updates values from files on your computer (absolute path, then the same relative path or file name next to the open workbook), changes the source or opens it, like Excel's Edit Links; the open-time prompt asks before updating, and a missing source leaves the values unchanged. | Edit > Links to External Files. | Web version only. |
| Display language | Choose the interface language independently of the document language, with a temporary override at startup. | — | — |
| Updates | A daily check for new releases on GitHub (turn it off in Options); signed updates install from inside the app on Windows and Linux AppImage. | — | — |
| Compact title bar | Optional, on Linux/X11. | — | — |
| Hide the Quick Access Toolbar | Optional, like Word: right-click the quick access toolbar or the ribbon tab row, or Options > Window; the title row is 8 px shorter and the choice applies at once to every open document. | — | — |
| Add commands to the Quick Access Toolbar | Like Office: right-click any ribbon button and choose Add to Quick Access Toolbar, or Remove from Quick Access Toolbar on the added command; kept separately for Word, Excel and PowerPoint. | Customize Toolbars dialog. | A fixed list of commands to show or hide. |

Learn more: [Desktop app](desktop.md) and [Display language](desktop-display-language.md).

## Server and storage

| Feature | ElixirOffice | LibreOffice | ONLYOFFICE |
|---|---|---|---|
| Your own cloud | Connect Murena Workspace or Nextcloud (secure Login Flow, revocable app password): browse, open, save with conflict copy, and your real name on comments and tracked changes. | Local files, and WebDAV through the file dialog. | Nextcloud, ownCloud and Seafile connectors inside the storage. |
| Convert locally | An opt-in mode in the browser that opens, edits and downloads six Office and OpenDocument formats without sending the file to a conversion server. | A desktop application. | Hosted conversion by default. |
| Self-hosting | A Docker deployment behind HTTPS with an install guide; AI is off unless you configure it. | — | — |

Learn more: [Storage](storage.md), [Server install guide](install-server.md) and [WebAssembly converter](wasm.md).

## Languages and writing tools

| Feature | ElixirOffice | LibreOffice | ONLYOFFICE |
|---|---|---|---|
| Interface and dictionaries | 45 interface languages, 49 spelling dictionaries and a thesaurus in 17 languages. | — | — |
| Spelling correction | Right-click gives up to five suggestions, Ignore All, Add to Dictionary and a Language menu; F7 jumps to the next error. | Suggestions in the context menu and a user dictionary (desktop only). | Three suggestions with "More variants"; add to dictionary in the desktop app only. |
| Language dialog | Word's Language dialog with recent languages, search and "Do not check spelling or grammar". | A Language dialog under Tools > Language. | A 250-entry language list. |
| Japanese and Chinese paragraph units | Indents in characters (字) and spacing in lines (行) from Word documents are laid out and saved like Word; the Paragraph dialog shows and accepts them in the Japanese and Chinese interface. | Character and line units when Asian language support is on. | Lengths only: character units from Word documents are not applied. |

Learn more: [Thesaurus](thesaurus.md) and [Interface notes](ui.md).

## Not yet available / known limits

- **Installers are not signed by a publisher.** Windows SmartScreen warns on first launch; the macOS app is not notarized (use Open Anyway), and macOS support is Apple Silicon only.
- **AppImage on Ubuntu 24.04 and later** may need the Chromium sandbox allowed by the system; the .deb package sets this up.
- **Chinese, Japanese and Korean text** displays correctly when Computer fonts is allowed and such a font is installed; a bundled fallback without it is planned for 0.5.
- **Mail merge in the desktop app** is planned for 0.5; it works in the server version.
- **Offline gaps** in the desktop app: document compare and combine, version history, real-time co-editing, macros and plugins.
- **Fonts embedded in a document** are used for that document when no installed or bundled face exists, and they are kept when the document is saved; **picture bullets** are drawn and kept on save.
- **Hairlines in pictures**: lines of SVG pictures (also WMF/EMF drawings saved by Word as SVG) that would be thinner than one pixel are drawn one pixel wide, as in Microsoft Word; browser-based editors draw them almost invisible.
- **Office 2016 extended charts** (sunburst, waterfall, box and whisker) are kept on save in Word, Excel and PowerPoint files, also when a generator links them as classic charts, and show the picture Office stored for them.
- **Sunburst and treemap charts** are drawn like Office: levels in the right order, one colour per top-level branch, labels inside the segments; waterfall and funnel show the leaf names.
- **DOCX style ids** ("Heading1", "Titre1Car") are kept on save with every reference to them, so macros, templates and round-trip comparisons keep working.
- **Local file hyperlinks** (file://, absolute or relative paths) are accepted in Calc, Word and Slides; the desktop app asks natively and opens the file with the system, never a program or script.
- **Ribbon conformity audit**: an automatic check of every ribbon tab in four languages and three widths runs on every test build.
- **PDF**: editing the original text of a PDF, OCR and PDF to Word conversion are not supported.
- **OpenDocument files are converted, not edited natively**: line breaks, heading levels and links are kept, but comments in text, sections and columns, computed fields (date, title, caption numbers), slide transitions and sheet tab colours are not kept on save. Embedded objects are protected by the save guard. [What is kept, changed, lost](opendocument.md).
- **Beta software.** The server version is 0.1.1 and complex formatting, fonts and embedded objects can still convert differently: check important documents.

Detailed engineering notes: historical engineering log.
