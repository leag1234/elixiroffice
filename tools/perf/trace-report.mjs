#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Reads an EO_PERF_TRACE JSONL file and prints a ranked table plus top long tasks.
// Usage: node tools/perf/trace-report.mjs <file.jsonl> [--top N]
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) { console.error('usage: trace-report.mjs <file.jsonl>'); process.exit(2); }
const topIdx = process.argv.indexOf('--top');
const topN = topIdx > -1 ? Number(process.argv[topIdx + 1]) || 20 : 20;

const rows = readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const byName = new Map();
for (const r of rows) {
  if (!r.ms || r.ms <= 0) continue;
  const key = `${r.proc}|${r.phase}|${r.name}`;
  if (!byName.has(key)) byName.set(key, []);
  byName.get(key).push(r.ms);
}
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const table = [...byName.entries()].map(([key, v]) => {
  const [proc, phase, name] = key.split('|');
  return { proc, phase, name, count: v.length, total: v.reduce((a, b) => a + b, 0), p50: pct(v, 0.5), p95: pct(v, 0.95), max: Math.max(...v) };
}).sort((a, b) => b.total - a.total);

console.log('== Ranked by total time ==');
console.log(['proc', 'phase', 'name', 'count', 'total_ms', 'p50', 'p95', 'max'].join('\t'));
for (const r of table) console.log([r.proc, r.phase, r.name, r.count, r.total.toFixed(1), r.p50.toFixed(1), r.p95.toFixed(1), r.max.toFixed(1)].join('\t'));

const long = rows.filter(r => r.phase === 'longtask' && r.ms > 50).sort((a, b) => b.ms - a.ms).slice(0, topN);
console.log(`\n== Top ${long.length} long tasks (>50ms) ==`);
for (const r of long) console.log(`${r.ms.toFixed(0)}ms\t${r.name}\t${r.meta?.doc || ''}\t@${(r.meta?.start || 0).toFixed(0)}`);
