import { describe, expect, it } from 'vitest';
import {
  createSocdTracker,
  mirrorDirection,
  resolveAnalogDirection,
  resolveSocdDirection,
} from '../socd';

describe('SOCD Cleaner & Analog Calibration', () => {
  it('enforces SF6 official Capcom Cup Neutral (L+R=5, U+D=5)', () => {
    const tracker = createSocdTracker();
    expect(
      resolveSocdDirection({ up: false, down: false, left: true, right: true }, 'sf6_neutral', tracker)
    ).toBe(5);
    expect(
      resolveSocdDirection({ up: true, down: true, left: false, right: false }, 'sf6_neutral', tracker)
    ).toBe(5);
    expect(
      resolveSocdDirection({ up: true, down: true, left: false, right: true }, 'sf6_neutral', tracker)
    ).toBe(6);
  });

  it('supports Classic Hitbox Up-Priority (L+R=5, U+D=8)', () => {
    const tracker = createSocdTracker();
    expect(
      resolveSocdDirection({ up: true, down: true, left: false, right: false }, 'up_priority', tracker)
    ).toBe(8);
    expect(
      resolveSocdDirection({ up: false, down: false, left: true, right: true }, 'up_priority', tracker)
    ).toBe(5);
  });

  it('supports Last-Input-Priority on both axes', () => {
    const tracker = createSocdTracker();
    expect(
      resolveSocdDirection({ up: false, down: false, left: true, right: false }, 'last_input', tracker)
    ).toBe(4);
    expect(
      resolveSocdDirection({ up: false, down: false, left: true, right: true }, 'last_input', tracker)
    ).toBe(6);
    expect(
      resolveSocdDirection({ up: false, down: true, left: false, right: false }, 'last_input', tracker)
    ).toBe(2);
    expect(
      resolveSocdDirection({ up: true, down: true, left: false, right: false }, 'last_input', tracker)
    ).toBe(8);
  });

  it('resolves analog stick 8-way directions with deadzone & custom diagonal width', () => {
    const cal = { deadzone: 0.3, diagonalZoneDeg: 45, invertY: false };
    expect(resolveAnalogDirection(0.15, 0.15, cal)).toBe(5); // inside deadzone
    expect(resolveAnalogDirection(0.9, 0.0, cal)).toBe(6); // right
    expect(resolveAnalogDirection(0.7, 0.7, cal)).toBe(3); // down-right (screen y>0 is down)
    expect(resolveAnalogDirection(0.0, -0.9, cal)).toBe(8); // up (screen y<0 is up)
    expect(resolveAnalogDirection(-0.7, 0.7, cal)).toBe(1); // down-left

    // Narrow diagonal width (20 deg -> cardinals cover 70 deg): angle 30 deg is now cardinal 6 instead of 9
    const narrowDiag = { deadzone: 0.3, diagonalZoneDeg: 20, invertY: false };
    const rad30 = (30 * Math.PI) / 180;
    expect(resolveAnalogDirection(Math.cos(rad30), -Math.sin(rad30), narrowDiag)).toBe(6);
    expect(resolveAnalogDirection(Math.cos(rad30), -Math.sin(rad30), cal)).toBe(9);
  });

  it('mirrors horizontal directions cleanly for 2P side', () => {
    expect(mirrorDirection(6, '1P')).toBe(6);
    expect(mirrorDirection(6, '2P')).toBe(4);
    expect(mirrorDirection(3, '2P')).toBe(1);
    expect(mirrorDirection(7, '2P')).toBe(9);
    expect(mirrorDirection(2, '2P')).toBe(2);
    expect(mirrorDirection(5, '2P')).toBe(5);
  });
});
