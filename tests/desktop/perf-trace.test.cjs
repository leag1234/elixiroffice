// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MOD = require.resolve('../../desktop/perf-trace.cjs');
function fresh() {
  delete process.env.EO_PERF_TRACE;
  delete require.cache[MOD];
  return require(MOD);
}
function freshOn(file) {
  process.env.EO_PERF_TRACE = file;
  delete require.cache[MOD];
  return require(MOD);
}

test('off by default: no file writes, enabled() false', () => {
  const t = fresh();
  assert.strictEqual(t.enabled(), false);
  t.init('main'); t.record('x', 'y', 12); t.mark('x', 'y');
  assert.strictEqual(t.enabled(), false);
});

test('on: writes valid JSONL records with required fields', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eo-perf-'));
  const file = path.join(dir, 'trace.jsonl');
  const t = freshOn(file);
  assert.strictEqual(t.enabled(), true);
  t.init('main');
  t.record('open', 'file-read', 12.345, { name: 'a.docx' });
  await t.span('open', 'select', async () => 42);
  const wrapped = t.wrapIpc('main', 'eo:save', async () => 'ok');
  assert.strictEqual(await wrapped({}, 1), 'ok');
  const lines = fs.readFileSync(file, 'utf8').trim().split('\n');
  assert.strictEqual(lines.length, 3);
  for (const line of lines) {
    const r = JSON.parse(line);
    assert.ok(r.t > 0 && typeof r.proc === 'string' && typeof r.phase === 'string' && typeof r.name === 'string' && typeof r.ms === 'number');
  }
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.EO_PERF_TRACE;
});

test('bounded file size: stops writing past MAX_BYTES', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eo-perf-'));
  const file = path.join(dir, 'trace.jsonl');
  const t = freshOn(file);
  t.init('main');
  const big = 'x'.repeat(1024);
  for (let i = 0; i < t.MAX_BYTES / 1024 + 10; i++) t.record('p', big, 1);
  const size = fs.statSync(file).size;
  assert.ok(size <= t.MAX_BYTES + 2048, `size ${size} exceeds bound`);
  fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.EO_PERF_TRACE;
});
