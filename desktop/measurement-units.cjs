// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// #119: on macOS the editors must follow the system measurement preference
// ("Measurement system: Metric" in System Settings), not the UI language: an
// English (US) Mac set to Metric was getting inches because the region was US.
// Windows has no reachable managed API for LOCALE_IMEASURE, so only macOS is
// resolved here; other platforms keep the editors' region-based default.
function systemMeasurementUnit(platform,getUserDefault){
 if(platform!=='darwin')return null;
 if(typeof getUserDefault!=='function')return null;
 // AppleMeasurementUnits ("Centimeters"/"Inches") is written when the user sets the
 // measurement system. Electron returns "" for a missing string and false for a
 // missing boolean, so the legacy AppleMetricUnits boolean is only trusted when the
 // string is present too; otherwise the editors keep their region-based default.
 // Values are the web-apps Common.Utils.Metric.c_MetricUnits keys (cm, pt, inch).
 const text=getUserDefault('AppleMeasurementUnits','string');
 if(typeof text!=='string'||!text.trim())return null;
 const value=text.trim().toLowerCase();
 if(value==='centimeters'||value==='centimetres')return 'cm';
 if(value==='inches')return 'inch';
 const metric=getUserDefault('AppleMetricUnits','boolean');
 if(typeof metric==='boolean')return metric?'cm':'inch';
 return null;
}
module.exports={systemMeasurementUnit};
