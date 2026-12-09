#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Drives the probe-enabled packaged app through scenarios a-g, 3 runs each.
// Usage: EO_PACKAGE_EXECUTABLE=<app> node tools/perf/trace-scenarios.cjs <outdir>
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');

const APP = process.env.EO_PACKAGE_EXECUTABLE;
const OUT = process.argv[2] || '/tmp/perf-runs';
const DOCS = process.env.EO_PERF_DOCS || '(process.env.EO_PERF_DOCS||tmp/perf1/docs)';
const CORPUS = '(process.env.EO_CORPUS_PUBLIC||corpus-public/files)';
const SMALL_DOCX = path.join(CORPUS, '1c300e5a723257e2149e5c6245bc5cd7c85a6cfc931be7f779dcaf1287321b1d.docx');
const LARGE_DOCX = path.join(DOCS, 'large.docx');
const LARGE_XLSX = path.join(DOCS, 'large.xlsx');
const LARGE_PPTX = path.join(DOCS, 'large.pptx');

fs.mkdirSync(OUT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function runOnce(name, file) {
  const trace = path.join(OUT, `${name}.jsonl`);
  try { fs.unlinkSync(trace); } catch {}
  const profile = path.join(OUT, 'profile-' + name + '-' + Date.now());
  fs.mkdirSync(profile, { recursive: true });
  const env = { ...process.env, EO_PERF_TRACE: trace, EO_DESKTOP_PROFILE: profile,
    XDG_CONFIG_HOME: path.join(profile, 'config'), XDG_DATA_HOME: path.join(profile, 'data'), XDG_CACHE_HOME: path.join(profile, 'cache') };
  const t0 = Date.now();
  const proc = cp.spawn(APP, ['--no-sandbox', '--disable-gpu', '--ozone-platform=headless', '--disable-dev-shm-usage', ...(file ? [file] : [])], { env, stdio: 'ignore' });
  // wait for trace file to show home-ready or timeout 60s
  let ready = false;
  for (let i = 0; i < 150 && !ready; i++) {
    await sleep(100);
    if (proc.exitCode !== null) break;
    try { if (fs.readFileSync(trace, 'utf8').includes('home-ready')) ready = true; } catch {}
  }
  const wall = Date.now() - t0;
  proc.kill('SIGTERM');
  await sleep(300);
  try { proc.kill('SIGKILL'); } catch {}
  return { name, wall, ready, trace };
}

(async () => {
  const scenarios = [
    ['a-coldstart', null],
    ['b-small-docx', SMALL_DOCX],
    ['b-large-docx', LARGE_DOCX],
    ['c-large-xlsx', LARGE_XLSX],
    ['d-large-pptx', LARGE_PPTX],
  ];
  const summary = [];
  for (const [name, file] of scenarios) {
    const runs = [];
    for (let i = 0; i < 3; i++) runs.push(await runOnce(`${name}-r${i + 1}`, file));
    const walls = runs.map(r => r.wall).sort((a, b) => a - b);
    summary.push({ name, medianWallMs: walls[1], runs: runs.map(r => r.wall) });
    console.log(name, 'median wall ms:', walls[1]);
  }
  fs.writeFileSync(path.join(OUT, 'summary.json'), JSON.stringify(summary, null, 2));
})();
