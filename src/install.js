import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

export const keys = 'out/nls.keys.json';
export const messages = 'out/nls.messages.json';
export const bundles = ['out/jetskiAgent/main.js', 'out/vs/workbench/workbench.desktop.main.js'];
export const extension = 'extensions/agy/vscode/extension.js';
export const extensionManifest = 'extensions/agy/package.json';
export const writableFiles = [messages, extension, extensionManifest];
export const files = [keys, ...bundles, ...writableFiles];
export const hash = data => createHash('sha256').update(data).digest('hex');
export const readJSON = file => JSON.parse(fs.readFileSync(file, 'utf8'));

export function checkPatchTargets(app) {
  const checksums = readJSON(path.join(app, 'product.json')).checksums;
  const protectedPaths = Object.keys(checksums ?? {}).flatMap(file => [
    path.posix.normalize(file.replaceAll('\\', '/')).toLowerCase(),
    path.posix.normalize('out/' + file.replaceAll('\\', '/')).toLowerCase()
  ]);
  if (!protectedPaths.length || writableFiles.some(file => protectedPaths.includes(file))) {
    throw new Error('Cannot confirm patch targets are outside the IDE integrity manifest.');
  }
}

export function japanesePack(userData, commit) {
  const registry = path.join(userData, 'languagepacks.json');
  const pack = fs.existsSync(registry) && readJSON(registry).ja;
  if (!pack || !/^[a-f0-9]{32,64}$/i.test(pack.hash) || !/^[a-f0-9]{40}$/i.test(commit) ||
      !pack.translations?.vscode || !fs.existsSync(pack.translations.vscode)) return null;
  return { cache: path.join(userData, 'clp', pack.hash + '.ja', commit, 'nls.messages.json') };
}

export function detect(directory) {
  const mac = process.platform === 'darwin';
  const roots = directory ? [directory] : mac ? [
    '/Applications/Antigravity IDE.app', path.join(os.homedir(), 'Applications', 'Antigravity IDE.app')
  ] : [
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs'),
    process.env.ProgramFiles, process.env['ProgramFiles(x86)']
  ].filter(Boolean).map(base => path.join(base, 'Antigravity IDE'));
  for (const candidate of roots) {
    if (!fs.existsSync(path.join(candidate, mac ? 'Contents/MacOS/Electron' : 'Antigravity IDE.exe'))) continue;
    const root = fs.realpathSync(candidate);
    const app = path.join(root, mac ? 'Contents/Resources/app' : 'resources/app');
    const product = readJSON(path.join(app, 'product.json'));
    if (product.applicationName !== 'antigravity-ide') continue;
    return { root, app, version: product.ideVersion, commit: product.commit,
      editorVersion: readJSON(path.join(app, 'package.json')).version };
  }
  throw new Error('Antigravity IDE installation not found. Pass --install-dir with ' +
    (mac ? 'the Antigravity IDE.app bundle.' : 'the folder containing Antigravity IDE.exe.'));
}

export function loadProfile() {
  const file = process.platform === 'darwin' ? 'macos-arm64.json' : 'compatibility.json';
  return readJSON(new URL('../profiles/' + file, import.meta.url));
}

export function loadDictionary() {
  const dictionary = readJSON(new URL('../locales/ja.json', import.meta.url));
  if (process.platform === 'darwin') {
    for (const entry of dictionary.extension) entry.offset = entry.macOffset;
  }
  return dictionary;
}

export function requireClosed() {
  if (process.platform !== 'win32') throw new Error('Writing requires Windows.');
  const output = execFileSync('tasklist.exe', ['/FI', 'IMAGENAME eq Antigravity IDE.exe', '/FO', 'CSV', '/NH'],
    { encoding: 'utf8', windowsHide: true });
  if (/^"Antigravity IDE\.exe",/im.test(output)) throw new Error('Close all Antigravity IDE windows and retry.');
}

export function inspect(install, profile, manifest) {
  const supported = install.version === profile.version && install.commit === profile.commit;
  const rows = files.map(file => {
    const target = path.join(install.app, file);
    const digest = fs.existsSync(target) ? hash(fs.readFileSync(target)) : null;
    const state = !digest ? 'missing' : digest === profile.hashes[file] ? 'original' :
      manifest?.patched?.[file] === digest ? 'patched' : 'changed';
    return { file, state, sha256: digest };
  });
  return { supported, version: install.version, commit: install.commit, files: rows };
}
