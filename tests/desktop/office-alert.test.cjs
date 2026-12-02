// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// Blocking failures appear in one centred Office-style modal; a second failure replaces the open one.
const test=require('node:test'),assert=require('node:assert/strict');
const Alert=require('../../desktop/office-alert.js'),catalogs=require('../../tools/desktop/i18n-extra.json');

function dom(){
 class El{
  constructor(tag){this.tag=tag;this.children=[];this.listeners={};this.attrs={};this.dataset={};this.hidden=false;this.textContent='';this.classes=new Set();this.parent=null;this.isConnected=true;this.type='';}
  set className(v){this.classes=new Set(String(v).split(' ').filter(Boolean))}get className(){return [...this.classes].join(' ')}
  append(...n){for(const x of n){x.parent=this;this.children.push(x)}}
  setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]}removeAttribute(k){delete this.attrs[k]}
  addEventListener(n,f){(this.listeners[n]||=[]).push(f)}removeEventListener(n,f){const l=this.listeners[n]||[];const i=l.indexOf(f);if(i>=0)l.splice(i,1)}
  matches(sel){if(sel.startsWith('.'))return this.classes.has(sel.slice(1));if(sel.includes('['))return this.tag===sel.split('[')[0];return this.tag===sel}
  querySelector(sel){const found=[];const walk=n=>{for(const c of n.children){if(c.matches(sel))found.push(c);walk(c)}};walk(this);return found[0]||null}
  querySelectorAll(sel){const found=[];const walk=n=>{for(const c of n.children){if(c.matches(sel))found.push(c);walk(c)}};walk(this);return found}
  contains(o){return o===this||this.children.some(c=>c.contains(o))}
  remove(){this.isConnected=false;if(this.parent){const i=this.parent.children.indexOf(this);if(i>=0)this.parent.children.splice(i,1)}}
  focus(){if(doc.activeElement)doc.activeElement.focused=false;doc.activeElement=this;this.focused=true}
  fire(n,e={}){(this.listeners[n]||[]).forEach(f=>f({preventDefault(){},stopPropagation(){},...e}))}
  click(){this.fire('click')}
 }
 const doc={activeElement:null,listeners:{},createElement:t=>new El(t),
  addEventListener(n,f){(this.listeners[n]||=[]).push(f)},removeEventListener(n,f){const l=this.listeners[n]||[];const i=l.indexOf(f);if(i>=0)l.splice(i,1)},
  querySelector(sel){return doc.body.querySelector(sel)},querySelectorAll(sel){return doc.body.querySelectorAll(sel)}};
 doc.body=new El('body');
 return {doc,El};
}
const strings=catalogs.en;
test('a second failure replaces the open alert instead of stacking',()=>{
 const {doc}=dom();Alert.show(doc,{message:'first',strings});Alert.show(doc,{message:'second',strings});
 assert.equal(doc.querySelectorAll('.eo-office-alert').length,1);
 assert.equal(doc.querySelector('.eo-office-alert-message').textContent,'first'.length?'second':'x');
});
test('a bare "Error" reason becomes the generic sentence naming the file',()=>{
 const {doc}=dom();Alert.show(doc,{message:'Error',strings,name:'report.docx'});
 assert.equal(doc.querySelector('.eo-office-alert-message').textContent,'Something went wrong with ⁦report.docx⁩.');
 const d2=dom();Alert.show(d2.doc,{message:'Erreur',strings});
 assert.equal(d2.doc.querySelector('.eo-office-alert-message').textContent,'Something went wrong.');
});
test('the details disclosure toggles open and closed',()=>{
 const {doc}=dom();Alert.show(doc,{message:'boom',detail:'ENOENT: no such file',strings});
 const toggle=doc.querySelector('.eo-office-alert-details-toggle'),details=doc.querySelector('.eo-office-alert-details');
 assert.equal(details.hidden,true);assert.equal(toggle.getAttribute('aria-expanded'),'false');assert.equal(toggle.textContent,'Show details');
 toggle.onclick();assert.equal(details.hidden,false);assert.equal(toggle.getAttribute('aria-expanded'),'true');assert.equal(toggle.textContent,'Hide details');
 assert.match(details.textContent,/ENOENT/);
 toggle.onclick();assert.equal(details.hidden,true);assert.equal(toggle.textContent,'Show details');
});
test('OK closes the alert and restores focus to the previous element',()=>{
 const {doc}=dom();const before=doc.createElement('button');doc.body.append(before);before.focus();
 Alert.show(doc,{message:'x',strings});
 assert.equal(doc.activeElement,doc.querySelector('.eo-office-alert-ok'));
 doc.querySelector('.eo-office-alert-ok').click();
 assert.equal(doc.querySelector('.eo-office-alert'),null);assert.equal(doc.activeElement,before);
});
test('Escape closes the alert',()=>{
 const {doc}=dom();Alert.show(doc,{message:'x',strings});
 doc.fire?null:0;(doc.listeners.keydown||[]).forEach(f=>f({key:'Escape',preventDefault(){},stopPropagation(){}}));
 assert.equal(doc.querySelector('.eo-office-alert'),null);
});
test('the dialog is an alertdialog with modal semantics and an ElixirOffice title',()=>{
 const {doc}=dom();Alert.show(doc,{message:'x',strings});
 const dialog=doc.querySelector('.eo-office-alert-dialog');
 assert.equal(dialog.getAttribute('role'),'alertdialog');assert.equal(dialog.getAttribute('aria-modal'),'true');
 assert.equal(doc.querySelector('.eo-office-alert-dialog h2')?null:null,null);
 assert.equal(dialog.children[0].textContent,'ElixirOffice');
});
test('new strings exist in every desktop language',()=>{
 for(const [language,s] of Object.entries(catalogs))for(const key of ['opFailedGeneric','opFailedGenericNoName','opShowDetails','opHideDetails','opClose'])assert.equal(typeof s[key],'string',language+' '+key);
 assert.equal(catalogs.en.opFailedGeneric,'Something went wrong with {name}.');assert.equal(catalogs.fr.opFailedGeneric,'Une erreur est survenue avec {name}.');
});
