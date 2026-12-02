import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { detect, hash, readJSON, japanesePack, checkPatchTargets } from '../src/install.js';
import { atomicWrite, checkPatchPlan, snapshot, transact, withLock } from '../src/storage.js';
import { analyze } from '../src/translate.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const packId = 'ms-ceintl.vscode-language-pack-ja';
const log = msg => console.log(msg);
function execute(exe, args, env = {}) {
  const p = spawnSync(exe, args, { encoding: 'utf8', windowsHide: true,
    env: { ...process.env, ...env } });
  if (p.error) throw p.error;
  if (p.status !== 0) throw Error((p.stderr || p.stdout || 'コマンドを実行できませんでした。').trim());
  return p.stdout;
}

export function planLocale(file, jsonc) {
  const initial = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  const bom = initial?.startsWith('\uFEFF') ? '\uFEFF' : '';
  const source = initial === null ? '{}\n' : initial.slice(bom.length);
  const errors = [];
  const value = jsonc.parse(source, errors, { allowTrailingComma: true });
  if (errors.length || !value || typeof value !== 'object' || Array.isArray(value))
    throw Error('表示言語の設定ファイルを読み取れません。確認してください。\n' + file);
  return () => {
    if ((fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null) !== initial)
      throw Error('設定ファイルが変更されました。もう一度お試しください。');
    if (value.locale === 'ja') return;
    const edits = jsonc.modify(source, ['locale'], 'ja', { formattingOptions: {
      insertSpaces: !source.includes('\n\t'), tabSize: 2, eol: source.includes('\r\n') ? '\r\n' : '\n'
    } });
    atomicWrite(file, bom + jsonc.applyEdits(source, edits));
  };
}

function ensurePack(install, home, userData) {
  const cli = path.join(install.app, 'out', 'cli.js');
  const run = (...args) => execute(process.execPath, [cli, '--user-data-dir', userData,
    '--extensions-dir', path.join(home, '.antigravity-ide/extensions'), ...args]);
  const hasPack = () => run('--list-extensions').toLowerCase().split(/\r?\n/).some(s => s.trim() === packId);
  if (hasPack()) return;
  log('日本語言語パックをダウンロードしています…');
  try { run('--install-extension', 'MS-CEINTL.vscode-language-pack-ja'); }
  catch (e) { throw Error('日本語言語パックを取得できません。ネット接続を確認して再試行してください。\n' + e.message); }
  if (!hasPack()) throw Error('日本語言語パックを確認できません。拡張機能ビューでインストールしてから再試行してください。');
}

function checkClosed(install, target) {
  // Ignore the Electron CLI process executing this worker and check only this installation.
  const script = "$ErrorActionPreference='Stop'; Get-Process -Name 'Antigravity IDE','agy' -ErrorAction SilentlyContinue | Where-Object { $_.Id -ne [int]$env:KOTOBA_WORKER_PID -and ($_.Path -eq $env:KOTOBA_APP_EXE -or $_.Path -eq $env:KOTOBA_BACKEND_EXE) } | Select-Object -ExpandProperty Id";
  const ids = execute(path.join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', script + '; exit 0'], { KOTOBA_WORKER_PID: String(process.pid),
      KOTOBA_APP_EXE: path.join(install.root, 'Antigravity IDE.exe'), KOTOBA_BACKEND_EXE: target });
  if (ids.trim()) throw Error('作業を保存し、Antigravity IDE を終了してからもう一度ボタンを押してください。');
}

function runSetup(action, directory) {
  if (!['apply', 'restore'].includes(action)) throw Error('Unknown setup action');
  const install = detect(directory), profile = readJSON(path.join(root, 'profiles/compatibility.json'));
  if (install.version !== profile.version || install.commit !== profile.commit)
    throw Error(`このバージョンには未対応です。対応する IDE は ${profile.version} です。`);
  const local = process.env.LOCALAPPDATA;
  const userData = path.join(process.env.APPDATA, 'Antigravity IDE');
  const home = os.homedir();
  const target = path.join(home, '.gemini/bin/agy.exe');
  const closed = () => checkClosed(install, target);
  const dir = path.join(local, 'KotobaPatch', hash(install.root.toLowerCase()), profile.commit);
  const backend = command => execute(path.join(root, 'runtime/python.exe'),
    ['-X', 'utf8', path.join(root, 'backend.py'), command, '--executable', target, '--node', process.execPath],
    { LOCALAPPDATA: local, PYTHONIOENCODING: 'utf-8' });
  log('対応バージョンとバックアップを確認しています…');
  closed();
  if (!fs.existsSync(target)) throw Error('バックエンドが見つかりません。IDE を一度起動してチャットを開き、終了してから再試行してください。');
  withLock(dir, () => {
    const state = () => snapshot(install, profile, dir);
    const initial = state();
    initial.checkBuild();
    const cache = japanesePack(userData, install.commit)?.cache;
    const refresh = () => { if (cache) fs.rmSync(cache, { force: true }); };
    const backendState = backend('status').split(/\s+/)[0];
    if (!['original', 'localized'].includes(backendState)) throw Error(`バックエンドが未対応です。対応するバージョンは ${profile.backendVersion} です。`);
    if (action === 'restore') {
      log('バックアップから元のファイルを復元しています…');
      closed(); backend('restore');
      refresh();
      transact('restore', install, profile, initial, null, closed);
      return;
    }
    checkPatchTargets(install.app);
    const plan = analyze(initial.read, readJSON(path.join(root, 'locales/ja.json')));
    plan.patchVersion = readJSON(path.join(root, 'package.json')).version;
    const { alreadyApplied } = checkPatchPlan(initial.status, plan);
    const jsonc = createRequire(import.meta.url)(path.join(install.app, 'node_modules/jsonc-parser'));
    const saveLocale = planLocale(path.join(home, '.antigravity-ide/argv.json'), jsonc);
    log('日本語言語パックを確認しています…');
    ensurePack(install, home, userData);
    let changedBackend = false, changedEditor = false;
    try {
      closed();
      log('設定とチャットを日本語化しています…');
      backend('apply');
      changedBackend = backendState === 'original';
      log('メニューと表示言語を設定しています…');
      closed();
      if (!alreadyApplied) refresh();
      changedEditor = transact('patch', install, profile, initial, plan, closed) > 0;
      saveLocale();
    } catch (error) {
      const problems = [];
      if (changedEditor) {
        try { transact('restore', install, profile, state(), null, closed); }
        catch (e) { problems.push(e.message); }
      }
      if (changedBackend) {
        try { closed(); backend('restore'); } catch (e) { problems.push(e.message); }
      }
      if (problems.length) throw Error(error.message + '\n「元に戻す」で復元してください。\n' + problems.join('\n'));
      throw error;
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { runSetup(process.argv[2], process.argv[3]); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
