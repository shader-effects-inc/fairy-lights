import { parse } from '@babel/parser';
import { parse as parseSfc } from '@vue/compiler-sfc';

export const presets = ['rainbow', 'icicle', 'candlelight', 'candy-cane', 'champagne', 'polar'];

export function validate(props) {
  if (props.preset !== undefined && !presets.includes(props.preset)) {
    throw new Error(`--preset must be one of: ${presets.join(', ')}.`);
  }
  for (const [name, min, max] of [
    ['drop', 24, 300],
    ['strands', 1, 8],
  ]) {
    const value = props[name];
    if (value !== undefined && (!/^\d+$/.test(value) || +value < min || +value > max)) {
      throw new Error(
        `--${name} must be an integer from ${min} to ${max}${name === 'drop' ? ' (pixels)' : ''}.`,
      );
    }
  }
}

export function component(props, vue) {
  const attrs = [];
  if (props.preset) attrs.push(`preset="${props.preset}"`);
  for (const key of ['drop', 'strands']) {
    if (props[key]) attrs.push(vue ? `:${key}="${+props[key]}"` : `${key}={${+props[key]}}`);
  }
  return `<FairyLights${attrs.length ? ' ' + attrs.join(' ') : ''} />`;
}

function program(text, lang) {
  const plugins = [];
  if (lang === 'ts' || lang === 'tsx') plugins.push('typescript');
  if (lang === 'jsx' || lang === 'tsx' || lang === 'js') plugins.push('jsx');
  return parse(text, { sourceType: 'module', plugins }).program;
}

function walk(node, visit) {
  if (!node?.type || visit(node) === false) return;
  for (const child of Object.values(node)) {
    if (Array.isArray(child)) child.forEach((item) => walk(item, visit));
    else if (child?.type) walk(child, visit);
  }
}

function one(items, what) {
  if (items.length !== 1) throw new Error(`Expected exactly one ${what}; found ${items.length}.`);
  return items[0];
}

function returnValue(fn) {
  if (!['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(fn?.type)) {
    throw new Error('The default export must be a simple component function.');
  }
  if (fn.body.type !== 'BlockStatement') return fn.body;
  const returns = [];
  walk(fn.body, (node) => {
    if (/Function|Method/.test(node.type)) return false;
    if (node.type === 'ReturnStatement') returns.push(node.argument);
  });
  return one(returns, 'component return');
}

function defaultComponent(ast) {
  const declarations = new Map();
  for (const node of ast.body) {
    const decl = node.declaration ?? node;
    if (decl.id?.name) declarations.set(decl.id.name, decl);
    for (const item of decl.declarations ?? []) declarations.set(item.id.name, item.init);
  }
  const exported = ast.body.find((node) => node.type === 'ExportDefaultDeclaration')?.declaration;
  return returnValue(exported?.type === 'Identifier' ? declarations.get(exported.name) : exported);
}

// Match actual react-dom/client imports and root bindings, not unrelated .render() calls.
function viteRoot(ast) {
  const factories = new Set();
  const namespaces = new Set();
  const roots = new Set();
  for (const node of ast.body) {
    if (node.type !== 'ImportDeclaration' || node.source.value !== 'react-dom/client') continue;
    for (const spec of node.specifiers) {
      if (spec.imported?.name === 'createRoot') factories.add(spec.local.name);
      else if (!spec.imported) namespaces.add(spec.local.name);
    }
  }
  function isFactory(call) {
    if (call?.type !== 'CallExpression') return false;
    const callee = call.callee;
    return (
      factories.has(callee.name) ||
      (namespaces.has(callee.object?.name) && callee.property?.name === 'createRoot' && !callee.computed)
    );
  }
  const renders = [];
  for (const node of ast.body) {
    if (node.type === 'VariableDeclaration') {
      for (const decl of node.declarations) {
        if (decl.id.type === 'Identifier' && isFactory(decl.init)) roots.add(decl.id.name);
      }
    }
    const call = node.expression;
    if (call?.type !== 'CallExpression' || call.callee.computed || call.callee.property?.name !== 'render')
      continue;
    const receiver = call.callee.object;
    if (isFactory(receiver) || roots.has(receiver.name)) renders.push(call.arguments[0]);
  }
  return one(renders, 'top-level React createRoot(...).render(...)');
}

function importOffset(ast) {
  return ast.body[0]?.start ?? ast.directives.at(-1)?.end ?? ast.interpreter?.end ?? 0;
}

function locate(source, target) {
  if (target.vue) {
    const { descriptor, errors } = parseSfc(source, { filename: target.file, ignoreEmpty: false });
    if (errors.length) throw new Error(errors[0].message ?? String(errors[0]));
    const { template, scriptSetup, script } = descriptor;
    if (!template || 'src' in template.attrs || (template.lang && template.lang !== 'html')) {
      throw new Error('Expected an inline HTML <template>.');
    }
    for (const block of [template, scriptSetup]) {
      if (block && source.slice(0, block.loc.start.offset).endsWith('/>')) {
        throw new Error('Expand the self-closing template or script setup before adding lights.');
      }
    }
    const lang = scriptSetup?.lang ?? script?.lang ?? 'js';
    if (
      [script, scriptSetup].some((block) => block && 'src' in block.attrs) ||
      !['js', 'ts', 'jsx', 'tsx'].includes(lang)
    ) {
      throw new Error('Expected an inline JavaScript or TypeScript script.');
    }
    if (script) program(script.content, script.lang ?? 'js');
    const at = scriptSetup && scriptSetup.loc.start.offset + importOffset(program(scriptSetup.content, lang));
    return { at, lang, end: template.loc.end.offset, mode: scriptSetup ? 'hang' : 'setup' };
  }
  const ast = program(source, target.file.split('.').pop());
  const root = target.kind === 'vite' ? viteRoot(ast) : defaultComponent(ast);
  if (!['JSXElement', 'JSXFragment'].includes(root?.type))
    throw new Error('Expected a JSX root element or fragment.');
  const at = importOffset(ast);
  if (target.kind !== 'layout') return { at, root, mode: 'wrap' };
  const bodies = [];
  walk(root, (node) => {
    // Do not inject into attributes, arrays, callbacks or conditional expressions.
    if (!['JSXElement', 'JSXFragment'].includes(node.type)) return false;
    if (node.openingElement?.name.name === 'body') bodies.push(node);
  });
  const body = one(bodies, '<body> in the layout return value');
  if (!body.closingElement) throw new Error('Expected a <body> with a closing tag.');
  if (
    body.openingElement.attributes.some((attr) =>
      ['children', 'dangerouslySetInnerHTML'].includes(attr.name?.name),
    )
  ) {
    throw new Error('Cannot safely add children to this <body>.');
  }
  return { at, end: body.closingElement.start, mode: 'hang' };
}

function indentAt(source, at) {
  return source.slice(source.lastIndexOf('\n', at - 1) + 1, at).match(/^[\t ]*/)[0];
}

function inject(source, target, props) {
  if (
    /\bFairyLights\b|['"]fairy-lights(?:\/|['"])|fairy-lights:/.test(source) ||
    (target.vue && /<fairy-lights\b/i.test(source))
  ) {
    throw new Error(
      'Found an existing FairyLights reference. Keep the manual integration or remove it first.',
    );
  }
  const { at, lang, end, mode, root } = locate(source, target);
  const nl = source.includes('\r\n') ? '\r\n' : '\n';
  const tag = component(props, target.vue);
  const line = `import { FairyLights } from 'fairy-lights${target.vue ? '/vue' : ''}'; // fairy-lights:${mode}${nl}`;
  const edits = [];
  if (mode === 'setup') {
    const attr = lang === 'js' ? '' : ` lang="${lang}"`;
    edits.push([source.length, `${nl}<script setup${attr}>${nl}${line}</script>${nl}`]);
  } else {
    edits.push([at, line]);
  }
  if (mode === 'wrap') {
    const indent = indentAt(source, root.start);
    edits.push([root.start, `<>${nl}${indent}  `]);
    edits.push([root.end, `${nl}${indent}  ${tag}${nl}${indent}</>`]);
  } else {
    const before = source.slice(0, end).trimEnd().length;
    const indent = indentAt(source, end);
    edits.push([before, `${nl}${indent}  ${tag}`]);
  }
  for (const [pos, text] of edits.sort(([a], [b]) => b - a)) {
    source = source.slice(0, pos) + text + source.slice(pos);
  }
  locate(source, target); // Parse again before offering to write.
  return source;
}

// Construct a candidate *in memory*. Only accept it if re-running the syntax-aware
// insertion reproduces the complete on-disk file, including every byte of our edits.
function detach(source, target) {
  const { root } = locate(source, target);
  const tag = one(
    [
      ...source.matchAll(
        /<FairyLights(?: preset="([\w-]+)")?(?: :?drop=[{"](\d+)[}"])?(?: :?strands=[{"](\d+)[}"])? \/>/g,
      ),
    ],
    'managed overlay',
  );
  const props = { preset: tag[1], drop: tag[2], strands: tag[3] };
  validate(props);
  let clean;
  if (root) {
    if (root.type !== 'JSXFragment') throw new Error('The managed fragment changed.');
    const original = root.children.find((node) => ['JSXElement', 'JSXFragment'].includes(node.type));
    if (!original) throw new Error('Missing original root.');
    clean = source.slice(0, root.start) + source.slice(original.start, original.end) + source.slice(root.end);
  } else {
    clean = source.replace(/\r?\n[ \t]*<FairyLights[^<>\r\n]* \/>/, '');
  }
  clean = clean.replace(
    /\r?\n<script setup(?: lang="\w+")?>\r?\nimport \{ FairyLights \} from 'fairy-lights\/vue'; \/\/ fairy-lights:setup\r?\n<\/script>\r?\n/,
    '',
  );
  clean = clean.replace(
    /import \{ FairyLights \} from 'fairy-lights(?:\/vue)?'; \/\/ fairy-lights:(?:hang|wrap)\r?\n/,
    '',
  );
  if (inject(clean, target, props) !== source) throw new Error('The managed code changed.');
  return { clean, props };
}

export function transform(source, target, action, props) {
  if (!source.includes('fairy-lights:')) return action === 'unhang' ? source : inject(source, target, props);
  let previous;
  try {
    previous = detach(source, target);
  } catch (error) {
    throw new Error(`Cannot safely remove the managed code. Review it manually. ${error.message}`);
  }
  if (action === 'unhang') return previous.clean;
  return inject(previous.clean, target, { ...previous.props, ...props });
}
