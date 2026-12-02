import { parse } from 'acorn';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const sourceHash = '40d11e46e7d3cf58ea830fc2039396467a7cb41a1f41396a93ff688620bf62c1';
const displayFields = new Set(['label', 'title', 'description', 'subtitle', 'placeholder', 'aria-label', 'tooltip', 'emptyMessage', 'emptyText', 'cancelLabel', 'confirmLabel', 'buttonLabel', 'header', 'helperText', 'ariaLabel', 'alt', 'actionLabel']);
const metadataFields = new Set(['label', 'description', 'title']);
const optionFormatters = new Set(['resolveOptionToString', 'resolveOptionToDescription']);
const reviewed = new Set([3041341, 3746849, 4278651, 4280434, 6310437, 6343130, 6603793,
  6614718, 6668420, 6781403, 7452880, 7652111, 9259128, 9259148, 9259286]);
// Exact service-supplied subscription copy at the two settings render sites.
const serviceCopy = [
  [6284616, 'g?.userTier?.upgradeSubscriptionText', 'You can upgrade to a Google AI Ultra plan to receive higher rate limits.'],
  [6423262, 'c?.userTier?.upgradeSubscriptionText', 'You can upgrade to a Google AI Ultra plan to receive higher rate limits.'],
  [6286800, 'g.userTier?.upgradeButtonText', 'Upgrade to AI Ultra'],
  [6425623, 'c.userTier.upgradeButtonText', 'Upgrade to AI Ultra'],
];
const propName = p => p?.key?.name ?? p?.key?.value;
const between = (node, start, end) => node.start >= start && node.end <= end;
const parseScript = source => parse(source, { ecmaVersion: 'latest', sourceType: 'script' });

export function localize(source, dictionary) {
  if (createHash('sha256').update(source).digest('hex') !== sourceHash) throw Error('Unsupported backend web bundle');
  const replacements = [], used = new Set(), candidates = new Set();
  function lookup(value) {
    candidates.add(value);
    const translation = dictionary.settings[value] ?? dictionary.greetings[value];
    if (typeof translation !== 'string' || !translation || translation === value) return;
    used.add(value);
    return translation;
  }
  function literal(node) {
    if (!node) return;
    if (node.type === 'ConditionalExpression') {
      literal(node.consequent);
      literal(node.alternate);
    } else if (node.type === 'LogicalExpression' && ['||', '??'].includes(node.operator)) {
      literal(node.right);
    } else if (node.type === 'Literal' && typeof node.value === 'string') {
      const translation = lookup(node.value);
      if (translation) replacements.push([node.start, node.end, JSON.stringify(translation)]);
    }
  }
  function visit(node, formatter = false) {
    if (!node?.type) return;
    if (node.type === 'CallExpression' && node.callee.property?.name === 'createElement') {
      const [element, props, ...children] = node.arguments;
      const properties = props?.properties ?? [];
      if (!['script', 'style'].includes(element?.value)) {
        for (const p of properties) {
          if (displayFields.has(propName(p))) literal(p.value);
        }
        if (element?.value !== 'option' || properties.some(p => propName(p) === 'value')) {
          children.forEach(literal);
        }
      }
    }
    if (node.type === 'Property') {
      const name = propName(node);
      if (between(node, 6819074, 6819280)) literal(node.value);
      if (between(node, 6605400, 6608150)) {
        if (['displayResolver', 'getOptionTooltip'].includes(name)) literal(node.value.body);
        if (name === 'value' && node.value.type === 'ConditionalExpression') literal(node.value);
      }
      if (metadataFields.has(name) && (between(node, 4839000, 4870000) ||
        between(node, 4015700, 4018200) || between(node, 6342510, 6342940) ||
        between(node, 6772200, 6776400))) literal(node.value);
      if (between(node, 4840000, 4870000) && optionFormatters.has(name)) {
        formatter = true;
        literal(node.value.body);
      }
      if (name === 'unnamed' && between(node, 10097000, 10097500)) literal(node.value);
      if (name === 'named' && between(node, 10097000, 10097500)) {
        const template = node.value.body;
        const [left, right] = template.quasis, [variable] = template.expressions;
        if (template.expressions.length !== 1 || variable.type !== 'Identifier') throw Error('Unexpected greeting placeholder');
        const english = left.value.cooked + '{name}' + right.value.cooked;
        const jp = lookup(english);
        if (jp) {
          const parts = jp.split('{name}');
          if (parts.length !== 2) throw Error('Missing or repeated name in greeting');
          // Preserve the original interpolation and escape each static segment as template text.
          const escape = text => JSON.stringify(text).slice(1, -1).replaceAll('`', '\\`').replaceAll('${', '\\${');
          replacements.push([left.start, left.end, escape(parts[0])], [right.start, right.end, escape(parts[1])]);
        }
      }
    }
    if (node.type === 'ReturnStatement' && node.argument && (formatter || between(node, 6614627, 6615050) || between(node, 4020380, 4020640))) literal(node.argument);
    if (node.type === 'Literal' && (reviewed.has(node.start) || between(node, 9562298, 9562509) ||
      between(node, 6603793, 6603900) || between(node, 6313879, 6313912) || (node.value === 'Workspaces' && between(node, 6343170, 6343400)))) literal(node);
    if (node.type === 'ObjectExpression' && between(node, 6342510, 6342950) &&
      node.properties.length === 1 && propName(node.properties[0]) === 'screen') {
      const jp = lookup(node.properties[0].value.value);
      if (jp) replacements.push([node.end - 1, node.end - 1, ',label:' + JSON.stringify(jp)]);
    }
    for (const child of Object.values(node)) {
      if (Array.isArray(child)) { for (const item of child) visit(item, formatter); }
      else if (child?.type) visit(child, formatter);
    }
  }
  visit(parseScript(source));
  const prefix = 'Select project, current: ';
  if (!source.startsWith(prefix, 9260013)) throw Error('Unexpected project selector');
  const localizedPrefix = lookup(prefix);
  if (localizedPrefix) {
    if (/[\\`$]/.test(localizedPrefix)) throw Error('Invalid project selector label');
    replacements.push([9260013, 9260013 + prefix.length, localizedPrefix]);
  }
  for (const [start, expression, english] of serviceCopy) {
    if (!source.startsWith(expression, start)) throw Error('Unexpected subscription field');
    const jp = lookup(english);
    if (jp) replacements.push([start, start + expression.length,
      `(v=>v===${JSON.stringify(english)}?${JSON.stringify(jp)}:v)(${expression})`]);
  }
  const chunks = [];
  let cursor = 0, count = 0, previous;
  for (const edit of replacements.sort((a,b) => a[0] - b[0])) {
    if (previous && edit.every((v,i) => v === previous[i])) continue;
    if (edit[0] < cursor) throw Error('Overlapping backend translations');
    chunks.push(source.slice(cursor, edit[0]), edit[2]);
    cursor = edit[1]; count++; previous = edit;
  }
  chunks.push(source.slice(cursor));
  const output = chunks.join('');
  parseScript(output);
  return { output, count, used, candidates };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const map = JSON.parse(fs.readFileSync(new URL('../locales/webview-ja.json', import.meta.url), 'utf8'));
  const result = localize(fs.readFileSync(0, 'utf8'), map);
  process.stderr.write(`Translated ${result.used.size} phrases at ${result.count} display locations.\n`);
  process.stdout.write(result.output);
}
