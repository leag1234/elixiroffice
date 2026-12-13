// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const appearance=require('../../desktop/appearance.js');
const key='ui-theme-id';

function fixture(initial={}){
 const data=new Map(Object.entries(initial)),listeners=new Set(),calls=[],f={uitheme:{id:'initial'}},events=[];
 const win={localStorage:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)},location:{href:'eoapp://desktop.elixiroffice.invalid/index.html'},
  StorageEvent:class{constructor(type,payload){this.type=type;Object.assign(this,payload);}},
  dispatchEvent:event=>{events.push(event);for(const listener of listeners)listener(event);},
  addEventListener:(_type,listener)=>listeners.add(listener),removeEventListener:(_type,listener)=>listeners.delete(listener)};
 f.Common={UI:{Themes:{get:id=>id==='custom-theme'?{}:undefined,
  setTheme:(id,caller)=>{f.uitheme.id=id;calls.push({id,caller});}}}};
 return {win,data,f,events,calls};
}

test('known modes read from the SDK preference and an existing custom theme is not coerced',()=>{
 const x=fixture({[key]:'custom-theme'});
 assert.deepEqual(appearance.choices,['system','light','dark']);
 assert.deepEqual(appearance.read(x.win),{available:true,value:'current'});
 assert.equal(x.data.get(key),'custom-theme');
 x.data.set(key,'theme-light');assert.equal(appearance.read(x.win).value,'light');
 x.data.set(key,'theme-dark');assert.equal(appearance.read(x.win).value,'dark');
 x.data.delete(key);assert.equal(appearance.read(x.win).value,'system');
 assert.deepEqual(appearance.read({get localStorage(){throw new Error('denied');}}),{available:false,value:'system'});
});
test('saving from an editor updates the SDK and just the shared UI preference and notifies its own Home',()=>{
 const x=fixture({[key]:'theme-light','content-theme':'dark','other-key':'keep'});
 const dispose=appearance.observe(x.win,()=>x.f);
 appearance.set(x.win,'dark',x.f);appearance.set(x.win,'dark',x.f);
 assert.deepEqual(Object.fromEntries(x.data),{[key]:'theme-dark','content-theme':'dark','other-key':'keep'});
 assert.deepEqual(x.calls,[{id:'theme-dark',caller:'desktop-appearance'}]);
 assert.equal(x.events.length,1);assert.equal(x.events[0].oldValue,'theme-light');assert.equal(x.events[0].newValue,'theme-dark');
 assert.equal(x.events[0].storageArea,x.win.localStorage);
 assert.throws(()=>appearance.set(x.win,'current',x.f),/Invalid appearance/);
 dispose();
});
test('saving on Home updates storage without an editor, and other editors follow the latest shared theme',()=>{
 const x=fixture(),dispose=appearance.observe(x.win,()=>x.f);
 appearance.set(x.win,'system',null);
 assert.equal(x.data.get(key),'theme-system');
 assert.equal(x.calls.at(-1).id,'theme-system');
 x.data.set(key,'theme-dark');
 // A late "light" event must not override the newly saved dark mode.
 x.win.dispatchEvent(new x.win.StorageEvent('storage',{key,newValue:'theme-light',storageArea:x.win.localStorage}));
 assert.equal(x.calls.at(-1).id,'theme-dark');
 x.data.set(key,'custom-theme');
 x.win.dispatchEvent(new x.win.StorageEvent('storage',{key,storageArea:x.win.localStorage}));
 assert.equal(x.calls.at(-1).id,'custom-theme');
 x.data.set(key,'{"id":"theme-dark"}');
 x.win.dispatchEvent(new x.win.StorageEvent('storage',{key,storageArea:x.win.localStorage}));
 assert.equal(x.calls.at(-1).id,'custom-theme');
 dispose();
 x.data.set(key,'theme-light');
 x.win.dispatchEvent(new x.win.StorageEvent('storage',{key,storageArea:x.win.localStorage}));
 assert.equal(x.calls.at(-1).id,'custom-theme');
});

test('ribbon icon style uses one profile setting and never changes the editor theme',()=>{
 const x=fixture({[key]:'theme-dark','content-theme':'dark'}),styles=new Map();
 x.f.document={head:{append:node=>styles.set(node.id,node)},getElementById:id=>styles.get(id),
  createElement:()=>({remove(){styles.delete(this.id);}})};
 const dispose=appearance.observe(x.win,()=>x.f);
 assert.equal(appearance.readIcons(x.win).value,'standard');
 appearance.setIcons(x.win,'mono',x.f);appearance.applyIcons(x.win,x.f);
 assert.equal(styles.size,1);assert.equal(x.calls.length,0);
 const style=[...styles.values()][0];assert.match(style.textContent,/forced-colors: none/);assert.match(style.textContent,/filter:grayscale\(1\)/);
 const iconKey='eo-ribbon-icon-style';
 x.data.set(iconKey,'standard');
 x.win.dispatchEvent(new x.win.StorageEvent('storage',{key:iconKey,newValue:'mono',storageArea:x.win.localStorage}));
 assert.equal(styles.size,0);
 assert.equal(x.data.get(key),'theme-dark');assert.equal(x.data.get('content-theme'),'dark');
 assert.throws(()=>appearance.setIcons(x.win,'arbitrary',x.f),/Invalid ribbon icon style/);
 dispose();
});
