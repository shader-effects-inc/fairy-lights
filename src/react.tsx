'use client';

import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { observeFrame, frameStyles, type Frame } from './frame.js';
import type { FairyLightsOptions } from './layout.js';

export { measureLights, type FairyLightsOptions } from './layout.js';
export { presets, type Preset } from './presets.js';
export type FairyLightsProps = FairyLightsOptions & { className?: string; onReady?: () => void };

// Keep the optional decoration and its GPU runtime off the app's critical path.
const StrandRenderer = lazy(() => import('./StrandRenderer.js'));

// A stale lazy chunk or a renderer error must never take down the host page.
class LightsBoundary extends Component<{
  children: ReactNode;
  onUnavailable?: FairyLightsOptions['onUnavailable'];
}> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onUnavailable?.('renderer-error');
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

export function FairyLights(options: FairyLightsProps = {}) {
  const host = useRef<HTMLDivElement>(null);
  const [frame, setFrame] = useState<Frame>();
  useEffect(() => observeFrame(host.current!, setFrame), []);
  const { outer, inner, props } = frameStyles(frame, options);
  return (
    <div ref={host} className={options.className} aria-hidden="true" style={outer}>
      {frame && (
        <LightsBoundary onUnavailable={options.onUnavailable}>
          <Suspense fallback={null}>
            <StrandRenderer
              style={inner}
              values={props}
              onReady={options.onReady}
              onUnavailable={options.onUnavailable}
            />
          </Suspense>
        </LightsBoundary>
      )}
    </div>
  );
}
export default FairyLights;
