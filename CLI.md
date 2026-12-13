# Fairy Lights CLI

Use Node.js 20.19 or later. From the app directory containing `package.json`, preview the change, then apply it:

```sh
npx fairy-lights hang --preset champagne --drop 96 --strands 2 --dry-run
npx fairy-lights hang --preset champagne --drop 96 --strands 2
npx fairy-lights hang --drop 144
npx fairy-lights unhang
```

Use these commands only with a trusted registry that serves the intended package. `npx` can fetch the CLI before it runs, even for a dry run. To test a preview, configure the test registry first and specify the preview version, for example `npx fairy-lights@0.1.0-local.0 hang --dry-run`.

`hang` previews the entry file and asks before installing or editing. Press Enter to cancel. If the app doesn't declare `fairy-lights`, the CLI installs its own exact version, including any prerelease suffix. It checks `packageManager` and lockfiles for npm, pnpm, Yarn, or Bun. Conflicting signals stop the install. Without either, it uses the invoking manager or defaults to npm.

An install can change `package.json`, lockfiles, and installed dependencies. If it fails, the CLI leaves the source alone. Review package manager changes before retrying. Existing declarations are never upgraded or reinstalled.

| Option             | Effect                                                                    |
| ------------------ | ------------------------------------------------------------------------- |
| `--preset`         | `rainbow`, `icicle`, `candlelight`, `candy-cane`, `champagne`, or `polar` |
| `--drop`           | 24–300 pixels, as an integer                                              |
| `--strands`        | 1–8 strands                                                               |
| `--dry-run`        | Preview without installing or writing                                     |
| `--yes`, `-y`      | Approve the plan without prompting                                        |
| `--manual`         | Print snippets or removal instructions without inspecting the app         |
| `--local PATH.tgz` | Install a trusted local tarball with offline npm instead of a registry    |

For offline use, run `node /path/to/package/cli/index.mjs hang --local /path/to/package.tgz`. The CLI needs its own dependencies installed and npm needs cached dependencies. Keep the tarball available for the resulting `file:` dependency. With other managers, add the archive yourself first.

## Supported entry points

- Next.js: `app/layout` or `pages/_app`, optionally under `src/`.
- Vite React: `src/main`, or `src/App` if no main file exists.
- Vue: `src/App.vue` or `App.vue`. Nuxt: `app/app.vue`, `app.vue`, or `src/app.vue`.

`hang` uses component defaults on first use. Repeat it to update only the supplied options. `unhang` removes only verified CLI additions and keeps the dependency. For ambiguous roots, symlinks, unsupported syntax, or generated code changed by a formatter, use `hang --manual` or `unhang --manual`.
