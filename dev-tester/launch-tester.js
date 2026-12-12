#!/usr/bin/env node
/**
 * Snowcow Dedicated Chromium Dev Tester & Live Sync Watcher
 *
 * - Launches Google Chrome for Testing (unbranded Chromium that natively supports --load-extension,
 *   unlike branded Chrome 137+ which disabled --load-extension).
 * - Uses a dedicated persistent profile in %LOCALAPPDATA%\Snowcow-Dev-Tester\UserData so
 *   ServiceNow HTTP cache, SSO/SAML cookies, MFA device trust, Windows DPAPI saved passwords,
 *   and Snowcow templates/10-slot image gallery persist across sessions—completely isolated
 *   from daily-driver Chrome and safely outside the CWS packaging directory.
 * - Watches Snowcow extension files and live-syncs edits via Chrome DevTools Protocol (CDP):
 *   - Panel UI edits (panel.html / panel.css / panel.js) hot-reload the open Side Panel in-place.
 *   - Core edits (content.js / html-sanitizer.js / background.js / manifest.json) trigger
 *     chrome.runtime.reload(), automatically re-injecting the fresh bridge into open ServiceNow tabs.
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const { spawn, execSync } = require('child_process');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(__dirname, 'tester.config.json');

const WATCHED_FILES = new Set([
  'manifest.json',
  'background.js',
  'content.js',
  'html-sanitizer.js',
  'panel.html',
  'panel.css',
  'panel.js',
  'cropper.min.js',
  'cropper.min.css'
]);

const PANEL_ONLY_FILES = new Set([
  'panel.html',
  'panel.css',
  'panel.js',
  'cropper.min.js',
  'cropper.min.css'
]);

function expandEnvVars(str) {
  if (!str) return '';
  return str.replace(/%([^%]+)%/g, (_, key) => process.env[key] || '');
}

function loadConfig() {
  let raw = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
    } catch (err) {
      console.warn('[Tester] Warning: Failed to parse tester.config.json, using defaults:', err.message);
    }
  }
  const localAppData = process.env.LOCALAPPDATA || path.join(process.env.USERPROFILE || '', 'AppData', 'Local');
  return {
    cdpPort: Number(process.env.SNOWCOW_CDP_PORT || raw.cdpPort || 9333),
    profileDir: path.resolve(expandEnvVars(raw.profileDir) || path.join(localAppData, 'Snowcow-Dev-Tester', 'UserData')),
    browserInstallDir: path.resolve(expandEnvVars(raw.browserInstallDir) || path.join(localAppData, 'Snowcow-Dev-Tester', 'chrome')),
    chromeExecutable: expandEnvVars(process.env.SNOWCOW_CHROME_BIN || raw.chromeExecutable || ''),
    serviceNowStartUrl: (process.env.SNOWCOW_START_URL || raw.serviceNowStartUrl || '').trim()
  };
}

function timestamp() {
  return new Date().toLocaleTimeString('en-US', { hour12: false });
}

function parseSemverTuple(str) {
  const m = String(str).match(/(\d+)\.(\d+)\.(\d+)\.(\d+)/);
  if (!m) return [0, 0, 0, 0];
  return [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
}

function compareTuplesDesc(a, b) {
  for (let i = 0; i < 4; i++) {
    if (b[i] !== a[i]) return b[i] - a[i];
  }
  return 0;
}

function findChromeForTestingInDir(baseDir) {
  if (!baseDir || !fs.existsSync(baseDir)) return null;
  const candidates = [];

  const scan = (dir, depth = 0) => {
    if (depth > 4) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isFile() && entry.name.toLowerCase() === 'chrome.exe') {
        candidates.push({
          exePath: full,
          ver: parseSemverTuple(full)
        });
      } else if (entry.isDirectory()) {
        scan(full, depth + 1);
      }
    }
  };

  scan(baseDir, 0);
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => compareTuplesDesc(a.ver, b.ver));
  return candidates[0].exePath;
}

function resolveChromiumBinary(config, forceInstall = false) {
  if (!forceInstall) {
    // 1. Explicit override
    if (config.chromeExecutable && fs.existsSync(config.chromeExecutable)) {
      return config.chromeExecutable;
    }

    // 2. Dedicated Snowcow-Dev-Tester Chrome for Testing install dir
    const dedicatedBin = findChromeForTestingInDir(config.browserInstallDir);
    if (dedicatedBin) return dedicatedBin;

    // 3. Shared Puppeteer Chrome for Testing cache (%USERPROFILE%\.cache\puppeteer\chrome)
    const userProfile = process.env.USERPROFILE || '';
    const puppeteerCacheDir = path.join(userProfile, '.cache', 'puppeteer', 'chrome');
    const cachedBin = findChromeForTestingInDir(puppeteerCacheDir);
    if (cachedBin) return cachedBin;

    // 4. Local Chromium or Chrome Canary (both support --load-extension)
    const localAppData = process.env.LOCALAPPDATA || '';
    const fallbacks = [
      path.join(localAppData, 'Chromium', 'Application', 'chrome.exe'),
      path.join(localAppData, 'Google', 'Chrome SxS', 'Application', 'chrome.exe')
    ];
    for (const fb of fallbacks) {
      if (fb && fs.existsSync(fb)) return fb;
    }
  }

  // 5. Auto-bootstrap official Google Chrome for Testing
  console.log(`[${timestamp()}] 📦 Installing official Google Chrome for Testing into:`);
  console.log(`           ${config.browserInstallDir}`);
  fs.mkdirSync(config.browserInstallDir, { recursive: true });
  execSync(
    `npx --yes @puppeteer/browsers install chrome@stable --path "${config.browserInstallDir}"`,
    { stdio: 'inherit' }
  );

  const installedBin = findChromeForTestingInDir(config.browserInstallDir);
  if (!installedBin) {
    throw new Error('Could not locate chrome.exe after installing Chrome for Testing.');
  }
  return installedBin;
}

/**
 * Initialize persistent UserData directory on very first run so:
 * - Password Manager & credential saving are enabled (Windows DPAPI encrypted)
 * - Session restore ("Continue where you left off") preserves open ServiceNow tabs
 * - Extensions Developer Mode is toggled ON
 */
function ensurePersistentProfileInitialized(profileDir) {
  const defaultProfileDir = path.join(profileDir, 'Default');
  const prefsPath = path.join(defaultProfileDir, 'Preferences');
  const isFirstRun = !fs.existsSync(prefsPath);

  if (isFirstRun) {
    fs.mkdirSync(defaultProfileDir, { recursive: true });
    const seedPrefs = {
      bookmark_bar: { show_on_all_tabs: true },
      credentials_enable_autosignin: true,
      credentials_enable_service: true,
      extensions: {
        ui: { developer_mode: true }
      },
      profile: {
        password_manager_enabled: true
      },
      session: {
        restore_on_startup: 1
      }
    };
    fs.writeFileSync(prefsPath, JSON.stringify(seedPrefs, null, 2), 'utf8');
  }

  return isFirstRun;
}

// Compute Chromium's deterministic unpacked extension ID on Windows from folder path
function computeWindowsUnpackedExtensionId(extDirPath) {
  let resolved = path.resolve(extDirPath);
  if (/^[a-z]:\\/.test(resolved)) {
    resolved = resolved[0].toUpperCase() + resolved.slice(1);
  }
  const utf16Bytes = Buffer.from(resolved, 'utf16le');
  const hashHex = crypto.createHash('sha256').update(utf16Bytes).digest('hex').slice(0, 32);
  let extId = '';
  for (let i = 0; i < hashHex.length; i++) {
    extId += String.fromCharCode(97 + parseInt(hashHex[i], 16));
  }
  return extId;
}

// Also check Default/Preferences for exact installed unpacked extension ID matching PROJECT_ROOT
function readExtensionIdFromPreferences(profileDir) {
  const prefsPath = path.join(profileDir, 'Default', 'Preferences');
  if (!fs.existsSync(prefsPath)) return null;
  try {
    const prefs = JSON.parse(fs.readFileSync(prefsPath, 'utf8'));
    const settings = prefs?.extensions?.settings;
    if (!settings || typeof settings !== 'object') return null;
    const normRoot = path.resolve(PROJECT_ROOT).toLowerCase();
    for (const [id, info] of Object.entries(settings)) {
      if (info && typeof info.path === 'string' && path.resolve(info.path).toLowerCase() === normRoot) {
        return id;
      }
    }
  } catch {
    // Preferences may be mid-write by Chromium; safe to ignore
  }
  return null;
}

// Validate manifest.json and JS syntax before triggering a hot-reload
function validateExtensionSyntax() {
  const manifestPath = path.join(PROJECT_ROOT, 'manifest.json');
  try {
    JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    return { ok: false, error: `manifest.json invalid JSON: ${err.message}` };
  }

  const jsFiles = ['background.js', 'html-sanitizer.js', 'content.js', 'panel.js'];
  for (const file of jsFiles) {
    const fullPath = path.join(PROJECT_ROOT, file);
    if (!fs.existsSync(fullPath)) {
      return { ok: false, error: `Missing required script: ${file}` };
    }
    try {
      const code = fs.readFileSync(fullPath, 'utf8');
      new vm.Script(code, { filename: file });
    } catch (err) {
      return { ok: false, error: `${file}: ${err.message}` };
    }
  }

  return { ok: true };
}

async function getCdpBrowserInfo(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, {
      signal: AbortSignal.timeout(1200)
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function waitForCdpReady(port, timeoutMs = 12000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const info = await getCdpBrowserInfo(port);
    if (info && info.webSocketDebuggerUrl) return info;
    await new Promise(r => setTimeout(r, 250));
  }
  return null;
}

/**
 * Minimal Chrome DevTools Protocol client over Node 22 built-in WebSocket
 */
async function withBrowserCdp(wsUrl, callback) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let nextId = 1;
    const pending = new Map();
    let settled = false;

    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      for (const { reject: rej } of pending.values()) {
        rej(new Error('CDP socket closed'));
      }
      pending.clear();
      try { ws.close(); } catch {}
      if (err) reject(err);
      else resolve(val);
    };

    const timer = setTimeout(() => finish(new Error('CDP command timed out')), 5000);

    const send = (method, params = {}, sessionId = undefined) => {
      return new Promise((res, rej) => {
        const id = nextId++;
        pending.set(id, { resolve: res, reject: rej });
        const payload = { id, method, params };
        if (sessionId) payload.sessionId = sessionId;
        ws.send(JSON.stringify(payload));
      });
    };

    ws.addEventListener('open', async () => {
      try {
        const result = await callback(send);
        clearTimeout(timer);
        finish(null, result);
      } catch (err) {
        clearTimeout(timer);
        finish(err);
      }
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(typeof event.data === 'string' ? event.data : event.data.toString());
        if (msg.id && pending.has(msg.id)) {
          const entry = pending.get(msg.id);
          pending.delete(msg.id);
          if (msg.error) entry.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
          else entry.resolve(msg.result);
        }
      } catch {}
    });

    ws.addEventListener('error', (err) => {
      clearTimeout(timer);
      finish(new Error(err?.message || 'CDP WebSocket error'));
    });

    ws.addEventListener('close', () => {
      clearTimeout(timer);
      if (!settled) finish(null, undefined);
    });
  });
}

let cachedExtensionId = null;

async function syncExtensionInBrowser(config, { panelOnly = false, reason = '' } = {}) {
  const check = validateExtensionSyntax();
  if (!check.ok) {
    console.error(`[${timestamp()}] ❌ Syntax Error — holding reload until fixed:\n           ${check.error}`);
    return false;
  }

  const info = await getCdpBrowserInfo(config.cdpPort);
  if (!info || !info.webSocketDebuggerUrl) {
    console.warn(`[${timestamp()}] ⚠️ Tester browser CDP endpoint not reachable on port ${config.cdpPort}.`);
    return false;
  }

  try {
    const outcome = await withBrowserCdp(info.webSocketDebuggerUrl, async (send) => {
      const { targetInfos = [] } = await send('Target.getTargets');

      // Resolve Snowcow's live extension ID (prefer live target before path hash)
      let extId = readExtensionIdFromPreferences(config.profileDir);
      if (!extId) {
        const snowcowTarget =
          targetInfos.find(t =>
            typeof t.url === 'string' &&
            t.url.startsWith('chrome-extension://') &&
            (t.title === 'Snowcow' || t.url.endsWith('/background.js'))
          ) ||
          targetInfos.find(t =>
            typeof t.url === 'string' &&
            t.url.startsWith('chrome-extension://') &&
            t.url.endsWith('/panel.html')
          );
        if (snowcowTarget) {
          const m = snowcowTarget.url.match(/^chrome-extension:\/\/([a-p]{32})\//);
          if (m) extId = m[1];
        }
      }
      if (!extId) {
        extId = cachedExtensionId || computeWindowsUnpackedExtensionId(PROJECT_ROOT);
      }
      cachedExtensionId = extId;

      const extPrefix = `chrome-extension://${extId}/`;
      const extTargets = targetInfos.filter(t => typeof t.url === 'string' && t.url.startsWith(extPrefix));
      const panelTargets = extTargets.filter(t => t.url.includes('/panel.html'));

      // Fast path: if only Side Panel UI files changed, refresh open Side Panel(s) in-place
      if (panelOnly) {
        if (panelTargets.length === 0) {
          return { mode: 'panel-idle', extId };
        }
        for (const pt of panelTargets) {
          const { sessionId } = await send('Target.attachToTarget', { targetId: pt.targetId, flatten: true });
          await send('Runtime.evaluate', { expression: 'window.location.reload()' }, sessionId);
        }
        return { mode: 'panel-reloaded', extId, count: panelTargets.length };
      }

      // Full extension reload via native Chrome for Testing CDP Extensions.loadUnpacked:
      // Reloads manifest.json, restarts background.js, and triggers onInstalled bridge re-injection
      // without disabling --load-extension extensions!
      const loaded = await send('Extensions.loadUnpacked', { path: PROJECT_ROOT });
      if (loaded && loaded.id) {
        cachedExtensionId = loaded.id;
      }
      return { mode: 'full-reload', extId: loaded?.id || extId };
    });

    if (outcome?.mode === 'panel-reloaded') {
      console.log(`[${timestamp()}] ⚡ Hot-reloaded Snowcow Side Panel in-place (${reason})`);
    } else if (outcome?.mode === 'panel-idle') {
      console.log(`[${timestamp()}] ✅ Validated UI change (${reason}) — ready next time Side Panel opens`);
    } else {
      console.log(`[${timestamp()}] 🔄 Reloaded Snowcow extension & re-injected ServiceNow bridge (${reason || 'full sync'})`);
    }
    return true;
  } catch (err) {
    console.warn(`[${timestamp()}] ⚠️ Reload note (${reason}): ${err.message}`);
    return false;
  }
}

function startFileWatcher(config) {
  const changedFiles = new Set();
  let debounceTimer = null;

  const scheduleSync = (relFile) => {
    changedFiles.add(relFile);
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      const batch = Array.from(changedFiles);
      changedFiles.clear();
      const allPanelOnly = batch.every(f => PANEL_ONLY_FILES.has(f));
      await syncExtensionInBrowser(config, {
        panelOnly: allPanelOnly,
        reason: batch.join(', ')
      });
    }, 280);
  };

  // Watch root extension files
  fs.watch(PROJECT_ROOT, { persistent: true }, (eventType, filename) => {
    if (!filename) return;
    const cleanName = filename.replace(/\\/g, '/');
    if (WATCHED_FILES.has(cleanName)) {
      scheduleSync(cleanName);
    }
  });

  // Watch icons directory
  const iconsDir = path.join(PROJECT_ROOT, 'icons');
  if (fs.existsSync(iconsDir)) {
    fs.watch(iconsDir, { persistent: true }, (eventType, filename) => {
      if (filename && filename.endsWith('.png')) {
        scheduleSync(`icons/${filename}`);
      }
    });
  }
}

function formatManifestVersion(manifest) {
  if (manifest.version_name && manifest.version_name !== manifest.version) {
    return `${manifest.version_name} (${manifest.version})`;
  }
  return manifest.version;
}

function printBanner(config, chromeBin, versionDisplay, isFirstRun) {
  console.log('======================================================================');
  console.log(` 🐄 Snowcow v${versionDisplay} — Dedicated Chromium Tester & Live Sync`);
  console.log('======================================================================');
  console.log(` • Browser Binary : ${chromeBin}`);
  console.log(` • Extension Dir  : ${PROJECT_ROOT}`);
  console.log(` • Persistent Data: ${config.profileDir}`);
  console.log(`   (ServiceNow cache, SSO cookies & DPAPI saved passwords preserved)`);
  console.log(` • Live Sync Port : 127.0.0.1:${config.cdpPort}`);
  if (isFirstRun) {
    console.log('----------------------------------------------------------------------');
    console.log(' 📌 FIRST-RUN TIP:');
    console.log('    1. Click the Extensions puzzle icon (🧩) and pin Snowcow.');
    console.log('    2. Log into your ServiceNow instance & allow Chrome to save');
    console.log('       credentials / "Remember me". Future launches restore your tabs!');
  }
  console.log('----------------------------------------------------------------------');
  console.log(' Controls: [R] Force full reload   [P] Build CWS .zip   [Q] Quit');
  console.log(' Watching extension files for changes...');
  console.log('======================================================================');
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const config = loadConfig();

  if (args.has('--reload-now')) {
    const ok = await syncExtensionInBrowser(config, {
      panelOnly: args.has('--panel-only'),
      reason: 'one-shot --reload-now'
    });
    process.exit(ok ? 0 : 1);
  }

  if (args.has('--check-only')) {
    const check = validateExtensionSyntax();
    if (!check.ok) {
      console.error('❌ Validation failed:', check.error);
      process.exit(1);
    }
    const chromeBin = resolveChromiumBinary(config, false);
    console.log('✅ Syntax valid.');
    console.log('✅ Chromium Tester binary:', chromeBin);
    console.log('✅ Persistent profile path:', config.profileDir);
    console.log('✅ Deterministic Extension ID:', computeWindowsUnpackedExtensionId(PROJECT_ROOT));
    process.exit(0);
  }

  const forceUpdateBrowser = args.has('--update-browser');
  const chromeBin = resolveChromiumBinary(config, forceUpdateBrowser);
  const isFirstRun = ensurePersistentProfileInitialized(config.profileDir);

  const manifest = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'manifest.json'), 'utf8'));

  // Check if dedicated tester is already open
  let existingInfo = await getCdpBrowserInfo(config.cdpPort);
  let chromeProc = null;

  if (existingInfo && existingInfo.webSocketDebuggerUrl) {
    printBanner(config, chromeBin, formatManifestVersion(manifest), false);
    console.log(`[${timestamp()}] 🔗 Attached to already-running Snowcow Tester instance.`);
    await syncExtensionInBrowser(config, { panelOnly: false, reason: 'attach sync' });
  } else {
    const chromeArgs = [
      `--user-data-dir=${config.profileDir}`,
      `--load-extension=${PROJECT_ROOT}`,
      `--remote-debugging-port=${config.cdpPort}`,
      '--remote-debugging-address=127.0.0.1',
      '--no-first-run',
      '--no-default-browser-check'
    ];

    if (isFirstRun) {
      chromeArgs.push('chrome://extensions');
      if (config.serviceNowStartUrl) {
        chromeArgs.push(config.serviceNowStartUrl);
      }
    } else if (args.has('--open-sn') && config.serviceNowStartUrl) {
      chromeArgs.push(config.serviceNowStartUrl);
    }

    chromeProc = spawn(chromeBin, chromeArgs, {
      detached: false,
      stdio: 'ignore'
    });

    printBanner(config, chromeBin, formatManifestVersion(manifest), isFirstRun);

    const readyInfo = await waitForCdpReady(config.cdpPort, 12000);
    if (readyInfo) {
      // Discover and cache live extension ID once ready
      await withBrowserCdp(readyInfo.webSocketDebuggerUrl, async (send) => {
        const { targetInfos = [] } = await send('Target.getTargets');
        const t = targetInfos.find(x =>
          typeof x.url === 'string' &&
          x.url.startsWith('chrome-extension://') &&
          (x.url.endsWith('/background.js') || x.url.endsWith('/panel.html'))
        );
        if (t) {
          const m = t.url.match(/^chrome-extension:\/\/([a-p]{32})\//);
          if (m) cachedExtensionId = m[1];
        }
      }).catch(() => {});
      console.log(`[${timestamp()}] 🟢 Chromium Tester connected & live file sync active!`);
    } else {
      console.warn(`[${timestamp()}] ⚠️ Browser launched, but CDP port ${config.cdpPort} did not respond within 12s.`);
    }

    chromeProc.on('exit', () => {
      console.log(`\n[${timestamp()}] 👋 Tester browser closed. Exiting live sync watcher.`);
      process.exit(0);
    });
  }

  startFileWatcher(config);

  // Interactive keyboard shortcuts in terminal
  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', async (key) => {
      if (key === '\u0003' || key.toLowerCase() === 'q') {
        console.log(`\n[${timestamp()}] Stopping watcher...`);
        process.exit(0);
      } else if (key.toLowerCase() === 'r') {
        await syncExtensionInBrowser(config, { panelOnly: false, reason: 'manual hotkey [R]' });
      } else if (key.toLowerCase() === 'p') {
        try {
          const packagerPath = path.join(__dirname, 'package-cws.js');
          if (fs.existsSync(packagerPath)) {
            execSync(`node "${packagerPath}"`, { stdio: 'inherit' });
          }
        } catch (err) {
          console.error(`[${timestamp()}] Packaging failed:`, err.message);
        }
      }
    });
  }
}

main().catch((err) => {
  console.error('[Snowcow Tester] Fatal error:', err);
  process.exit(1);
});
