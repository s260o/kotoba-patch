import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { bundles, extension, extensionManifest, keys, messages, files, hash, detect, readJSON, japanesePack } from '../src/install.js';
import { analyze } from '../src/translate.js';
import { snapshot, transact, withLock } from '../src/storage.js';

const moduleName = 'vs/workbench/contrib/antigravityExample';
const dictionary = {
  nls: [{ module: moduleName, key: 'hello', source: 'Hello {0}', translation: '{0} さん、こんにちは' }]
};
const js = 'const action={id:"new",label:"New Conversation"}; if(status==="New Conversation") use(status);';
const fixture = {
  [extension]: js,
  [extensionManifest]: '{}',
  [keys]: JSON.stringify([[moduleName, ['hello']], ['vs/other', ['hello']]]),
  [messages]: JSON.stringify(['Hello {0}', 'Hello {0}']),
  ...Object.fromEntries(bundles.map(file => [file, js]))
};

function setup(t, inputs = fixture, dict = dictionary, knownProfile) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kotoba-test-'));
  t.after(() => fs.rmSync(temp, { recursive: true, force: true }));
  const app = path.join(temp, 'app');
  const dir = path.join(temp, 'state');
  const profile = knownProfile ?? { version: 'test', commit: 'fixture',
    hashes: Object.fromEntries(files.map(f => [f, hash(inputs[f])])) };
  const install = { app, version: profile.version, commit: profile.commit };
  for (const f of files) {
    fs.mkdirSync(path.dirname(path.join(app, f)), { recursive: true });
    fs.writeFileSync(path.join(app, f), inputs[f]);
  }
  fs.writeFileSync(path.join(app, 'product.json'), JSON.stringify({ checksums: { 'jetskiAgent/main.js': 'protected' } }));
  const state = () => snapshot(install, profile, dir);
  const plan = () => ({ ...analyze(state().read, dict), patchVersion: '0.1.0' });
  const run = (cmd, result, guard = () => {}) => transact(cmd, install, profile, state(), result, guard);
  return { app, dir, profile, install, state, plan, run };
}

test('an NLS-only dictionary leaves the protected JavaScript bundles scan-only', t => {
  const env = setup(t);
  const result = env.plan();
  assert.deepEqual(result.failures, []);
  assert.equal(result.translated.length, 1);
  assert.deepEqual(JSON.parse(result.changes.get(messages)), ['{0} さん、こんにちは', 'Hello {0}']);
  assert.deepEqual([...result.changes.keys()], [messages]);
  const scan = analyze(env.state().read, dictionary, { scanOnly: true });
  assert.equal(scan.untranslated.filter(row => row.scanOnly && row.source === 'New Conversation').length, 2);
  assert.ok(env.state().status.files.every(row => row.state === 'original'));
  assert.ok(!fs.existsSync(env.dir));
});

test('patch twice and restore byte for byte', t => {
  const env = setup(t);
  const result = env.plan();
  assert.equal(env.run('patch', result), 1);
  assert.equal(env.run('patch', env.plan()), 0);
  assert.equal(env.run('restore', null), 1);
  assert.equal(env.run('restore', null), 0);
  assert.ok(env.state().status.files.every(row => row.state === 'original'));
});

test('shared editor modules expose only the keys listed in the dictionary', t => {
  const module = 'vs/workbench/contrib/preferences/browser/preferences.contribution';
  const dict = { nls: [{ module, key: 'selectSettings', source: 'Select Settings to Open', translation: '開く設定を選択' }] };
  const env = setup(t, { ...fixture,
    [keys]: JSON.stringify([[module, ['selectSettings', 'otherKey']]]),
    [messages]: JSON.stringify(['Select Settings to Open', 'Select Settings to Open'])
  }, dict);
  const result = env.plan();
  assert.deepEqual(result.failures, []);
  assert.deepEqual(result.candidates.map(row => row.key), ['selectSettings']);
  assert.deepEqual(JSON.parse(result.changes.get(messages)), ['開く設定を選択', 'Select Settings to Open']);
});

test('an unexpected NLS key count blocks the patch and placeholders must match', t => {
  const env = setup(t, { ...fixture, [keys]: JSON.stringify([[moduleName, ['hello', 'hello']]]) });
  const result = env.plan();
  assert.equal(result.failures[0].matches, 2);
  assert.throws(() => env.run('patch', result), /matches failed/);
  const bad = structuredClone(dictionary);
  bad.nls[0].translation = 'こんにちは';
  assert.throws(() => analyze(env.state().read, bad), /placeholders/);
  assert.ok(env.state().status.files.every(row => row.state === 'original'));
});

test('an update, a foreign edit or a damaged backup cannot be overwritten', t => {
  const env = setup(t);
  const result = env.plan();
  env.install.version = 'next';
  assert.throws(() => env.run('patch', result), /Unrecognized/);
  env.install.version = env.profile.version;
  env.run('patch', result);
  fs.writeFileSync(env.state().backup(messages), 'broken backup');
  assert.throws(() => env.run('restore', null), /SHA-256/);
  fs.appendFileSync(path.join(env.app, bundles[0]), '// foreign edit');
  assert.throws(() => env.run('restore', null), /Unrecognized/);
  assert.ok(fs.readFileSync(path.join(env.app, bundles[0]), 'utf8').endsWith('// foreign edit'));
});

function simulateLegacyPatch(env) {
  const state = env.state();
  const patched = {};
  for (const file of [messages, ...bundles]) {
    const target = path.join(env.app, file);
    fs.mkdirSync(path.dirname(state.backup(file)), { recursive: true });
    fs.copyFileSync(target, state.backup(file));
    fs.appendFileSync(target, ' ');
    patched[file] = hash(fs.readFileSync(target));
  }
  fs.writeFileSync(state.receipt, JSON.stringify({ patched, originals: env.profile.hashes }));
}

test('a failed legacy restore rolls back completed replacements', t => {
  const env = setup(t);
  simulateLegacyPatch(env);
  let checks = 0;
  assert.throws(() => env.run('restore', null, () => {
    if (++checks === 2) throw new Error('IDE started');
  }), /IDE started/);
  assert.equal(env.state().status.files.filter(row => row.state === 'patched').length, 3);
  assert.equal(env.run('restore', null), 3);
});

test('restore recovers an interrupted patch, and writers cannot overlap', t => {
  const env = setup(t);
  const result = env.plan();
  simulateLegacyPatch(env);
  fs.copyFileSync(env.state().backup(messages), path.join(env.app, messages));
  assert.throws(() => env.run('patch', result), /Partial patch/);
  assert.equal(env.run('restore', null), 2);
  withLock(env.dir, () => assert.throws(() => withLock(env.dir, () => {}), /EEXIST/));
});

test('a protected catalog or attempted bundle edit blocks writes', t => {
  const env = setup(t);
  const result = env.plan();
  result.changes.set(bundles[0], js + ' ');
  assert.throws(() => env.run('patch', result), /Unreviewed patch target/);
  fs.writeFileSync(path.join(env.app, 'product.json'), JSON.stringify({ checksums: { 'nls.messages.json': 'protected' } }));
  assert.throws(() => env.run('patch', result), /integrity manifest/);
  fs.writeFileSync(path.join(env.app, 'product.json'), JSON.stringify({ checksums: { '../extensions/agy/vscode/extension.js': 'protected' } }));
  assert.throws(() => env.run('patch', result), /integrity manifest/);
  assert.ok(env.state().status.files.every(row => row.state === 'original'));
});

test('cache refresh targets only the registered Japanese pack and current commit', t => {
  const { dir } = setup(t);
  fs.mkdirSync(dir);
  const commit = 'b'.repeat(40);
  const digest = 'a'.repeat(32);
  const registry = path.join(dir, 'languagepacks.json');
  const core = path.join(dir, 'core.json');
  fs.writeFileSync(core, '{}');
  assert.equal(japanesePack(dir, commit), null);
  fs.writeFileSync(registry, JSON.stringify({ ja: { hash: digest, translations: { vscode: core } } }));
  assert.equal(japanesePack(dir, commit).cache, path.join(dir, 'clp', digest + '.ja', commit, 'nls.messages.json'));
  assert.equal(japanesePack(dir, '../unknown'), null);
});

test('menu edits affect only reviewed label properties and preserve command IDs and icons', t => {
  const script = 'const a={label:"$(add) New",command:"$(add) New"};';
  const entry = { offset: script.indexOf('"'), field: 'label', source: '$(add) New', translation: '$(add) 新規' };
  const dict = { nls: [], extension: [entry] };
  const env = setup(t, { ...fixture, [extension]: script }, dict);
  const result = env.plan();
  assert.deepEqual(result.failures, []);
  assert.equal(result.changes.get(extension), 'const a={label:"$(add) 新規",command:"$(add) New"};');
  entry.translation = '新規';
  assert.throws(env.plan, /menu icon/);
  entry.offset = script.lastIndexOf('"$(add)');
  assert.equal(env.plan().failures.length, 1);
});

test('reviewed IDE build round trip on disposable copies', { skip: !process.env.KOTOBA_TEST_INSTALL }, t => {
  const source = detect(process.env.KOTOBA_TEST_INSTALL);
  const profile = readJSON(new URL('../profiles/compatibility.json', import.meta.url));
  assert.equal(source.version, profile.version);
  assert.equal(source.commit, profile.commit);
  const saved = path.join(process.env.LOCALAPPDATA, 'KotobaPatch', hash(source.root.toLowerCase()), profile.commit);
  const installed = snapshot(source, profile, saved);
  installed.checkBuild();
  const inputs = Object.fromEntries(files.map(f => [f, installed.read(f)]));
  const dict = readJSON(new URL('../locales/ja.json', import.meta.url));
  const env = setup(t, inputs, dict, profile);
  fs.writeFileSync(path.join(env.app, 'product.json'), JSON.stringify({
    checksums: readJSON(path.join(source.app, 'product.json')).checksums
  }));
  const result = env.plan();
  assert.deepEqual(result.failures, []);
  const count = Object.values(dict).flat().reduce((sum, entry) => sum + (entry.occurrences ?? 1), 0);
  assert.equal(result.translated.length, count);
  const originalManifest = JSON.parse(inputs[extensionManifest]);
  const patchedManifest = JSON.parse(result.changes.get(extensionManifest));
  for (const edit of result.translated.filter(row => row.file === extensionManifest)) {
    const c = patchedManifest.contributes;
    const item = edit.section === 'settings' ? c.configuration.properties[edit.id] :
      (edit.section === 'commands' ? c.commands.find(x => x.command === edit.id) :
      edit.section === 'editors' ? c.customEditors.find(x => x.viewType === edit.id) : c.submenus.find(x => x.id === edit.id));
    assert.equal(item[edit.field], edit.translation);
    item[edit.field] = edit.source;
  }
  assert.deepEqual(patchedManifest, originalManifest);
  assert.equal(env.run('patch', result), 3);
  assert.equal(env.run('patch', result), 0);
  assert.equal(env.run('restore', null), 3);
  assert.ok(env.state().status.files.every(row => row.state === 'original'));
});
