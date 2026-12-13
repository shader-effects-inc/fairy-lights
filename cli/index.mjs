#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { createInterface } from 'node:readline/promises';
import { apply, install, planInstall, project, version } from './project.mjs';
import { component, presets, transform, validate } from './transform.mjs';

const help = `Fairy Lights · hang lights across your app

Run from the app directory:
  fairy-lights hang [options]
  fairy-lights unhang [--dry-run] [--yes] [--manual]

  --preset <name>   ${presets.join(' | ')}
  --drop <px>       Vertical drop, 24–300 pixels
  --strands <n>     Number of strands, 1–8
  --local <tgz>     Add a trusted local package with offline npm if missing
  --dry-run         Show the plan without installing or writing anything
  --manual          Print instructions without inspecting your project
  --yes, -y         Approve the preview without prompting
  --help, -h        Show this help

Supports Next.js App and Pages Router, Vite React, Vue and Nuxt.
If missing, hang installs fairy-lights@${version} using your project's package manager.
Repeating hang updates only the supplied options. Unhang leaves dependencies installed.`;

function manual(action, props) {
  if (action === 'unhang') {
    console.log(`Remove the <FairyLights /> element and its import from your app root.
Keep your original children. Remove a wrapping fragment or <script setup>
only if it was added for the lights and you no longer need it.
Remove the package separately only if nothing else uses it.`);
    return;
  }
  console.log(`If missing, add fairy-lights@${version} with your package manager or use a trusted local tarball.

Next.js / React: import in the root layout, _app or entry module:
  import { FairyLights } from 'fairy-lights';
Inside <body>, or next to your app inside a fragment, add:
  ${component(props, false)}

Nuxt / Vue: in the root component's <script setup>, add:
  import { FairyLights } from 'fairy-lights/vue';
Inside <template>, alongside your app, add:
  ${component(props, true)}

Manual additions are yours to maintain. Unhang only removes CLI-managed code.`);
}

async function approve(yes) {
  if (yes) return true;
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('Confirmation requires a terminal. Review --dry-run, then pass --yes to approve.');
  }
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question('Apply these changes? [y/N] ');
    return /^(?:y|yes)$/i.test(answer.trim());
  } finally {
    rl.close();
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      yes: { type: 'boolean', short: 'y' },
      'dry-run': { type: 'boolean' },
      manual: { type: 'boolean' },
      local: { type: 'string' },
      preset: { type: 'string' },
      drop: { type: 'string' },
      strands: { type: 'string' },
    },
  });
  if (values.help || !process.argv.slice(2).length) return console.log(help);
  const action = positionals[0] ?? (values.manual ? 'hang' : undefined);
  if (positionals.length > 1 || !['hang', 'unhang'].includes(action))
    throw new Error('Expected hang or unhang. Run fairy-lights --help.');
  const { yes, local, manual: byHand, 'dry-run': preview, help: _, ...props } = values;
  if (action === 'unhang' && (local !== undefined || Object.keys(props).length))
    throw new Error('Preset, drop, strands and --local are only for hang.');
  validate(props);
  if (byHand) return manual(action, props);

  const app = project();
  const { source, target } = app;
  const result = transform(source.text, target, action, props);
  const edit = result !== source.text;
  const plan = action === 'hang' && !app.declared ? planInstall(app, local) : undefined;
  if (!edit && !plan) {
    console.log(action === 'hang' ? 'Already hung. No changes.' : 'No CLI-managed lights found. No changes.');
    return;
  }
  console.log(`${preview ? 'Dry run' : 'Plan'} · ${process.cwd()}`);
  if (plan) {
    console.log(
      `  Install ${plan.spec} with ${plan.file ? 'offline ' : ''}${plan.manager} (package.json, lockfile and dependencies).`,
    );
  }
  if (edit) {
    console.log(`  ${target.file}`);
    if (action === 'hang') {
      console.log(`  Import FairyLights from 'fairy-lights${target.vue ? '/vue' : ''}'.`);
      console.log(`  ${result.match(/<FairyLights[^<>]* \/>/)[0]}`);
    } else {
      console.log('  Remove the managed import, lights and any generated wrapper. Keep the dependency.');
    }
  }
  if (preview) return console.log('No changes made.');
  if (!(await approve(yes))) return console.log('Canceled. No changes made.');
  if (plan) install(plan, app);
  if (edit) apply(source, result);
  console.log(
    action === 'hang' ? 'Lights hung. Run fairy-lights unhang to take them down.' : 'Lights taken down.',
  );
}

main().catch((error) => {
  console.error(`fairy-lights: ${error.message}\nFor instructions without automatic edits, use --manual.`);
  process.exitCode = 1;
});
