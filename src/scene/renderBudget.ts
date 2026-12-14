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

/** Requests a downgrade only after sustained slow frames during continuous interaction. */
export class InteractionFrameBudget {
  private elapsed = 0;
  private samples = 0;
  private slow = 0;

  sample(frameMs: number, interacting: boolean): boolean {
    if (!interacting || frameMs <= 0 || frameMs > 250) {
      this.reset();
      return false;
    }
    this.elapsed += frameMs;
    this.samples++;
    if (frameMs >= 40) this.slow++;
    if (this.elapsed < 1_000) return false;
    const overloaded = this.samples >= 6 && this.slow / this.samples >= 0.7;
    this.reset();
    return overloaded;
  }

  reset(): void {
    this.elapsed = 0;
    this.samples = 0;
    this.slow = 0;
  }
}

/** Detects sustained low frame rates during intro reveal or steady ambient spin without guessing hardware specs. */
export class SceneFrameBudget {
  private introElapsed = 0;
  private introSamples = 0;
  private introSlow = 0;
  private ambientElapsed = 0;
  private ambientSamples = 0;
  private ambientSlow = 0;

  sampleIntro(frameMs: number, introElapsedMs: number): boolean {
    if (introElapsedMs < 450 || frameMs <= 0 || frameMs > 250) {
      this.resetIntro();
      return false;
    }
    this.introElapsed += frameMs;
    this.introSamples++;
    if (frameMs >= 50) this.introSlow++;
    if (this.introElapsed < 1_000) return false;
    const overloaded = this.introSamples >= 6 && this.introSlow / this.introSamples >= 0.75;
    this.resetIntro();
    return overloaded;
  }

  sampleAmbient(drawIntervalMs: number, ambientElapsedMs: number): boolean {
    if (ambientElapsedMs < 800 || drawIntervalMs <= 0 || drawIntervalMs > 300) {
      this.resetAmbient();
      return false;
    }
    this.ambientElapsed += drawIntervalMs;
    this.ambientSamples++;
    if (drawIntervalMs >= 65) this.ambientSlow++;
    if (this.ambientElapsed < 3_000) return false;
    const overloaded = this.ambientSamples >= 15 && this.ambientSlow / this.ambientSamples >= 0.7;
    this.resetAmbient();
    return overloaded;
  }

  resetIntro(): void {
    this.introElapsed = 0;
    this.introSamples = 0;
    this.introSlow = 0;
  }

  resetAmbient(): void {
    this.ambientElapsed = 0;
    this.ambientSamples = 0;
    this.ambientSlow = 0;
  }

  reset(): void {
    this.resetIntro();
    this.resetAmbient();
  }
}
