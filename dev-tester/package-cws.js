#!/usr/bin/env node
/**
 * Snowcow Pre-Publish Validator & Clean Chrome Web Store ZIP Packager
 *
 * - Runs strict manifest.json, HTML asset, and JS syntax checks.
 * - Verifies no overly broad <all_urls> host permission is present.
 * - Packages ONLY the production extension runtime files into releases/Snowcow-v<version>.zip
 *   using POSIX forward-slash ZIP paths (excluding .old, .ref-ag, dev-tester, releases, README.md).
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const { runSanitizerTests } = require('./test-sanitizer.js');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const RELEASES_DIR = path.join(PROJECT_ROOT, 'releases');
const CONFIG_PATH = path.join(__dirname, 'tester.config.json');

// Strict Chrome Web Store version parser & comparator (1-4 integers, 0..65535, no leading zeros)
function parseChromeVersion(verStr, label = 'version') {
  if (typeof verStr !== 'string' || !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(verStr)) {
    throw new Error(
      `Invalid Chrome ${label} "${verStr}": must be 1–4 dot-separated integers (0–65535) with no leading zeros or letters.`
    );
  }
  const parts = verStr.split('.').map(Number);
  for (const num of parts) {
    if (num < 0 || num > 65535) {
      throw new Error(`Invalid Chrome ${label} "${verStr}": segment ${num} exceeds Chrome's 65535 limit.`);
    }
  }
  while (parts.length < 4) parts.push(0);
  return parts;
}

function compareChromeVersions(vA, vB) {
  const a = parseChromeVersion(vA, 'version A');
  const b = parseChromeVersion(vB, 'version B');
  for (let i = 0; i < 4; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

const PRODUCTION_FILES = [
  'manifest.json',
  'background.js',
  'html-sanitizer.js',
  'content.js',
  'panel.html',
  'panel.css',
  'panel.js',
  'cropper.min.css',
  'cropper.min.js',
  'icons/icon16.png',
  'icons/icon32.png',
  'icons/icon48.png',
  'icons/icon128.png',
  'icons/icon16-dark.png',
  'icons/icon32-dark.png',
  'icons/icon48-dark.png',
  'icons/icon128-dark.png'
];

// Standard CRC32 table for ZIP archive creation
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosTime = ((date.getHours() & 0x1f) << 11) |
                  ((date.getMinutes() & 0x3f) << 5) |
                  ((Math.floor(date.getSeconds() / 2)) & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) |
                  (((date.getMonth() + 1) & 0x0f) << 5) |
                  (date.getDate() & 0x1f);
  return { dosTime, dosDate };
}

function buildZipBuffer(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const { dosTime, dosDate } = dosDateTime();

  for (const { zipPath, data } of entries) {
    const nameBuf = Buffer.from(zipPath.replace(/\\/g, '/'), 'utf8');
    const uncompressedSize = data.length;
    const checksum = crc32(data);
    const deflated = zlib.deflateRawSync(data, { level: 9 });
    const useDeflate = deflated.length < uncompressedSize;
    const payload = useDeflate ? deflated : data;
    const method = useDeflate ? 8 : 0;

    // Local file header (30 bytes + name)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4);         // version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6);     // UTF-8 filename flag
    localHeader.writeUInt16LE(method, 8);     // compression method
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressedSize, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);         // extra len

    localParts.push(localHeader, nameBuf, payload);

    // Central directory header (46 bytes + name)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(20, 4);         // version made by
    centralHeader.writeUInt16LE(20, 6);         // version needed
    centralHeader.writeUInt16LE(0x0800, 8);     // UTF-8 filename flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressedSize, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);         // extra len
    centralHeader.writeUInt16LE(0, 32);         // comment len
    centralHeader.writeUInt16LE(0, 34);         // disk number
    centralHeader.writeUInt16LE(0, 36);         // internal attrs
    centralHeader.writeUInt32LE(0, 38);         // external attrs
    centralHeader.writeUInt32LE(offset, 42);    // local header offset

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

function runPrePublishChecks() {
  console.log('======================================================================');
  console.log(' 🔍 Snowcow Pre-Publish Verification & Chrome Web Store Packager');
  console.log('======================================================================');

  // 1. Validate manifest.json
  const manifestPath = path.join(PROJECT_ROOT, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('manifest.json is missing!');
  }

  let manifest;
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  } catch (err) {
    throw new Error(`manifest.json is not valid JSON: ${err.message}`);
  }

  if (manifest.manifest_version !== 3) {
    throw new Error(`Expected manifest_version 3, got ${manifest.manifest_version}`);
  }

  // Enforce Chrome Web Store numeric version format & anti-regression check
  parseChromeVersion(manifest.version, 'manifest.version');

  let lastPublished = null;
  let publishedBaseline = null;
  let preReleaseReminders = [];
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      if (cfg.lastPublishedCwsVersion) {
        lastPublished = String(cfg.lastPublishedCwsVersion).trim();
      }
      if (cfg.publishedBaseline && typeof cfg.publishedBaseline === 'object') {
        publishedBaseline = cfg.publishedBaseline;
      }
      if (Array.isArray(cfg.preReleaseReminders)) {
        preReleaseReminders = cfg.preReleaseReminders;
      }
    } catch {}
  }

  if (lastPublished) {
    if (compareChromeVersions(manifest.version, lastPublished) <= 0) {
      throw new Error(
        `CWS Version Regression Blocked! manifest.version (${manifest.version}) must be strictly greater than lastPublishedCwsVersion (${lastPublished}).`
      );
    }
  }

  const hostPerms = manifest.host_permissions || [];
  if (hostPerms.includes('<all_urls>') || hostPerms.includes('*://*/*')) {
    throw new Error('manifest.json contains broad <all_urls> / *://*/* host permission, which triggers long CWS review delays!');
  }
  const verLabel = manifest.version_name
    ? `"${manifest.version}" (version_name: "${manifest.version_name}")`
    : `"${manifest.version}"`;
  const floorNote = lastPublished ? ` > CWS published "${lastPublished}"` : '';
  console.log(` ✅ manifest.json valid & monotonic (Version: ${verLabel}${floorNote})`);

  // 1b. CWS Review Queue & Permission Escalation Guard against published baseline
  if (publishedBaseline) {
    const basePerms = new Set(publishedBaseline.permissions || []);
    const baseHosts = new Set(publishedBaseline.host_permissions || []);
    const baseMatches = new Set(publishedBaseline.content_script_matches || []);

    const addedPerms = (manifest.permissions || []).filter(p => !basePerms.has(p));
    const addedHosts = (manifest.host_permissions || []).filter(h => !baseHosts.has(h));
    const currentMatches = (manifest.content_scripts || []).flatMap(cs => cs.matches || []);
    const addedMatches = [...new Set(currentMatches)].filter(m => !baseMatches.has(m));

    if (addedPerms.length === 0 && addedHosts.length === 0 && addedMatches.length === 0) {
      console.log(` ✅ CWS Fast-Track Check: 0 new permissions or host patterns vs. published v${lastPublished || 'baseline'}`);
    } else {
      console.warn(' ⚠️  CWS EXTENDED REVIEW WARNING — Manifest permission expansion detected:');
      if (addedPerms.length) console.warn(`     + New API permissions       : ${addedPerms.join(', ')}`);
      if (addedHosts.length) console.warn(`     + New host_permissions      : ${addedHosts.join(', ')}`);
      if (addedMatches.length) console.warn(`     + New content_script matches: ${addedMatches.join(', ')}`);
      console.warn('     (Requires new Privacy tab justification on CWS & may enter manual review queue.)');
    }
  }

  // 2. Verify all production files exist and are non-empty
  for (const rel of PRODUCTION_FILES) {
    const full = path.join(PROJECT_ROOT, rel);
    if (!fs.existsSync(full)) {
      throw new Error(`Missing required production file: ${rel}`);
    }
    const stat = fs.statSync(full);
    if (stat.size === 0) {
      throw new Error(`Production file is empty (0 bytes): ${rel}`);
    }
  }
  console.log(` ✅ All ${PRODUCTION_FILES.length} production files present and non-empty`);

  // 3. Validate JS syntax on all JavaScript files
  const jsFiles = PRODUCTION_FILES.filter(f => f.endsWith('.js'));
  for (const rel of jsFiles) {
    const code = fs.readFileSync(path.join(PROJECT_ROOT, rel), 'utf8');
    new vm.Script(code, { filename: rel });
  }
  console.log(` ✅ JavaScript syntax verified across ${jsFiles.length} scripts (${jsFiles.join(', ')})`);

  // 4. Validate panel.html asset references and div tag balance
  const panelHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'panel.html'), 'utf8');
  const openDivs = (panelHtml.match(/<div\b/g) || []).length;
  const closeDivs = (panelHtml.match(/<\/div>/g) || []).length;
  if (openDivs !== closeDivs) {
    throw new Error(`panel.html has unbalanced <div> tags (${openDivs} open vs ${closeDivs} close)`);
  }
  const prodSet = new Set(PRODUCTION_FILES);
  const refs = [...panelHtml.matchAll(/(?:src|href)="([^"#?]+)"/g)].map(m => m[1]);
  for (const ref of refs) {
    if (/^(https?:|data:|chrome:|sidecar:)/i.test(ref)) continue;
    if (!prodSet.has(ref)) {
      throw new Error(`panel.html references "${ref}" which is not in PRODUCTION_FILES!`);
    }
  }
  console.log(` ✅ panel.html DOM balance (${openDivs} divs) & local asset links verified`);

  // 5. Verify manifest referenced scripts/icons are all in PRODUCTION_FILES
  const manifestRefs = [
    manifest.background?.service_worker,
    manifest.side_panel?.default_path,
    ...(manifest.content_scripts || []).flatMap(cs => cs.js || []),
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action?.default_icon || {})
  ].filter(Boolean);

  for (const ref of manifestRefs) {
    if (!prodSet.has(ref)) {
      throw new Error(`manifest.json references "${ref}" which is not included in PRODUCTION_FILES!`);
    }
  }
  console.log(' ✅ All manifest.json entrypoints & icons verified in package whitelist');

  // 5b. Run HTML import/export sanitizer unit tests
  const passedGroups = runSanitizerTests();
  console.log(` ✅ HTML [code] import/export sanitizer regression suite passed (${passedGroups}/${passedGroups})`);

  // 6. Build clean Chrome Web Store ZIP
  fs.mkdirSync(RELEASES_DIR, { recursive: true });
  const entries = PRODUCTION_FILES.map(rel => ({
    zipPath: rel,
    data: fs.readFileSync(path.join(PROJECT_ROOT, rel))
  }));

  const zipBuf = buildZipBuffer(entries);
  const rawDisplayVer = (manifest.version_name || manifest.version).replace(/[^a-zA-Z0-9._-]+/g, '-');
  const zipName = `Snowcow-v${rawDisplayVer}.zip`;
  const zipFullPath = path.join(RELEASES_DIR, zipName);
  fs.writeFileSync(zipFullPath, zipBuf);

  const kb = (zipBuf.length / 1024).toFixed(1);
  console.log('----------------------------------------------------------------------');
  console.log(` 📦 Packaged CWS Archive : ${zipFullPath}`);
  console.log(` 📏 Archive Size         : ${kb} KB (${entries.length} files, zero dev bloat)`);
  if (manifest.version_name && /canary|alpha|beta|rc|dev/i.test(manifest.version_name)) {
    const targetVer = (manifest.version_name.match(/^(\d+\.\d+(?:\.\d+)?)-/) || [])[1] || 'next';
    console.log(` 💡 Canary Build Note    : Numeric version is ${manifest.version} (< next minor release).`);
    console.log(`    When ready for public CWS release, promote cleanly via:`);
    console.log(`    node dev-tester/bump-version.js release ${targetVer}`);
  }
  if (preReleaseReminders.length > 0) {
    for (const note of preReleaseReminders) {
      console.log(` 🎨 Pre-Release Reminder : ${note}`);
    }
  }
  console.log('======================================================================');
}

try {
  runPrePublishChecks();
} catch (err) {
  console.error(`\n ❌ PRE-PUBLISH CHECK FAILED: ${err.message}\n`);
  process.exit(1);
}
