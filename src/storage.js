import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { writableFiles, hash, inspect, readJSON, checkPatchTargets } from './install.js';

export function atomicWrite(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, data, { flag: 'wx', flush: true });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
export const writeJSON = (file, value) => atomicWrite(file, JSON.stringify(value, null, 2) + '\n');

export function withLock(dir, work) {
  fs.mkdirSync(dir, { recursive: true });
  const lock = path.join(dir, 'operation.lock');
  const fd = fs.openSync(lock, 'wx');
  try {
    fs.writeFileSync(fd, String(process.pid));
    return work();
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lock);
  }
}

export function verified(file, digest) {
  const data = fs.readFileSync(file);
  if (hash(data) !== digest) throw new Error('Unexpected SHA-256 for ' + file);
  return data;
}

export function snapshot(install, profile, dir) {
  const receipt = dir ? path.join(dir, 'manifest.json') : null;
  const manifest = receipt && fs.existsSync(receipt) ? readJSON(receipt) : null;
  const status = inspect(install, profile, manifest);
  function checkBuild() {
    if (!status.supported || status.files.some(f => !['original', 'patched'].includes(f.state))) {
      throw new Error('Unrecognized build or file contents. Run status and scan to inspect this installation.');
    }
  }
  function backup(file) { return path.join(dir, 'originals', file); }
  function read(file) {
    const row = status.files.find(f => f.file === file);
    const useBackup = status.supported && row.state === 'patched';
    return verified(useBackup ? backup(file) : path.join(install.app, file),
      useBackup ? profile.hashes[file] : row.sha256).toString('utf8');
  }
  return { status, checkBuild, manifest, receipt, backup, read };
}

function replaceChecked(target, beforeHash, after) {
  verified(target, beforeHash);
  atomicWrite(target, after);
}

export function checkPatchPlan(status, plan) {
  if (plan.failures.length) throw new Error('Dictionary matches failed. See the patch report.');
  const patched = Object.fromEntries([...plan.changes].map(([file, content]) => [file, hash(content)]));
  const rows = status.files.filter(row => row.state === 'patched');
  if (rows.length && (Object.keys(patched).length !== rows.length ||
      !rows.every(row => patched[row.file] === row.sha256))) {
    throw new Error('Partial patch or updated dictionary. Run restore before patching again.');
  }
  return { patched, alreadyApplied: rows.length > 0 };
}

export function transact(command, install, profile, state, plan, checkClosed) {
  state.checkBuild();
  const { status, manifest, backup } = state;
  for (const row of status.files) verified(path.join(install.app, row.file), row.sha256);
  const rows = status.files.filter(row => row.state === 'patched');
  const operations = [];
  if (command === 'restore') {
    for (const row of rows) {
      operations.push({ file: row.file, after: verified(backup(row.file), profile.hashes[row.file]) });
    }
  } else {
    checkPatchTargets(install.app);
    const { patched, alreadyApplied } = checkPatchPlan(status, plan);
    if (alreadyApplied) return 0;
    for (const [file, after] of plan.changes) {
      if (!writableFiles.includes(file)) throw new Error('Unreviewed patch target: ' + file);
      operations.push({ file, after });
    }
    // Persist every original and the recovery manifest before replacing any target.
    if (operations.length) {
      checkClosed();
      for (const { file } of operations) {
        const source = verified(path.join(install.app, file), profile.hashes[file]);
        if (!fs.existsSync(backup(file))) atomicWrite(backup(file), source);
        verified(backup(file), profile.hashes[file]);
      }
      writeJSON(state.receipt, { ideVersion: install.version, commit: install.commit,
        patchVersion: plan.patchVersion, originals: profile.hashes, patched });
    }
  }
  const done = [];
  try {
    for (const op of operations) {
      checkClosed();
      const target = path.join(install.app, op.file);
      const beforeHash = command === 'restore' ? manifest.patched[op.file] : profile.hashes[op.file];
      const before = verified(target, beforeHash);
      atomicWrite(target, op.after);
      done.push({ target, before, afterHash: hash(op.after) });
      verified(target, done.at(-1).afterHash);
    }
  } catch (error) {
    const problems = [];
    for (const item of done.reverse()) {
      try { replaceChecked(item.target, item.afterHash, item.before); }
      catch (rollbackError) { problems.push(rollbackError.message); }
    }
    if (problems.length) throw new Error(error.message + '\nRollback incomplete: ' + problems.join('\n'));
    throw error;
  }
  return done.length;
}
