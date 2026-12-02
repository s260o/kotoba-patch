#!/usr/bin/env node
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { detect, hash, readJSON, requireClosed, checkPatchTargets, japanesePack } from './src/install.js';
import { analyze } from './src/translate.js';
import { checkPatchPlan, snapshot, transact, withLock, writeJSON } from './src/storage.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const commands = ['detect', 'scan', 'diff', 'validate', 'patch', 'status', 'restore'];
const print = value => console.log(JSON.stringify(value, null, 2));

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    'install-dir': { type: 'string' }, 'dry-run': { type: 'boolean' }, help: { type: 'boolean', short: 'h' }
  } });
  if (values.help || !positionals.length) {
    console.log('Kotoba Patch | Japanese UI for Antigravity IDE\n' +
      'Usage: node cli.js <' + commands.join('|') + '> [--install-dir <folder>]\n' +
      'Preview changes with: node cli.js patch --dry-run');
    return;
  }
  const [command] = positionals;
  if (positionals.length !== 1 || !commands.includes(command) || (values['dry-run'] && command !== 'patch')) {
    throw new Error('Invalid command or option. See --help.');
  }
  const install = detect(values['install-dir']);
  if (command === 'detect') return print(install);
  const profile = readJSON(path.join(root, 'profiles', 'compatibility.json'));
  const local = process.env.LOCALAPPDATA;
  if (!local) throw new Error('LOCALAPPDATA is required for per-installation backups.');
  const dir = path.join(local, 'KotobaPatch', hash(install.root.toLowerCase()), profile.commit);
  const reports = path.join(root, 'reports');
  const report = (name, value) => writeJSON(path.join(reports, name + '.json'), value);

  function run() {
    const state = snapshot(install, profile, dir);
    const pack = japanesePack(path.join(process.env.APPDATA, 'Antigravity IDE'), install.commit);
    if (command === 'status') return print({ ...state.status, japanesePackRegistered: !!pack, backupDirectory: dir });
    const writing = command === 'restore' || (command === 'patch' && !values['dry-run']);
    if (writing) requireClosed();
    if (!['scan', 'diff'].includes(command)) state.checkBuild();
    if (command === 'restore') {
      if (pack && state.status.files.some(row => row.state === 'patched')) fs.rmSync(pack.cache, { force: true });
      const restored = transact(command, install, profile, state, null, requireClosed);
      return print({ restored });
    }
    const scanOnly = command === 'scan' || command === 'diff';
    if (!scanOnly) checkPatchTargets(install.app);
    const dictionary = readJSON(path.join(root, 'locales', 'ja.json'));
    const result = analyze(state.read, dictionary, { scanOnly });
    const summary = { version: install.version, candidates: result.candidates.length,
      matched: result.translated.length, untranslated: result.untranslated.length, failures: result.failures.length };
    if (command === 'scan') report('candidates', result.candidates);
    if (command !== 'scan') report('untranslated', result.untranslated);
    const detail = { ...summary, command, translated: result.translated, failedMatches: result.failures };
    if (command !== 'scan') report('patch-report', detail);
    if (!scanOnly && result.failures.length) throw new Error('Dictionary validation failed. See reports/patch-report.json.');
    if (values['dry-run']) {
      const { alreadyApplied } = checkPatchPlan(state.status, result);
      summary.filesToWrite = alreadyApplied ? [] : [...result.changes.keys()];
    }
    if (writing) {
      const { alreadyApplied } = checkPatchPlan(state.status, result);
      if (pack && !alreadyApplied) fs.rmSync(pack.cache, { force: true });
      result.patchVersion = readJSON(path.join(root, 'package.json')).version;
      summary.filesWritten = transact(command, install, profile, state, result, requireClosed);
    }
    print({ ...summary, reports });
  }
  if (command === 'restore' || (command === 'patch' && !values['dry-run'])) return withLock(dir, run);
  return run();
}
try { main(); }
catch (error) { console.error('Kotoba Patch: ' + error.message); process.exitCode = 1; }
