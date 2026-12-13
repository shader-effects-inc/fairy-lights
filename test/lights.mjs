import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderToString } from 'react-dom/server';
import { createElement } from 'react';
import { h } from 'vue';
import { renderToString as renderVue } from 'vue/server-renderer';
import { FairyLights } from 'fairy-lights';
import { FairyLights as VueLights } from 'fairy-lights/vue';
import { presets, measureLights } from 'fairy-lights';

test('landing defaults match the 1920px shader', () => {
  const { width, height, drop, props } = measureLights(1920);
  assert.deepEqual([width, height, drop, props.strands], [1920, 320, 170, 5]);
  assert.equal(props.variation, 0.69);
  assert.ok(Math.abs(props.bulbSize - 0.0135) < 0.0001);
  assert.equal(props.bulbA, '#ff4a3a');
});
test('all hanging envelopes include the bulbs, tails and movement headroom', () => {
  for (const preset of Object.keys(presets))
    for (const w of [320, 390, 720, 1024, 1920, 3440])
      for (const drop of [undefined, 24, 150, 300]) {
        const layout = measureLights(w, { preset, drop });
        const p = layout.props;
        assert.ok(p.strands >= 1 && p.strands <= 8);
        assert.ok((p.drop / 100) * 1.16 + (p.icicles ? 6 * p.pitchRatio : 0) + 10 * p.bulbSize < 1);
        if (drop !== undefined) assert.equal(layout.drop, drop);
      }
});
test('short palettes, reduced motion and off', () => {
  const { props } = measureLights(
    390,
    { colors: ['#abc', '#441122'], preset: 'icicle', powered: false },
    true,
  );
  assert.equal(props.power, 0);
  assert.equal(props.bulbC, '#aabbcc');
  assert.equal(props.bulbD, '#441122');
  assert.equal(props.interactive, false);
  assert.equal(props.entrance, false);
  assert.equal(props.twinkleMode, 'steady');
});
test('server rendering never creates a device and the canvas cannot intercept navigation', async () => {
  for (const markup of [renderToString(createElement(FairyLights)), await renderVue(h(VueLights))]) {
    assert.match(markup, /<div/);
    assert.match(markup, /pointer-events:none/);
    assert.match(markup, /aria-hidden="true"/);
  }
});

test('unknown presets use the complete rainbow layout, including the entrance key', () => {
  assert.deepEqual(measureLights(1920, { preset: 'unknown' }), measureLights(1920));
});
