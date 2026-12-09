import test from 'node:test';
import assert from 'node:assert/strict';
import { Euler, Quaternion, Vector3 } from 'three';
import {
  AUTO_ROTATE_RAMP_MS,
  INITIAL_AUTO_ROTATE_DELAY,
  MAX_GLOBE_PITCH,
  applyDragToOrientation,
  autoRotateSpeedFactor,
  extractOrientationFromQuaternion,
  orientationForUnitVector,
  wrapAngle,
} from '../src/scene/globeOrientation.ts';

test('North-Up orientation maintains zero roll across 500 alternating diagonal drags', () => {
  let state = { pitch: 0.16, yaw: -2.75 };
  const euler = new Euler();
  const north = new Vector3();

  for (let i = 0; i < 500; i++) {
    const dp = ((i % 5) - 2) * 0.19;
    const dy = ((i % 7) - 3) * 0.27;
    state = applyDragToOrientation(state, dp, dy).orientation;
    euler.set(state.pitch, state.yaw, 0, 'XYZ');
    north.set(0, 1, 0).applyEuler(euler);
    assert.ok(Math.abs(north.x) < 1e-12, `Expected zero screen roll, got north.x=${north.x}`);
    assert.ok(north.y > 0.27, `Expected North Pole strictly upright, got north.y=${north.y}`);
  }
});

test('pitch clamping respects +/-74 degrees and reports clampedPitch', () => {
  const up = applyDragToOrientation({ pitch: MAX_GLOBE_PITCH - 0.05, yaw: 0.4 }, 0.2, 0.1);
  assert.equal(up.clampedPitch, true);
  assert.ok(Math.abs(up.orientation.pitch - MAX_GLOBE_PITCH) < 1e-12);

  const down = applyDragToOrientation({ pitch: -MAX_GLOBE_PITCH + 0.05, yaw: -0.4 }, -0.2, -0.1);
  assert.equal(down.clampedPitch, true);
  assert.ok(Math.abs(down.orientation.pitch + MAX_GLOBE_PITCH) < 1e-12);

  const mid = applyDragToOrientation({ pitch: 0.1, yaw: 0.2 }, 0.05, -0.05);
  assert.equal(mid.clampedPitch, false);
  assert.ok(Math.abs(mid.orientation.pitch - 0.15) < 1e-12);
});

test('axis-locked dragging keeps pitch fixed and updates yaw freely', () => {
  const locked = applyDragToOrientation({ pitch: 0.23, yaw: 0.5 }, 0.42, -0.35, true);
  assert.equal(locked.clampedPitch, false);
  assert.equal(locked.orientation.pitch, 0.23);
  assert.ok(Math.abs(locked.orientation.yaw - 0.15) < 1e-12);
});

test('extractOrientationFromQuaternion round-trips North-Up XYZ quaternions', () => {
  const euler = new Euler();
  const quat = new Quaternion();
  const pitches = [-1.1, -0.6, -0.16, 0, 0.22, 0.85, 1.2];
  const yaws = [-3.0, -2.75, -1.2, 0, 1.4, 2.8];

  for (const p of pitches) {
    for (const y of yaws) {
      euler.set(p, y, 0, 'XYZ');
      quat.setFromEuler(euler);
      const recovered = extractOrientationFromQuaternion(quat);
      assert.ok(Math.abs(recovered.pitch - p) < 1e-10, `pitch mismatch: ${recovered.pitch} vs ${p}`);
      assert.ok(Math.abs(wrapAngle(recovered.yaw - y)) < 1e-10, `yaw mismatch: ${recovered.yaw} vs ${y}`);
    }
  }
});

test('orientationForUnitVector aims the target vector directly toward +Z camera axis', () => {
  const samples = [
    new Vector3(0.4, 0.6, 0.7).normalize(),
    new Vector3(-0.8, 0.2, -0.55).normalize(),
    new Vector3(0.1, -0.7, 0.7).normalize(),
    new Vector3(-0.3, -0.5, -0.8).normalize(),
  ];
  const euler = new Euler();
  const rotated = new Vector3();

  for (const v of samples) {
    const { pitch, yaw } = orientationForUnitVector(v.x, v.y, v.z);
    euler.set(pitch, yaw, 0, 'XYZ');
    rotated.copy(v).applyEuler(euler);
    assert.ok(Math.abs(rotated.x) < 1e-10, `rotated.x=${rotated.x}`);
    assert.ok(Math.abs(rotated.y) < 1e-10, `rotated.y=${rotated.y}`);
    assert.ok(rotated.z > 0.9999999999, `rotated.z=${rotated.z}`);
  }
});

test('autoRotateSpeedFactor stays zero during delay and ramps monotonically to 1', () => {
  assert.equal(autoRotateSpeedFactor(0), 0);
  assert.equal(autoRotateSpeedFactor(INITIAL_AUTO_ROTATE_DELAY), 0);
  const mid = autoRotateSpeedFactor(INITIAL_AUTO_ROTATE_DELAY + AUTO_ROTATE_RAMP_MS * 0.5);
  assert.ok(Math.abs(mid - 0.5) < 1e-12);
  const quarter = autoRotateSpeedFactor(INITIAL_AUTO_ROTATE_DELAY + AUTO_ROTATE_RAMP_MS * 0.25);
  assert.ok(quarter > 0 && quarter < mid);
  assert.equal(autoRotateSpeedFactor(INITIAL_AUTO_ROTATE_DELAY + AUTO_ROTATE_RAMP_MS), 1);
  assert.equal(autoRotateSpeedFactor(INITIAL_AUTO_ROTATE_DELAY + AUTO_ROTATE_RAMP_MS + 5000), 1);
});
