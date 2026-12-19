#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn, spawnSync } = require('node:child_process');

const { inventory, prepare } = require('../../../tools/desktop-updates/qa/prepare.cjs');

const ROOT = path.resolve(__dirname, '..', '..', '..');
const DEFAULT_ASSETS = (process.env.EO_UPDATE_GATE_ASSETS || '');
const OLD_BUILD = 1;
const NEW_BUILD = 2;
const OLD_VERSION = `0.0.0-rc.${OLD_BUILD}`;
const NEW_VERSION = `0.0.0-rc.${NEW_BUILD}`;
const NEW_TAG = `v${NEW_VERSION}`;
const TARGETS = {
  linux: { target: 'linux', suffix: 'x86_64.AppImage', metadata: 'latest-linux.yml' },
  win32: { target: 'windows', suffix: 'win-x64.exe', metadata: 'latest.yml' },
};
// The image and its tool cache are the ones of the release driver (tools/release/desktop_beta.py).
const WINDOWS_IMAGE = 'electronuserland/builder@sha256:b226b27b1a7e95ad25eb3d6414ea90c56c04eb6d8329967f4d721dce50b989ff';
const DEFAULT_WINDOWS_CACHE = (process.env.EO_UPDATE_GATE_WINDOWS_CACHE || '');

function names(platform) {
  const { target, suffix, metadata } = TARGETS[platform];
  return {
    target,
    oldArtifact: `ElixirOffice-${OLD_VERSION}-${suffix}`,
    newArtifact: `ElixirOffice-${NEW_VERSION}-${suffix}`,
    metadata,
    envelope: `${metadata}.sig.json`,
  };
}

function fail(message) {
  throw new Error(message || 'update gate preparation refused');
}

function npmCli() {
  return path.join(path.dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js');
}

function nodeEnvironment() {
  return { ...process.env, PATH: `${path.dirname(process.execPath)}:${process.env.PATH || ''}` };
}

function parseArgs(argv) {
  const required = ['--product', '--documentserver', '--work'];
  const optional = ['--assets', '--deps', '--platform', '--windows-cache'];
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (![...required, ...optional].includes(key) || Object.hasOwn(args, key) || i + 1 >= argv.length) fail('invalid arguments');
    args[key] = argv[i + 1];
  }
  for (const key of required) {
    if (!Object.hasOwn(args, key)) fail('invalid arguments');
  }
  args['--platform'] ||= 'linux';
  if (!Object.hasOwn(TARGETS, args['--platform'])) fail('platform must be linux or win32');
  return args;
}

function revision(value, name) {
  if (!/^[a-f0-9]{40}$/.test(value)) fail(`${name} must be a 40-hex revision`);
  return value;
}

function sha256(bytes) {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

function writeExclusive(file, data, mode = 0o600) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  if (fs.existsSync(file)) fs.rmSync(file, { force: true });
  const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_NOFOLLOW, mode);
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || ROOT,
    encoding: 'buffer',
    stdio: ['ignore', options.stdout === undefined ? 'inherit' : 'pipe', 'inherit'],
    env: options.env,
    timeout: options.timeout || 30 * 60 * 1000,
  });
  if (result.error || result.status !== 0) fail(`command failed: ${command} ${args.join(' ')}`);
  return result.stdout;
}

function createWork(work) {
  const resolved = path.resolve(work);
  if (fs.existsSync(resolved)) {
    const stat = fs.lstatSync(resolved);
    if (!stat.isDirectory() || stat.isSymbolicLink() || fs.realpathSync(resolved) !== resolved ||
      stat.uid !== process.getuid() || (stat.mode & 0o022)) fail('work directory must be an owned 0700 directory');
  } else {
    const parent = path.dirname(resolved);
    const stat = fs.lstatSync(parent);
    if (!stat.isDirectory() || stat.isSymbolicLink() || fs.realpathSync(parent) !== parent || stat.uid !== process.getuid()) fail('work parent must be an owned directory');
    fs.mkdirSync(resolved, { mode: 0o700 });
  }
  return resolved;
}

function generateKey(work) {
  const keyDir = path.join(work, 'private-key');
  if (fs.existsSync(keyDir)) fs.rmSync(keyDir, { recursive: true, force: true });
  fs.mkdirSync(keyDir, { mode: 0o700 });
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const pem = publicKey.export({ type: 'spki', format: 'pem' });
  const fingerprint = sha256(publicKey.export({ type: 'spki', format: 'der' }));
  const keyFile = path.join(keyDir, 'qa-ed25519.pem');
  const passphrase = crypto.randomBytes(32).toString('base64');
  fs.writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem', cipher: 'aes-256-cbc', passphrase }), { mode: 0o600 });
  const passphraseFile = path.join(keyDir, 'passphrase');
  fs.writeFileSync(passphraseFile, passphrase, { mode: 0o600 });
  return { keyFile, passphraseFile, pem, fingerprint };
}

function manifestObject({ role, platform = 'linux', build, product, documentserver, runId, port, pem, fingerprint, inputs }) {
  return {
    schema: 1,
    flavor: 'elixiroffice-update-qa',
    role,
    platform,
    currentBuild: build,
    nextBuild: NEW_BUILD,
    productRevision: product,
    documentserverRevision: documentserver,
    endpoint: { host: '127.0.0.1', port, prefix: `/eo-update-qa/${runId}/` },
    tag: NEW_TAG,
    trust: { keyId: `eo-qa-${runId}`, pem, fingerprint },
    inputs,
  };
}

function prepareSource({ source, output, manifestFile, seal }) {
  try {
    return prepare({ source, output, manifest: fs.readFileSync(manifestFile), seal });
  } catch (error) {
    fail(`${error.message}\n${error.stack}`);
  }
}

function productRepository() {
  const commonDir = run('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { stdout: 'buffer' }).toString().trim();
  return path.dirname(commonDir);
}

function createSourceWorktree({ repository, revision: productRevision, output }) {
  if (fs.existsSync(output)) fail('source worktree already exists');
  run('git', ['-C', repository, 'worktree', 'add', '--detach', output, productRevision], { stdout: 'buffer' });
  return output;
}

function removeSourceWorktree({ repository, output }) {
  if (!fs.existsSync(output)) return;
  const result = spawnSync('git', ['-C', repository, 'worktree', 'remove', '--force', output], { encoding: 'utf8', timeout: 10 * 60 * 1000 });
  if (result.error || result.status !== 0) fs.rmSync(output, { recursive: true, force: true });
}

function provision({ output, assets, dependencies }) {
  for (const [name, from] of [['assets', assets], ['node_modules', dependencies]]) {
    const to = path.join(output, name);
    const source = path.resolve(from);
    let result = spawnSync('cp', ['-al', source, to], { encoding: 'utf8', timeout: 10 * 60 * 1000 });
    if (result.status !== 0) result = spawnSync('cp', ['-a', source, to], { encoding: 'utf8', timeout: 10 * 60 * 1000 });
    if (result.error || result.status !== 0) fail(`failed to copy ${name}`);
  }
}

function installDependencies({ source, logFile }) {
  const desktop = path.join(source, 'desktop');
  const log = spawnSync(process.execPath, [npmCli(), 'ci'], {
    cwd: desktop,
    encoding: 'utf8',
    env: nodeEnvironment(),
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 30 * 60 * 1000,
  });
  fs.writeFileSync(logFile, `$ npm ci\n${log.stdout || ''}\n${log.stderr || ''}`, { mode: 0o600 });
  if (log.error || log.status !== 0) fail(`dependency installation failed for ${desktop}`);
  return path.join(desktop, 'node_modules');
}

function packageAppImage({ role, output, logFile }) {
  const log = spawnSync(process.execPath, [npmCli(), 'run', 'qa:package:linux'], {
    cwd: output,
    encoding: 'utf8',
    env: nodeEnvironment(),
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 45 * 60 * 1000,
  });
  fs.writeFileSync(logFile, `$ npm run qa:package:linux\n${log.stdout || ''}\n${log.stderr || ''}`, { mode: 0o600 });
  if (log.error || log.status !== 0) fail(`AppImage packaging failed for ${output}`);
  return path.join(output, 'dist', names('linux')[role + 'Artifact']);
}

// electron-builder makes the NSIS installer in the pinned Wine image, as for a release.
function packageWindows({ role, output, logFile, cache }) {
  fs.mkdirSync(path.join(cache, 'home'), { recursive: true, mode: 0o700 });
  const log = spawnSync('docker', ['run', '--rm', '--user', `${process.getuid()}:${process.getgid()}`,
    '--mount', `type=bind,src=${output},dst=/project`,
    '--mount', `type=bind,src=${cache},dst=/work`,
    '--workdir', '/project',
    '--env', 'HOME=/work/home', '--env', 'ELECTRON_BUILDER_CACHE=/work/builder-cache',
    '--env', 'CSC_IDENTITY_AUTO_DISCOVERY=false', '--env', 'USE_SYSTEM_WINE=true',
    '--entrypoint', '/bin/bash', WINDOWS_IMAGE, '-c', 'npm run qa:package:windows'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 64 * 1024 * 1024,
    timeout: 60 * 60 * 1000,
  });
  fs.writeFileSync(logFile, `$ npm run qa:package:windows\n${log.stdout || ''}\n${log.stderr || ''}`, { mode: 0o600 });
  if (log.error || log.status !== 0) fail(`NSIS packaging failed for ${output}`);
  return path.join(output, 'dist', names('win32')[role + 'Artifact']);
}

function metadataRequest({ work, platform, product, documentserver, runId, artifact, config }) {
  const { target, newArtifact } = names(platform);
  const folder = path.join(work, 'metadata');
  fs.mkdirSync(folder, { mode: 0o700 });
  fs.copyFileSync(artifact, path.join(folder, newArtifact));
  const info = {
    schema: 1,
    neverPublish: true,
    flavor: 'elixiroffice-update-qa',
    qaRun: runId,
    build_identity: {
      version: NEW_VERSION,
      channel: 'rc',
      build_number: NEW_BUILD,
      product_revision: product,
      documentserver_revision: documentserver,
    },
    inputs: {
      product_revision: product,
      documentserver_revision: documentserver,
      targets: [target],
    },
    artifacts: {
      [newArtifact]: {
        sha256: sha256(fs.readFileSync(artifact)),
        bytes: fs.statSync(artifact).size,
      },
    },
    state: 'awaiting-owner-signatures',
  };
  return { folder, info, config };
}

function driverPrepare({ work, request }) {
  const requestFile = path.join(work, 'metadata-request.json');
  writeExclusive(requestFile, Buffer.from(JSON.stringify(request) + '\n'));
  const result = spawnSync('node', [path.join(ROOT, 'tools/desktop-updates/driver-metadata.cjs'), 'prepare'], {
    input: fs.readFileSync(requestFile),
    encoding: 'utf8',
    timeout: 5 * 60 * 1000,
  });
  if (result.error || result.status !== 0) fail(`driver-metadata prepare failed: ${result.stderr}`);
  return JSON.parse(result.stdout);
}

async function signEnvelope({ work, platform, key, runId, product, documentserver }) {
  const inventoryFile = path.join(work, 'metadata', `${names(platform).metadata}.candidate.json`);
  const seal = sha256(fs.readFileSync(inventoryFile));
  const output = path.join(work, 'envelopes');
  fs.mkdirSync(output, { mode: 0o700 });
  const args = [
    path.join(ROOT, 'tools/desktop-updates/sign-update.cjs'),
    '--inventory', inventoryFile,
    '--seal', seal,
    '--artifacts', path.join(work, 'metadata'),
    '--key', key.keyFile,
    '--key-id', `eo-qa-${runId}`,
    '--fingerprint', key.fingerprint,
    '--tag', NEW_TAG,
    '--build', String(NEW_BUILD),
    '--platform', platform,
    '--product', product,
    '--documentserver', documentserver,
    '--output', output,
    '--passphrase-fd', '3',
  ];
  const ptyConfig = path.join(work, 'signing-pty-config.json');
  writeExclusive(ptyConfig, Buffer.from(JSON.stringify({
    node: process.execPath,
    argv: args,
    secret_fd: key.passphraseFile,
  }) + '\n'));
  const ptyDriver = path.join(ROOT, 'tests/desktop-updates/fixtures/signing-pty.py');
  return new Promise((resolve, reject) => {
    const child = spawn('python3', [ptyDriver, ptyConfig], { stdio: ['ignore', 'pipe', 'pipe'] });
    const pidFile = path.join(work, 'sign-update.pid');
    writeExclusive(pidFile, Buffer.from(`${child.pid}\n`));
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGTERM'), 5 * 60 * 1000);
    const finish = (error) => {
      clearTimeout(timer);
      fs.rmSync(pidFile, { force: true });
      if (error) reject(error);
      else resolve(path.join(output, names(platform).envelope));
    };
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('error', error => finish(error));
    child.on('close', status => {
      if (status !== 0) finish(Error(`sign-update failed: ${stderr}`));
      else {
        const envelope = path.join(output, names(platform).envelope);
        if (!fs.existsSync(envelope)) finish(Error(`sign-update did not create ${envelope}`));
        else finish(null, envelope);
      }
    });
  });
}

function verifyMetadata({ work, key, runId, info, config }) {
  const publicKey = path.join(work, 'public-key.pem');
  writeExclusive(publicKey, Buffer.from(key.pem));
  const request = {
    folder: path.join(work, 'metadata'),
    keyId: `eo-qa-${runId}`,
    fingerprint: key.fingerprint,
    publicKey,
    envelopes: path.join(work, 'envelopes'),
    info: { ...info, signed_updates: info.receipt },
    config,
    now: Date.now(),
  };
  const requestFile = path.join(work, 'verify-request.json');
  writeExclusive(requestFile, Buffer.from(JSON.stringify(request) + '\n'));
  const result = spawnSync('node', [path.join(ROOT, 'tools/desktop-updates/driver-metadata.cjs'), 'verify'], {
    input: fs.readFileSync(requestFile),
    encoding: 'utf8',
    timeout: 5 * 60 * 1000,
  });
  if (result.error || result.status !== 0) fail(`driver-metadata verify failed: ${result.stderr}`);
  return JSON.parse(result.stdout);
}

function writeServeScript({ work, platform, port, runId }) {
  const { metadata, envelope, newArtifact } = names(platform);
  const serveRoot = path.join(work, 'serve-root', 'eo-update-qa', runId);
  fs.mkdirSync(serveRoot, { recursive: true, mode: 0o700 });
  const servedFiles = [
    [path.join(work, 'metadata', metadata), metadata],
    [path.join(work, 'envelopes', envelope), envelope],
    [path.join(work, 'metadata', newArtifact), newArtifact],
  ];
  for (const [source, name] of servedFiles) {
    fs.linkSync(source, path.join(serveRoot, name));
  }
  const serve = path.join(work, 'serve.sh');
  const script = `#!/bin/sh
set -eu
cd "$(dirname "$0")"
root="\${1:-${path.join(work, 'serve-root')}}"
exec python3 -m http.server ${port} --bind 127.0.0.1 --directory "$root"
`;
  fs.writeFileSync(serve, script, { mode: 0o700 });
  return serve;
}

async function main() {
  const started = Date.now();
  const args = parseArgs(process.argv.slice(2));
  const product = revision(args['--product'], 'product');
  const documentserver = revision(args['--documentserver'], 'documentserver');
  const platform = args['--platform'];
  const work = createWork(args['--work']);
  const repository = productRepository();
  const source = path.join(work, 'product-source');
  const runId = crypto.randomBytes(16).toString('hex');
  const port = 18765;
  const key = generateKey(work);
  const log = { schema: 1, startedAt: new Date(started).toISOString(), product, documentserver, runId, port, steps: [] };
  const step = (name, data) => {
    const entry = { name, at: new Date().toISOString(), ...data };
    log.steps.push(entry);
    writeExclusive(path.join(work, 'run-log.json'), Buffer.from(JSON.stringify(log, null, 2) + '\n'));
  };

  step('work-created', { work });
  createSourceWorktree({ repository, revision: product, output: source });
  const inputs = inventory(source);
  step('source-worktree', { repository, revision: product, source });
  const assets = args['--assets'] || DEFAULT_ASSETS;
  const dependencies = args['--deps'] || installDependencies({
    source,
    logFile: path.join(work, 'npm-ci.log'),
  });
  const manifests = {};
  for (const role of ['old', 'new']) {
    const build = role === 'old' ? OLD_BUILD : NEW_BUILD;
    const m = manifestObject({ role, platform, build, product, documentserver, runId, port, pem: key.pem, fingerprint: key.fingerprint, inputs });
    const bytes = Buffer.from(JSON.stringify(m) + '\n');
    const file = path.join(work, `${role}-${platform}.manifest.json`);
    writeExclusive(file, bytes);
    const seal = sha256(bytes);
    manifests[role] = { file, seal, build };
    step(`manifest-${role}`, { file, seal });
  }

  const sources = {};
  for (const role of ['old', 'new']) {
    const output = path.join(work, `${role}-${platform}`);
    const result = prepareSource({ source, output, manifestFile: manifests[role].file, seal: manifests[role].seal });
    provision({ output, assets, dependencies });
    sources[role] = { output, result };
    step(`source-${role}`, { output, manifestSha256: result.manifestSha256 });
  }

  const makePackage = platform === 'win32' ? packageWindows : packageAppImage;
  const cache = path.resolve(args['--windows-cache'] || DEFAULT_WINDOWS_CACHE);
  let oldArtifact;
  let newArtifact;
  let serve;
  let envelope;
  try {
    oldArtifact = makePackage({ role: 'old', output: sources.old.output, cache, logFile: path.join(work, 'old-package.log') });
    step('package-old', { artifact: oldArtifact, bytes: fs.statSync(oldArtifact).size });
    newArtifact = makePackage({ role: 'new', output: sources.new.output, cache, logFile: path.join(work, 'new-package.log') });
    step('package-new', { artifact: newArtifact, bytes: fs.statSync(newArtifact).size });

    const now = Date.now();
    const config = {
      mode: 'owner-signed-v1',
      sequence: 1,
      issuedAt: now,
      expiresAt: now + 7 * 24 * 60 * 60 * 1000,
    };
    const request = metadataRequest({ work, platform, product, documentserver, runId, artifact: newArtifact, config });
    const receipt = driverPrepare({ work, request });
    step('metadata-prepared', { folder: request.folder });
    envelope = await signEnvelope({ work, platform, key, runId, product, documentserver });
    step('metadata-signed', { envelope });
    const verified = verifyMetadata({ work, key, runId, info: { ...request.info, receipt }, config });
    step('metadata-verified', { keyId: verified.keyId, neverPublish: verified.neverPublish, qaRun: verified.qaRun });
    serve = writeServeScript({ work, platform, port, runId });
    step('serve-script', { serve });
  } finally {
    removeSourceWorktree({ repository, output: source });
  }

  fs.rmSync(path.dirname(key.keyFile), { recursive: true, force: true });
  log.privateKeyDeleted = true;
  log.completedAt = new Date().toISOString();
  log.durationSeconds = Math.round((Date.now() - started) / 1000);
  writeExclusive(path.join(work, 'run-log.json'), Buffer.from(JSON.stringify(log, null, 2) + '\n'));
  const result = { work, platform, runId, port, oldArtifact, newArtifact, metadata: path.join(work, 'metadata', names(platform).metadata), envelope, serve };
  writeExclusive(path.join(work, 'prepare-result.json'), Buffer.from(JSON.stringify(result, null, 2) + '\n'));
  console.log(JSON.stringify(result, null, 2));
}

if (require.main === module) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, manifestObject, sha256 };
