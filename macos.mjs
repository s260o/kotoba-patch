import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { detect, extension, extensionManifest, hash, loadDictionary, loadProfile, messages, readJSON } from './src/install.js';
import { analyze } from './src/translate.js';
import macBackend from './src/macos-backend.cjs';
import { atomicWrite, snapshot, withLock } from './src/storage.js';

const preview = process.env.KOTOBA_MAC_DATA_DIR || fileURLToPath(new URL('./.kotoba/macos/', import.meta.url));
const packId = 'ms-ceintl.vscode-language-pack-ja';

function runCli(cli, args) {
  const env = { ...process.env };
  delete env.VSCODE_IPC_HOOK_CLI;
  execFileSync(cli, args, { env, stdio: 'inherit' });
}

function prepareExtension(install, changes, profile) {
  const source = path.dirname(path.join(install.app, extensionManifest));
  const original = path.join(os.homedir(), '.gemini/bin/agy');
  if (!fs.existsSync(original)) throw Error('IDE で一度チャットを開き、agy の準備後に再試行してください。');
  const helper = fs.readFileSync(new URL('./src/macos-backend.cjs', import.meta.url), 'utf8');
  const builder = fileURLToPath(new URL('./backend.py', import.meta.url));
  const inputs = ['src/backend-ui.mjs', 'locales/webview-ja.json', 'backend.py'].map(file =>
    hash(fs.readFileSync(new URL(file, import.meta.url))));
  const script = changes.get(extension);
  const launch = 'ua={binaryPath:ua,versionLog:Sa,';
  if (script.split(launch).length !== 2) throw Error('Unknown Mac backend launch code.');
  const localizedLaunch = 'ua={binaryPath:T(await V(require("../kotoba-backend.cjs").resolveBackend(ua))),versionLog:Sa,';
  const replacements = [
    ['kotoba-backend.cjs', helper],
    ['vscode/extension.js', script.replace(launch, () => localizedLaunch)],
    ['package.json', changes.get(extensionManifest)]
  ];
  const version = hash(JSON.stringify([install.root, install.commit, replacements, profile, inputs]));
  const dest = path.join(preview, 'agy-' + version);
  if (!fs.existsSync(dest)) {
    const staging = fs.mkdtempSync(path.join(preview, 'stage-'));
    try {
      fs.cpSync(source, staging, { recursive: true });
      const bin = path.join(staging, 'kotoba-bin');
      fs.mkdirSync(bin);
      const venv = path.join(preview, 'venv/bin/python');
      const python = fs.existsSync(venv) ? venv : 'python3';
      const bundled = fileURLToPath(new URL('../../MacOS/kotoba-backend', import.meta.url));
      const command = fs.existsSync(bundled) ? [bundled] : [python, builder];
      const receipt = execFileSync(command[0], [...command.slice(1), 'build-macos-preview', '--executable', original,
        '--output', path.join(bin, 'agy'), '--node', process.execPath], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
      atomicWrite(path.join(staging, 'kotoba-backend.json'), JSON.stringify(JSON.parse(receipt)));
      for (const [file, data] of replacements) atomicWrite(path.join(staging, file), data);
      fs.renameSync(staging, dest);
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }
  }
  for (const [file, data] of replacements) {
    if (fs.readFileSync(path.join(dest, file), 'utf8') !== data) throw Error('Preview extension differs from the plan: ' + file);
  }
  return dest;
}

export function prepareLanguagePack(cli, args, extensions, userData, translations) {
  const registry = path.join(extensions, 'extensions.json');
  const findPack = () => fs.existsSync(registry) &&
    readJSON(registry).find(entry => entry.identifier.id.toLowerCase() === packId);
  if (!findPack()) runCli(cli, [...args, '--install-extension', packId]);
  const pack = findPack();
  if (!pack) throw Error('Japanese language pack installation did not complete.');
  const directory = fs.realpathSync(path.join(extensions, pack.relativeLocation));
  const manifest = readJSON(path.join(directory, 'package.json'));
  const japanese = manifest.contributes.localizations.find(lang => lang.languageId === 'ja');
  if (!japanese) throw Error('Missing Japanese editor translations.');
  const paths = Object.fromEntries(japanese.translations.map(entry => [entry.id, path.resolve(directory, entry.path)]));
  const catalog = readJSON(paths.vscode);
  for (const { module, key, translation } of translations) {
    catalog.contents[module] ??= {};
    catalog.contents[module][key] = translation;
  }
  const content = JSON.stringify(catalog);
  const digest = hash(content);
  paths.vscode = path.join(path.dirname(userData), 'catalog-' + digest + '.json');
  if (!fs.existsSync(paths.vscode) || hash(fs.readFileSync(paths.vscode)) !== digest) atomicWrite(paths.vscode, content);

  // The editor reads this registry before the extension host starts on first launch.
  const registryFile = path.join(userData, 'languagepacks.json');
  const packs = fs.existsSync(registryFile) ? readJSON(registryFile) : {};
  const derived = { hash: hash(JSON.stringify([digest, paths])), label: japanese.localizedLanguageName,
    extensions: [{ extensionIdentifier: pack.identifier, version: manifest.version }], translations: paths };
  if (JSON.stringify(packs.ja) !== JSON.stringify(derived)) {
    atomicWrite(registryFile, JSON.stringify({ ...packs, ja: derived }));
  }
}

async function main() {
  const { positionals, values } = parseArgs({ allowPositionals: true, options: {
    'install-dir': { type: 'string' }, help: { type: 'boolean', short: 'h' }
  } });
  if (values.help || !positionals.length) {
    console.log('node macos.mjs <check|prepare|launch> [--install-dir "/Applications/Antigravity IDE.app"]');
    return;
  }
  const [command] = positionals;
  if (positionals.length !== 1 || !['check', 'prepare', 'launch'].includes(command)) throw Error('See --help.');
  if (process.platform !== 'darwin') throw Error('This preview requires macOS.');
  const install = detect(values['install-dir']);
  const profile = loadProfile();
  const state = snapshot(install, profile);
  const binary = path.join(os.homedir(), '.gemini/bin/agy');
  const sidecar = path.join(path.dirname(binary), 'agy.version.json');
  let backendVersion = '不明';
  try { backendVersion = readJSON(sidecar).version ?? backendVersion; } catch { /* Optional updater metadata. */ }
  const detected = `検出したバージョン　IDE ${install.version} ／ agy ${backendVersion}`;
  try { state.checkBuild(); }
  catch { throw Error(detected + '\nこの IDE ビルドには未対応です。「対応版を確認」からリリースを確認してください。'); }
  if (!fs.existsSync(binary)) throw Error('IDE でチャットを一度開き、agy の準備後に再試行してください。');
  if (await macBackend.digest(binary) !== profile.backendUi.executableSha512) {
    throw Error(detected + '\nこのバックエンドには未対応です。「対応版を確認」からリリースを確認してください。');
  }
  if (command === 'check') { console.log(detected); return; }
  const plan = analyze(state.read, loadDictionary());
  if (plan.failures.length) throw Error('Dictionary anchors differ. Run node cli.js validate for details.');
  const userData = path.join(preview, 'user-data');
  const extensions = path.join(preview, 'extensions');
  const args = ['--user-data-dir', userData, '--extensions-dir', extensions];
  const cli = path.join(install.app, 'bin/antigravity-ide');
  const localized = withLock(preview, () => {
    prepareLanguagePack(cli, args, extensions, userData,
      plan.translated.filter(row => row.file === messages));
    return prepareExtension(install, plan.changes, profile.backendUi);
  });
  await macBackend.resolveBackend(path.join(os.homedir(), '.gemini/bin/agy'), localized);
  console.log('日本語プレビューを準備しました（IDE 側 ' + plan.translated.length + ' か所、設定・チャット UI ' + profile.backendUi.version + '）。');
  if (command === 'launch') {
    runCli(cli, [...args, '--new-window', '--locale=ja', '--extensionDevelopmentPath=' + localized]);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try { await main(); }
  catch (error) { console.error('Kotoba Patch: ' + error.message); process.exitCode = 1; }
}
