#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
// Runs on the Windows test PC, in the interactive session: see run-gate-windows.sh.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');

const OLD_VERSION = '0.0.0-rc.1';
const NEW_VERSION = '0.0.0-rc.2';
const PRODUCT = 'ElixirOffice Update QA';
const WORK = __dirname;
const RESULT_FILE = path.join(WORK, 'gate-result.json');
const { runId, port } = JSON.parse(fs.readFileSync(path.join(WORK, 'run.json'), 'utf8'));
const OLD_INSTALLER = path.join(WORK, `ElixirOffice-${OLD_VERSION}-win-x64.exe`);
const NEW_NAME = `ElixirOffice-${NEW_VERSION}-win-x64.exe`;
const result = { schema: 1, platform: 'win32', startedAt: new Date().toISOString(), steps: [], checks: {}, stateLog: [] };
const children = new Set();
let tampered = false;

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

function step(name, data = {}) {
  result.steps.push({ at: new Date().toISOString(), name, ...data });
  fs.writeFileSync(RESULT_FILE, JSON.stringify(result, null, 2) + '\n');
}

async function waitFor(fn, timeout, message) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (error) {
      if (error.fatal) throw error;
      last = error.message;
    }
    await wait(1000);
  }
  throw new Error(`${message}; last=${JSON.stringify(last)}`);
}

function powershell(script, timeout = 60000) {
  const run = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { encoding: 'utf8', timeout, windowsHide: true });
  return (run.stdout || '').trim();
}

function screenshot(name) {
  powershell(`Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${path.join(WORK, name + '.png')}')`);
}

// Per-user uninstall entry written by the installer of the QA package.
function installedApp() {
  const out = powershell(`Get-ItemProperty HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\* -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like '${PRODUCT}*' } | Select-Object DisplayVersion,UninstallString | ConvertTo-Json -Compress`);
  if (!out) return null;
  const entry = JSON.parse(out);
  const uninstaller = /"([^"]+)"/.exec(entry.UninstallString)?.[1] || entry.UninstallString;
  return { version: entry.DisplayVersion, folder: path.dirname(uninstaller), uninstaller, exe: path.join(path.dirname(uninstaller), 'elixiroffice.exe') };
}

function qaProcesses(folder) {
  const out = powershell(`Get-CimInstance Win32_Process | Where-Object { $_.ExecutablePath -like '${folder}\\*' } | ForEach-Object { $_.ProcessId }`);
  return out.split(/\s+/).filter(Boolean).map(Number);
}

async function stopApp(folder) {
  for (const pid of qaProcesses(folder)) spawnSync('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true });
  await wait(2000);
}

// The updater runs the downloaded installer from the QA data folder. If a run stops while that installer
// waits, it keeps the installer mutex and the next run's installer exits with code 2: stop it.
async function stopQaDataProcesses() {
  const pids = qaProcesses(path.join(process.env.APPDATA, PRODUCT));
  if (pids.length) await stopApp(path.join(process.env.APPDATA, PRODUCT));
  return pids;
}

async function runInstaller(file, args) {
  const started = Date.now();
  const child = spawn(file, args, { stdio: 'ignore', windowsHide: true });
  children.add(child);
  const code = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`installer still running after 15 minutes: ${file}`)), 15 * 60 * 1000);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', value => { clearTimeout(timer); resolve(value); });
  });
  children.delete(child);
  return { code, seconds: Math.round((Date.now() - started) / 1000) };
}

function serve() {
  const root = path.join(WORK, 'serve-root');
  const prefix = `/eo-update-qa/${runId}/`;
  const server = http.createServer((request, response) => {
    const name = request.url.startsWith(prefix) ? request.url.slice(prefix.length) : '';
    result.requests = [...(result.requests || []), `${request.method} ${name || request.url}`].slice(-60);
    if (!['latest.yml', 'latest.yml.sig.json', NEW_NAME].includes(name)) { response.writeHead(404).end(); return; }
    const file = path.join(root, name);
    if (name === 'latest.yml' && tampered) {
      // Original signature and package, one digit of the metadata digest changed.
      const text = fs.readFileSync(file, 'utf8');
      const at = text.indexOf('sha512: ') + 'sha512: '.length;
      const bytes = Buffer.from(text.slice(0, at) + (text[at] === '0' ? '1' : '0') + text.slice(at + 1));
      response.writeHead(200, { 'Content-Length': bytes.length, 'Content-Type': 'application/octet-stream' });
      response.end(bytes);
      return;
    }
    response.writeHead(200, { 'Content-Length': fs.statSync(file).size, 'Content-Type': 'application/octet-stream' });
    if (request.method === 'HEAD') response.end();
    else fs.createReadStream(file).pipe(response);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { const value = server.address().port; server.close(() => resolve(value)); });
  });
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('CDP connection failed')), { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener('close', () => { for (const entry of pending.values()) entry.reject(new Error('CDP connection closed')); pending.clear(); });
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    const entry = pending.get(message.id);
    if (!entry) return;
    pending.delete(message.id);
    if (message.error) entry.reject(new Error(message.error.message)); else entry.resolve(message.result);
  });
  return {
    evaluate(expression) {
      socket.send(JSON.stringify({ id: ++id, method: 'Runtime.evaluate', params: { expression, awaitPromise: true, returnByValue: true } }));
      return new Promise((resolve, reject) => pending.set(id, { resolve, reject })).then(value => {
        if (value.exceptionDetails) throw new Error(value.exceptionDetails.exception?.description || 'evaluation failed');
        return value.result.value;
      });
    },
    close() { socket.close(); },
  };
}

// The process can run while its start page only shows an error.
async function homeReady(cdp) {
  await waitFor(() => cdp.evaluate('window.EODesktopReady===true'), 60000, 'the Home page did not load').catch(async error => {
    throw Object.assign(new Error(`${error.message}; page: ${await cdp.evaluate('document.body.innerText.slice(0,300)')}`), { fatal: true });
  });
}

async function startApp(exe) {
  const cdpPort = await freePort();
  const child = spawn(exe, [`--remote-debugging-port=${cdpPort}`], { stdio: 'ignore', detached: true });
  child.unref();
  const target = await waitFor(async () => {
    const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
    return list.find(entry => entry.type === 'page' && entry.url.endsWith('index.html'));
  }, 120000, 'Home page not found');
  const cdp = await connect(target.webSocketDebuggerUrl);
  await homeReady(cdp);
  const userAgent = await cdp.evaluate('navigator.userAgent');
  return { cdp, version: /ElixirOffice[A-Za-z]*\/([0-9][^ ]*)/.exec(String(userAgent))?.[1] ?? null };
}

async function phase(cdp, wanted, timeout) {
  return waitFor(async () => {
    const value = await cdp.evaluate('window.eoDesktop.releaseState()');
    const current = value?.install?.phase ?? null;
    if (result.stateLog.at(-1)?.phase !== current) result.stateLog.push({ at: new Date().toISOString(), phase: current, install: value?.install });
    if (current === 'error' && !wanted.includes('error')) throw Object.assign(new Error(`update error: ${JSON.stringify(value.install)}`), { fatal: true });
    return wanted.includes(current) ? current : null;
  }, timeout, `update did not reach ${wanted}`);
}

async function enableAndInstall(cdp) {
  result.options = await cdp.evaluate('window.eoDesktop.releaseOptions()');
  await cdp.evaluate('window.eoDesktop.releaseSettings({enabled:true})');
  await phase(cdp, ['available'], 180000);
  await cdp.evaluate(`window.eoDesktop.releaseAction('install', '${NEW_VERSION}')`);
}

// The update opens the installer window, as for a user: press Enter on its pages until it ends.
async function driveWizard() {
  const started = Date.now();
  const titles = new Set();
  let seen = false;
  while (Date.now() - started < 15 * 60 * 1000) {
    const out = powershell(`$p=Get-Process | Where-Object { $_.Path -and $_.Path -notlike '${WORK}\\*' -and $_.MainWindowHandle -ne 0 -and ($_.MainWindowTitle -like '${PRODUCT}*Setup*' -or $_.MainWindowTitle -like '*${PRODUCT}*Installation*' -or $_.MainWindowTitle -like 'Installation*${PRODUCT}*') } | Select-Object -First 1; if ($p) { $w=New-Object -ComObject WScript.Shell; [void]$w.AppActivate($p.Id); Start-Sleep -Milliseconds 400; $w.SendKeys('{ENTER}'); $p.MainWindowTitle }`);
    if (out) {
      if (!titles.has(out)) { titles.add(out); screenshot(`wizard-${titles.size}`); step('wizard-window', { title: out }); }
      seen = true;
    } else if (seen) {
      return { titles: [...titles], seconds: Math.round((Date.now() - started) / 1000) };
    } else if (Date.now() - started > 180000) {
      screenshot('wizard-missing');
      throw new Error('the installer window did not appear');
    }
    await wait(3000);
  }
  screenshot('wizard-stuck');
  throw new Error('the installer window did not finish');
}

async function main() {
  const server = await serve();
  let app = null;
  try {
    const stale = await stopQaDataProcesses();
    if (stale.length) step('stopped-stale-processes', { pids: stale });
    if (installedApp()) throw new Error('a QA package is already installed: uninstall it first');
    step('install-old', await runInstaller(OLD_INSTALLER, ['/S', '/currentuser']));
    app = await waitFor(() => installedApp(), 60000, 'the old version is not installed');
    step('installed-old', app);
    if (app.version !== OLD_VERSION) throw new Error(`unexpected installed version ${app.version}`);

    tampered = true;
    let running = await startApp(app.exe);
    step('running-old', { version: running.version });
    await enableAndInstall(running.cdp);
    const outcome = await phase(running.cdp, ['error', 'ready'], 600000);
    running.cdp.close();
    await stopApp(app.folder);
    result.checks.tamperedRefused = outcome === 'error' && installedApp()?.version === OLD_VERSION;
    step('tampered', { outcome });

    tampered = false;
    running = await startApp(app.exe);
    await enableAndInstall(running.cdp);
    await phase(running.cdp, ['ready'], 900000);
    step('ready');
    // This click closes the application and opens the installer: its answer may never come.
    await Promise.race([running.cdp.evaluate(`window.eoDesktop.releaseAction('install', '${NEW_VERSION}')`).catch(() => {}), wait(15000)]);
    running.cdp.close();
    step('wizard', await driveWizard());
    const updated = await waitFor(() => { const value = installedApp(); return value?.version === NEW_VERSION ? value : null; }, 60000, 'the new version is not installed');
    step('installed-new', updated);
    result.checks.sameFolder = updated.folder.toLowerCase() === app.folder.toLowerCase();
    await wait(8000);
    result.startedByWizard = qaProcesses(updated.folder).length > 0;
    await stopApp(updated.folder);
    running = await startApp(updated.exe);
    result.checks.runningNewVersion = running.version === NEW_VERSION;
    step('running-new', { version: running.version });
    screenshot('running-new');
    running.cdp.close();
    await stopApp(updated.folder);
    result.pass = Object.values(result.checks).length === 3 && Object.values(result.checks).every(Boolean);
  } catch (error) {
    result.pass = false;
    result.error = error.stack;
    screenshot('failure');
  } finally {
    const log = path.join(process.env.APPDATA, PRODUCT, runId, 'desktop-safety.log');
    if (fs.existsSync(log)) fs.copyFileSync(log, path.join(WORK, 'desktop-safety.log'));
    for (const child of children) child.kill();
    await stopQaDataProcesses();
    const left = installedApp();
    if (left) {
      await stopApp(left.folder);
      await runInstaller(left.uninstaller, ['/S', '/currentuser']).catch(error => { result.uninstallError = error.message; });
      // The uninstaller continues from a temporary copy.
      await waitFor(() => !installedApp(), 300000, 'still installed').catch(error => { result.uninstallError = error.message; });
    }
    fs.rmSync(path.join(process.env.APPDATA, PRODUCT), { recursive: true, force: true, maxRetries: 5, retryDelay: 1000 });
    server.close();
    result.completedAt = new Date().toISOString();
    step('done');
    fs.writeFileSync(path.join(WORK, 'done.marker'), result.pass ? 'PASS\n' : 'FAIL\n');
    process.exit(result.pass ? 0 : 1);
  }
}

if (require.main === module) void main();
