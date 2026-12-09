// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
// Opt-in timing probes. OFF unless EO_PERF_TRACE=<file.jsonl> is set; when off
// every entry point is a no-op (zero writes, zero timers, zero allocations).
const fs = require('node:fs');
const { performance } = require('node:perf_hooks');
const path = require('node:path');

const MAX_BYTES = 8 * 1024 * 1024;

let state = undefined; // undefined = not yet initialized, null = disabled

function init(proc) {
  if (state !== undefined) return state;
  const file = process.env.EO_PERF_TRACE;
  if (!file) { state = { enabled: false }; return state; }
  try {
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    fs.rmSync(file, { force: true });
    state = { enabled: true, file: path.resolve(file), proc, seq: 0, bytes: 0 };
  } catch { state = { enabled: false }; }
  return state;
}

function enabled() { return init('unknown').enabled; }

function record(phase, name, ms, meta) {
  const s = init('unknown');
  if (!s.enabled) return;
  if (s.bytes > MAX_BYTES) return;
  const line = JSON.stringify({ t: Date.now(), proc: s.proc, phase, name, ms: Math.round(ms * 100) / 100, ...(meta ? { meta } : {}) }) + '\n';
  s.bytes += line.length; s.seq++;
  try { fs.appendFileSync(s.file, line); } catch { /* never break the app for tracing */ }
}

// Time an async or sync function; returns its result.
async function span(phase, name, fn, meta) {
  const s = init('unknown');
  if (!s.enabled) return fn();
  const start = performance.now();
  try { return await fn(); }
  finally { record(phase, name, performance.now() - start, meta); }
}

// Mark a point in time.
function mark(phase, name, meta) { record(phase, name, 0, meta); }

// Wrap an ipcMain.handle-style handler: (event, ...args) => result
function wrapIpc(proc, name, handler) {
  const s = init(proc);
  if (!s.enabled) return handler;
  return async function (event, ...args) {
    const start = performance.now();
    try { return await handler.call(this, event, ...args); }
    finally {
      const ms = performance.now() - start;
      record('ipc', name, ms, ms > 50 ? { slow: true } : undefined);
    }
  };
}

module.exports = { init, enabled, record, span, mark, wrapIpc, MAX_BYTES };
