// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const defaults=Object.freeze(['save','undo','redo']);
const commands=Object.freeze([...defaults,'save-as','print']);

function validate(value){
 if(!Array.isArray(value)||value.length>commands.length)throw Error('Invalid quick access commands');
 const selected=Array.from(value);
 if(selected.some(command=>!commands.includes(command))||new Set(selected).size!==selected.length)throw Error('Invalid quick access commands');
 return commands.filter(command=>selected.includes(command));
}
function read(value){try{return validate(value)}catch{return [...defaults]}}
module.exports={commands,read,validate};
