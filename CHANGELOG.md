# Changelog

## Desktop 1.0.0 — release candidate 5 (1.0.0-rc.137)

- Excel: a formula that points to a cell of another open workbook keeps the folder of that workbook, so the link still works after saving and opening again; before, only the file name was kept and the formula could show #REF!. After Enter, the window of the formula comes back to the front, as in Excel. In Data > External Links, Change Source works and updates the values, the status stays correct after an update, and undoing an update no longer turns the formulas into #NAME? at the next opening (#223).
- Word, Japanese, Chinese and Korean: on Linux the candidate window opens under the text being composed from the first character, at any font size, and no longer covers it. On Windows, macOS and Linux the position given to the input method now covers the full height of the text (#102).
- OpenDocument: German dates such as 09.08.26 keep their two digits also when LibreOffice, running with German regional settings, saved the file without the language of the date format (#16).
- PowerPoint: a presentation opened before the fonts of your computer are ready now changes to them, with the right letter spacing, in the slide, its tables, charts and thumbnail. The change announced for this in release candidate 3 did not work in PowerPoint (#222).
- Word, Excel and PowerPoint: after a click on Insert Footnote, Insert Endnote and some comment, view and transition buttons, the keyboard goes back to the document. Until now the text typed next was lost until you clicked in the page (#230).
- Editors follow the light or dark mode of the system while a document is open, when no theme was chosen (#232, contribution by Marcel Karger).
- Word: leaving Multiple Pages brings the insertion point back on screen (#210).
- A font file of your computer that cannot be read no longer stops the document: another font is used (#229).

## Desktop 1.0.0 — release candidate 4 (1.0.0-rc.136), published 2026-12-29

- Security: Electron 45.8.2 (Chromium 156), which fixes the critical Chromium flaw CVE-2026-155242 (use after free in the file reading interface, which crafted web content could use to run code outside the sandbox). No Electron 44 release has this fix.
- Word and PowerPoint: Print in File > Print sends the job to the printer chosen there, with its copies, colour and two-sided settings, as Office does. The system print dialog no longer opens a second time from the default printer and settings; the panel's system dialog button still opens it.

## Desktop 1.0.0 — release candidate 3 (1.0.0-rc.128), published 2026-12-28

- Word documents that contain an embedded Visio drawing, or another object whose preview picture is in an unusual format, could not be opened since 0.9.9 ("Aborted(missing function: heif_check_filetype)"): fixed in the converters of the desktop app (#226).
- Documents with a picture linked by web address instead of embedded no longer fail to open in the desktop app; the picture is shown as missing, as Office does offline.
- Fonts of your computer: on Windows the installed fonts now reach open documents a few seconds after start instead of 15 to 45 seconds, in Word, Excel and PowerPoint, and slides and their thumbnails are redrawn when the fonts arrive (#222).
- PowerPoint: when the installed fonts replace the bundled ones, Arabic and other shaped text is shaped again with the new font, so it cannot turn into wrong characters at the next redraw (#224).
- Excel: Data > External Links now works in the desktop app, like Edit Links in Excel: it lists the linked workbooks, updates their values from files on this computer (the saved path, then the same relative path or file name next to the open workbook), changes the source and opens it. A missing source leaves the values unchanged (#223).
- Excel: choosing a fit-to-page scaling in File > Print no longer stops with an error ("Cannot read properties of undefined"); this came with release candidate 2 (#227).
- Word: File > Options > Show text boundaries draws dotted lines around the text area of each page column, on screen only, as in Word (#219).
- Word, PowerPoint and PDF: font sizes up to 1638 pt (4000 pt in PowerPoint), the limits of Office; sizes above 300 pt were refused.
- Word: Page Setup is a tabbed dialog like Word's (#215). The document language can be set for the whole document from any cursor position, and the Language dialog offers the selected text or the whole document (#216). With Japanese, Chinese and Korean input methods on Linux, the candidate window opens below the text being composed instead of over it (#102).
- Word: in Multiple Pages, Page Down and Page Up move by a row of pages, as in Word, and holding the key keeps the cursor on screen (#210).
- OpenDocument: German dates written by LibreOffice keep their day and month after a round trip (#16). Workbooks whose theme picture has no target no longer stop the converter, and saving keeps the link to the theme picture (#217, #218).
- Charts: a chart setting written without a value, as python-pptx does for defaults, now takes its Office default, so a pie set to vary colours by slice keeps its colours and the legend stays on the right (contribution by Michel-Marie Maudet).
- Track changes: PDFs made by the server converter show deleted text in its line instead of dropping it (contribution by Michel-Marie Maudet).
- Mail merge: loading the recipients no longer shows "file completion is unconfirmed".

## Desktop 1.0.0 — release candidate 2 (1.0.0-rc.123), published 2026-12-26

- Updates: the release banner offers "Install update" again; from 0.9.9 on it only offered "Download" (#74). On Linux, the AppImage update now has time to copy the new image on slow disks instead of giving up (#74).
- Updates: a stable version is now offered only stable versions; release candidates are offered to users of a release candidate. (0.9.9 itself still offers release candidates.)
- Word: after View > Zoom > Multiple Pages or 100%, the keyboard goes back to the document; 100% leaves Multiple Pages, so one click on Multiple Pages turns it on again (#209, #210).
- Word: Page Down and Page Up move the cursor with the view, so it stays on screen at any zoom (#210).
- Word: with formatting marks shown, a full-width space (U+3000) is shown as a small square, as in Word (#214).
- Word, Japanese and Chinese interface: the Tabs dialog shows the default tab stop and tab positions in 字, as Word does (#204).
- Privacy: the desktop app no longer connects to Google. Electron's built-in spellchecker (not used by ElixirOffice, whose editors have their own spellchecker and bundled dictionaries) downloaded a Hunspell dictionary from redirector.gvt1.com at startup on Windows and Linux; it is now disabled in every window. Chromium background services that can make requests without a user action (safe browsing, translate, network time, DNS prefetch, field trials and others) are also off. The only automatic connection left is the update check to GitHub, which sends no personal data and can be turned off in Options; AI requests go only to the service you configure.
- AI settings on Linux: on desktops that Electron does not recognise (for example niri), saving an API key failed with a wrong "Use HTTPS" message. The app now uses the system keyring (Secret Service) there, and the settings say when no keyring is available (#213).
- Excel: when the recalculation on open fails (for example a defined name that refers to itself), the workbook keeps its saved values and later calculations are correct; before, some cells could show #NAME? and be saved that way.
- Security: OpenSSL 4.0.4 is now also in the server converter. A server image built for 1.0 RC1 still contained OpenSSL 4.0.3 from a build cache and was not published.

## Desktop 1.0.0 — release candidate 1 (1.0.0-rc.118), published 2026-12-24

- Word, Japanese and Chinese: indents in characters (字) and spacing in lines (行) from Word documents are laid out as in Word: 1 字 is the font size of the paragraph text and 1 行 the line pitch of the document grid (12 pt without a grid), and they are kept on save. With the interface in Japanese or Chinese, the Paragraph dialog and the right panel show and accept these units; a length typed in mm or pt stays a length (#203).
- Word, Japanese: the Paragraph dialog uses Word's labels and the full line spacing list (Single, 1.5 lines, Double, At least, Exactly, Multiple), and a new blank document uses Word's ja-JP defaults (Yu Mincho 10.5 pt, justified, no paragraph spacing, 18 pt line grid) (#203).
- Word: decimal and bar tab stops are laid out like Word, and the Tabs dialog uses Word's labels (#204). Right-click > Paragraph... opens the same Paragraph dialog as the ribbon (#205).
- Word: the page, column and section break marks shown with non-printing characters follow the interface language (#206). Clicking in the left margin selects a line in headers and footers too (#207).
- Word: the Multiple Pages zoom now shows several pages side by side, like Word, and One Page shows the top of the page after Page Width or 100%. Page Down and Page Up stop at the top of each page instead of moving by one window height (#209, #210).
- PDF viewer: characters of some embedded fonts (CID fonts without a glyph map, for example the minus sign in some exported PDFs) were not drawn: fixed (#208).
- Japanese interface: the labels of the print panel no longer wrap, and the Margins dialog uses Excel's labels in the spreadsheet editor (#202, #135, #149).
- Excel: in workbooks marked "recalculate on open" (common for files written by scripts and exports), links to other workbooks opened as #REF! or 0, and VBA functions, WEBSERVICE, RTD and CUBE functions showed #NAME? instead of their saved values; saving then lost the real values (since 0.9.9). They now keep their values (also in cells that use them, and in defined names that contain them), the file's iterative calculation settings are used, and such files open faster. If this recalculation fails (for example a name that refers to itself), the workbook still opens.
- Excel: printing and PDF export of long sheets again use Excel's row height (since 0.9.9 some sheets fitted two extra rows per page and printed one page less than Excel), and "Fit to N pages tall" now counts wrapped-text rows at their real height and the repeated title rows, like Excel.
- When the editor runs into an internal problem, an Office-style dialog now explains that your changes are kept and offers Save a Copy; Show details gives a short technical report (no document content, no file names) that you can copy or use to report the problem on GitHub. Nothing is sent automatically; the desktop app also keeps the last reports in a local log.
- OpenDocument files protected with a password in recent LibreOffice versions (24.8 and later: AES-256-GCM with Argon2id, whole-package encryption) now open; before, they could not be opened at all (#16).
- Excel: printing and PDF export no longer add blank pages at the end of a sheet (for example a last column strip that only a long header reaches); blank pages between pages with content are still printed, as in Excel.
- Excel: sheets that Excel prints on Letter paper (saved with printer settings but without an explicit paper size) are now printed and exported on Letter instead of A4, so page breaks and page counts match Excel.
- PowerPoint: symbols typed in Wingdings inside text (for example the arrow in "→ text") were not drawn when Wingdings is not installed; text typed into a picture placeholder now has the bullet, size and alignment of the slide master; picture bullets on empty lines are spaced and placed like in PowerPoint.
- Security: OpenSSL 4.0.4 in the converter (server and desktop). The server images up to 0.9.9-security.1 contained OpenSSL 4.0.1 instead of the 4.0.3 listed in SECURITY.md, and the desktop converter is presumed affected too: the build reused a prebuilt library from a shared cache. Third-party libraries are now always built from their pinned sources; see SECURITY.md.

## Desktop 0.9.9 — published 2026-12-19

- Presentations: typing a hyphen or a space in a shape or a text box showed "An error occurred while working with the document" and blocked editing, since 0.9.8: fixed (#193).
- Opening a .csv or .txt file that is not in UTF-8 (for example exported in Windows-1252 by a Windows program) failed with "The file could not be read". Such files now open in the code page of the system, like in Excel (#194).
- Windows and Linux: holding Alt and pressing J opens the Draw tab, as in Word; the Alt, J, I key tip sequence is unchanged (#138, contribution by Lohith Mahesh).
- Word: table styles such as Grid Table 1 Light set Arial on every other row, so a table mixed two fonts; every cell now keeps the document font, like Word (#196).
- Word: in a window that is not maximized, a style chosen in the Styles dropdown was not applied, or another one was, when the ribbon gallery also showed it (#195).
- Linux: a document opened through a symbolic link (for example a desktop link to a file on a server) was refused; it now opens the document the link points to, and saving changes that file (#198).
- Server deployment: the bundled Caddy configuration refuses the DocBuilder API, which the editors, Nextcloud and WOPI hosts do not use, and server images can no longer be built from engine sources without its security fixes (contribution by Akhil).
- Engine: the converter and the editors include two months of upstream fixes (December 2026): format readers, security fixes and the V8 14.6 JavaScript engine of the server. Measured before release: Word layout of the 74 reference documents, 8,576 Excel formulas and the interface tests give the same results as 0.9.8.
- macOS: the ~$ lock file that tells Office and other users that a document is open was visible in the Finder next to the document. It is now hidden, as Office for Mac does; it is still removed when the document closes.
- Security (server): the document builder API is off by default and tokens are bound to their operation (CVE-2026-110385, CVE-2026-113627). The converter rejects unsafe parameters and checks native file reads by path component. The private-address filter also covers HTTPS. 22 memory-safety fixes of the format readers. These shipped first as the 0.9.8-security.1 to .3 server images.
- Security (desktop): Electron 44.13.3, with the Node.js 24.24.0 security release and Chromium and V8 security fixes.
- Security (editors): a macro can no longer reach the browser's global eval or the async function constructors, and so cannot run code outside the limits of a macro. The plugin HTML paste is parsed in a sandboxed frame.
- Interface: the desktop-only strings (saving, recent files, updates, errors) are translated in all 44 interface languages. In German and Spanish, the Save button of the start page was in English: fixed.
- Windows: in-app updates failed in 0.9.7 and 0.9.8 with "The update couldn't be installed": the update cache lock required Node.js 24.22.1 exactly, while Electron 44.12.1 ships Node.js 24.23.0. The lock now accepts the qualified libuv family (1.x from 1.52). Windows users of 0.9.7 and 0.9.8 must install the next version by hand once (#74, #155, #122).
- Spreadsheets: an error in a range is no longer hidden. MEDIAN, STDEV, CORREL, SLOPE, NPV, IRR and other functions skipped it and showed a plausible number; they now return the error, like Excel. After an AGGREGATE or SUBTOTAL formula failed, SUM could skip errors or hidden rows for the rest of the session: fixed. SUMPRODUCT and PRODUCT no longer count numbers stored as text in a range, AVERAGE of an empty range is #DIV/0!, and CORREL works on whole columns. If a formula now shows an error, a cell of its range contains one.
- Spreadsheets: ordinary functions follow Excel for more argument values. 8,909 formulas of 290 functions were measured in desktop Excel. WORKDAY, FIXED, DOLLAR, BASE, CUMPRINC and POISSON.DIST no longer calculate for ever with a huge argument; FLOOR of a negative number, DDB without salvage value, HOUR of an empty cell, ROUND of a number stored as text, SWITCH with NA() as default, MROUND and the BIT functions with large numbers are fixed; decimal row and column numbers are truncated.
- Spreadsheets: XMATCH and XLOOKUP with the fast search modes (2 and -2) returned a wrong row or #N/A when the exact value was not in the list: fixed. CHAR and CODE use the Windows characters for 128 to 159 (euro sign, quotes, dashes), VALUE reads "1.23E+10", UNICHAR and UNICODE handle emoji.
- Spreadsheets: COUNTIF, SUMIF, SUMIFS, AVERAGEIF and similar functions treat empty values like Excel. A criterion that points to an empty cell looks for 0 (it counted the empty cells), "<>" keeps the cells whose formula returns an empty text, and "=" finds only cells that are really empty.
- Spreadsheets: formulas such as =MAX(A1:A5*B1:B5), =AVERAGE(IF(A1:A5>2,B1:B5)) or =INDEX(B1:B5,MATCH(1,(A1:A5=5)*(C1:C5="x"),0)) showed #VALUE! or a wrong number when they were typed; they now calculate and are saved like in Excel, which also reads them correctly.
- Spreadsheets: in a file from an older Excel, opening =SUMPRODUCT(A1:A5*B1:B5) for editing showed @ signs and pressing Enter changed the result to #VALUE!. The @ now only appears where Excel shows it (checked on 8,576 formulas), and entering the formula again keeps its result.
- Spreadsheets: VLOOKUP and HLOOKUP find texts with * and ? ("smith*"); VLOOKUP to the left with IF({1,0},...) or CHOOSE({1,2},...) works; functions that combine a row and a column of values, such as SUMPRODUCT(MOD(A1:A5,{2,3})), no longer use only part of them.
- Spreadsheets: MATCH, LOOKUP, XMATCH and XLOOKUP follow the order of texts of Excel in approximate searches (capital letters and accents gave a wrong row), MATCH is much faster on long sorted lists, and MATCH and XMATCH no longer mix up their results in the same sheet.
- OpenDocument spreadsheets (.ods): times and date formats were damaged on save. A time such as 13:05 became 0:00 in LibreOffice, a cell with the format hh:mm could show 0.545, quoted text in a format ("31 de dezembro") was read as a day, and durations over 24 hours were wrong. Dates with the format DD.MM.YY opened as 31,12,26 in German and other languages with a decimal comma. Saving and opening are both fixed (#17).
- Windows: installation is much faster (3 minutes instead of 7 on the slowest test computer): the 15,800 offline Help files are now in one archive (#161).
- Windows: the in-app update was refused when the name of the installation folder only differed in upper and lower case from the shortcut.
- Windows and macOS: saving a whole workbook as PDF was no longer possible from Save As or Export since 0.9.6, only the active sheet was written. After the file name, the PDF panel opens again with the print range (active sheet, chosen sheets, entire workbook, selection), the page setup and the preview (#190).
- Spreadsheets: after copying or cutting cells, Enter pastes them into the selected cell or group of cells, like Excel (#189).
- F12 opens the Save As window directly (it showed an almost empty page), also in presentations.
- Word: Focus mode, like Office (View > Focus or the status bar): only the document, full screen (#185).
- Word: F7 and Review > Spelling open a Spelling pane, as in Word: the misspelled word and its suggestions, with Change, Change All, Ignore, Ignore All, Add to Dictionary and Next (#159).
- Word and PowerPoint: the left panel check box of the View tab opens the left panel again (#181).
- Quick Access Toolbar: right-click a ribbon button and choose "Add to Quick Access Toolbar", as in Office; right-click it again to remove it (#184).
- Windows: saving to a long path works up to Word's limit of 259 characters; it failed from about 215 characters with "This Windows path is too long" (#156).
- Linux: "Install updates automatically" works when the AppImage is in a folder you made yourself, such as ~/apps; it stayed off on Ubuntu and similar systems (#157).
- Home and New: the template thumbnails are aligned (#182).
- Contributions by Lohith Mahesh: documents open without waiting for the Recent list to be saved; PDF files open without starting the Office converter; the desktop messages are translated in Spanish and Portuguese; Hong Kong font names use Hong Kong glyphs; the document engine reports the real PDF page count and writes each PDF page the same way every time.

## Desktop 0.9.8 — published 2026-12-09

- New: Presentations: Presenter View works in the desktop app, with the current slide, the speaker notes, the next slide and a timer; the slideshow covers the whole screen (#140).
- New: Presentations: Insert > Video and Insert > Audio add a video or sound file from the computer to a slide (#150).
- New: Word: Review > All Markup can show deleted text in balloons in the right margin, level with its line, with Accept and Reject buttons, as in Word. The Balloons menu offers Word's three choices: show revisions in balloons, show only comments and formatting in balloons, show all revisions inline. Display only: the saved document is unchanged (#151).
- New: Word: the left margin is a selection bar, as in Word: the pointer becomes the selection arrow; click selects the line, double-click the paragraph, triple-click or Ctrl+click the whole document, dragging extends line by line and Shift+click extends the selection (#136).
- New: Options: "Keep ElixirOffice ready in the background after the last window closes" (off by default): the next document then opens faster.
- Fix: Spreadsheets: formulas that read the result of a dynamic array (UNIQUE, FILTER, SORT...) are recalculated when that result grows or shrinks; MATCH and VLOOKUP over a growing UNIQUE list returned stale results (#152).
- Fix: Spanish interface: Ctrl+N, Ctrl+S and Ctrl+K did nothing and Ctrl+B applied bold, because the Spanish Word shortcuts were reset to the English ones when the editor loaded the shortcut settings; Ctrl+N bold, Ctrl+S underline, Ctrl+K italic and Ctrl+B find now work as in Word in Spanish (#153).
- Fix: AI: with Gemini 3 models, actions that use tools (for example "add page numbers") failed with HTTP 400 "missing thought_signature"; the signature Gemini attaches to each tool call is now sent back as received (#154).
- Fix: Japanese, Chinese and Korean input: the candidate window no longer covers the underline of the text being converted; it opens just below it (#102).
- Fix: Brazilian Portuguese interface: the ribbon tabs read Início, Exibir and Revisão, as in Microsoft Office (#116).
- Fix: OpenDocument spreadsheets: charts keep their data on save and reopen: bubble sizes, category labels of line charts, the date format of a date axis and the data ranges of scatter charts were lost or mixed up (#17).
- Fix: PowerPoint files whose charts keep their data in an embedded legacy Excel workbook were refused at open; they now open.
- Fix: Linux: a document on a GVfs mount (such as OneDrive) was sometimes reported as locked by another user (#114).
- Fix: 87 bug fixes reviewed one by one from ONLYOFFICE and Euro-Office, among them: Excel workbooks with rich values (cached values of linked data types) failed to open; a paragraph border spread to the empty lines around it; Table > Split cell moved the other columns; converting some rows of a table to text showed an error; line breaks inside imported CSV cells were lost; Autofit row height applied only to the first selected row; COUNTIF over several sheets crashed; and about forty crashes (watermark deletion, drag and drop of text with an equation, document versions, slide thumbnails, charts, PDF forms and annotations). Security: text shown in macro, PDF form, spreadsheet warning and plugin dialogs, and the co-editor avatars and version history on servers, is now escaped.
- Fix: Japanese interface: margins, text wrapping distances and text box insets read 上 instead of トップ, as in Office (Word Margins dialog, shape and table settings, spreadsheet Print panel); the Top 10 AutoFilter reads 上位 / 下位 as in Excel (#135, #149).
- Fix: Spreadsheet Margins dialog: "Center on page" lists Horizontally before Vertically, as in Excel (#149).
- Fix: Word File > Print: the Pages and Copies labels no longer wrap one character per line in Japanese; the copies label reads 部数 as in Word (#135).
- Fix: Word Paragraph dialog: the preview is no longer cut by the OK/Cancel buttons; Tabs dialog: space above the OK/Cancel buttons (#135).
- Fix: Options: content no longer shows below the Save/Cancel buttons when the dialog scrolls (the hardware acceleration checkbox appeared under them); "Show the Mini Toolbar on right-click" is translated in Japanese (#135).
- Fix: server and desktop: plugin buttons were dropped from the side menus when the editor rebuilt them, so a panelRight plugin opened early in the spreadsheet editor stayed hidden. Backport of ONLYOFFICE/web-apps aed5b1aa; reported by Michel-Marie Maudet (Linagora) (#148).

## Desktop 0.9.7 — published 2026-12-05

- Security: Electron 44.12.1 (backported Chromium, V8, Skia, ANGLE and other fixes).
- New: docengine, a headless conversion and document-builder image (`ghcr.io/leag1234/elixiroffice-docengine`) built from the same core as the server and published with each release. It converts DOCX, XLSX, PPTX, ODF and legacy DOC/XLS/PPT files to PDF and PNG pages, runs document-builder scripts in a locked-down container, and refuses hostile packages (zip bombs, path traversal, DTDs, encrypted files) with explicit error codes. Each image comes with a build record, an SPDX SBOM and an acceptance report.

- Fix: Spreadsheets with a comma decimal separator (French, German...): a number typed without its leading zero in a formula, such as =,3*5, was refused as an incorrect operator; it is now read as 0,3, as in Excel (#143).
- Fix: Dark themes: the style names under the Home > Styles gallery previews were drawn dark grey on the dark tiles and were almost invisible; they now use the theme text colour (#145).
- Fix: Japanese, Chinese and Korean input: the input method candidate window opened to the right of the cursor, further away as the text being typed grew (the width of that text was counted twice); it now opens at the cursor, as in other applications (#102).
- New: Spanish interface: keyboard shortcuts follow Microsoft Word in Spanish (Ctrl+N bold, Ctrl+K italic, Ctrl+S underline, Ctrl+T center, Ctrl+E select all, Ctrl+B find, Ctrl+L replace, Ctrl+G save, Ctrl+U new, Ctrl+A open, Ctrl+R close...); other languages are unchanged (#144).
- Fix: macOS: the measurement unit now follows the region when the Mac keeps it as a region override of the language (for example English (US) with region Belgium gives centimeters), as macOS itself does (#119).
- Fix: Printing with no printer configured (for example a Linux laptop where lpstat lists no destination): the print panel kept its preview and Print button disabled; it now offers "Save as PDF" as the destination, and Print saves a PDF (#92).
- Fix: Linux AppImage: each in-app update left a hidden ~450 MB backup copy of the previous AppImage next to it forever, and AppImage integration tools added one more ElixirOffice entry to the application menu per update; stale backups and their menu entries are now removed after a successful start, and an update can no longer be installed in place from a backup file (#137).
- Fix: Fonts: width variants such as Arial Narrow were indexed as a style of their parent family ("Arial", style "Narrow"): they could replace Arial, "Arial Narrow" text could resolve to regular Arial, and bold/italic Narrow were synthesized. They are now their own family with real bold and italic faces; the computer font index is rebuilt once after the update (#142).
- Fix: Presentations: starting the slideshow showed "An error occurred while working with the document", did not go full screen, and left the whole ribbon greyed out until restart: the app refused the fullscreen permission to its own editor pages. Fullscreen is now allowed for the editors only (every other web permission stays denied), and a refused fullscreen request no longer switches the document to view mode (#140).
- Fix: Settings said "Automatic installation is unavailable for this app" on every up-to-date install, because the installation check only ran when a newer version was offered; it now runs at start-up, so the option is available on installs that qualify (#74, #122).
- Fix: Spanish interface: the Word ribbon showed two tabs named "Diseño"; the Layout tabs now read "Disposición" as in Microsoft Office (#141).
- Fix: Galician interface: the Layout tab read "Deseño" and the Design tab was in English; they now read "Disposición" and "Deseño", in documents, presentations and spreadsheets (#141).
- New: Word AutoCorrect dialog options for Correct TWo INitial CApitals, Border lines and Tables (on by default, as in Word).
- Fix: Windows: "Install updates automatically" stayed unavailable when ElixirOffice was installed for all users in `C:\Program Files`: the update safety check refused the read-only access that Windows always gives to Users and system accounts there. Read-only access is now accepted; any access that allows another account to write, delete or change permissions is still refused (#122, #74).
- Fix: server and desktop: a plugin started through editorConfig.plugins.autostart sometimes never started, depending on load timing; it now waits for the editor scripts. Contributed by Michel-Marie Maudet (Linagora) (#124).
- Fix: server and desktop: a plugin shown in the right panel (panelRight) stayed hidden for new users, because the right panel starts closed; it now opens the right panel (#123).
- Fix: a plugin button added to a ribbon tab joined the last built-in group and folded under its name on narrow windows; each plugin now has its own group, named after its button (#125).
- New: Word AutoFormat as you type, like Microsoft Word: type three or more `-`, `_`, `=`, `*`, `~` or `#` and press Enter to draw a border line under the paragraph (thin, thick, double, dotted, wavy or triple line); type `+----+--------+` and press Enter to create a one-row table with columns sized like the dashes; "TWo INitial CApitals" are corrected (THe -> The; IDs, NASA and two-letter words are left alone); " -- " between words becomes an en dash and "--" only becomes an em dash after a letter or digit, so `---` stays as typed. Ctrl+Z undoes each correction.
- New: Word tables: click just right of a row (on the end-of-row mark) and press Enter to insert an empty row below it; each further Enter adds another row, as in Word. Enter inside a cell still adds a line in the cell.
- Fix: Word: the first letter of a sentence was no longer capitalized after ". ", "! " or "? " since the AutoCorrect typo list was added in 0.9.x.

## Desktop 0.9.6 — published 2026-12-03

- Sorting a large spreadsheet no longer freezes the editor: on a 24 MB workbook of 456 columns by 5,577 rows the sort now takes about 20 seconds instead of never finishing (#133).
- New documents saved on macOS and Linux get the system default permissions, as with Microsoft Office (previously readable by the owner only).
- Numbers and dates follow the system regional format, not only the display language: with Windows set to French (Switzerland), cells use the decimal point and apostrophe grouping and the numpad decimal key types a point (#108).
- Fix: a damaged or fake document (for example a .docx made of random bytes, or a truncated file) is now refused at open with a clear ElixirOffice error dialog instead of opening as a blank window; the original file is never at risk of being saved over.
- Feature: errors and notices now appear in one place, like Microsoft Office: a failure opens a single ElixirOffice dialog with a plain sentence that names the document, a Show details disclosure with the technical reason and, for save problems, Copy diagnostics; non-blocking notices (fonts not installed, AutoRecover off) appear in one yellow message bar at the top of the window that pushes the editor down and can be closed. The floating error chip and the error card in the corner are gone, a bare "Error" is never shown, and a second failure replaces the open dialog instead of stacking.
- Fix: Linux: saving to a GVfs-mounted folder such as OneDrive failed with ENOTSUP/EEXIST, and such files were wrongly shown as being in a temporary folder (#114).
- Feature: Windows and macOS: Save As is now one step, like Microsoft Office — a single native Save dialog whose type list is preset to the current format (Linux keeps the format chooser; set EO_NATIVE_SAVE_AS=0 for the previous two-step flow).
- Fix: Windows, macOS and Linux: when typing Japanese, Chinese or Korean in a document, the input method candidate window covered the text being typed; it now opens below the line. The Linux fix announced in 0.9.5 never took effect (it tested a wrong editor name), and Windows and macOS were not covered (#102).
- Fix: with the interface in Galician, Catalan or 12 other languages (az, be, bg, id, lo, lv, ms, no, sk, sl, uk, vi), Word documents and presentations failed to open; strings missing from a translation now fall back to English (#120).
- Fix: macOS: the editors follow the system measurement setting (System Settings > Measurement system), so an English (US) Mac set to Metric gets centimetres instead of inches; a unit chosen in the editor settings still wins (#119).
- Fix: a document opened read-only from the "file in use" prompt shows "(Read-only)" in its tab, not only in the window title (#109).
- Fix: spreadsheets: a few seconds after opening, text in Calibri (or another font installed on the computer and also bundled as a substitute) turned into gibberish, including newly typed text; the cells kept drawing with the substitute face while the text was measured with the installed one (#112, #121).
- Fix: spell checking did nothing in paragraphs marked with a regional variant of a language: Spanish (Mexico, Argentina, United States, Latin America, Word's traditional Spain and others), French (Canada, Belgium, Switzerland), English (Ireland, India, New Zealand and others), German (Luxembourg, Liechtenstein), Italian (Switzerland) and Swedish (Finland) now use the dictionary of their base language.
- New: open password-protected OpenDocument files saved by LibreOffice 24.2 or later (whole-package AES-256-GCM encryption with an Argon2id key); the usual password prompt is used, and saving keeps the file protected with the same password in a format LibreOffice opens (#17).
- Fix: pictures pasted into a document or presentation came in empty when the window they were copied from had been closed, or when they were copied in another ElixirOffice window; the pasted pictures now keep their original image (a JPEG stays the same JPEG).
- Fix: after editing and saving a document, closing the main window left the lock files (`.~lock.<name>#` and the hidden `~$<name>`) next to the document, so LibreOffice and Office saw it as in use although ElixirOffice was closed; they are now removed when the app quits.
- Fix: Windows: "Install updates automatically" was unavailable when ElixirOffice was installed from an administrator account (the installation folder is then owned by the Administrators group, which the safety check refused); the app also declares its Windows application ID (org.elixiroffice.desktop) so a taskbar pin stays tied to the app after an update (#122).
- Fix: Markdown: saving a .md document now writes the Markdown from the document itself instead of a Word-to-Markdown conversion. Headings, nested and task lists, paragraphs under a list item, tables, links, remote pictures, code blocks, quotes and horizontal rules (`---`) are written back as Markdown; on 11 test files, 5 are saved identical to the original. Known limits: text between angle brackets (such as `<tag>`) is dropped, the language of a code block (```python) is not kept, bold inside a heading is lost, and a plain line break inside a paragraph is saved as a hard break (two trailing spaces).
- Fix: Markdown: opening a .md file gives headings the Word Heading 1-6 styles (navigation pane and table of contents work), keeps spaces inside table cells, headings and list items, shows `---` as a horizontal rule, keeps a paragraph written under a list item inside that item instead of making it a new bullet, and no longer downloads remote pictures while opening.

## Desktop 0.9.5 — published 2026-11-26

- Fix: right-clicking a shape or picture and choosing Save as picture (Enregistrer en tant qu'image) did nothing in the desktop app: the app session canceled every download; blob downloads of PNG/JPEG/SVG pictures (up to 50 MB) from the app's own origin now open a native save dialog instead (#115).
- Fix: Linux: saving over an existing document failed on an NTFS disk mounted in Linux and on a GVfs-mounted OneDrive folder (the backup copy was refused with EPERM/ENOTSUP because those mounts reject changing file permissions); the backup is now written as a plain byte copy there, so saving works and the original is still kept as a backup until the save is confirmed (#113, #114).
- Fix: headings in Calibri Light (the headings font of every default PowerPoint title and Word heading of Office 2013-2022) are drawn with a free light-weight font with Calibri Light's exact character widths and line height (Calibri Light Metric, derived from Lato Light, OFL), instead of the heavier and 1.2% wider Carlito; where Calibri Light is installed it is still used. On 40 public PowerPoint files the fidelity score rises 92.5 -> 93.5 (7 files better by up to 9.7 points, none worse), 74 public Word documents 97.94 -> 97.99 (one file +3.9, none worse), 40 real-world PowerPoint files and the private teacher corpus are unchanged. Latin scripts only; Greek and Cyrillic headings keep falling back to Carlito.
- New: Desktop: a document that a colleague has open is no longer opened silently for editing (#109). ElixirOffice now recognises the lock files of Microsoft Office (~$ owner files) and LibreOffice (.~lock.<name>#) next to the document and asks whether to open it read-only, edit anyway or cancel, naming the user when known; a file that is not writable opens read-only directly, with "(Read-only)" in the window title and Save to the original refused (Save As makes an editable copy). While you edit a document, ElixirOffice writes a LibreOffice lock file (and, on Windows and macOS, a Microsoft Office owner file) so Word, Excel, PowerPoint and LibreOffice users see it as in use; they are removed on close, on Save As or rename (moved), and on quit, and stale ones left by a crash of your own session are replaced silently. Lock files of other people are never changed or deleted, and a folder where they cannot be written (read-only, some network shares) never blocks opening or saving.
- Fix: spreadsheet AutoFilter on very large sheets (#99): a search whose matches are all beyond the first 10,000 listed values can now be applied (before, the list was empty and OK was disabled), and wildcards typed in the search box are used as typed: "WOOD*" means "begins with WOOD" instead of "contains WOOD"; plain text still means "contains".
- Fix: the start page no longer misses new versions: the release check asked GitHub for the last 20 releases, and since 0.9.3 that list is larger than the 512 KiB the check accepted, so it failed silently and no update notice was shown (#104). It now asks for the last 5 releases and accepts up to 4 MiB.
- Fix: spreadsheet printing: rows without a stored height are printed like Excel, at the height of the fonts actually used in their cells (an Arial 10 sheet no longer prints 15% taller Calibri 11 rows) but not below the default row height stored in the file; real-world fidelity gate 68.6 -> 69.2, no file worse.
- Fix: spreadsheet printing: when a sheet stores a default row height clearly above the height of its default font (more than 1.5 pt), rows without their own height are printed at that stored height, as Excel does, instead of the font height; one real-world workbook now prints 38 pages like Excel instead of 34, real-world fidelity gate 69.2 -> 70.5, no file worse, public set unchanged.
- Fix: Linux: when typing Japanese, Chinese or Korean with IBus or Fcitx in a document, the input method candidate window covered the text being typed; it now opens below the line (#102). The hidden input field the editor gives the input method was placed using the editor area without the rulers, 26 pixels too high.
- Fix: text in Segoe UI Light, Semilight or Semibold (common in PowerPoint templates) now uses the matching Selawik weight instead of the wider Verdana substitute.
- Fix: with the French (Switzerland) region, numbers use the Swiss decimal point and apostrophe grouping (1’234.56), and the numpad decimal key types a point, as in Excel ([#108](https://github.com/leag1234/elixiroffice/issues/108)).
- Fix: Windows: installing an update from inside the app was never offered on standard per-user installs ("Automatic installation is unavailable for this app"): the installation check expected the uninstall entry to be named "ElixirOffice", while the installer names it "ElixirOffice <version>" (#74). The other safety checks (folder owner and permissions, registry location) are unchanged.
- Fix: spreadsheet printing and PDF export lay out columns like Excel, which prints at printer resolution: printed columns were 5 to 7% narrower than in Excel, so cells moved and page counts differed (xlsx fidelity gate: mean 83.7 -> 92.2, page counts equal 36 -> 39 of 40).
- Fix: printed spreadsheet rows use Excel's default row height (calculated at printer resolution from the default font: Calibri 11 prints 14.52 pt rows, as in Excel, instead of 14.25 pt); xlsx fidelity gate 92.2 -> 94.5.
- Fix: spreadsheet printing: "Fit to page" uses Excel's scale (the largest whole percent that fits, without reserving room for row and column headings that are not printed), and rows with a fixed height are printed at Excel's printer size; on 40 real-world spreadsheets from public open-data portals the fidelity score rises from 64.4 to 68.6.

## Desktop 0.9.4 — published 2026-11-23

- Fix: Ask Elixir answers to questions about the document (no change made) can now be selected with the mouse and have a Copy button before Close (#68).
- Fix: a long Ask Elixir answer no longer pushes the pop-up past the bottom of the window: the answer scrolls inside the pop-up, and the input field and the buttons stay reachable (#68).
- Fix: in the desktop app, clicking the file name in the title bar and typing a new name now renames the file; before, the field was disabled and the keystrokes went into the document (#94).
- Changed: the start page tab of the tab bar shows the ElixirOffice mark with a tooltip instead of the word Home, so it is no longer confused with the Home tab of the ribbon (#95).
- Changed: printing or exporting a spreadsheet now defaults to the active sheet(s), as in Excel, instead of the whole workbook; the print panel opens at once with "Preparing preview…" while the preview is calculated (#92).
- Fix: Word pictures converted from WMF/EMF drawings: on screen their lines were drawn as 2 px solid black lines; they are now thin hairlines, as in Word (#61).
- Fix: spreadsheet AutoFilter on large sheets: the search field understands the * and ? wildcards like Excel, waits for a pause in typing instead of rebuilding the list on every character, and the list shows at most 10,000 values with a "Not all items showing" notice; on a 110,000-row sheet the list now opens in about 3 s instead of 24 s (#99). When the list is capped and every search result stays selected, OK now filters all rows of the column (a "contains" filter built from the search text), not only the first 10,000 values (#99).
- Fix: the account menu of the title bar: after reopening it, the arrow keys no longer skip entries (#100).
- Fix: Ask Elixir in Word: Accept and Discard of an AI edit now process only the assistant's own tracked changes, never earlier changes made by other people (#100).
- Fix (server): the start page shows every pending save warning (conflict copy, failed save) one after the other instead of only the first (#100).
- Fix (server): Nextcloud: when Document Server retries a final save whose first attempt already succeeded, no false conflict copy is created any more (#100).
- Fix: Linux (X11): after maximizing or restoring the window, the document area kept the previous window size (cut off or stretched); it now follows the window (#96).
- Fix: in dark interface themes, the Word Styles gallery previews are dark instead of white rectangles, in the ribbon and in the open gallery (#93).
- Fix: Ask Elixir in Word: with the cursor simply placed in a bulleted or numbered item (no selection), a request such as "Summarize this document" read only that item; it now reads the whole document, as for any other plain cursor.
- Fix: Word running heads: a STYLEREF field in a header or footer (for example the current chapter title at the top of each page) now shows the heading of that page, as in Word, instead of an error text.
- Fix: a Word document with a landscape page between portrait pages, each section with its own header and footer, saved as .odt: the page styles are now given to the first paragraph of each section, so the pages no longer run together and each page keeps its size, orientation, header and footer (a three page test document had become one page; a landscape diagram moved to the next page).

## Desktop 0.9.3 — published 2026-11-19

- Changed: files now have their own document icons per family (text documents, spreadsheets, presentations, PDF, Markdown), in each module colour, instead of the ElixirOffice application icon, on macOS and Windows.
- Fix: on macOS, Control+click (secondary click with the trackpad) now opens the context menu in documents, spreadsheets and presentations, like a right click with a mouse (#90).
- Fix: Word character styles (#91): clicking a character style in the Styles pane or the Apply Styles box now applies it to the selection, or to the word at the cursor, instead of doing nothing; Update to Match Selection works for character styles and no longer turns them into paragraph styles; Create New Style from Formatting can create a character style (Style type); the sample of the style dialog follows the dark document mode.
- Fix: spreadsheets: Ctrl+P, File > Print and Export as PDF opened the File menu Info page instead of the print / PDF export page, because the Print entry was hidden (#87, #69). Documents and presentations already worked.
- Fix: the print page of documents and presentations no longer shows "Waiting for printers" forever (#92): it lists the system printers (default first), or shows "Printers not found" when there are none or the print system does not answer.
- Fix: Linux: no more crash report at every launch when libspeechd is installed without the speech-dispatcher daemon (#89). Read Aloud is only enabled when the daemon is installed or running.
- Fix: manual line breaks (Shift+Enter) were removed when an .odt file was saved.
- Fix: headings in an .odt file opened one level too deep and moved down one more level at every save.
- Fix: links that LibreOffice opens in a new window lost their first character (https:// became #ttps://) when an .odt file was opened.
- Fix: comments in an .odt file (author, date, text and the commented range) were dropped when the file was saved; they are kept now, and so are comments typed without a text selection.
- Fix: an .odt file whose text switches page style (a landscape page between portrait pages) opens with the page break and the page size of each page instead of running on one page, and text sections with columns keep their columns when the file is opened and saved.
- New page: [OpenDocument support](docs/opendocument.md), what is kept, changed or lost when ElixirOffice saves .odt, .ods and .odp files.
- Fix: spreadsheets and presentations no longer use more and more memory with every edit, undo, redo and paste. A large workbook with a chart could reach 4 GB and crash after about a quarter of an hour of editing.
- Split view: the mouse now selects text in the lower pane (click, double click for a word, triple click for a paragraph, Shift+click, drag with automatic scrolling), and the selection is shown there.
- Chinese and Japanese documents: the East Asian document grid (lines and characters per page) is laid out like Word, so pages break where Word breaks them (#39). The grid settings survive open and save.
- Corrected line heights for MS Gothic, MS Mincho, PMingLiU and Yu fonts when they are substituted.
- Pictures converted from WMF/EMF drawings: lines are drawn at Word's thickness, finer on screen and visible (0.14 pt) in the PDF export (#61).
- A picture placed in the paragraph after a text paragraph no longer pushes that paragraph's last line below it (#61).
- Saving a .docx keeps the compatibility setting for table style font size and justification, so older files keep their table text size in Word (#66).
- Chinese and Japanese text in a substituted font uses the line height Word uses for the requested font (SimSun, MS Mincho, Microsoft YaHei...), so pages break closer to Word (#39).
- Performance: document tabs that are not in front and not doing anything now stop running in the background, so many open documents no longer use CPU when idle (about 8 open documents went from 13% to 2% of one CPU core while idle in our Linux test). A tab that is saving, exporting, printing, recovering or being closed is never slowed down. Set ELIXIROFFICE_NO_TAB_THROTTLE=1 to turn this off.
- Word Pages pane: only the page thumbnails near the visible area are drawn; thumbnails far away free their memory (large documents open the pane faster and use less memory).
- AutoRecover no longer re-converts and rewrites an unsaved document every minute when nothing changed since its last recovery copy (less CPU and disk use on large documents left open).
- Fix: on macOS, Word bullets (the standard Symbol bullet) no longer show as empty boxes. macOS has its own Symbol font without the symbol characters Word uses; it is no longer used for them.
- Fix: in AI settings, Test connection now works before you click Save (it saves the form first); it said the AI was not configured.
- Local AI on another machine of your network (#43): plain HTTP is now accepted for private-network hosts (192.168.x.x, 10.x.x.x, 172.16-31.x.x, link-local, `*.local`, `*.lan`, `*.home.arpa`), with a clear warning that the connection is not encrypted. Public hosts still need HTTPS.
- Fix: the AI connection now trusts certificate authorities installed in the operating system (for example a private CA behind Caddy or nginx on your LAN, #43); it only trusted its bundled list and failed with "AI endpoint unavailable". Certificate verification is never switched off, and an untrusted certificate now gets its own message.
- Local AI servers (Ollama, LM Studio, llama.cpp, #68): re-checked and covered by tests (named tool choice rejected by LM Studio, tool calls written as `<tool_call>` blocks, endpoint without `/v1`), and the new docs section "Local AI" lists the endpoints and the 16K context minimum.
- New option "Show Quick Access Toolbar" (#81, also for #23 and #64): turn it off to hide the quick access buttons (Save, Undo, Redo, Print, ...) and the AutoSave switch in Word, Excel, PowerPoint and PDF; the title row becomes 8 pixels shorter and keeps the file name, the search box and the account button. Right-click the quick access toolbar or the ribbon tab row (Hide / Show Quick Access Toolbar) or use Options > Window; the choice is saved and applies at once to every open document, window and tab.

## Desktop 0.9.2 — published 2026-11-17

- Fix: Export as PDF, Save As PDF and Print opened the Info page instead of the print and PDF panel in Word documents on Linux and Windows (#87).
- Fix: on Linux, saving to a mounted Windows disk (NTFS, FAT) no longer fails with "the file is open elsewhere or cannot be replaced" (#88).

## Desktop 0.9.1 — published 2026-11-16

- Fix: starting the application with several files at once (command line, or a file manager opening several documents when the application is not running) no longer shows "Error" in the first window; every file opens in its own window.
- Fix: an Excel workbook whose modern charts (waterfall, sunburst, treemap, ...) read their data from another sheet no longer loses the sheets after the chart sheet when opened, and so no longer loses them on save.
- Fix: Chart Design Quick Layout is one undo step in Word and PowerPoint (it took up to four), like Add Chart Element, Change Colors and Chart Styles.
- Fix: the Word Chart Styles gallery shows its previews (it was empty).
- Fix: French (and any non-English) Markdown and text documents no longer show nearly every word as a spelling error. A spell check answer for the language used before the document language was set at open was applied to the new language; such stale answers are now ignored (since 0.7.0).
- Fix: update notices and signed updates no longer stop when the letter case of the GitHub repository name changes (this happened for a few days before 0.9.0): release links are matched regardless of case and always opened in canonical form.

## Desktop 0.9.0 — published 2026-11-16

### Word

- Word Sort: Home > Paragraph and Table Layout > Data have a Sort button that sorts paragraphs or table rows by text, number or
  date, on up to three keys, in one undo step.
- Review has the Word proofing layout: a big Spelling button with Thesaurus and Word Count next to it. The Thesaurus button opens
  the synonyms pane (Shift+F7).
- Read Aloud (Review > Speech, Ctrl+Alt+Space) reads the selection, or the document from the cursor, with the voices of the
  operating system, with Pause, Stop, speed and voice. The sentence being read is highlighted and kept in view; nothing is
  written to the document. It starts from the beginning of the document when no text follows the cursor.
- The Word Count dialog closes with its Close button (#82).
- Pictures anchored to a paragraph inside a column that ends with an empty paragraph are drawn where Word draws them, not at the
  bottom of the page (#57).
- Split view: the lower pane has a dark page in the dark theme, the application scrollbar and a visible caret; clicking or typing
  in it no longer scrolls the upper pane (#85). Limitation: the mouse cannot select text in the lower pane yet.

### Excel

- The Review tab follows Excel: a big Spelling button (opens the spell checking pane, like F7) with Thesaurus and Workbook
  Statistics (worksheets, cells with data, formulas, tables, PivotTables, charts, pictures, shapes, comments); Comments has
  Previous, Next and Show Comments. Previous and Next Comment select the commented cell and scroll to it.
- PivotTable Analyze has Group Selection, Ungroup and Group Field buttons (dates by days, months, quarters, years; numbers by ranges; items by hand).

### PowerPoint

- Table Design and Layout tabs follow PowerPoint: Draw Borders (pen weight, pen colour, border presets), Cell Size, Text
  Direction and Cell Margins.
- Design > Variants has Fonts (the Office pairs of theme fonts) and Background Styles (12 solid and gradient styles of the theme
  colours, applied to all slides).
- A table with No Border is saved without lines and reopens without lines; before, it came back with default-coloured borders.

### Word and PowerPoint

- Shape Format has a WordArt Styles group: Quick Styles, Text Fill, Text Outline and Text Effects (Transform).

### Charts

- Chart Design ribbon in Word, Excel and PowerPoint: Add Chart Element, Quick Layout, Change Colors and Chart Styles.
- Office 2016 charts: the waterfall legend lists Increase, Decrease and Total, and the bars use the same colours; funnel labels
  are white on the bars; titles of these charts are no longer bold, as in Office.

### Home

- The Recent list of File > Home scrolls while a document is open, with the mouse wheel and the keyboard, and so does File > Open (#83).
- The Modified column of the Recent list shows the date of each document (it showed "[object HTMLButtonElement]"); the remove
  button has its own column (#83).

### Linux

- New option "Use hardware graphics acceleration (restart required)" in Settings. Turn it off if the window flickers or
  trembles while scrolling or dragging (seen on Wayland with some graphics drivers, #84). It can also be turned off with
  `--disable-gpu` or `ELIXIROFFICE_DISABLE_GPU=1`. About shows the current state and display backend.
- Read Aloud finds the system voices: ElixirOffice starts speech-dispatcher when it is installed but not running.

### Translations

- The graphics acceleration option is translated in all 45 interface languages.
- The new Word, Excel and PowerPoint ribbon texts (Sort, Read Aloud, Thesaurus, WordArt Styles, Chart Design, table and Design
  groups) are translated in English, French, German, Spanish, Italian, Russian, Dutch and both Portuguese variants.

## Desktop 0.8.0 — published 2026-11-13

### Interface conformity

- Every ribbon tab of Word, Calc and Slides was checked by an automatic audit in English, French, German and Russian at
  1360, 1100 and 900 pixels (overlaps, controls outside their group, clipped text, alerts at open), and the defects were
  fixed.
- Big ribbon buttons split their caption into two balanced lines ("Mise en forme / conditionnelle").
- Calc Home: when space runs short, Editing first shows its AutoSum / Fill / Clear buttons as icons, as Excel does, before
  the group collapses; the cell styles gallery collapses first.
- Word Review: the order of the groups follows Word and no empty group is shown.
- Calc in Dutch: about 1660 texts of the interface were shown in English (duplicated translation keys); they are Dutch again.
- Word: the comment margin is translated.

### Charts

- Sunburst charts: the rings are in the right order (top level in the centre), one colour per top-level branch, labels
  inside the segments along the radius, and dragging a label no longer stops the editor (#78, #79).
- Treemap charts: one colour per top-level branch, the branch name as a header and the name of each leaf, with a legend.
- Waterfall and funnel charts show the names of the leaves on their category axis, as Office does.
- Sunburst labels never split a word ("Ste / m 2"): a label that is too wide becomes smaller to stay on one line, as in Excel.

### PDF

- The quick access toolbar of the PDF editor has a Print button, as in the other editors; it prints the PDF with the
  system print dialog, like File > Print.

### Security

- Electron 44.11.3 (fixes backported from Chromium, V8, Skia, ANGLE, Dawn and ICU).

### Files and fixes

- Pictures: lines of SVG pictures (including WMF/EMF drawings saved by Word as SVG) that end up thinner than one
  pixel are drawn one pixel wide, as Microsoft Word does; they looked missing before (#61).
- Office 2016 extended charts (sunburst, waterfall, box and whisker) linked as classic charts are now also kept in
  Excel and PowerPoint files (Word files: 0.7.3, #76).
- Calc: the Cut / Copy / Format painter and AutoSum / Fill / Clear buttons of the Home tab no longer overlap.
- Calc, Word, Slides: a hyperlink can point to a file of the computer (a file:// address, an absolute or relative path, as Excel
  stores it); a click in the desktop app asks first, in the language of the interface, and opens the file with the system,
  unless it does not exist or is a program, script or installer (#77).
- Word: saving a DOCX keeps the style ids of the file ("Titre1", "Titre1Car"...) and every reference to them; the editor wrote
  generated numbers ("724") before, which broke macros, templates and round-trip comparisons. New styles get an id made of their name.
- Word: a text watermark (VML WordArt, for example "DOCUMENT DE TRAVAIL" turned by 45 degrees) is drawn with the length, height
  and position Word gives it, for Calibri, Arial, Arial Black and Times New Roman; it was smaller and off centre.

## Desktop 0.7.3 — published 2026-11-12

### Layout

- Spacing between East Asian and Latin text (autoSpaceDE and autoSpaceDN) follows Word desktop.
- Header rows of floating tables repeat on the following pages.
- The footnote separator is placed where Word puts it.
- SET field results are no longer shown.

### Word files

- Office 2016 extended charts (box and whisker, sunburst...) are displayed and kept on save, including
  files written by Apache POI; a chart type the editor cannot draw shows its fallback picture (#76).
- A drawing that follows an extended chart is no longer lost after saving and reopening (#76).
- Fonts embedded in a Word document are kept when the document is saved.
- Positional tabs (w:ptab), compatibility settings and the auto spacing properties are kept.
- No empty document protection element is written.
- The unused built-in style gallery is no longer written into styles.xml: a file with 14 styles stays
  at 14 styles instead of growing to about 1850.
- VML text boxes keep their stroke wrap area, and WordArt watermarks keep Word's size.

### Editors

- Tooltip for the currency format.
- "More templates" is shown only when templates are available.
- PDF download in Firefox inside Nextcloud goes through the server.
- Windows: no stray boxes around file names in the save and close questions and in menus (#75).

### Security

- Electron 44.11.2.

## Desktop 0.7.2 — published 2026-11-11

### Layout

- Picture bullets of Word documents are kept when the document is saved and drawn with Word's size
  rule, instead of plain bullets (#66).
- Fonts embedded in a Word document are used for that document when no installed or bundled face
  exists; they are not kept when the document is saved yet (#66).
- A paragraph whose mark has a font size of 0 gets Word's minimum line height, so anchored blocks no
  longer drift up on the page (#73).

### Fixed

- Pictures stored as SVG, and WMF or EMF drawings, are no longer blank in the desktop editor (#61).
- A font named by its full face name, with an alternate name in the document, is now found; the
  SemiBold, ExtraBold and Light weights of installed font families are used as well (#65).

### Security

- Electron 44.11.1 (backported Chromium, V8, PDFium, Skia, ANGLE and FFmpeg fixes).
- Server: node-forge 1.4.3 and fast-xml-parser 5.12.0 in the server dependencies.

## Desktop 0.7.1 — published 2026-11-10

### Fixed

- Documents set in fonts that have a bundled metric-compatible clone (Calibri, Calibri Light, Cambria,
  Arial, Georgia, Segoe UI and others) no longer show "This document uses fonts that are not
  available": the layout already uses the clone. Fonts without a real equivalent still get the
  invitation to use the fonts of the computer.
- Server: the loading skeleton of the editors is centred again with its theme colours; the public
  source filter had rewritten its CSS variables, and the skeleton CSS now has fallback values.

## Desktop 0.7.0 — published 2026-11-10

### Layout

- Fonts: metric-compatible substitutes for Verdana (Verdana Metric) and Tahoma (Tahoma Metric), the
  real Noto Sans with Word's metrics, and the Ubuntu and Ubuntu Mono families are bundled, so
  documents set in these fonts keep their line breaks and page count; measured on the Word reference
  set with no regression (#66).
- Tables: a row marked "do not split across pages" in a floating table moves whole to the next page
  instead of overflowing the footer; auto-fit columns leave room for a first-line indent in every
  compatibility mode, so short words and two-digit numbers stay on one line; the grid of a nested
  percent-width table no longer drifts when the document is laid out again (#66).
- Character borders ("text in a box", w:bdr) are kept on open and save and drawn as one box around
  adjacent runs (#66).
- The underline of a superscript run is drawn under the raised text, as in Word (#67).
- Devanagari text in a font not yet loaded falls back to a bundled Devanagari font; the document is
  repainted when the installed fonts finish loading; a monochrome emoji fallback is bundled.

### Print and PDF export

- The print panel of the editors (page range or sheets, page size, orientation, margins, scale or fit to width, gridlines and headings, preview) is available in the desktop app. Print and Save as PDF both use the native PDF writer, with an option to open the PDF afterwards; a notice warns when a sheet is set to a tiny scale or has page margins larger than the page.
- Export of other formats is now an explicit "Export a copy"; the status message after an export is a discreet line at the bottom instead of a card.
- Spreadsheets: the print range counts only what can be printed, merged cells outside a print area no longer extend it, and unusable page margins fall back to the defaults.
- ODS files no longer get their bottom and top page margins increased at every save (the footer height was added again each time).
- The spreadsheet and text mini toolbar opened by a right click closes with its menu like in Office, and can be turned off in the options.

### Markdown

- GitHub-like quotes and code blocks, one 11 pt text size, table alignment kept when a cell starts
  with bold or a link; the proofing language follows the interface language.

### Ask Elixir

- Local OpenAI-compatible servers (LM Studio, Qwen models) work out of the box: named tool choice
  retried when rejected, tool calls parsed from the model's reasoning, a longer time limit for local
  endpoints, clear messages for a wrong URL or a too-small context, a Copy button on answers (#68).

### Fixed

- Fonts referenced by their full name (for example "Open Sans Bold") and by a localized family name
  resolve to the installed face (#62, #65).

### Security

- PDF viewer engine rebuilt from our converter sources with the updated libraries (libpng 1.6.59,
  OpenJPEG 2.5.4, zlib 1.4, FreeType 2.15.0, libtiff 4.7.2).
- Electron 44.10.2 (backported Chromium, V8, Skia, PDFium and WebRTC fixes; Node.js 24.22.2).

## Desktop 0.6.6 — published 2026-11-08

### New

- Home: each recent file has a "Remove from list" button and the list a "Clear list" action; the files
  themselves are not touched (#60).
- Documents opened from a temporary folder (for example a mail attachment) show a notice, and their
  first Save opens Save As in the Documents folder so the changes are not lost.

### Fixed

- Text in a font with a Japanese name written in full-width characters (for example "ＭＳ ゴシック")
  no longer turns into boxes once installed fonts are loaded: every localized family name of an
  installed font is recognised (#62).
- Text boxes inside a shape group use the installed font set in the document instead of a fallback,
  so their lines no longer wrap or overlap (#63).
- Markdown task lists keep their boxes (☑ / ☐).

### Security

- Converter libraries updated: libxml2 2.15.4, libtiff 4.7.2, FreeType 2.15.0, zlib 1.4, libpng 1.6.59,
  OpenJPEG 2.5.4, OpenSSL 4.0.3; JasPer removed.

## Desktop 0.6.5 — published 2026-11-06

### New

- Markdown: .md and .markdown files open as formatted documents (headings, lists, tables, code, links);
  Save writes Markdown back after a one-time warning about formatting Markdown cannot keep; Save As
  also offers Markdown.
- Colour accents per module on the Home screen and document tabs: Document blue, Spreadsheet green,
  Presentation orange, PDF red.

### Fixed

- "Open with ElixirOffice" on several files opens all of them; files that arrive while the app starts
  are no longer ignored, and can be opened again later.
- The Draw tab sits after Insert in the Word, Excel and PowerPoint editors, as in Office (#58).
- Arabic text in cells using a Chinese font (for example SimSun) no longer turns into boxes once
  installed fonts are loaded (#54).

## Desktop 0.6.4 — published 2026-11-06

### Fixed

- Equations show their letters: Cambria Math now uses a math font (STIX Two Math when installed,
  otherwise the bundled DejaVu Math TeX Gyre) instead of a text font without math glyphs (#56).
- Presenter View opens its window with the presenter view instead of an empty window (#48).
- Pictures copied from a web page can be pasted: the app downloads them once and stores them in the
  document like a picture from a file (#55).
- The Draw tab was meant to sit after Insert (#52); this did not take effect, see 0.6.5 (#58).
- Spreadsheet PDF export keeps the sheet at its normal scale instead of shrinking large sheets to one page.
- Spreadsheets no longer download a Korean font at open for invisible control characters (faster opening).

### Server

- The plugin runtime (sdkjs-plugins/v1) is installed in the image, so plugins can be added.

## Desktop 0.6.3 — security release, published 2026-11-02

### Security

- Electron 44.10.1 (Chromium 152.0.7977.169, Node.js 24.22.1): fixes the Brotli
  decoder vulnerability CVE-2026-111497 in the embedded browser engine and Node.js.
- The document converters (WebAssembly) are rebuilt with Brotli 1.2.1 for the same
  vulnerability.
- October 2026 upstream security fixes in the editors and converters.

### Changed and fixed

- Saving, Save As and PDF export work when the folder path goes through a symbolic
  link created by the user, such as a NAS or sync folder (#50).
- A plain Ctrl+S no longer shows a persistent "Open file / Show in folder" notice;
  the notice disappears like other confirmations (#51).
- Choosing a font in the font list applies that font, not one a few rows above,
  after the fonts of the computer have loaded (#47).
- Presenter View opens its own window again instead of the normal slide show (#48).
- Spreadsheets no longer freeze for several seconds when switching sheets or scrolling on
  computers with many installed fonts (the installed-font lookup is now cached).
- Spreadsheet PDF export prints the active sheet, as Microsoft Excel does.
- Word layout closer to Microsoft Word: stacked frames, table rows that end at the
  bottom of a page, and section breaks inside index fields.

### Qualification and limitations

- Build 29: 1,366 of 1,366 tests on Windows and Linux; macOS 1,297 passed, none failed,
  69 skipped; six-format packaged smoke passed on macOS.

## Desktop 0.6.2 — 2026-10-31

### Changed and fixed

- The theme gallery thumbnails of the presentation editor display again; the
  desktop packages now ship the gallery sprites where the stylesheet loads them
  (#42).
- CSV import keeps values that start with 0x, such as Ethereum addresses, as
  text instead of reading them as hexadecimal numbers that lost the original
  value (#45).
- Spreadsheet text that needs an installed system font (for example Arabic) no
  longer turns into wrong shapes after scrolling or resizing: the selected
  system fonts are loaded before the cells are repainted (#44).

### Qualification and limitations

- Published as build 27 on 2026-10-31.

## Desktop 0.6.1

### Changed and fixed

- PDF export of Word documents with tracked changes now shows the final revision: deleted text no longer appears in the PDF.
- Chinese, Japanese and Korean text in PDF export can use the native WebAssembly path when the runtime declares the capability, for the safe case of one character at a time from the basic multilingual plane.

## Desktop 0.6.0

- Improved page breaks in document tables, checked against 31 Microsoft Word reference files.
- Restored the Mailings tab and Finish & Merge control after document permissions are established.
- Fixed selection of installed fonts: the editor loads their local font data before applying them.
- Known limits remain: two strict WebAssembly PDF cases still fail. Missing Word references, CJK/PDF, table geometry, startup performance and shutdown limitations remain disclosed in the release notes, together with the measured platform coverage.

## Desktop 0.5.0 — build 21, awaiting release qualification

### Added and fixed

- Merge local CSV/XLSX recipients from Word's Mailings tab.
- Prefer the requested installed font over a bundled metric substitute.
- Apply the bundled CJK fallback at open, including when computer-font access is declined.
- Avoid loading the CJK collection for Latin-only document startup.
- Fill spreadsheet cells down with Ctrl+D and right with Ctrl+R.
- Offer an option to remember window position and size (#35).
- Honor the document compatibility option preventing wrapped floating tables from splitting.
- Recover from missing selected-font metadata when opening a document.

### Qualification and limitations

- Frozen build 21 has passed its Linux and Windows portable suites and independent package-content checks. Native platform acceptance is recorded separately; this entry does not claim a measured startup-speed improvement.
- Installers remain publisher-unsigned. macOS is arm64-only, ad-hoc signed and unnotarized; the AppImage sandbox limitation remains. Silent updates are not included.
- Existing conversion, AI, shutdown, printing and long-session memory limitations remain. Publication is performed by the owner after final qualification.

## Desktop0.4.0 — corresponding-source candidate

- Make Ask Elixir/setup discoverable; retain optional, off-by-default AI with
  explicit configuration, consent and user requests across the three editors.
- Persist interface size independently of document zoom (#38).
- Preserve Word reading view/selection during optional late-font layout, while
  newer editing/navigation wins (#37). Limited sampled Windows evidence does not
  measure a CPU or micro-freeze improvement.
- Address the reported CJK case when Computer fonts is allowed and a CJK font is
  installed (#39), normally available on Windows/macOS. Pinned CJK Regular/Bold
  resources are included, but their fallback is not applied on initial open if
  Computer fonts is declined or no CJK font is installed; this remains for 0.5.

This row describes corresponding source. New package/Mac/native acceptance,
owner signatures and publication remain distinct; no old platform allowance or
new release date is inferred. All previous published history and legal notices
below are preserved.


## 0.3.3 — corresponding-source preparation

- Record source for desktop build 19 with Electron 44.9.1, Node 22.23.3 and unchanged full/PDF runtime pins.
- Include the selected update, display-language and desktop source changes from original product `6a01f2a0f12e316df3a4ca4a4fdbe6c1bacca8de`.
- Preserve established public legal notices, source history and earlier release entries. Publication date and platform acceptance are recorded separately after actual owner review; this source entry claims neither.


## Desktop 0.3.2 (2026-10-23)

### Changed and fixed

- Offer bounded, daily GitHub release notices with an Updates opt-out, reminder/skip choices and browser-based release pages; no automatic download or installation.
- Offer an opt-in compact title bar on Linux/X11, with guarded native-frame recovery and existing document controls/search.
- Center native document header icons across the four desktop editors.
- Cache normalized computer-font name matching work (issue31); reporter Windows impact remains unmeasured.
- Keep AppImage raw tools in a persistent pin-verified store, check every file before allocation, and forbid cached-only download fallback even after a verified input disappears.

### Qualification

- Frozen by the lead on 2026-10-23; linguistic review is deferred to 0.3.3. Final packages and native acceptance remain pending actual results.
- Compact source evidence is Linux/X11 only; other platforms retain the native frame. Windows opening delays and physical printing remain platform investigations.
- Automatic installation is outside this release; inherited conversion/signing limits remain. See [draft notes](https://github.com/leag1234/elixiroffice/releases/tag/v0.3.2).

## Desktop 0.3.1 — release preparation (2026-10-22)

### Changed and fixed

- Open each document in a separate window by default; offer optional tabs and Home in Options.
- Share an Office-style start screen; arrange File commands in Office order, with Rename/Move in Info and Export through Save As.
- Remember window placement, show file-type icons and modified dots, remove the successful-open floating notice, and focus already-open files.
- Render equation category SVG icons and support late menu captions (issue34).
- Defer automatic computer-font discovery and add bounded, content-free opening diagnostics.
- Check pip capability and exact pinned local builder images before release allocation.
- Correct platform fixtures and Linux test-harness teardown without claiming a product crash fix.

### Qualification

- Compact title bar is not included. Wasm recompilation per new window remains.
- Windows opening delays require measurement; simulated Mac fixtures do not certify physical macOS, and revised tabs/windows await physical Windows qualification.
- Final installers and platform results remain pending. See [release notes](https://github.com/leag1234/elixiroffice/releases/tag/v0.3.1) for inherited conversion, signing and native limits.

## Desktop 0.3.0

### Added

- Multiple document tabs and live detach/move between windows, including keyboard-accessible move commands.
- Document the independently maintained Arch Linux AUR package.

### Fixed

- Declare audited ALSA, GBM and GL dispatch runtime dependencies in the Linux DEB.

- Clarify Options, Rename and recovery dialogs; preserve document-scoped save and close decisions.
- Wait for document-engine readiness before installing discovered computer fonts.
- Refine macOS app and DMG artwork, including small icon representations.
- Preserve ODS embedded chart caches and worksheet identities; correct CBC padding for protected ODF exports.

### Qualification

- Record the final DEB installation/dependency evidence separately from native startup; container namespace restrictions and diagnostic host-helper differences remain disclosed.
- Record exact recovered AppImageUpdate tool pins; a moving URL remains an unproven explanation for the earlier mismatch.

- Record matched full/PDF runtime qualification, Linux X11 tab scope and outstanding physical Windows tab checks.
- Modern LibreOffice 26.8 encrypted ODS remains unsupported. Strict ODF 1.3 checks fail identically on old/new exports declaring 1.2; no regression shown, normative ODF 1.2 validity unmeasured.

## Desktop 0.2.4 beta (2026-10-20)

### Fixed

- Windows saving: retry every file step within a short limit; a locked leftover backup copy no longer turns a completed save into an error; clear guidance (edits stay open, use Save As) when a file cannot be replaced. [#8](https://github.com/leag1234/elixiroffice/issues/8), [#12](https://github.com/leag1234/elixiroffice/issues/12)
- Add local diagnostics for save problems with an explicit "Copy diagnostics" action (no paths or content).
- Make the Quick Access toolbar buttons clearly visible in the Classic Light theme and stop the page shadow from darkening while typing. [#13](https://github.com/leag1234/elixiroffice/issues/13)
- Hide the print status panel while the system print dialog is open.

## Desktop 0.2.3 beta (2026-10-19)

### Fixed

- Debian/Ubuntu package: install the Electron sandbox helper with the permissions needed on systems that restrict unprivileged user namespaces (Ubuntu 24.04 and later), so the application starts. [#19](https://github.com/leag1234/elixiroffice/issues/19)
- README: Windows and macOS download links on separate lines. [#20](https://github.com/leag1234/elixiroffice/issues/20)

### Changed

- All other installers are rebuilt from the 0.2.2 application source with the new version number.

## Desktop 0.2.2 beta (2026-10-19)

### New

- Improve Arabic, Hebrew and Urdu right-to-left Home layouts and add light/dark Home appearance.
- Improve local use of installed fonts and PDF font selection; add small Arabic/Urdu and Sinhala fallbacks.
- Add six localized desktop-template variants, with installed-font requirements and English fallback for East Asian variants.

### Fixed

- Address Windows repeated-save and AutoRecover failures, with bounded retries and a verified-backup fallback. [#8](https://github.com/leag1234/elixiroffice/issues/8)
- Improve Windows per-user/registered font discovery and tolerance of unreadable fonts. [#9](https://github.com/leag1234/elixiroffice/issues/9)
- Keep the Word zoom track clear of its plus button. [#2](https://github.com/leag1234/elixiroffice/issues/2)
- Wait for the prepared PDF before native printing and preserve vector text and shapes.
- Complete Save As for untitled documents from File > Close; wait for saving to finish and keep the document open if saving fails or is cancelled.
- Make the full Browse area clickable and keyboard accessible.
- Improve Options, picture-layout and formula-wizard focus; label dialogs for accessibility, pause feature tips around dialogs and translate existing password-choice labels and warnings.
- Reduce duplicate desktop menus and expire informational notices without hiding errors or warnings.

### Security

- Harden the document converter: archive limits and integrity checks, no external XML entities or network access, SVG images limited to embedded and same-document content, stricter EPUB checks, and failed embedded archives no longer produce partial output. Archives with path-escaping members are cleaned rather than rejected; strict rejection is planned for 0.2.3.

### Known limitations

- Multiple document windows are not implemented. [#7](https://github.com/leag1234/elixiroffice/issues/7)
- Physical-printer output, older-Linux print compatibility, and native Windows save/font fixes still need confirmation.
- Local PDF editing, AutoRecover and page reordering remain limited; some right-to-left table conversions and Arabic/Urdu/Sinhala PDF text extraction remain imperfect.
- Arabic picture-menu and other translation gaps, font-dependent templates, ODS embedded-object loss, and unsigned installers remain as described in the release notes.
- A small “Waiting for your choice” status panel stays visible while the system print dialog is open; improving it is planned for 0.2.3.


## Desktop 0.2.1 beta (2026-10-16)

### Fixed

- Opening files no longer fails after a settings write error or an unreadable recent file (including network-share and OneDrive paths) with a misleading "open elsewhere" message (GitHub #4).
- Computer fonts on Windows tolerate unreadable font files (GitHub #4).
- Office-style file shortcuts work in open documents: Ctrl+N/O/S/P, Save As with F12 on Windows/Linux or Command+Shift+S on macOS. Word's Ctrl+Shift+S, Ctrl+Shift+E and Ctrl+Q remain available to the editor (GitHub #6).
- The desktop app no longer shows the browser-only keyboard notice (GitHub #3).
- A "Cancelled" message no longer stays at the bottom of the window (GitHub #2).
- Dialogs show the ElixirOffice product name.

### Changes
- Saving and exporting show progress, can be cancelled where possible, and end with a "file ready" message with Open and Show in folder.
- Save As has a new dialog that lists every format with a short description, followed by the system dialog to choose the folder and name.
- When you close a document with unsaved changes, ElixirOffice asks, as Word does, whether to save the changes to the named document: Save, Don't Save or Cancel.
- PDF pages can be rotated, and Arabic blank templates use upright text.
- About identifies the application version, build number and source revision on every platform.
- Package versions are distinct and ordered for upgrades.

### Security

This release includes security fixes for the server version and for links in documents.

- Hosted/server hardening: downloads retain network filtering when JWT authentication is disabled, require verified WOPI token metadata and reject mismatched signed URL fields; unsigned URLs receive no outbox credentials. AI proxy authentication and destination checks are strengthened.
- Hosted/server and editor text handling: WOPI conversion status and /baseurl output are escaped or plain text; privileged cache hashes are validated under the C locale; spreadsheet Formula Wizard values are encoded.
- Document links use an explicit scheme allowlist across main, mobile, embed and forms interfaces, including diagrams. Bare www. targets receive http://; unsupported relative document links show a non-opening warning. Forms integrator-config relative links retain their configured-origin behavior.
- Imported tracked font/style names are encoded in the Review panel.

Upstream security-fix attribution: server download/WOPI commits [a82922ed](https://github.com/ONLYOFFICE/server/commit/a82922ed2349d06495bfb85bed924be17fb71740), [fba41289](https://github.com/ONLYOFFICE/server/commit/fba41289d55fee1a90d34df41fa115b7de8f4f1d); AI proxy commits [ae8eb764](https://github.com/ONLYOFFICE/server/commit/ae8eb764354f75539fbb3c1ca12e0d967d02cdf0), [b98384e6](https://github.com/ONLYOFFICE/server/commit/b98384e6524fbc0376c8db4332ca0398e00abf67); WOPI text commit [4927e10d](https://github.com/ONLYOFFICE/web-apps/commit/4927e10d44b9f9f2ee6f9656d96be4a950fdd707). Only code hunks dated before 2026-05-14 were ported; original licence headers are retained. Base-URL, cache, Formula Wizard, hyperlink policy and Review-panel corrections are ElixirOffice changes.

Further converter hardening and explicit per-document confirmation before running macros are planned for desktop 0.2.2 and server 0.1.2. A separate execution realm for macros remains an architecture backlog item. The 0.2.1 build retains its existing converter runtime; the source branch and regression results do not certify the later rebuilt converter.
