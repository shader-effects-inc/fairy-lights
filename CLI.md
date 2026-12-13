# Fairy Lights CLI

Use Node.js 20.19 or later. From the app directory containing `package.json`, preview the change, then apply it:

```sh
npx fairy-lights hang --preset champagne --drop 96 --strands 2 --dry-run
npx fairy-lights hang --preset champagne --drop 96 --strands 2
npx fairy-lights hang --drop 144
npx fairy-lights unhang
```

`--dry-run` shows the proposed changes without writing to your app. As with any `npx` command, npm may download the CLI itself before it runs.

`hang` previews the entry file and asks before installing or editing. Press Enter to cancel. If the app doesn't declare `fairy-lights`, the CLI installs its own exact version. It checks `packageManager` and lockfiles for npm, pnpm, Yarn, or Bun. Conflicting signals stop the install. Without either, it uses the invoking manager or defaults to npm.

An install can change `package.json`, lockfiles, and installed dependencies. If it fails, the CLI leaves the source alone. Review package manager changes before retrying. Existing declarations are never upgraded or reinstalled.

| Option        | Effect                                                                    |
| ------------- | ------------------------------------------------------------------------- |
| `--preset`    | `rainbow`, `icicle`, `candlelight`, `candy-cane`, `champagne`, or `polar` |
| `--drop`      | 24–300 pixels, as an integer                                              |
| `--strands`   | 1–8 strands                                                               |
| `--dry-run`   | Preview without installing or writing                                     |
| `--yes`, `-y` | Approve the plan without prompting                                        |
| `--manual`    | Print snippets or removal instructions without inspecting the app         |

## Supported entry points

- Next.js: `app/layout` or `pages/_app`, optionally under `src/`.
- Vite React: `src/main`, or `src/App` if no main file exists.
- Vue: `src/App.vue` or `App.vue`. Nuxt: `app/app.vue`, `app.vue`, or `src/app.vue`.

`hang` uses component defaults on first use. Repeat it to update only the supplied options. `unhang` removes only verified CLI additions and keeps the dependency. For ambiguous roots, symlinks, unsupported syntax, or generated code changed by a formatter, use `hang --manual` or `unhang --manual`.
