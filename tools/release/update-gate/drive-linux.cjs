#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-only
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const net = require("node:net");
const { spawn } = require("node:child_process");

const XVFB = (process.env.XVFB || "Xvfb");
const OLD_VERSION = "0.0.0-rc.1";
const NEW_VERSION = "0.0.0-rc.2";
const INSTALL_NAME = "ElixirOffice.AppImage";
const BACKUP_RE = /^\.ElixirOffice\.AppImage\.eo-backup-[a-f0-9]{32}$/;

function parseArgs(argv) {
  const required = ["--work", "--old", "--new", "--metadata", "--mode"];
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!required.includes(key) || Object.hasOwn(args, key) || i + 1 >= argv.length) {
      throw new Error("invalid arguments");
    }
    args[key] = argv[i + 1];
  }
  if (!["positive", "negative-tampered", "negative-control"].includes(args["--mode"])) {
    throw new Error("invalid mode");
  }
  return args;
}

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = server.address().port;
      server.close(() => resolve(port));
    });
  });
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(fn, timeout, message) {
  const end = Date.now() + timeout;
  let last;
  let lastError;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch (error) {
      if (error.message?.startsWith("release state error")) throw error;
      lastError = error;
      last = null;
    }
    await wait(500);
  }
  const detail = lastError ? `; error=${lastError.message}` : `; last=${JSON.stringify(last)}`;
  throw new Error(message + detail);
}

async function waitForPhase(cdp, phase, timeout, message, result) {
  return waitFor(async () => {
    const value = await evaluate(cdp, "window.eoDesktop.releaseState()");
    result.stateLog.push({ at: new Date().toISOString(), value });
    const current = installPhase(value);
    if (current === "error" && phase !== "error") {
      throw new Error(
        "release state error: " +
          JSON.stringify(value?.install?.error ?? value?.install?.reason ?? null)
      );
    }
    return current === phase ? value : null;
  }, timeout, message);
}

function installPhase(state) {
  return state?.install?.phase ?? null;
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("CDP failed: " + response.status);
  return response.json();
}

async function connect(wsUrl) {
  const socket = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  socket.addEventListener("close", () => {
    for (const entry of pending.values()) entry.reject(new Error("CDP connection closed"));
    pending.clear();
  });
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(message.error.message));
      else entry.resolve(message.result);
    }
  });
  return {
    send(method, params = {}) {
      const message = { id: ++id, method, params };
      socket.send(JSON.stringify(message));
      return new Promise((resolve, reject) => pending.set(message.id, { resolve, reject }));
    },
    close() {
      socket.close();
    },
  };
}

async function homeTarget(port) {
  return waitFor(async () => {
    const targets = await fetchJson("http://127.0.0.1:" + port + "/json/list");
    return targets.find((target) => target.type === "page" && target.url.endsWith("index.html"));
  }, 30000, "Home page target not found");
}

// The process can run while its start page only shows an error.
async function homeReady(cdp) {
  try {
    await waitFor(() => evaluate(cdp, "window.EODesktopReady===true"), 60000, "the Home page did not load");
  } catch (error) {
    throw new Error(error.message + "; page: " + (await evaluate(cdp, "document.body.innerText.slice(0,300)")));
  }
}

async function evaluate(cdp, expression) {
  const result = await cdp.send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || "Runtime.evaluate failed");
  }
  return result.result.value;
}

function startProcess({ command, args, pidFile, env = process.env, cwd = process.cwd() }) {
  const child = spawn(command, args, {
    stdio: ["ignore", "pipe", "pipe"],
    env,
    cwd,
    detached: true,
  });
  const log = fs.createWriteStream(pidFile + ".log", { flags: "a", mode: 0o600 });
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  fs.writeFileSync(pidFile, String(child.pid), { mode: 0o600 });
  return child;
}

async function stopPid(pidFile) {
  if (!fs.existsSync(pidFile)) return;
  const pid = Number(fs.readFileSync(pidFile, "utf8"));
  if (Number.isInteger(pid)) {
    try {
      process.kill(-pid, "SIGTERM");
    } catch {
      try {
        process.kill(pid, "SIGTERM");
      } catch {}
    }
  }
  await wait(1000);
  fs.rmSync(pidFile, { force: true });
}

function findBackup(dir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && BACKUP_RE.test(entry.name))
    .map((entry) => path.join(dir, entry.name));
}

function evaluatePositive({ installed, newHash, backup, runningVersion }) {
  return {
    version: runningVersion === NEW_VERSION,
    bytes: installed === newHash,
    backup: Boolean(backup),
  };
}

function evaluateNegative({ installed, oldHash, refused }) {
  return {
    bytes: installed === oldHash,
    refused: Boolean(refused),
  };
}

async function main() {
  const started = Date.now();
  const args = parseArgs(process.argv.slice(2));
  const work = path.resolve(args["--work"]);
  const oldArtifact = path.resolve(args["--old"]);
  const newArtifact = path.resolve(args["--new"]);
  const metadata = path.resolve(args["--metadata"]);
  const mode = args["--mode"];
  // Each mode starts from its own copy of the old package and its own profile.
  const installDir = path.join(work, "install-" + mode);
  fs.rmSync(installDir, { recursive: true, force: true });
  fs.mkdirSync(installDir, { mode: 0o755 });
  const installed = path.join(installDir, INSTALL_NAME);
  fs.rmSync(installed, { force: true });
  fs.copyFileSync(oldArtifact, installed);
  fs.chmodSync(installDir, 0o755);
  fs.chmodSync(installed, 0o755);
  const oldHash = sha256(installed);
  const newHash = sha256(newArtifact);
  const servePid = path.join(work, "serve.pid");
  const xvfbPid = path.join(work, "xvfb.pid");
  const appPid = path.join(work, "app.pid");
  const displayNumber = 90 + (Date.now() % 100);
  const cdpPort = await freePort();
  const profile = path.join(work, "profile-" + mode);
  fs.rmSync(profile, { recursive: true, force: true });
  fs.mkdirSync(profile, { recursive: true, mode: 0o700 });
  const result = {
    schema: 1,
    mode,
    startedAt: new Date(started).toISOString(),
    versions: { before: OLD_VERSION, expected: NEW_VERSION },
    hashes: { old: oldHash, new: newHash },
    checks: {},
    stateLog: [],
  };

  try {
    if (mode === "negative-tampered") {
      const tampered = path.join(work, "tampered-latest-linux.yml");
      const text = fs.readFileSync(metadata, "utf8");
      const index = text.indexOf("sha512:");
      if (index < 0) throw new Error("sha512 not found in metadata");
      const at = index + "sha512:".length;
      const digit = text[at] === "0" ? "1" : "0";
      fs.writeFileSync(tampered, text.slice(0, at) + digit + text.slice(at + 1), { mode: 0o600 });
      // Same URL layout as the positive run (/eo-update-qa/<runId>/), with the original signature
      // envelope and package: only the metadata digest differs, so a refusal comes from verification.
      const runId = JSON.parse(fs.readFileSync(path.join(work, "prepare-result.json"), "utf8")).runId;
      if (!/^[a-f0-9]{32}$/.test(String(runId))) throw new Error("runId not found in prepare-result.json");
      const servedRoot = path.join(work, "tampered-root", "eo-update-qa", runId);
      fs.mkdirSync(servedRoot, { recursive: true, mode: 0o755 });
      fs.copyFileSync(tampered, path.join(servedRoot, "latest-linux.yml"));
      fs.copyFileSync(
        path.join(work, "envelopes", "latest-linux.yml.sig.json"),
        path.join(servedRoot, "latest-linux.yml.sig.json")
      );
      const served = path.join(path.dirname(metadata), path.basename(newArtifact));
      fs.linkSync(served, path.join(servedRoot, path.basename(newArtifact)));
      result.signedMetadataHash = sha256(metadata);
    }
    startProcess({
      command: path.join(work, "serve.sh"),
      args: mode === "negative-tampered" ? [path.join(work, "tampered-root")] : [],
      pidFile: servePid,
      cwd: work,
    });
    // The served metadata must come from this run's server (a server left over from an
    // interrupted run would hold the port with another run's files).
    {
      const runId = JSON.parse(fs.readFileSync(path.join(work, "prepare-result.json"), "utf8")).runId;
      const servePort = JSON.parse(fs.readFileSync(path.join(work, "run-log.json"), "utf8")).port;
      const probe = "http://127.0.0.1:" + servePort + "/eo-update-qa/" + runId + "/latest-linux.yml.sig.json";
      await waitFor(async () => {
        const response = await fetch(probe);
        return response.status === 200;
      }, 10000, "update server not answering for this run on port " + servePort + " (port busy or server failed; see serve.pid.log)");
    }
    startProcess({
      command: XVFB,
      args: [":" + displayNumber, "-screen", "0", "1280x900x24", "-nolisten", "tcp"],
      pidFile: xvfbPid,
    });
    startProcess({
      command: installed,
      args: [
        "--user-data-dir=" + profile,
        "--remote-debugging-port=" + cdpPort,
        "--no-sandbox",
        "--disable-gpu",
        "--disable-software-rasterizer",
        "--in-process-gpu",
      ],
      pidFile: appPid,
      env: {
        ...process.env,
        DISPLAY: ":" + displayNumber,
        APPIMAGE: installed,
      },
    });
    const target = await homeTarget(cdpPort);
    const cdp = await connect(target.webSocketDebuggerUrl);
    await homeReady(cdp);
    const options = await evaluate(cdp, "window.eoDesktop.releaseOptions()");
    const settingsRequest = {
      enabled: true,
      ...(options.automatic === true ? { automatic: true } : {}),
    };
    const settings = await evaluate(
      cdp,
      "window.eoDesktop.releaseSettings(" + JSON.stringify(settingsRequest) + ")"
    );
    result.settings = settings;
    const state = await waitForPhase(cdp, "available", 120000, "release state did not become available", result);
    result.discovered = state;
    await evaluate(
      cdp,
      "window.eoDesktop.releaseAction(\x27install\x27, " + JSON.stringify(NEW_VERSION) + ")"
    );
    if (mode === "positive") {
      await waitForPhase(cdp, "ready", 300000, "update did not reach ready", result);
      // The second Install quits the app to hand over to the installer, so its answer may never come.
      await Promise.race([
        evaluate(
          cdp,
          "window.eoDesktop.releaseAction(\x27install\x27, " + JSON.stringify(NEW_VERSION) + ")"
        ).catch(() => {}),
        wait(15000),
      ]);
      await wait(10000);
    } else {
      // negative-tampered must end in "error". negative-control serves the genuine package: it
      // becomes "ready", so the negative checks below must fail, which proves they can fail.
      const settled = await waitFor(async () => {
        const value = await evaluate(cdp, "window.eoDesktop.releaseState()");
        result.stateLog.push({ at: new Date().toISOString(), value });
        const current = installPhase(value);
        return current === "error" || current === "ready" ? value : null;
      }, 300000, "update neither failed nor became ready");
      result.refused = installPhase(settled) === "error";
    }
    cdp.close();
    await stopPid(appPid);
    if (mode === "positive") {
      startProcess({
        command: installed,
        args: [
          "--user-data-dir=" + profile,
          "--remote-debugging-port=" + cdpPort,
          "--no-sandbox",
          "--disable-gpu",
          "--disable-software-rasterizer",
          "--in-process-gpu",
        ],
        pidFile: appPid,
        env: {
          ...process.env,
          DISPLAY: ":" + displayNumber,
          APPIMAGE: installed,
        },
      });
      const target2 = await homeTarget(cdpPort);
      const cdp2 = await connect(target2.webSocketDebuggerUrl);
      await homeReady(cdp2);
      // eoDesktop.about() opens the modal About box; the running version is in the user agent
      // ("ElixirOffice.../<version>"), set by Electron from the packaged app version.
      const userAgent = await evaluate(cdp2, "navigator.userAgent");
      const versionMatch = /ElixirOffice[A-Za-z]*\/([0-9][^ ]*)/.exec(String(userAgent));
      const about = { version: versionMatch ? versionMatch[1] : null };
      result.userAgent = userAgent;
      result.runningVersion = about.version;
      cdp2.close();
      const backup = findBackup(installDir)[0];
      result.backup = backup;
      result.checks = evaluatePositive({
        installed: sha256(installed),
        newHash,
        backup,
        runningVersion: about.version,
      });
    } else {
      if (mode === "negative-tampered" && sha256(metadata) !== result.signedMetadataHash) {
        throw new Error("signed metadata changed during negative-tampered run");
      }
      result.checks = evaluateNegative({
        installed: sha256(installed),
        oldHash,
        refused: result.refused,
      });
    }
    result.pass = Object.values(result.checks).every(Boolean);
    if (mode === "negative-control") result.pass = !result.pass;
  } finally {
    await stopPid(appPid);
    await stopPid(xvfbPid);
    await stopPid(servePid);
    result.completedAt = new Date().toISOString();
    result.durationSeconds = Math.round((Date.now() - started) / 1000);
    fs.writeFileSync(
      path.join(work, "gate-result-" + mode + ".json"),
      JSON.stringify(result, null, 2) + "\n",
      { mode: 0o600 }
    );
  }
  console.log(JSON.stringify({ mode, pass: result.pass, checks: result.checks, durationSeconds: result.durationSeconds }));
  process.exitCode = result.pass ? 0 : 1;
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.stack || error.message);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs, installPhase, evaluatePositive, evaluateNegative, BACKUP_RE };
