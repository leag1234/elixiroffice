// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),warmEditor=require('../../desktop/warm-editor.cjs');
function setup({enabled=true,fail=false}={}){
 const windows=[],sessions=[];let destroyed=0;
 const createWindow=options=>{const window={options,destroyed:false,isDestroyed:()=>!!window.destroyed,show(){window.shown=true},destroy(){destroyed++;window.destroyed=true}};const owner={id:'window-'+windows.length,window};windows.push(owner);if(options.hidden)window.options.show=false;return owner;};
 const createSession=id=>{const session={id:'session-'+sessions.length,windowId:id,state:{current:null}};sessions.push(session);return session;};
 const manager=warmEditor.create({enabled:()=>enabled,createWindow,createSession,loadSession:async session=>{if(fail)throw Error('load failure');session.loaded=true;session.warm={runtime:'runtime-1',worker:{terminated:false,terminate(){this.terminated=true}}};},delayMs:1});
 return {windows,sessions,manager,destroyed:()=>destroyed};
}
test('warm editor creates one hidden clean session and replaces it only after use',async()=>{
 const e=setup();e.manager.ensure();await new Promise(resolve=>setTimeout(resolve,5));await new Promise(setImmediate);e.manager.ready(e.sessions[0].id);
 assert.equal(e.windows.length,1);assert.equal(e.windows[0].window.options.show,false);
 assert.equal(e.manager.status().ready,true);const first=e.manager.status().session;
 assert.equal(first.state.current,null);assert.equal(first.loaded,true);
 e.manager.ensure();await new Promise(resolve=>setTimeout(resolve,5));
 assert.equal(e.windows.length,1);
 const warm=e.manager.take();assert.equal(warm.session,first);assert.equal(e.windows[0].window.shown,true);
 assert.equal(e.manager.status().session,null);
 warm.session.state.current={token:'public-document'};
 e.manager.ensure();await new Promise(resolve=>setTimeout(resolve,5));await new Promise(setImmediate);e.manager.ready(e.sessions[0].id);
 const replacement=e.manager.status().session;
 assert.notEqual(replacement,first);assert.equal(replacement.state.current,null);assert.equal(replacement.loaded,true);
});
test('warm editor routes readiness while loading but cannot be reused until loaded',async()=>{
 const windows=[],sessions=[];let releaseLoad;
 const manager=warmEditor.create({enabled:()=>true,createWindow:options=>({id:'warm',window:{options,destroyed:false,isDestroyed(){return this.destroyed},show(){this.shown=true},destroy(){this.destroyed=true}}}),createSession:id=>{const session={id,windowId:id,state:{current:null}};sessions.push(session);return session},loadSession:()=>new Promise(resolve=>{releaseLoad=()=>{sessions[0].loaded=true;resolve()}}),delayMs:0});
 manager.ensure();await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(manager.status().creating,true);assert.equal(manager.status().ready,false);
 assert.equal(manager.status().session,sessions[0]);assert.equal(manager.take(),null);
 releaseLoad();await new Promise(setImmediate);manager.ready(sessions[0].id);
 assert.equal(manager.status().ready,true);assert.equal(manager.take().session,sessions[0]);
});

test('repeated ensure calls keep only one pending warm editor',async()=>{
 const e=setup();e.manager.ensure();e.manager.ensure();e.manager.ensure();
 await new Promise(resolve=>setTimeout(resolve,5));await new Promise(setImmediate);e.manager.ready(e.sessions[0].id);
 assert.equal(e.windows.length,1);assert.equal(e.manager.status().ready,true);
});

test('warm editor exposes a reusable runtime worker and terminates it when a PDF does not need it',async()=>{
 const e=setup();e.manager.ensure();await new Promise(resolve=>setTimeout(resolve,5));await new Promise(setImmediate);e.manager.ready(e.sessions[0].id);
 const warm=e.manager.take();
 assert.equal(warm.session.warm.runtime,'runtime-1');
 assert.equal(warm.session.warm.worker.terminated,false);
 warm.session.warm.worker.terminate();
 assert.equal(warm.session.warm.worker.terminated,true);
});

test('warm editor disposes its hidden owner and never retains a used document session',async()=>{
 const e=setup();e.manager.ensure();await new Promise(resolve=>setTimeout(resolve,5));await new Promise(setImmediate);e.manager.ready(e.sessions[0].id);
 const warm=e.manager.take();warm.session.state.current={token:'private'};
 assert.equal(e.manager.status().session,null);assert.equal(warm.owner.window.destroyed,false);
 e.manager.ensure();await new Promise(resolve=>setTimeout(resolve,5));await new Promise(setImmediate);e.manager.ready(e.sessions[1].id);
 const retained=e.manager.take();retained.session.state.current={token:'used'};
 e.manager.dispose();
 assert.equal(e.manager.status().session,null);assert.equal(retained.owner.window.destroyed,false);
});
test('warm editor creation can be cancelled before it starts',async()=>{
 const e=setup();e.manager.ensure();e.manager.cancel();
 await new Promise(resolve=>setTimeout(resolve,5));await new Promise(setImmediate);
 assert.equal(e.windows.length,0);assert.equal(e.manager.status().creating,false);
 e.manager.ensure();await new Promise(resolve=>setTimeout(resolve,5));await new Promise(setImmediate);e.manager.ready(e.sessions[0].id);
 assert.equal(e.manager.status().ready,true);
});
test('disabled or failed warm editors leave no resident state',async()=>{
 const disabled=setup({enabled:false});disabled.manager.ensure();await new Promise(setImmediate);
 assert.equal(disabled.windows.length,0);assert.equal(disabled.manager.status().ready,false);
 const failed=setup({fail:true});failed.manager.ensure();await new Promise(resolve=>setTimeout(resolve,5));await new Promise(setImmediate);
 assert.equal(failed.manager.status().ready,false);assert.equal(failed.destroyed(),1);
 failed.manager.dispose();assert.equal(failed.destroyed(),1);
});
