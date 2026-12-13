import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compileScript, parse } from '@vue/compiler-sfc';
import { transform } from '../cli/transform.mjs';

const cli = fileURLToPath(new URL('../cli/index.mjs', import.meta.url));
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const layout = `\uFEFF'use client';\r\n// </body>\r\nexport default function Root({children}: Props) {\r\n  return <html><body className="dark">{children}</body></html>\r\n}\r\n`;
const vite = `import { createRoot as mount } from 'react-dom/client';
const root = mount(document.querySelector('#root')!);
other.render(<Message />);
root.render(<StrictMode><App /></StrictMode>);`;
const pages = `const MyApp = ({ Component, pageProps }: AppProps) => (
  <Component {...pageProps} />
)
export default MyApp;`;
const props = { preset: 'candy-cane', drop: '24', strands: '8' };

function fixture(
  t,
  file = 'app/layout.tsx',
  text = layout,
  dependencies = { next: '*', 'fairy-lights': '*' },
) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'fairy-lights-test-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(root, 'app project');
  const source = join(cwd, file);
  const manifest = join(cwd, 'package.json');
  mkdirSync(dirname(source), { recursive: true });
  writeFileSync(source, text);
  writeFileSync(manifest, JSON.stringify({ name: 'fixture', private: true, dependencies }));
  // No public package requests, even if a negative test unexpectedly reaches install.
  const env = {
    PATH: process.env.PATH,
    HOME: root,
    npm_config_registry: 'http://127.0.0.1:1/',
    npm_config_offline: 'true',
    npm_config_cache: join(root, 'cache'),
    npm_config_update_notifier: 'false',
    npm_config_fetch_retries: '0',
  };
  function run(status, ...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd,
      env,
      encoding: 'utf8',
      timeout: 15000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, status, result.stdout + result.stderr);
    return result.stdout + result.stderr;
  }
  return { run, root, cwd, source, manifest, env, read: () => readFileSync(source, 'utf8') };
}

for (const [kind, file, code] of [
  ['layout', 'src/app/layout.tsx', layout],
  ['pages', 'pages/_app.tsx', pages],
  ['vite', 'src/main.tsx', vite],
  [
    'vite',
    'src/main.jsx',
    `import ReactDOM from 'react-dom/client'; ReactDOM.createRoot(el).render(<><App /></>)`,
  ],
  ['component', 'src/App.tsx', `export default function App(){return <main>Home</main>}`],
  [
    'vue',
    'src/App.vue',
    '<script setup lang="ts">\nconst text: string = "hello"\n</script>\n<template><div>{{ text }}</div></template>',
  ],
  ['vue', 'App.vue', '<script setup lang="ts"></script><template><main /></template>'],
  ['nuxt', 'app/app.vue', '<template><NuxtLayout><NuxtPage /></NuxtLayout></template>\n'],
  [
    'nuxt',
    'app.vue',
    '<script lang="ts">export default {}</script><template>\r\n  <NuxtPage />\r\n</template>',
  ],
]) {
  test(`hang, update, unhang round-trip: ${file}`, () => {
    const target = { kind, file, vue: file.endsWith('.vue') };
    const result = transform(code, target, 'hang', props);
    assert.ok(
      result.includes(
        target.vue
          ? '<FairyLights preset="candy-cane" :drop="24" :strands="8" />'
          : '<FairyLights preset="candy-cane" drop={24} strands={8} />',
      ),
    );
    if (code.includes('\r\n')) assert.doesNotMatch(result, /(?<!\r)\n/);
    if (target.vue) {
      const { descriptor, errors } = parse(result, { ignoreEmpty: false });
      assert.deepEqual(errors, []);
      assert.match(compileScript(descriptor, { id: 'test' }).content, /fairy-lights\/vue/);
    }
    if (code === vite) assert.ok(result.includes('other.render(<Message />);'));
    if (kind === 'layout') assert.ok(result.startsWith("\uFEFF'use client';"));
    assert.equal(transform(result, target, 'hang', {}), result);
    const updated = transform(result, target, 'hang', { preset: 'polar', drop: '300' });
    assert.equal(updated, result.replace('candy-cane', 'polar').replace('24', '300'));
    assert.equal(transform(updated, target, 'unhang', {}), code);
  });
}

test('preview and non-interactive confirmation never write; hang is idempotent; unhang preserves user edits', (t) => {
  const { run, source, read } = fixture(t);
  assert.match(
    run(0, 'hang', '--dry-run', '--preset', 'candlelight', '--yes'),
    /<FairyLights preset="candlelight" \/>/,
  );
  assert.match(run(1, 'hang'), /Confirmation/);
  assert.equal(read(), layout);
  run(0, 'hang', '--yes');
  const hung = read();
  assert.ok(hung.includes('<FairyLights />'));
  const inode = statSync(source).ino;
  assert.match(run(0, 'hang', '-y'), /Already hung/);
  assert.equal(statSync(source).ino, inode);
  const edit = (code) => code.replace('>{children}', '><main>{children}</main>');
  assert.notEqual(edit(hung), hung);
  writeFileSync(source, edit(hung));
  run(0, 'unhang', '--dry-run', '--yes');
  assert.equal(read(), edit(hung));
  run(0, 'unhang', '-y');
  assert.equal(read(), edit(layout));
  assert.match(run(0, 'unhang'), /No CLI-managed lights/);
});

test('unhang refuses edited generated fragments, imports and new scripts; never removes manual integrations', () => {
  for (const [target, code, edit] of [
    [
      { kind: 'pages', file: 'pages/_app.tsx' },
      pages,
      (s) => s.replace('<FairyLights', '<Header /><FairyLights'),
    ],
    [
      { kind: 'layout', file: 'app/layout.tsx' },
      layout,
      (s) => s.replace('{ FairyLights }', '{ FairyLights, Other }'),
    ],
    [
      { kind: 'vue', file: 'App.vue', vue: true },
      '<template><main /></template>',
      (s) => s.replace('</script>', 'const mine = 1;\n</script>'),
    ],
  ]) {
    const result = transform(code, target, 'hang', {});
    assert.throws(() => transform(edit(result), target, 'unhang', {}), /Cannot safely remove/);
  }
  const manual = `import { FairyLights } from 'fairy-lights';\n${layout}`;
  const target = { kind: 'layout', file: 'app/layout.tsx' };
  assert.equal(transform(manual, target, 'unhang', {}), manual);
  assert.throws(() => transform(manual, target, 'hang', {}), /existing FairyLights/);
});

test('ambiguous or unsupported roots do not get a speculative edit', (t) => {
  const { cwd, run, read } = fixture(t);
  mkdirSync(join(cwd, 'pages'));
  writeFileSync(join(cwd, 'pages/_app.tsx'), pages);
  assert.match(run(1, 'hang', '-y'), /Ambiguous app roots/);
  assert.equal(read(), layout);
  const target = { file: 'app/layout.tsx', kind: 'layout' };
  for (const body of [
    '<body />',
    '<body /><body />',
    '<body dangerouslySetInnerHTML={html}></body>',
    '<html>{() => <body></body>}</html>',
  ]) {
    assert.throws(() => transform(`export default () => <>${body}</>`, target, 'hang', {}));
  }
});

test('validation, --manual, dry runs and noninteractive calls do not install packages', (t) => {
  const { run, read, cwd } = fixture(t, 'src/main.tsx', vite, { vite: '*', react: '*' });
  for (const args of [
    ['--preset', 'random'],
    ['--drop', '23'],
    ['--drop', '301'],
    ['--strands', '2.5'],
    ['--strands', '9'],
    ['../elsewhere'],
  ]) {
    run(1, 'hang', '-y', ...args);
  }
  assert.match(run(0, 'hang', '--manual', '--strands', '1'), /:strands="1"/);
  assert.match(run(1, 'hang'), /Confirmation/);
  assert.ok(run(0, 'hang', '--dry-run', '--yes').includes(`Install fairy-lights@${version} with npm`));
  assert.equal(read(), vite);
  assert.equal(existsSync(join(cwd, 'node_modules')), false);
});

test(
  'reject symlinked directories, symlinked files and hard links outside the app',
  { skip: process.platform === 'win32' },
  (t) => {
    const { root, run, source, read } = fixture(t, 'src/App.vue', '<template><main /></template>', {
      vue: '*',
      'fairy-lights': '*',
    });
    const original = read();
    const outside = join(root, 'outside');
    renameSync(dirname(source), outside);
    symlinkSync(outside, dirname(source));
    assert.match(run(1, 'hang', '-y'), /symlink/);
    rmSync(dirname(source));
    mkdirSync(dirname(source));
    symlinkSync(join(outside, 'App.vue'), source);
    assert.match(run(1, 'hang', '-y'), /symlink/);
    rmSync(source);
    linkSync(join(outside, 'App.vue'), source);
    assert.match(run(1, 'hang', '-y'), /unshared/);
    assert.equal(read(), original);
  },
);

test(
  'explicit local tarball installs offline, skips lifecycle scripts, leaves dependencies on unhang',
  { skip: process.platform === 'win32' },
  (t) => {
    const { run, read, cwd, root, manifest } = fixture(t, 'app/layout.tsx', layout, { next: 'file:next' });
    mkdirSync(join(cwd, 'next'));
    writeFileSync(join(cwd, 'next/package.json'), JSON.stringify({ name: 'next', version: '0.0.0' }));
    mkdirSync(join(root, 'package'));
    writeFileSync(
      join(root, 'package/package.json'),
      JSON.stringify({ name: 'fairy-lights', version: '0.0.0-local', scripts: { install: 'exit 1' } }),
    );
    const archive = join(root, 'fixture lights.tgz');
    const tar = spawnSync('tar', ['czf', archive, 'package'], { cwd: root });
    assert.equal(tar.status, 0);
    const symlink = join(cwd, 'linked.tgz');
    symlinkSync(archive, symlink);
    assert.match(run(1, 'hang', '--local', symlink, '-y'), /non-symlink/);
    run(0, 'hang', '--local', archive, '--dry-run');
    assert.equal(read(), layout);
    assert.equal(existsSync(join(cwd, 'node_modules')), false);
    run(0, 'hang', '--local', archive, '--yes');
    assert.match(read(), /<FairyLights \/>/);
    run(0, 'unhang', '--yes');
    assert.equal(read(), layout);
    assert.match(JSON.parse(readFileSync(manifest, 'utf8')).dependencies['fairy-lights'], /^file:/);
  },
);
