// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// #119: on macOS the editors must follow the system measurement preference
// ("Measurement system: Metric" in System Settings), not the UI language: an
// English (US) Mac set to Metric was getting inches because the region was US.
// Windows has no reachable managed API for LOCALE_IMEASURE, so only macOS is
// resolved here; other platforms keep the editors' region-based default.
function regionToUnit(region){
 if(typeof region!=='string')return null;
 const code=region.trim().toUpperCase();
 if(!/^[A-Z]{2}$/.test(code))return null;
 if(code==='US'||code==='LR'||code==='MM')return 'inch';
 return 'cm';
}
// Parses an AppleLocale value such as "en_US@rg=bezzzz", "fr_BE" or
// "de_DE@calendar=gregorian;rg=chzzzz" and returns the measurement unit.
function localeToUnit(locale){
 if(typeof locale!=='string'||!locale.trim())return null;
 const parts=locale.trim().split('@');
 const language=parts[0];
 const keywords=parts.length>1?parts[1].split(';'):[];
 const map={};
 for(const keyword of keywords){
  const eq=keyword.indexOf('=');
  if(eq>0)map[keyword.slice(0,eq).toLowerCase()]=keyword.slice(eq+1);
 }
 const ms=map['ms']||map['measure'];
 if(ms){
  const value=ms.trim().toLowerCase();
  if(value==='metric')return 'cm';
  // macOS and Office treat the UK system as metric for page measurements (cm); only the US system is inches.
  if(value==='uksystem')return 'cm';
  if(value==='ussystem')return 'inch';
 }
 const rg=map['rg'];
 if(rg){
  const match=/^([A-Za-z]{2})zzzz$/i.exec(rg.trim());
  if(match)return regionToUnit(match[1]);
 }
 const segments=language.split('_');
 if(segments.length>1)return regionToUnit(segments[segments.length-1]);
 return null;
}
function systemMeasurementUnit(platform,getUserDefault){
 if(platform!=='darwin')return null;
 if(typeof getUserDefault!=='function')return null;
 // AppleMeasurementUnits ("Centimeters"/"Inches") is written when the user sets the
 // measurement system. Electron returns "" for a missing string and false for a
 // missing boolean, so the legacy AppleMetricUnits boolean is only trusted when the
 // string is present too; otherwise the editors keep their region-based default.
 // Values are the web-apps Common.Utils.Metric.c_MetricUnits keys (cm, pt, inch).
 const text=getUserDefault('AppleMeasurementUnits','string');
 if(typeof text==='string'&&text.trim()){
  const value=text.trim().toLowerCase();
  if(value==='centimeters'||value==='centimetres')return 'cm';
  if(value==='inches')return 'inch';
  const metric=getUserDefault('AppleMetricUnits','boolean');
  if(typeof metric==='boolean')return metric?'cm':'inch';
  return null;
 }
 // No explicit measurement preference: derive it from AppleLocale, whose ICU
 // keywords (ms/measure, rg) or region subtag carry the effective region.
 return localeToUnit(getUserDefault('AppleLocale','string'));
}
module.exports={systemMeasurementUnit};
