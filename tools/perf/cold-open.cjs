#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const APP = process.env.EO_PACKAGE_EXECUTABLE;
const OUT = process.argv[2];
const RUNS = Number(process.env.EO_PERF_RUNS || 5);
if (!APP || !OUT) throw Error('Usage: EO_PACKAGE_EXECUTABLE=<app> node tools/perf/cold-open.cjs <outdir>');
const CORPUS = '(process.env.EO_CORPUS_PUBLIC||corpus-public/files)';
const scenarios = [
  ['docx', path.join(CORPUS, '1c300e5a723257e2149e5c6245bc5cd7c85a6cfc931be7f779dcaf1287321b1d.docx')],
  ['xlsx', path.join(CORPUS, '837080e7711525b62104cc8a675d26b5903365ea25c0bb016ce3caa17f13761d.xlsx')],
  ['pptx', path.join(CORPUS, '8ff3fbfa619fd2a34fba5be55ffab6e585f849f2f13333a2b955dda0fc00e5fc.pptx')],
];
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const traceEvents = file => { try { return fs.readFileSync(file,'utf8').trim().split(/\n/).filter(Boolean).map(line => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean); } catch { return []; } }
const eventTime = (events, name) => {
  const matches = events.filter(event => event.name === name);
  return matches.length ? matches[matches.length - 1].t : null;
};
const median = values => [...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const pidFile = name => path.join('(process.env.EO_RESIDENT_DIR||tmp/resident)', name + '.pid');

function makeProfile(name, resident, warm) {
  const profile = path.join(OUT, 'profile-' + name);
  fs.rmSync(profile, {recursive:true, force:true});
  fs.mkdirSync(profile, {recursive:true});
  fs.writeFileSync(path.join(profile, 'desktop-settings.json'), JSON.stringify({
    recents: [], fontConsent: true, fontChoice: 'default', fontPolicyVersion: 1,
    keepReadyInBackground: resident, warmEditorInBackground: warm,
  }, null, 2));
  return profile;
}

function appEnv(trace, profile) {
  return {...process.env, EO_PERF_TRACE:trace, EO_DESKTOP_PROFILE:profile,
    XDG_CONFIG_HOME:path.join(profile,'config'), XDG_DATA_HOME:path.join(profile,'data'), XDG_CACHE_HOME:path.join(profile,'cache'),
    APPDIR:'(process.env.EO_RESIDENT_APP||tmp/resident/app)', DISPLAY:':96', ELECTRON_DISABLE_SANDBOX:'1'};
}

function launch(name, trace, profile, args) {
  const proc = cp.spawn(APP, args, {env:appEnv(trace, profile), stdio:['ignore','ignore','pipe']});
  let stderr = '';
  proc.stderr.on('data', chunk => { if (stderr.length < 20000) stderr += chunk; });
  fs.writeFileSync(pidFile(name), String(proc.pid));
  return {proc, stderr: () => stderr};
}

async function stop(proc, name) {
  try { proc.kill('SIGTERM'); } catch {}
  await sleep(300);
  try { proc.kill('SIGKILL'); } catch {}
  fs.rmSync(pidFile(name), {force:true});
}

async function waitEditable(trace, proc, timeoutMs=60000) {
  const started = process.hrtime.bigint();
  for (;;) {
    if (proc.exitCode !== null && !fs.existsSync(trace)) return {editable:false, wallMs:Number(process.hrtime.bigint()-started)/1e6};
    try {
      if (fs.readFileSync(trace,'utf8').includes('"name":"document-ready"')) return {editable:true, wallMs:Number(process.hrtime.bigint()-started)/1e6};
    } catch {}
    if (Number(process.hrtime.bigint()-started)/1e6 > timeoutMs) return {editable:false, wallMs:Number(process.hrtime.bigint()-started)/1e6};
    await sleep(10);
  }
}

async function waitMarker(trace, marker, timeoutMs=60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try { if (fs.readFileSync(trace,'utf8').includes(marker)) return true; } catch {}
    await sleep(10);
  }
  return false;
}

function rssKb(pid) {
  try { return Number(fs.readFileSync('/proc/' + pid + '/status','utf8').match(/VmRSS:\s+(\d+) kB/)[1]); }
  catch { return null; }
}

async function measureCold(kind, run, file) {
  const trace = path.join(OUT, 'cold-' + kind + '-r' + run + '.jsonl');
  const profile = makeProfile('cold-' + kind + '-' + run, false, false);
  fs.rmSync(trace,{force:true});
  const started = process.hrtime.bigint();
  const app = launch('cold-' + kind + '-' + run, trace, profile, [file]);
  const result = await waitEditable(trace, app.proc);
  const stderr = app.stderr();
  const wallMs = Number(process.hrtime.bigint()-started)/1e6;
  const events = traceEvents(trace);
  const launchTime = eventTime(events,'open-requested');
  const readyTime = eventTime(events,'document-ready');
  const traceMs = launchTime !== null && readyTime !== null ? readyTime - launchTime : null;
  await stop(app.proc, 'cold-' + kind + '-' + run);
  return {scenario:'cold', kind, run, wallMs, traceMs, editable:result.editable, stderr, trace};
}

async function measureResident(kind, run, file, warm) {
  const scenario = warm ? 'warm' : 'resident';
  const trace = path.join(OUT, scenario + '-' + kind + '-r' + run + '.jsonl');
  const profile = makeProfile(scenario + '-' + kind + '-' + run, true, warm);
  fs.rmSync(trace,{force:true});
  const resident = launch(scenario + '-' + kind + '-' + run + '-resident', trace, profile, []);
  const residentReady = await waitMarker(trace, warm ? '"name":"warm-editor-ready"' : '"name":"eo:desktop-ready"', 60000);
  const residentRss = rssKb(resident.proc.pid);
  if (!residentReady) {
    const stderr = resident.stderr();
    await stop(resident.proc, scenario + '-' + kind + '-' + run + '-resident');
    return {scenario, kind, run, wallMs:null, editable:false, residentReady:false, residentRss, stderr, trace};
  }
  const started = process.hrtime.bigint();
  const second = launch(scenario + '-' + kind + '-' + run + '-second', trace, profile, [file]);
  const result = await waitEditable(trace, second.proc);
  const wallMs = Number(process.hrtime.bigint()-started)/1e6;
  const events = traceEvents(trace);
  const launchTime = eventTime(events,'open-requested');
  const readyTime = eventTime(events,'document-ready');
  const traceMs = launchTime !== null && readyTime !== null ? readyTime - launchTime : null;
  const secondRss = rssKb(second.proc.pid);
  await stop(second.proc, scenario + '-' + kind + '-' + run + '-second');
  await stop(resident.proc, scenario + '-' + kind + '-' + run + '-resident');
  return {scenario, kind, run, wallMs, traceMs, editable:result.editable, residentReady, residentRss, secondRss, trace};
}

(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const all=[];
  for (const [kind,file] of scenarios) {
    if (!fs.existsSync(file)) throw Error('Missing ' + file);
    for (const scenario of ['cold','resident','warm']) {
      const runs=[];
      for (let run=1; run<=RUNS; run++) {
        const result=scenario==='cold' ? await measureCold(kind,run,file) : await measureResident(kind,run,file,scenario==='warm');
        runs.push(result); all.push(result);
        console.log(scenario,kind,run,result.traceMs===null?'NO-TRACE':Math.round(result.traceMs),result.editable?'editable':'TIMEOUT',result.residentRss||'');
      }
      const values=runs.filter(item=>item.editable).map(item=>item.traceMs ?? item.wallMs);
      fs.writeFileSync(path.join(OUT, scenario + '-' + kind + '-summary.json'),JSON.stringify({medianTraceMs:values.length?median(values):null,runs},null,2));
    }
  }
  fs.writeFileSync(path.join(OUT,'summary.json'),JSON.stringify(all,null,2));
})();
