// Copied into the development extension. The IDE updater still owns the original agy.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

async function digest(file) {
  const checksum = createHash('sha512');
  for await (const data of fs.createReadStream(file)) checksum.update(data);
  return checksum.digest('hex');
}

async function resolveBackend(installed, directory = __dirname) {
  const receipt = JSON.parse(fs.readFileSync(path.join(directory, 'kotoba-backend.json'), 'utf8'));
  const localized = path.join(directory, 'kotoba-bin', 'agy');
  if (await digest(installed) !== receipt.original) throw Error('この agy バージョンは日本語プレビューの対象外です。');
  if (await digest(localized) !== receipt.localized) throw Error('プレビュー用 agy の内容が変わっています。');
  return localized;
}

module.exports = { digest, resolveBackend };
