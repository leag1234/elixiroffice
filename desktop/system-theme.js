// SPDX-License-Identifier: AGPL-3.0-only
// An editor follows a light/dark switch of the system only when "system" is the stored preference. Until a theme
// has been chosen nothing is stored, so store that default. A chosen theme stays as it is.
try{if(localStorage.getItem('ui-theme-id')===null)localStorage.setItem('ui-theme-id','theme-system');}catch{/* storage unavailable: the editor keeps its default */}
