import { Shader, CustomShader } from 'shaders/react';
import { FairyLightStrands } from './custom/FairyLightStrands.js';
import type { CSSProperties } from 'react';
import type { measureLights } from './layout.js';

type Props = {
  style: CSSProperties;
  values: ReturnType<typeof measureLights>['props'];
  onReady?: () => void;
  onUnavailable?: (reason: string) => void;
};

export default function StrandRenderer({ style, values, onReady, onUnavailable }: Props) {
  return (
    <Shader
      style={style}
      toneMapping="neutral"
      disableTelemetry
      onReady={onReady}
      onUnavailable={onUnavailable}
    >
      <CustomShader src={FairyLightStrands} {...values} />
    </Shader>
  );
}
