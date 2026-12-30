# Title bar on macOS

On macOS the window has no system title bar. The top row of the page takes its place, as in Microsoft Office for Mac.

- The editor's header row holds the traffic lights, Save, Print, Undo, Redo, the file name (centred) and the command search. It has the colour of the module: Word blue, spreadsheet green, presentation red, PDF dark red.
- Where the editor shows an AutoSave switch, it is drawn in white for the coloured row. This change does not decide whether the switch is shown.
- A read-only document has no header row; its row of ribbon tabs becomes the title bar.
- Empty stretches of the row drag the window.
- With document tabs, the tab strip is the top row. It keeps the room for the traffic lights, takes the module colour of the active document and runs into the header row below. Only the active tab is a solid white surface; inactive tabs show their document type as a light tint behind the icon.
- The home page keeps a free band above its columns.
- In full screen no room is kept for the traffic lights.
- The message bar sits below the ribbon and moves the document down.

It is always on; Options has no switch for it. Windows and Linux are unchanged ([compact title bar](desktop-compact-titlebar.md)).

## Implementation

`window-chrome.cjs` returns the `unified` frame for macOS, `tabs-host.cjs` reports the room to keep, and `unified-titlebar.js` styles the editor from the desktop app, so the web editors need no rebuild. It relies on the header's `elx-*` class names and on the editor's `toolbar` layout item.
