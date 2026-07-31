// Device pixel ratio, capped so we don't allocate enormous canvases.
export const DPR = Math.min(
  (typeof window !== 'undefined' && window.devicePixelRatio) || 1,
  3
);

// Render all text at the device pixel ratio so fonts stay sharp on HiDPI phones.
export const TEXT_RES = DPR;

// Render scale: the game's coordinate space is sized in PHYSICAL pixels (CSS px ×
// DPR) so the WebGL framebuffer matches the device and text/sprites stay sharp on
// HiDPI screens (see game.ts). Because of that, every coordinate is a physical
// pixel, so any *absolute* design size (font min/max, padding, fixed offsets,
// border widths, the per-scene `s` baselines) must be multiplied by RS. Sizes that
// are already a fraction of width/height scale automatically and need no change.
export const RS = DPR;

// Convert a design pixel (the value you'd have used when 1 unit == 1 CSS px) into a
// physical game-space pixel. Use this to wrap absolute constants in scene layouts.
export const px = (designPx: number): number => designPx * RS;
