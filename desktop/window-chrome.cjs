// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const COMPACT_HEIGHT=36;
// macOS always merges the title bar into the page. The compact Linux/X11 frame is opt-in,
// and other platforms keep the system frame;
// callers must verify overlay support before offering the Linux preference.
function policy({platform=process.platform,customTitleBar=false,overlayAvailable=false,displayBackend='x11'}={}){
 // macOS keeps its traffic lights; the page's top row is the title bar (unified-titlebar.js).
 if(platform==='darwin')return Object.freeze({available:false,effectiveFrame:'unified',titleHeight:0,windowOptions:Object.freeze({titleBarStyle:'hidden',trafficLightPosition:Object.freeze({x:14,y:11})})});
 const available=platform==='linux'&&displayBackend==='x11'&&overlayAvailable===true;
 const compact=available&&customTitleBar===true;
 const windowOptions=compact?{titleBarStyle:'hidden',titleBarOverlay:Object.freeze({height:COMPACT_HEIGHT})}:{};
 return Object.freeze({available,effectiveFrame:compact?'compact':'native',titleHeight:compact?COMPACT_HEIGHT:0,windowOptions:Object.freeze(windowOptions)});
}
module.exports={COMPACT_HEIGHT,policy};
