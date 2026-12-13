# Fairy Lights

![Six sets of lights, from Rainbow to Polar Night, swinging on their wires](./docs/presets.webp)

Hang interactive holiday lights across your website. They fit the width of the page, swing as your cursor moves over them, and settle back into place. Even the icicles swing link by link.

Built with [Shaders](https://shaders.com/) for React and Vue. The bulbs, wire, and reflected light are rendered in WebGPU. No image assets, stylesheet, or account required.

> **Private preview:** This build isn't published on npm. [Install the local archive](#try-an-unpublished-build) before running the commands below. Don't fetch an unverified package by name.

## Hang the lights

Run this from the folder with your app’s `package.json`:

```sh
npx fairy-lights hang
```

Review the plan, then confirm. The CLI adds the dependency if needed and places `<FairyLights />` in your app. It recognizes Next.js (App and Pages Router), Vite React, Vue, and Nuxt. Use Node.js 20.19 or later.

```sh
npx fairy-lights hang --preset icicle --drop 120 --dry-run
npx fairy-lights hang --preset icicle --drop 120
npx fairy-lights unhang
```

Run `hang` again to change only the options you specify. `unhang` removes the code the CLI added, not the dependency. If you’ve edited the generated code, the CLI may ask you to remove it by hand. See [CLI.md](CLI.md) for supported entry points, flags, and package managers.

## Use the component directly

If you’d rather place the lights yourself, install `fairy-lights` with your package manager and skip `hang`.

### React and Next.js

```tsx
import { FairyLights } from 'fairy-lights';

export default function App() {
  return (
    <>
      <FairyLights preset="candlelight" strands={3} drop={150} colors={['#FFDB96', '#FFE7A8']} />
      <main>My site</main>
    </>
  );
}
```

React 18 and 19 are supported. The component is a client boundary, so you can render it inside the `<body>` of a Next.js server layout.

### Vue and Nuxt

```vue
<script setup>
import { FairyLights } from 'fairy-lights/vue';
</script>

<template>
  <FairyLights preset="polar" :drop="110" />
  <main>My site</main>
</template>
```

Use Vue 3.5 or later in the Vue 3 series. Both adapters hang from the nearest positioned ancestor, or the page if none exists. Set `position="fixed"` to keep the lights on screen while scrolling. Links and buttons underneath still receive clicks.

## Options

All optional. Presets set sensible defaults. Omit an override to restore that preset's value.

| Prop                      | Values                                                                                                                                                    |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `preset`                  | `rainbow` (default), `icicle`, `candlelight`, `candy-cane`, `champagne`, `polar`                                                                          |
| `powered`                 | Boolean. Off leaves the wire, sockets and dark glass in place.                                                                                            |
| `strands`, `drop`         | 1–8 hanging loops, 24–300 CSS px to the deepest resting wire, excluding icicle tails. Both adapt to width if omitted. Extremely narrow spans limit depth. |
| `variation`, `icicles`    | 0–1 unevenness, boolean hanging tails                                                                                                                     |
| `colors`, `wireColor`     | One to four `#RGB` or `#RRGGBB` bulb colors, one wire color                                                                                               |
| `bulbSize`, `spacing`     | CSS px, 1–10 and 8–100, respectively                                                                                                                      |
| `glow`, `wallLight`       | Local glow (0–1.6) and reflected color (0–2)                                                                                                              |
| `animation`, `speed`      | `twinkle`, `steady` or `chase`; 0–2, zero stops twinkle and chase                                                                                         |
| `interactive`, `entrance` | Pointer interaction and staggered hanging on mount and preset changes, both on by default                                                                 |
| `position`, `zIndex`      | `absolute` (default), `fixed` or `relative`; stacking order defaults to 10                                                                                |
| `onUnavailable`           | Called with the reason if the GPU cannot render. The demo swaps in a static shader capture.                                                               |
| `className`, `onReady`    | React wrapper class and ready callback                                                                                                                    |

## Browser support

Live lights require WebGPU over HTTPS or localhost. If WebGPU is unavailable, the decoration stays transparent. Use `onUnavailable` to show your own fallback. Reduced motion disables the entrance, twinkle, and pointer movement. The renderer caps high-DPI canvas size and pauses offscreen.

## Try an unpublished build

In a clone of this repository:

```sh
npm ci
npm test
npm pack
```

Copy the resulting `.tgz` into a test app. From that app’s root, install it by path (substitute the actual filename) and keep the archive alongside the app’s lockfile:

```sh
npm install ./fairy-lights-0.1.0-local.0.tgz
npx fairy-lights hang --dry-run
```

The installed executable now handles `npx fairy-lights` locally. The controller, background, and sounds on the demo site are separate from this package.

## License

MIT. See [LICENSE](LICENSE).
