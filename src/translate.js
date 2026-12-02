import { parse } from 'acorn';
import { bundles, extension, extensionManifest, keys, messages } from './install.js';

const parseBundle = text => parse(text, { ecmaVersion: 'latest', sourceType: 'module', allowHashBang: true });
const propertyName = node => node.computed ? undefined : node.key?.name ?? node.key?.value;
const uiProperties = new Set(['label', 'title', 'tooltip', 'placeholder', 'aria-label', 'children']);

function* nodes(root) {
  const pending = [root];
  while (pending.length) {
    const node = pending.pop();
    yield node;
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) {
        for (const item of child) if (item?.type) pending.push(item);
      } else if (child?.type) pending.push(child);
    }
  }
}

function scanBundle(text) {
  const candidates = [];
  for (const node of nodes(parseBundle(text))) {
    if (node.type !== 'ObjectExpression') continue;
    const id = node.properties.find(prop => propertyName(prop) === 'id')?.value?.value;
    for (const prop of node.properties) {
      const field = propertyName(prop);
      const value = prop.value;
      if (uiProperties.has(field) && value?.type === 'Literal' && typeof value.value === 'string' &&
          /[A-Za-z]/.test(value.value)) {
        candidates.push({ id: typeof id === 'string' ? id : null, field, source: value.value,
          start: value.start, end: value.end });
      }
    }
  }
  return candidates.sort((a, b) => a.start - b.start);
}

const hostFields = new Set(['label', 'text', 'tooltip', 'placeHolder']);
const parseExtension = text => parse(text, { ecmaVersion: 'latest', sourceType: 'script' });

function hostStrings(text) {
  const found = [];
  for (const node of nodes(parseExtension(text))) {
    if (node.type === 'Property' && hostFields.has(propertyName(node)) &&
        node.value.type === 'Literal' && typeof node.value.value === 'string') {
      found.push({ field: propertyName(node), start: node.value.start, end: node.value.end, source: node.value.value });
    }
    if (node.type !== 'AssignmentExpression' || node.operator !== '=' || node.left.computed ||
        node.left.type !== 'MemberExpression') continue;
    const field = node.left.property.name;
    const template = field === 'tooltip' ? node.right.consequent : node.right;
    if (!['title', 'tooltip'].includes(field) || template?.type !== 'TemplateLiteral' ||
        template.expressions.length !== 1) continue;
    const part = template.quasis[field === 'title' ? 1 : 0];
    found.push({ field: field === 'title' ? 'titleSuffix' : 'tooltipPrefix', start: part.start, end: part.end,
      source: part.value.cooked });
  }
  return found.sort((a, b) => a.start - b.start);
}

function hostReplacement(edit) {
  const icons = value => (value.match(/\$\([\w~-]+\)/g) ?? []).join(' ');
  if (icons(edit.source) !== icons(edit.translation)) throw new Error('Changed menu icon in ' + edit.source);
  if (hostFields.has(edit.field)) return JSON.stringify(edit.translation);
  // Escape a template segment as plain text. The expression stays in the original source.
  return edit.translation.replaceAll('\\', '\\\\').replaceAll('`', '\\`').replaceAll('${', '\\${');
}

function scanNls(keyText, messageText, dictionary) {
  const values = JSON.parse(messageText);
  const groups = JSON.parse(keyText);
  const candidates = [];
  let index = 0;
  if (!Array.isArray(values) || !Array.isArray(groups)) throw new Error('Unexpected NLS layout.');
  for (const [module, names] of groups) {
    if (typeof module !== 'string' || !Array.isArray(names)) throw new Error('Unexpected NLS module.');
    const vendorModule = /antigravity|jetski/i.test(module);
    const reviewedKeys = dictionary.filter(entry => entry.module === module).map(entry => entry.key);
    for (const key of names) {
      const source = values[index];
      if (typeof source !== 'string' || typeof key !== 'string') throw new Error('Unexpected NLS entry.');
      if (vendorModule || reviewedKeys.includes(key)) candidates.push({ module, key, source, index });
      index++;
    }
  }
  if (index !== values.length) throw new Error('NLS keys and messages have different lengths.');
  return { values, candidates };
}

function slots(text) {
  return JSON.stringify((text.match(/\{\d+\}/g) ?? []).sort());
}

function manifestStrings(contributions) {
  const items = [];
  function add(section, id, target, field) {
    if (typeof target[field] === 'string') items.push({ section, id, field, source: target[field], target });
  }
  for (const obj of contributions.commands) add('commands', obj.command, obj, 'title');
  for (const obj of contributions.customEditors) add('editors', obj.viewType, obj, 'displayName');
  for (const obj of contributions.submenus) add('submenus', obj.id, obj, 'label');
  for (const [key, obj] of Object.entries(contributions.configuration.properties)) {
    for (const field of ['description', 'markdownDescription', 'markdownDeprecationMessage']) add('settings', key, obj, field);
  }
  return items;
}

export function analyze(read, dictionary, { scanOnly = false } = {}) {
  const candidates = [], translated = [], untranslated = [], failures = [];
  const changes = new Map();
  function match(file, found, entries, identity) {
    const edits = [];
    const used = new Set();
    for (const entry of entries) {
      if (!entry.translation?.trim() || slots(entry.source) !== slots(entry.translation)) {
        throw new Error('Empty translation or changed placeholders for ' + entry.source);
      }
      const matches = found.filter(item => identity(item, entry) && item.source === entry.source);
      const expected = entry.occurrences ?? 1;
      if (!Number.isSafeInteger(expected) || expected < 1 || matches.length !== expected || matches.some(item => used.has(item))) {
        failures.push({ file, entry, matches: matches.length });
        continue;
      }
      for (const item of matches) {
        used.add(item);
        edits.push({ ...item, translation: entry.translation });
        translated.push({ file, ...item, translation: entry.translation });
      }
    }
    for (const item of found) {
      const row = { file, ...item };
      candidates.push(row);
      if (!used.has(item)) untranslated.push(row);
    }
    return edits;
  }
  const original = read(messages);
  const { values, candidates: nls } = scanNls(read(keys), original, dictionary.nls);
  const nlsEdits = match(messages, nls, dictionary.nls, (a, b) => a.module === b.module && a.key === b.key);
  if (!scanOnly && nlsEdits.length) {
    if (JSON.stringify(values) !== original) throw new Error('Unrecognized NLS serialization.');
    for (const item of nlsEdits) values[item.index] = item.translation;
    const result = JSON.stringify(values);
    JSON.parse(result);
    changes.set(messages, result);
  }
  if (dictionary.extension?.length) {
    const text = read(extension);
    const edits = match(extension, hostStrings(text), dictionary.extension,
      (item, entry) => item.start === entry.offset && item.field === entry.field);
    if (!scanOnly && edits.length) {
      let output = text;
      for (const edit of edits.sort((a, b) => b.start - a.start)) {
        output = output.slice(0, edit.start) + hostReplacement(edit) + output.slice(edit.end);
      }
      parseExtension(output);
      changes.set(extension, output);
    }
  }
  if (dictionary.manifest?.length) {
    const original = read(extensionManifest);
    const pkg = JSON.parse(original);
    const items = manifestStrings(pkg.contributes);
    const rows = items.map(({ target, ...row }, index) => ({ ...row, index }));
    const edits = match(extensionManifest, rows, dictionary.manifest, (a, b) => a.section === b.section);
    if (!scanOnly && edits.length) {
      if (JSON.stringify(pkg) !== original) throw new Error('Unrecognized extension manifest serialization.');
      for (const edit of edits) {
        const links = value => JSON.stringify([...value.matchAll(/\]\(([^)]+)\)/g)].map(m => m[1]));
        if (links(edit.translation) !== links(edit.source)) throw new Error('Changed link target in ' + edit.id);
        items[edit.index].target[edit.field] = edit.translation;
      }
      changes.set(extensionManifest, JSON.stringify(pkg));
    }
  }
  if (scanOnly) {
    for (const file of bundles) {
      for (const item of scanBundle(read(file))) {
        const row = { file, ...item, scanOnly: true };
        candidates.push(row);
        untranslated.push(row);
      }
    }
  }
  return { changes, candidates, translated, untranslated, failures };
}
