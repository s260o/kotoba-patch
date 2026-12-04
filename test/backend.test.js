import assert from 'node:assert/strict';
import { openSync, closeSync, readSync, readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import test from 'node:test';
import { localize } from '../src/backend-ui.mjs';

const dictionary = JSON.parse(readFileSync(new URL('../locales/webview-ja.json', import.meta.url), 'utf8'));

test('greetings preserve the account-name slot and unknown bundles stop before editing', () => {
  for (const [english, japanese] of Object.entries(dictionary.greetings)) {
    assert.equal(japanese.split('{name}').length, english.split('{name}').length);
  }
  assert.throws(() => localize('const label="General"', dictionary), /Unsupported backend/);
});

test('reviewed backend localizes navigation labels, greetings, and rendered service copy',
  { skip: !process.env.KOTOBA_TEST_BACKEND }, () => {
    const fd = openSync(process.env.KOTOBA_TEST_BACKEND, 'r');
    const compressed = Buffer.alloc(3999974);
    try {
      assert.equal(readSync(fd, compressed, 0, compressed.length, 217807441), compressed.length);
    } finally {
      closeSync(fd);
    }
    const { output, used } = localize(inflateRawSync(compressed).toString('utf8'), dictionary);
    assert.ok(output.includes('screen:"General",label:"一般"'));
    assert.ok(output.includes('case "Appearance":return'));
    assert.ok(output.includes('おかえりなさい、${a} さん。どこから再開しましょうか？'));
    assert.ok(output.includes('label:b="詳細設定"'));
    assert.ok(output.includes('const U$b={allow:"許可",ask:"確認する",deny:"拒否"}'));
    assert.ok(output.includes('プロジェクトを選択（現在の選択）： ${Za}'));
    assert.ok(used.has('You can upgrade to a Google AI Ultra plan to receive higher rate limits.'));
    for (const greeting of Object.keys(dictionary.greetings)) assert.ok(used.has(greeting));
  });

test('Mac agy 1.5.23 settings retain screen IDs and named greetings retain the account name',
  { skip: !process.env.KOTOBA_TEST_MAC_BACKEND }, () => {
    const profile = JSON.parse(readFileSync(new URL('../profiles/macos-arm64.json', import.meta.url))).backendUi;
    const fd = openSync(process.env.KOTOBA_TEST_MAC_BACKEND, 'r');
    const archive = Buffer.alloc(profile.length);
    try {
      assert.equal(readSync(fd, archive, 0, archive.length, profile.offset), archive.length);
    } finally {
      closeSync(fd);
    }
    const header = profile.localHeader;
    const payload = header + 30 + archive.readUInt16LE(header + 26) + archive.readUInt16LE(header + 28);
    const source = inflateRawSync(archive.subarray(payload, payload + archive.readUInt32LE(header + 18)));
    const { output, used } = localize(source.toString('utf8'), dictionary);
    assert.ok(output.includes('screen:"General",label:"一般"'));
    assert.ok(output.includes('screen:"Appearance",label:"外観"'));
    assert.ok(output.includes('case "Appearance":return'));
    assert.ok(output.includes('allow:"許可",ask:"確認する",deny:"拒否"'));
    assert.ok(output.includes('named:a=>`おかえりなさい、${a} さん。どこから再開しましょうか？`'));
    for (const greeting of Object.keys(dictionary.greetings)) assert.ok(used.has(greeting));
  });
