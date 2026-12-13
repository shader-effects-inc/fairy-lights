import { readFileSync } from 'node:fs';

const { version, dependencies } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
);
if (
  version.includes('-local.') ||
  Object.values(dependencies).some((spec) => /^(file|link|workspace):/.test(spec))
) {
  console.error(
    'This is a local review build. Choose a release version and registry dependencies before publishing.',
  );
  process.exitCode = 1;
}
