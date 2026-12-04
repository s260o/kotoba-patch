import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import macBackend from '../src/macos-backend.cjs';
import os from 'node:os';
import path from 'node:path';
import { prepareLanguagePack } from '../macos.mjs';
import { readJSON } from '../src/install.js';
import { writeJSON } from '../src/storage.js';

test('Mac preview registers Kotoba translations before first launch and keeps the original pack intact', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kotoba-pack-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const extensions = path.join(tmp, 'extensions');
  const userData = path.join(tmp, 'user-data');
  const pack = path.join(extensions, 'japanese');
  writeJSON(path.join(extensions, 'extensions.json'), [
    { identifier: { id: 'ms-ceintl.vscode-language-pack-ja' }, relativeLocation: 'japanese' }
  ]);
  writeJSON(path.join(pack, 'package.json'), { version: '1.0.0', contributes: { localizations: [{
    languageId: 'ja', localizedLanguageName: '日本語', translations: [{ id: 'vscode', path: './core.json' }]
  }] } });
  const stock = { contents: { editor: { save: '保存' } } };
  writeJSON(path.join(pack, 'core.json'), stock);
  const prepare = translations => prepareLanguagePack('unused', [], extensions, userData, translations);
  const registration = () => readJSON(path.join(userData, 'languagepacks.json')).ja;
  const edits = [{ module: 'agy', key: 'chat', translation: 'チャット' }];
  prepare(edits);
  const first = registration();
  assert.deepEqual(readJSON(first.translations.vscode).contents, { editor: { save: '保存' }, agy: { chat: 'チャット' } });
  prepare(edits);
  assert.deepEqual(registration(), first);
  prepare([]);
  assert.notEqual(registration().hash, first.hash);
  assert.deepEqual(readJSON(registration().translations.vscode), stock);
  assert.deepEqual(readJSON(path.join(pack, 'core.json')), stock);
});

test('Mac preview selects its localized backend only for the matching original and copy', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kotoba-agy-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const original = path.join(dir, 'installed');
  const bin = path.join(dir, 'kotoba-bin');
  fs.mkdirSync(bin);
  const copy = path.join(bin, 'agy');
  fs.writeFileSync(original, 'original');
  fs.writeFileSync(copy, 'localized');
  const digest = file => createHash('sha512').update(fs.readFileSync(file)).digest('hex');
  writeJSON(path.join(dir, 'kotoba-backend.json'), { original: digest(original), localized: digest(copy) });
  assert.equal(await macBackend.resolveBackend(original, dir), copy);
  fs.writeFileSync(original, 'updated');
  await assert.rejects(macBackend.resolveBackend(original, dir), /対象外/);
  fs.writeFileSync(original, 'original');
  fs.writeFileSync(copy, 'changed');
  await assert.rejects(macBackend.resolveBackend(original, dir), /内容が変わって/);
});
