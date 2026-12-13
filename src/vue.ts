import { defineComponent, h, onBeforeUnmount, onMounted, ref, type PropType } from 'vue';
import { Shader, CustomShader } from 'shaders/vue';
import { FairyLightStrands } from './custom/FairyLightStrands.js';
import { observeFrame, frameStyles, type Frame } from './frame.js';
import type { FairyLightsOptions } from './layout.js';
import type { Preset } from './presets.js';
export type { FairyLightsOptions, Preset };
const optionalBoolean = { type: Boolean, default: undefined };
export const FairyLights = defineComponent({
  name: 'FairyLights',
  props: {
    preset: String as PropType<Preset>,
    drop: Number,
    strands: Number,
    variation: Number,
    colors: Array as PropType<readonly string[]>,
    bulbSize: Number,
    spacing: Number,
    wireColor: String,
    glow: Number,
    wallLight: Number,
    icicles: optionalBoolean,
    animation: String as PropType<FairyLightsOptions['animation']>,
    speed: Number,
    interactive: optionalBoolean,
    entrance: optionalBoolean,
    powered: optionalBoolean,
    position: String as PropType<FairyLightsOptions['position']>,
    zIndex: Number,
    onUnavailable: Function as PropType<FairyLightsOptions['onUnavailable']>,
  },
  setup(props) {
    const element = ref<HTMLDivElement>();
    const frame = ref<Frame>();
    let release: (() => void) | undefined;
    onMounted(() => {
      release = observeFrame(element.value!, (value) => {
        frame.value = value;
      });
    });
    onBeforeUnmount(() => release?.());
    return () => {
      const { outer, inner, props: values } = frameStyles(frame.value, props);
      return h(
        'div',
        { ref: element, 'aria-hidden': 'true', style: outer },
        frame.value
          ? [
              h(
                Shader,
                {
                  style: inner,
                  toneMapping: 'neutral',
                  disableTelemetry: true,
                  onUnavailable: props.onUnavailable,
                },
                () => h(CustomShader, { src: FairyLightStrands, ...values }),
              ),
            ]
          : [],
      );
    };
  },
});
export default FairyLights;
