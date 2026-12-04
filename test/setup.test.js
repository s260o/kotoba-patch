import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { planLocale } from '../installer/worker.mjs';
import { detect } from '../src/install.js';

test('setup changes only the locale in JSONC and rejects concurrent edits',
  { skip: !process.env.KOTOBA_TEST_INSTALL }, t => {
    const jsonc = createRequire(import.meta.url)(path.join(detect(process.env.KOTOBA_TEST_INSTALL).app,
      'node_modules/jsonc-parser'));
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kotoba-locale-'));
    t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
    const file = path.join(dir, 'argv.json');
    const original = '\uFEFF{\r\n  // accessibility\r\n  "screen-reader": true,\r\n  "locale": "en",\r\n}\r\n';
    fs.writeFileSync(file, original);
    planLocale(file, jsonc)();
    assert.equal(fs.readFileSync(file, 'utf8'), original.replace('"en"', '"ja"'));
    const pending = planLocale(file, jsonc);
    fs.writeFileSync(file, '{}');
    assert.throws(pending);
    assert.equal(fs.readFileSync(file, 'utf8'), '{}');
    fs.unlinkSync(file);
    planLocale(file, jsonc)();
    assert.deepEqual(jsonc.parse(fs.readFileSync(file, 'utf8')), { locale: 'ja' });
  });
