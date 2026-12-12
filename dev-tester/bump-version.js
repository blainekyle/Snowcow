#!/usr/bin/env node
/**
 * Snowcow CWS-Safe Version Manager (Zero Mathematical Regressions)
 *
 * Usage:
 *   node dev-tester/bump-version.js status
 *   node dev-tester/bump-version.js canary [targetMinor]     (e.g. bumps 6.0.900.1 -> 6.0.900.2 / "6.1-canary.2")
 *   node dev-tester/bump-version.js rc [targetMinor]         (e.g. bumps to 6.0.990.1 / "6.1-rc.1")
 *   node dev-tester/bump-version.js release <X.Y[.Z]>        (e.g. promotes to "6.1", removing pre-release version_name)
 *   node dev-tester/bump-version.js mark-published [X.Y[.Z]] (updates lastPublishedCwsVersion floor after CWS publish)
 */

const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(PROJECT_ROOT, 'manifest.json');
const CONFIG_PATH = path.join(__dirname, 'tester.config.json');

function parseChromeVersion(verStr, label = 'version') {
  if (typeof verStr !== 'string' || !/^(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){0,3}$/.test(verStr)) {
    throw new Error(
      `Invalid Chrome ${label} "${verStr}": must be 1–4 dot-separated integers (0–65535) with no leading zeros or letters.`
    );
  }
  const parts = verStr.split('.').map(Number);
  for (const n of parts) {
    if (n < 0 || n > 65535) throw new Error(`Segment ${n} in "${verStr}" exceeds 65535.`);
  }
  while (parts.length < 4) parts.push(0);
  return parts;
}

function compareChromeVersions(vA, vB) {
  const a = parseChromeVersion(vA);
  const b = parseChromeVersion(vB);
  for (let i = 0; i < 4; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, obj) {
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

function inferNextMinorTarget(baseTuple) {
  return `${baseTuple[0]}.${baseTuple[1] + 1}`;
}

function main() {
  const [cmd = 'status', arg] = process.argv.slice(2);
  const manifest = readJson(MANIFEST_PATH);
  const config = fs.existsSync(CONFIG_PATH) ? readJson(CONFIG_PATH) : {};
  const floor = config.lastPublishedCwsVersion || '6.0';
  const currentVer = manifest.version;
  const curTuple = parseChromeVersion(currentVer, 'manifest.version');

  if (cmd === 'status') {
    console.log(`Current manifest.version      : ${manifest.version}`);
    console.log(`Current manifest.version_name : ${manifest.version_name || '(none — stable)'}`);
    console.log(`Last Published CWS Floor      : ${floor}`);
    return;
  }

  if (cmd === 'canary' || cmd === 'rc') {
    const channelNum = cmd === 'canary' ? 900 : 990;
    const floorTuple = parseChromeVersion(floor, 'lastPublishedCwsVersion');

    // Determine target minor release (e.g. "6.1")
    const targetRelease = arg || (
      manifest.version_name && /^(\d+\.\d+)-/.test(manifest.version_name)
        ? manifest.version_name.match(/^(\d+\.\d+)-/)[1]
        : inferNextMinorTarget(curTuple[2] >= 900 ? [curTuple[0], curTuple[1], 0, 0] : curTuple)
    );
    const targetTuple = parseChromeVersion(targetRelease, 'target release');
    if (targetTuple[1] === 0 && targetTuple[0] === 0) {
      throw new Error(`Invalid target release "${targetRelease}"`);
    }

    // Base prefix must stay strictly < targetRelease and strictly > floor
    const baseMajor = targetTuple[1] > 0 ? targetTuple[0] : targetTuple[0] - 1;
    const baseMinor = targetTuple[1] > 0 ? targetTuple[1] - 1 : 65534;

    let buildNum = 1;
    if (curTuple[0] === baseMajor && curTuple[1] === baseMinor && curTuple[2] === channelNum) {
      buildNum = curTuple[3] + 1;
    }

    const nextNumeric = `${baseMajor}.${baseMinor}.${channelNum}.${buildNum}`;
    const nextName = `${targetRelease}-${cmd}.${buildNum}`;

    if (compareChromeVersions(nextNumeric, currentVer) <= 0) {
      throw new Error(`Cannot regress from ${currentVer} to ${nextNumeric}!`);
    }
    if (compareChromeVersions(nextNumeric, floor) <= 0) {
      throw new Error(`Cannot regress at/below CWS floor ${floor} (candidate: ${nextNumeric})!`);
    }
    if (compareChromeVersions(nextNumeric, targetRelease) >= 0) {
      throw new Error(`Pre-release ${nextNumeric} must remain strictly below target release ${targetRelease}!`);
    }

    manifest.version = nextNumeric;
    manifest.version_name = nextName;
    writeJson(MANIFEST_PATH, manifest);
    console.log(`✅ Bumped to ${cmd.toUpperCase()}: version="${nextNumeric}", version_name="${nextName}" (< ${targetRelease}, > ${floor})`);
    return;
  }

  if (cmd === 'release') {
    if (!arg) {
      throw new Error('Usage: node dev-tester/bump-version.js release <X.Y[.Z]> (e.g. 6.1)');
    }
    parseChromeVersion(arg, 'release version');
    if (compareChromeVersions(arg, currentVer) <= 0) {
      throw new Error(`Regression blocked: release "${arg}" must be > current manifest.version "${currentVer}".`);
    }
    if (compareChromeVersions(arg, floor) <= 0) {
      throw new Error(`Regression blocked: release "${arg}" must be > published CWS floor "${floor}".`);
    }

    manifest.version = arg;
    delete manifest.version_name;
    writeJson(MANIFEST_PATH, manifest);
    console.log(`✅ Promoted to STABLE release: version="${arg}" (strictly > previous "${currentVer}" and CWS floor "${floor}")`);
    return;
  }

  if (cmd === 'mark-published') {
    const publishedVer = arg || manifest.version;
    parseChromeVersion(publishedVer, 'published version');
    if (config.lastPublishedCwsVersion && compareChromeVersions(publishedVer, config.lastPublishedCwsVersion) < 0) {
      throw new Error(`Cannot lower published CWS floor from ${config.lastPublishedCwsVersion} to ${publishedVer}!`);
    }
    config.lastPublishedCwsVersion = publishedVer;
    writeJson(CONFIG_PATH, config);
    console.log(`✅ Updated lastPublishedCwsVersion floor to "${publishedVer}" in tester.config.json`);
    return;
  }

  throw new Error(`Unknown command "${cmd}". Expected: status | canary | rc | release | mark-published`);
}

try {
  main();
} catch (err) {
  console.error(`❌ ${err.message}`);
  process.exit(1);
}
