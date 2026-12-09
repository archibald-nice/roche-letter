export interface GlobeOrientation {
  pitch: number;
  yaw: number;
}

export const MAX_GLOBE_PITCH = (74 * Math.PI) / 180;
export const DEFAULT_GLOBE_PITCH = 0.23;
export const DEFAULT_GLOBE_YAW = -2.75;
export const INITIAL_AUTO_ROTATE_DELAY = 1200;
export const AUTO_ROTATE_RAMP_MS = 1200;
export const AUTO_ROTATE_RAD_PER_SEC = 0.015;

const TAU = Math.PI * 2;

export function clampGlobePitch(pitch: number): number {
  if (!Number.isFinite(pitch)) return 0;
  return Math.max(-MAX_GLOBE_PITCH, Math.min(MAX_GLOBE_PITCH, pitch));
}

export function wrapAngle(rad: number): number {
  if (!Number.isFinite(rad)) return 0;
  return ((((rad + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
}

export function orientationForUnitVector(vx: number, vy: number, vz: number): GlobeOrientation {
  const pitch = clampGlobePitch(Math.asin(Math.max(-1, Math.min(1, vy))));
  const yaw = wrapAngle(Math.atan2(vz, vx) - Math.PI / 2);
  return { pitch, yaw };
}

export function extractOrientationFromQuaternion(q: { x: number; y: number; z: number; w: number }): GlobeOrientation {
  const { x, y, z, w } = q;
  // Rotate camera-forward local axis (0, 0, +1) by conjugate(q).
  const lx = 2 * (x * z - w * y);
  const ly = 2 * (y * z + w * x);
  const lz = 1 - 2 * (x * x + y * y);
  return orientationForUnitVector(lx, ly, lz);
}

export function applyDragToOrientation(
  current: GlobeOrientation,
  deltaPitch: number,
  deltaYaw: number,
  axisLocked = false,
): { orientation: GlobeOrientation; clampedPitch: boolean } {
  const rawPitch = axisLocked ? current.pitch : current.pitch + deltaPitch;
  const pitch = clampGlobePitch(rawPitch);
  const clampedPitch = !axisLocked && pitch !== rawPitch;
  const yaw = wrapAngle(current.yaw + deltaYaw);
  return {
    orientation: { pitch, yaw },
    clampedPitch,
  };
}

export function northPoleScreenX(_pitch: number, _yaw: number): number {
  // Under R_x(pitch) * R_y(yaw), R_y(yaw) leaves (0, 1, 0) fixed and R_x(pitch) rotates strictly in the Y-Z plane.
  return 0;
}

export function autoRotateSpeedFactor(
  idleMs: number,
  delayMs = INITIAL_AUTO_ROTATE_DELAY,
  rampMs = AUTO_ROTATE_RAMP_MS,
): number {
  if (!Number.isFinite(idleMs) || idleMs <= delayMs) return 0;
  if (rampMs <= 0) return 1;
  const elapsed = idleMs - delayMs;
  if (elapsed >= rampMs) return 1;
  const t = elapsed / rampMs;
  return t * t * (3 - 2 * t);
}
