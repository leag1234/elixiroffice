// SPDX-License-Identifier: AGPL-3.0-only
'use strict';

// Chromium's Hunspell dictionaries are not used by the editors. Point any
// residual dictionary request at an address that cannot complete a fetch.
const DICTIONARY_DOWNLOAD_URL='https://0.0.0.0/';

function configureSession(ses,platform=process.platform){
 if(ses===undefined)return undefined;
 if(!ses||typeof ses!=='object')throw Error('A session is required');
 try{ses.setSpellCheckerDictionaryDownloadURL?.(DICTIONARY_DOWNLOAD_URL);}catch{}
 if(platform!=='darwin'){
  try{ses.setSpellCheckerEnabled?.(false);}catch{}
  try{ses.setSpellCheckerLanguages?.([]);}catch{}
 }
 return ses;
}

function createSession(electronSession,partition,options,platform=process.platform){
 return configureSession(electronSession.fromPartition(partition,options),platform);
}

function webPreferences(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid web preferences');
 return {...value,spellcheck:false};
}

module.exports={DICTIONARY_DOWNLOAD_URL,configureSession,createSession,webPreferences};
