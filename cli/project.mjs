import { randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { spawnSync } from 'node:child_process';

// The only source files we will ever read or write are these fixed, app-relative
// candidates. Do not run framework config or follow a symlink during discovery.
const jsx = (stem) => ['tsx', 'jsx', 'js', 'ts'].map((ext) => `${stem}.${ext}`);
const candidates = {
  layout: [...jsx('app/layout'), ...jsx('src/app/layout')],
  pages: [...jsx('pages/_app'), ...jsx('src/pages/_app')],
  vite: jsx('src/main'),
  component: jsx('src/App'),
  vue: ['src/App.vue', 'App.vue'],
  nuxt: ['app/app.vue', 'app.vue', 'src/app.vue'],
};

function check(file, directory = false) {
  const absolute = resolve(file);
  const rel = relative(process.cwd(), absolute);
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel))
    throw new Error(`Unsafe app path: ${file}`);
  let current = process.cwd();
  for (const name of rel.split(sep)) {
    current = join(current, name);
    const info = lstatSync(current, { throwIfNoEntry: false });
    if (!info) return undefined;
    if (info.isSymbolicLink()) throw new Error(`Refusing symlink: ${current}`);
    if (current !== absolute || directory) {
      if (!info.isDirectory()) throw new Error(`Expected a directory: ${current}`);
    } else if (!info.isFile() || info.nlink !== 1) {
      throw new Error(`Expected a regular, unshared file: ${current}`);
    }
    if (current === absolute) return info;
  }
}

function snapshot(file) {
  const stat = check(file);
  if (!stat) throw new Error(`Missing ${file}. Run this command from your app root.`);
  const bytes = readFileSync(file);
  const text = bytes.toString('utf8');
  if (!Buffer.from(text).equals(bytes)) throw new Error(`Not valid UTF-8: ${file}`);
  return { file, text, stat };
}

export function project() {
  const manifest = snapshot('package.json');
  const pkg = JSON.parse(manifest.text.replace(/^\uFEFF/, ''));
  const deps = {
    ...pkg.devDependencies,
    ...pkg.dependencies,
    ...pkg.optionalDependencies,
    ...pkg.peerDependencies,
  };
  const kinds = deps.next
    ? ['layout', 'pages']
    : deps.nuxt
      ? ['nuxt']
      : deps.vue
        ? ['vue']
        : deps.vite && deps.react
          ? ['vite']
          : [];
  const matches = (kind) => candidates[kind].filter((file) => check(file)).map((file) => ({ file, kind }));
  const files = kinds.flatMap(matches);
  if (!files.length && kinds.includes('vite')) files.push(...matches('component'));
  if (!files.length)
    throw new Error(
      'No supported entry point. Expected Next app/layout or pages/_app, Vite React src/main, or Vue/Nuxt App.vue.',
    );
  if (files.length > 1)
    throw new Error(
      `Ambiguous app roots: ${files.map(({ file }) => file).join(', ')}. Choose the right one manually.`,
    );
  const { file, kind } = files[0];
  return {
    manifest,
    source: snapshot(file),
    target: { file, kind, vue: file.endsWith('.vue') },
    declared: Boolean(deps['fairy-lights']),
    manager: pkg.packageManager,
  };
}

function unchanged(before) {
  const after = snapshot(before.file);
  if (
    after.text !== before.text ||
    before.stat.ino !== after.stat.ino ||
    before.stat.dev !== after.stat.dev
  ) {
    throw new Error(`${before.file} changed during the preview. Please try again.`);
  }
}

export function apply(source, text) {
  unchanged(source);
  const temp = join(dirname(source.file), `.fairy-lights-${randomUUID()}.tmp`);
  let created = false;
  try {
    writeFileSync(temp, text, { flag: 'wx', mode: source.stat.mode & 0o777 });
    created = true;
    unchanged(source);
    renameSync(temp, source.file);
    created = false;
  } finally {
    if (created) unlinkSync(temp);
  }
}

// An explicit local archive is the sole exception to app-relative paths. It is
// never written to. npm, not a shell, receives its absolute path as one argument.
function archive(path) {
  const file = resolve(path);
  if (
    !file.endsWith('.tgz') ||
    !lstatSync(file, { throwIfNoEntry: false })?.isFile() ||
    realpathSync(file) !== file
  ) {
    throw new Error('--local requires a regular, non-symlink .tgz file. Use its real path.');
  }
  return file;
}

export const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const locks = {
  npm: ['package-lock.json', 'npm-shrinkwrap.json'],
  pnpm: ['pnpm-lock.yaml'],
  yarn: ['yarn.lock'],
  bun: ['bun.lock', 'bun.lockb'],
};

function managerFor(field) {
  const choices = new Set();
  if (field !== undefined) {
    const name = typeof field === 'string' && /^(npm|pnpm|yarn|bun)(?:@[^\s]+)?$/.exec(field)?.[1];
    if (!name)
      throw new Error('Unsupported packageManager in package.json. Install the dependency manually.');
    choices.add(name);
  }
  for (const [manager, files] of Object.entries(locks)) {
    for (const file of files) if (check(file)) choices.add(manager);
  }
  if (choices.size > 1)
    throw new Error(
      `Ambiguous package managers: ${[...choices].join(', ')}. Resolve the conflicting lockfiles or packageManager field first.`,
    );
  // npx identifies itself as npm even in a pnpm or Yarn project. Prefer app evidence.
  return [...choices][0] ?? /^(npm|pnpm|yarn|bun)\//.exec(process.env.npm_config_user_agent)?.[1] ?? 'npm';
}

export function planInstall(app, local) {
  const manager = managerFor(app.manager);
  const file = local === undefined ? undefined : archive(local);
  if (file && manager !== 'npm')
    throw new Error('Offline --local installs require npm. Add the tarball with your package manager first.');
  check('node_modules', true);
  if (check('node_modules/fairy-lights', true)) {
    throw new Error(
      'An undeclared node_modules/fairy-lights already exists. Add the dependency yourself before rerunning hang.',
    );
  }
  for (const config of ['.npmrc', '.yarnrc.yml', '.yarnrc', 'bunfig.toml', 'pnpm-workspace.yaml'])
    check(config);
  const spec = `fairy-lights@${file ? `file:${file}` : version}`;
  let args;
  const env = {};
  if (manager === 'npm') {
    args = [
      'install',
      '--prefix',
      process.cwd(),
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--no-update-notifier',
      '--workspaces=false',
      '--save-prod',
      '--save-exact',
    ];
    if (file) args.push('--offline');
  } else if (manager === 'yarn') {
    const modern =
      Number(/^yarn@(\d+)/.exec(app.manager)?.[1]) >= 2 ||
      check('.yarnrc.yml') ||
      (check('yarn.lock') && /^__metadata:/m.test(snapshot('yarn.lock').text));
    args = ['add', '--exact'];
    if (modern) env.YARN_ENABLE_SCRIPTS = 'false';
    else args.push('--ignore-scripts');
  } else {
    args = ['add', manager === 'pnpm' ? '--save-exact' : '--exact', '--ignore-scripts'];
  }
  return { manager, args: [...args, spec], spec, env, file };
}

export function install(plan, app) {
  unchanged(app.manifest);
  unchanged(app.source);
  if (JSON.stringify(planInstall(app, plan.file)) !== JSON.stringify(plan)) {
    throw new Error('The install plan changed during the preview. Please try again.');
  }
  const child = spawnSync(plan.manager, plan.args, {
    stdio: 'inherit',
    env: { ...process.env, ...plan.env },
  });
  if (child.status !== 0) {
    const reason = child.error?.message ?? child.signal ?? `exit ${child.status}`;
    throw new Error(
      `${plan.manager} install failed (${reason}). No source edit was made. Check package manager changes before retrying.`,
    );
  }
  const manifest = JSON.parse(snapshot('package.json').text.replace(/^\uFEFF/, ''));
  const saved = manifest.dependencies?.['fairy-lights'];
  if (plan.file ? !saved?.startsWith('file:') || resolve(saved.slice(5)) !== plan.file : saved !== version) {
    throw new Error(`${plan.manager} did not save ${plan.spec} as requested. No source edit was made.`);
  }
}
