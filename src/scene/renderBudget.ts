export const FULL_PIXEL_BUDGET = 2560 * 1440;
export const LIGHT_PIXEL_BUDGET = 1920 * 1080;
export const FULL_DPR_CAP = 1.75;
export const LIGHT_DPR_CAP = 1.25;
export const MIN_PIXEL_RATIO = 0.75;

/** Caps effective device pixel ratio so large HiDPI canvases stay within the rendering pixel budget. */
export function effectivePixelRatio(
  width: number,
  height: number,
  devicePixelRatio: number,
  quality: 'full' | 'light',
): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const dprCap = quality === 'light' ? LIGHT_DPR_CAP : FULL_DPR_CAP;
  const maxDpr = Math.min(safeDpr, dprCap);
  const safeWidth = Math.max(1, Number.isFinite(width) ? width : 1);
  const safeHeight = Math.max(1, Number.isFinite(height) ? height : 1);
  const pixelBudget = quality === 'light' ? LIGHT_PIXEL_BUDGET : FULL_PIXEL_BUDGET;
  const budgetDpr = Math.sqrt(pixelBudget / (safeWidth * safeHeight));
  const minDpr = Math.min(maxDpr, MIN_PIXEL_RATIO);
  return Math.max(minDpr, Math.min(maxDpr, budgetDpr));
}
