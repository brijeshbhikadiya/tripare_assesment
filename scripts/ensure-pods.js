#!/usr/bin/env node
/**
 * Runs before `npm run ios` so the brief's Quick Start works as written:
 *   npm install && cp .env.example .env && npm run ios
 *
 * Installs CocoaPods only when needed (no Pods yet, or Podfile.lock changed since the last install).
 * Uses Bundler (pinned CocoaPods from the Gemfile) when available, else a global `pod`.
 * On non-macOS or CI it does nothing.
 */
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const iosDir = path.join(__dirname, '..', 'ios');
const podfileLock = path.join(iosDir, 'Podfile.lock');
const manifestLock = path.join(iosDir, 'Pods', 'Manifest.lock');

if (process.platform !== 'darwin' || process.env.CI) {
  process.exit(0);
}

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
const upToDate = read(podfileLock) !== null && read(podfileLock) === read(manifestLock);
if (upToDate) {
  console.log('✔ CocoaPods up to date');
  process.exit(0);
}

const has = (cmd) => {
  try {
    execSync(`command -v ${cmd}`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};

const run = (cmd) => execSync(cmd, { cwd: iosDir, stdio: 'inherit' });

try {
  console.log('• Installing CocoaPods dependencies (first run only)…');
  if (has('bundle')) {
    run('bundle install');
    run('bundle exec pod install');
  } else if (has('pod')) {
    run('pod install');
  } else {
    console.error('✖ CocoaPods not found. Install it: `sudo gem install bundler && cd ios && bundle install`');
    process.exit(1);
  }
} catch (error) {
  console.error('✖ pod install failed — see output above.');
  process.exit(1);
}
