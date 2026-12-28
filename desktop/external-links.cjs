// SPDX-License-Identifier: AGPL-3.0-only
'use strict';
const path = require('node:path');

const FORMATS = new Set(['xlsx', 'xlsm', 'xls', 'ods', 'csv']);

function extension(value) {
  const match = /\.([^.]+)$/.exec(value || '');
  return match ? match[1].toLowerCase() : '';
}

function isSpreadsheetSource(value) {
  return FORMATS.has(extension(value));
}

function decode(value) {
  if (!/%[0-9a-fA-F]{2}/.test(value)) return value;
  try { return decodeURIComponent(value); } catch { return value; }
}

function parseSource(value, {platform = process.platform} = {}) {
  if (typeof value !== 'string' || !value || value.length > 8192 || value.includes('\0')) return {error: 'invalid'};
  let source = decode(value.trim());
  if (/^file:\/\//i.test(source)) {
    let url;
    try { url = new URL(source); } catch { return {error: 'invalid'}; }
    if (url.protocol !== 'file:' || url.username || url.password || url.search || url.hash) return {error: 'invalid'};
    if (url.hostname && !['localhost', ''].includes(url.hostname.toLowerCase())) return {error: 'invalid'};
    try { source = decode(url.pathname); } catch { return {error: 'invalid'}; }
    if (platform === 'win32') source = source.replace(/^\/([A-Za-z]:)/, '$1').replace(/\//g, '\\');
  }
  if (platform === 'win32' && path.win32.isAbsolute(source)) return {path: path.win32.resolve(source)};
  if (platform !== 'win32' && path.posix.isAbsolute(source)) return {path: path.posix.resolve(source)};
  return {relative: source};
}

function candidates(source, baseDir, {platform = process.platform} = {}) {
  const parsed = parseSource(source, {platform});
  if (parsed.error) return [];
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const result = [];
  const add = value => {
    if (value && !result.includes(value)) result.push(value);
  };
  if (parsed.path) add(parsed.path);
  if (parsed.path && baseDir) add(paths.resolve(baseDir, paths.basename(parsed.path)));
  if (parsed.relative !== undefined) {
    if (baseDir) add(paths.resolve(baseDir, parsed.relative));
    add(baseDir ? paths.resolve(baseDir, paths.basename(parsed.relative)) : paths.basename(parsed.relative));
  }
  return result.filter(isSpreadsheetSource);
}

async function read({source, baseDir, readFile, platform = process.platform}) {
  for (const candidate of candidates(source, baseDir, {platform})) {
    try {
      const selected = await readFile(candidate);
      if (selected?.bytes) return selected;
    } catch (error) {
      if (error?.code === 'EACCES' || error?.code === 'EPERM') return {error: 'unreadable'};
    }
  }
  return {error: 'missing'};
}

module.exports = {extension, isSpreadsheetSource, parseSource, candidates, read, FORMATS};
