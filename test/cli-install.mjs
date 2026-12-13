import { strict as assert } from 'node:assert';
import { execFile, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const cli = new URL('../cli/index.mjs', import.meta.url);
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const original = '<template><NuxtPage /></template>\n';
const unix = { skip: process.platform === 'win32' };

function app(t, packageManager) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'lights-install-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(root, 'app');
  mkdirSync(cwd);
  const write = (name, text) => writeFileSync(join(cwd, name), text);
  const read = (name) => readFileSync(join(cwd, name), 'utf8');
  write('app.vue', original);
  write(
    'package.json',
    JSON.stringify({ name: 'fixture', private: true, packageManager, dependencies: { nuxt: 'file:nuxt' } }),
  );
  const env = {
    HOME: root,
    PATH: root,
    npm_config_offline: 'true',
    npm_config_registry: 'http://127.0.0.1:1/',
  };
  // PATH contains only these stand-ins. No fallback to a real manager or Corepack.
  for (const manager of ['npm', 'pnpm', 'bun', 'yarn']) {
    writeFileSync(
      join(root, manager),
      `#!${process.execPath}
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.writeFileSync('called.json', JSON.stringify({ manager: '${manager}', args, scripts: process.env.YARN_ENABLE_SCRIPTS }), {flag:'wx'});
if (process.env.RESULT === 'fail') process.exit(7);
const pkg = JSON.parse(fs.readFileSync('package.json'));
pkg.dependencies['fairy-lights'] = process.env.RESULT === 'wrong' ? '^1.2.3' : args.at(-1).split('@')[1];
fs.writeFileSync('package.json', JSON.stringify(pkg));
if (process.env.RESULT === 'edit') fs.appendFileSync('app.vue', '<!-- user edit -->');
`,
      { mode: 0o755 },
    );
  }
  const run = (expected, ...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, [fileURLToPath(cli), ...args], {
      cwd,
      env,
      encoding: 'utf8',
      timeout: 10000,
    });
    assert.equal(status, expected, stdout + stderr);
    return stdout + stderr;
  };
  return { cwd, root, env, run, read, write, called: () => existsSync(join(cwd, 'called.json')) };
}

for (const [name, field, lock, exact] of [
  ['npm', undefined, undefined, '--save-exact'],
  ['pnpm', undefined, 'pnpm-lock.yaml', '--save-exact'],
  ['yarn', 'yarn@4.6.0', 'yarn.lock', '--exact'],
  ['yarn', undefined, 'yarn.lock', '--exact'],
  ['bun', 'bun@1.2.0', undefined, '--exact'],
]) {
  test(`pin ${version} using ${field ?? lock ?? 'default npm'}; do not reinstall`, unix, (t) => {
    const { run, read, write, called, env } = app(t, field);
    env.npm_config_user_agent = 'npm/11.0.0';
    if (lock) write(lock, '');
    assert.ok(run(0, 'hang', '--dry-run', '-y').includes(`fairy-lights@${version} with ${name}`));
    assert.match(run(1, 'hang'), /Confirmation/);
    assert.equal(called(), false);
    assert.equal(read('app.vue'), original);
    run(0, 'hang', '-y', '--drop', '72');
    const call = JSON.parse(read('called.json'));
    assert.equal(call.manager, name);
    assert.equal(call.args[0], name === 'npm' ? 'install' : 'add');
    assert.ok(call.args.includes(exact));
    assert.ok(call.args.includes('--ignore-scripts') || call.scripts === 'false');
    assert.equal(call.args.at(-1), `fairy-lights@${version}`);
    run(0, 'hang', '-y', '--preset', 'polar');
    assert.ok(read('app.vue').includes('<FairyLights preset="polar" :drop="72" />'));
    run(0, 'unhang', '-y');
    assert.equal(read('app.vue'), original);
    assert.equal(JSON.parse(read('package.json')).dependencies['fairy-lights'], version);
  });
}

test('conflicting hints, unsupported managers and symlinked locks never start an install', unix, (t) => {
  for (const [field, locks, message] of [
    [undefined, ['package-lock.json', 'bun.lockb'], /Ambiguous/],
    ['pnpm@9', ['yarn.lock'], /Ambiguous/],
    ['not-a-command@1', [], /Unsupported packageManager/],
  ]) {
    const { run, write, called, read } = app(t, field);
    for (const name of locks) write(name, '');
    assert.match(run(1, 'hang', '--yes'), message);
    assert.equal(called(), false);
    assert.equal(read('app.vue'), original);
  }
  const { cwd, run, called } = app(t);
  symlinkSync('package.json', join(cwd, 'package-lock.json'));
  assert.match(run(1, 'hang', '-y'), /symlink/);
  assert.equal(called(), false);
});

test('failed install, unpinned result and concurrent edits never overwrite source', unix, (t) => {
  for (const result of ['fail', 'wrong', 'edit']) {
    const { env, read, run } = app(t);
    env.RESULT = result;
    assert.match(run(1, 'hang', '-y'), /install failed|did not save|changed during the preview/);
    assert.equal(read('app.vue'), original + (result === 'edit' ? '<!-- user edit -->' : ''));
  }
});

test('real npx and npm use only the isolated registry and the running CLI version', unix, async (t) => {
  const { root, cwd, read } = app(t);
  const exec = promisify(execFile);
  mkdirSync(join(cwd, 'nuxt'));
  writeFileSync(join(cwd, 'nuxt/package.json'), JSON.stringify({ name: 'nuxt', version: '0.0.1' }));
  const pkg = { name: 'fairy-lights', version, bin: { 'fairy-lights': 'cli.mjs' } };
  mkdirSync(join(root, 'package'));
  writeFileSync(join(root, 'package/package.json'), JSON.stringify(pkg));
  // The registry stub dispatches to the checkout's CLI, not any external executable.
  writeFileSync(join(root, 'package/cli.mjs'), `#!/usr/bin/env node\nimport ${JSON.stringify(cli.href)};\n`, {
    mode: 0o755,
  });
  await exec('tar', ['czf', 'fixture.tgz', 'package'], { cwd: root });
  const tarball = readFileSync(join(root, 'fixture.tgz'));
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    if (request.url === '/fixture.tgz') return response.end(tarball);
    if (request.url !== '/fairy-lights') return response.writeHead(404).end();
    const dist = {
      tarball: registry + 'fixture.tgz',
      shasum: createHash('sha1').update(tarball).digest('hex'),
    };
    response.setHeader('content-type', 'application/json');
    response.end(
      JSON.stringify({
        name: pkg.name,
        'dist-tags': { latest: version },
        versions: { [version]: { ...pkg, dist } },
      }),
    );
  });
  server.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const registry = `http://127.0.0.1:${server.address().port}/`;
  const env = {
    HOME: root,
    PATH: process.env.PATH,
    npm_config_registry: registry,
    npm_config_cache: join(root, 'isolated-cache'),
    npm_config_userconfig: join(root, 'user.npmrc'),
    npm_config_globalconfig: join(root, 'global.npmrc'),
    npm_config_audit: 'false',
    npm_config_fund: 'false',
    npm_config_ignore_scripts: 'true',
    npm_config_update_notifier: 'false',
    npm_config_fetch_retries: '0',
  };
  const { stdout } = await exec(
    'npx',
    ['--yes', `--registry=${registry}`, `fairy-lights@${version}`, 'hang', '--yes'],
    { cwd, env, timeout: 20000 },
  );
  assert.ok(stdout.includes(`Install fairy-lights@${version} with npm`));
  assert.ok(requests.includes('/fairy-lights') && requests.includes('/fixture.tgz'));
  assert.equal(JSON.parse(read('package.json')).dependencies['fairy-lights'], version);
  assert.equal(JSON.parse(read('node_modules/fairy-lights/package.json')).version, version);
  assert.match(read('app.vue'), /<FairyLights \/>/);
});

test('refuse unsupported source before an approved installation', unix, (t) => {
  const { run, write, called } = app(t);
  for (const code of [
    '<template src="./other.html" />',
    '<template><fairy-lights /></template>',
    '<template><main></template>',
  ]) {
    write('app.vue', code);
    run(1, 'hang', '-y');
    assert.equal(called(), false);
  }
});
