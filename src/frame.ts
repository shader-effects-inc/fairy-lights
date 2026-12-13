import { measureLights, overlayStyle, type FairyLightsOptions } from './layout.js';

export type Frame = { width: number; dpr: number; reduced: boolean };

// The host spans the containing block. Observe its width, not the GPU backing buffer.
export function observeFrame(host: HTMLElement, publish: (frame: Frame) => void) {
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let previous: Frame | undefined;
  function measure() {
    const width = host.clientWidth;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const reduced = motion.matches;
    if (!width || (previous?.width === width && previous.dpr === dpr && previous.reduced === reduced)) return;
    previous = { width, dpr, reduced };
    publish(previous);
  }
  const resize = new ResizeObserver(measure);
  resize.observe(host);
  motion.addEventListener('change', measure);
  window.addEventListener('resize', measure);
  measure();
  return () => {
    resize.disconnect();
    motion.removeEventListener('change', measure);
    window.removeEventListener('resize', measure);
  };
}

export function frameStyles(frame: Frame | undefined, options: FairyLightsOptions) {
  const { width, height, props } = measureLights(frame?.width ?? 1, options, frame?.reduced);
  // Shaders observes its untransformed content box, but uses the real client
  // rectangle for pointer events. Limit large HiDPI surfaces without changing
  // the lamp sizes, layout or brush coordinates. No measuring per frame.
  const factor = Math.min(1, Math.sqrt(1350000 / (width * height)) / (frame?.dpr ?? 1));
  const outer = {
    ...overlayStyle(options),
    height: frame ? `${height}px` : '0px',
    overflow: 'clip',
  } as const;
  const inner = {
    width: `${100 * factor}%`,
    height: `${100 * factor}%`,
    transformOrigin: 'top left',
    transform: factor === 1 ? 'none' : `scale(${1 / factor})`,
  } as const;
  return { outer, inner, props };
}
