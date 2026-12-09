// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
module.exports={create({enabled,createWindow,createSession,loadSession,onReady=()=>{},log=()=>{},delayMs=0}){
 if(typeof enabled!=='function'||typeof createWindow!=='function'||typeof createSession!=='function'||typeof loadSession!=='function')throw Error('Invalid warm editor dependencies');
 let state=null,timer=null,generation=0,creating=false;
 const clearTimer=()=>{if(timer!==null){clearTimeout(timer);timer=null;}};
 return {
  ensure(){
   if(!enabled()||state||timer!==null||creating)return;
   const token=++generation;creating=true;
   timer=setTimeout(async()=>{
    timer=null;let owner;
    if(!enabled()){creating=false;return;}
    state={creating:token};
    try{
     owner=createWindow({hidden:true});
     const session=createSession(owner.id,{warm:true});
     if(!state||state.creating!==token)throw Error('Warm editor was replaced');
     state={creating:token,session,owner,loading:true};
     await loadSession(session);
     if(!state||state.creating!==token)throw Error('Warm editor was replaced');
     if(!state.ready)state={creating:token,session,owner,loading:true};
    }catch(error){
     if(state?.creating===token)state=null;
     try{if(owner?.window&&!owner.window.isDestroyed()){owner.allowClose=true;owner.window.destroy();}}catch{}
     log('warm-editor-failure');
    }finally{if(state?.creating!==token)creating=false;else if(!state.ready)creating=false;}
   },delayMs);
  },
  ready(sessionId){
   if(!state?.session||state.ready||state.session.id!==sessionId)return false;
   state={creating:state.creating,session:state.session,owner:state.owner,loading:false,ready:true};onReady(state.session);return true;
  },
  take(){
   if(!state?.session||state.loading||!state.ready)return null;
   const warm=state;state=null;
   warm.owner.window.show();
   return warm;
  },
  cancel(){
   clearTimer();
   if(!timer&&creating){generation++;creating=false;}
  },
  dispose(){
   clearTimer();generation++;creating=false;
   const warm=state;state=null;
   if(!warm)return;
   const owner=warm.owner;
   try{if(owner&&!owner.window.isDestroyed()){owner.allowClose=true;owner.window.destroy();}}catch{}
  },
  status(){return {ready:!!state?.session&&!state.loading&&!!state.ready,creating:!!state?.creating,session:state?.session||null};}
 };
}};
