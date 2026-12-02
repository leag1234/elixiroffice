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
