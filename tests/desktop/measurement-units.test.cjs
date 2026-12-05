'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {systemMeasurementUnit}=require('../../desktop/measurement-units.cjs');

test('non-macOS platforms keep the region-based default',()=>{
 assert.equal(systemMeasurementUnit('win32',()=>true),null);
 assert.equal(systemMeasurementUnit('linux',()=>true),null);
});

test('macOS metric string preference maps to centimeter',()=>{
 const get=key=>key==='AppleMeasurementUnits'?'Centimeters':undefined;
 assert.equal(systemMeasurementUnit('darwin',get),'cm');
});

test('macOS inches string preference maps to inch',()=>{
 const get=key=>key==='AppleMeasurementUnits'?'Inches':undefined;
 assert.equal(systemMeasurementUnit('darwin',get),'inch');
});

test('missing macOS preferences keep the region default (Electron returns "" and false)',()=>{
 const missing=(key,type)=>type==='boolean'?false:'';
 assert.equal(systemMeasurementUnit('darwin',missing),null);
});

test('missing preferences fall back to null',()=>{
 assert.equal(systemMeasurementUnit('darwin',()=>undefined),null);
 assert.equal(systemMeasurementUnit('darwin',null),null);
});

test('AppleLocale ICU ms keyword wins over region',()=>{
 const get=key=>key==='AppleLocale'?'en_US@ms=metric':undefined;
 assert.equal(systemMeasurementUnit('darwin',get),'cm');
 const us=key=>key==='AppleLocale'?'en_US@ms=ussystem':undefined;
 assert.equal(systemMeasurementUnit('darwin',us),'inch');
 const uk=key=>key==='AppleLocale'?'en_GB@measure=uksystem':undefined;
 assert.equal(systemMeasurementUnit('darwin',uk),'cm');
});

test('AppleLocale rg region override is used',()=>{
 const get=key=>key==='AppleLocale'?'en_US@rg=bezzzz':undefined;
 assert.equal(systemMeasurementUnit('darwin',get),'cm');
 const fr=key=>key==='AppleLocale'?'en_GB@rg=frzzzz':undefined;
 assert.equal(systemMeasurementUnit('darwin',fr),'cm');
 const us=key=>key==='AppleLocale'?'fr_FR@rg=uszzzz':undefined;
 assert.equal(systemMeasurementUnit('darwin',us),'inch');
});

test('AppleLocale plain forms use the locale region',()=>{
 const be=key=>key==='AppleLocale'?'fr_BE':undefined;
 assert.equal(systemMeasurementUnit('darwin',be),'cm');
 const us=key=>key==='AppleLocale'?'en_US':undefined;
 assert.equal(systemMeasurementUnit('darwin',us),'inch');
 const lr=key=>key==='AppleLocale'?'en_LR':undefined;
 assert.equal(systemMeasurementUnit('darwin',lr),'inch');
 const mm=key=>key==='AppleLocale'?'en_MM':undefined;
 assert.equal(systemMeasurementUnit('darwin',mm),'inch');
});

test('AppleLocale with multiple keywords',()=>{
 const get=key=>key==='AppleLocale'?'de_DE@calendar=gregorian;rg=chzzzz':undefined;
 assert.equal(systemMeasurementUnit('darwin',get),'cm');
});

test('explicit measurement keys take precedence over AppleLocale',()=>{
 const get=key=>key==='AppleMeasurementUnits'?'Inches':key==='AppleLocale'?'fr_BE':undefined;
 assert.equal(systemMeasurementUnit('darwin',get),'inch');
 const cm=key=>key==='AppleMeasurementUnits'?'Centimeters':key==='AppleLocale'?'en_US':undefined;
 assert.equal(systemMeasurementUnit('darwin',cm),'cm');
});

test('junk AppleLocale values fall back to null',()=>{
 for(const junk of [null,undefined,'','   ','en','en_@rg=','xx_ZZ9']){
  const get=key=>key==='AppleLocale'?junk:undefined;
  assert.equal(systemMeasurementUnit('darwin',get),null,'junk: '+String(junk));
 }
});
