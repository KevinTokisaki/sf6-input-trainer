import type {
  AnalogCalibration,
  CardinalState,
  Direction,
  FacingSide,
  SocdMode,
} from '../types/sf6';

export interface SocdTrackerState {
  lastHorizontal: 'left' | 'right' | null;
  lastVertical: 'up' | 'down' | null;
  prevCardinals: CardinalState;
}

export function createSocdTracker(): SocdTrackerState {
  return {
    lastHorizontal: null,
    lastVertical: null,
    prevCardinals: { up: false, down: false, left: false, right: false },
  };
}

/**
 * Updates press-order memory for Last-Input-Priority SOCD and cleans raw cardinal inputs
 * into a single canonical Numpad direction (1-9).
 */
export function resolveSocdDirection(
  raw: CardinalState,
  mode: SocdMode,
  tracker: SocdTrackerState
): Direction {
  const prev = tracker.prevCardinals;

  // Track newly pressed edge for Last-Input-Priority
  if (raw.left && !prev.left) tracker.lastHorizontal = 'left';
  if (raw.right && !prev.right) tracker.lastHorizontal = 'right';
  if (!raw.left && raw.right) tracker.lastHorizontal = 'right';
  if (raw.left && !raw.right) tracker.lastHorizontal = 'left';
  if (!raw.left && !raw.right) tracker.lastHorizontal = null;

  if (raw.up && !prev.up) tracker.lastVertical = 'up';
  if (raw.down && !prev.down) tracker.lastVertical = 'down';
  if (!raw.up && raw.down) tracker.lastVertical = 'down';
  if (raw.up && !raw.down) tracker.lastVertical = 'up';
  if (!raw.up && !raw.down) tracker.lastVertical = null;

  tracker.prevCardinals = { ...raw };

  // Horizontal resolution: -1 (left), 0 (neutral), +1 (right)
  let x = 0;
  if (raw.left && raw.right) {
    if (mode === 'last_input') {
      x = tracker.lastHorizontal === 'left' ? -1 : tracker.lastHorizontal === 'right' ? 1 : 0;
    } else {
      // Both sf6_neutral and up_priority resolve Left + Right = Neutral
      x = 0;
    }
  } else if (raw.left) {
    x = -1;
  } else if (raw.right) {
    x = 1;
  }

  // Vertical resolution: -1 (down), 0 (neutral), +1 (up)
  let y = 0;
  if (raw.up && raw.down) {
    if (mode === 'up_priority') {
      y = 1;
    } else if (mode === 'last_input') {
      y = tracker.lastVertical === 'up' ? 1 : tracker.lastVertical === 'down' ? -1 : 0;
    } else {
      // SF6 Capcom Cup Official Neutral: Up + Down = Neutral
      y = 0;
    }
  } else if (raw.up) {
    y = 1;
  } else if (raw.down) {
    y = -1;
  }

  return xyToDirection(x, y);
}

export function xyToDirection(x: number, y: number): Direction {
  // y: +1 up, 0 neutral, -1 down
  // x: -1 left, 0 neutral, +1 right
  if (y > 0) {
    if (x < 0) return 7;
    if (x > 0) return 9;
    return 8;
  }
  if (y < 0) {
    if (x < 0) return 1;
    if (x > 0) return 3;
    return 2;
  }
  if (x < 0) return 4;
  if (x > 0) return 6;
  return 5;
}

export function directionToCardinals(dir: Direction): CardinalState {
  return {
    up: dir === 7 || dir === 8 || dir === 9,
    down: dir === 1 || dir === 2 || dir === 3,
    left: dir === 1 || dir === 4 || dir === 7,
    right: dir === 3 || dir === 6 || dir === 9,
  };
}

export function directionToUnitVector(dir: Direction): { x: number; y: number } {
  const c = directionToCardinals(dir);
  const x = (c.right ? 1 : 0) - (c.left ? 1 : 0);
  const y = (c.down ? 1 : 0) - (c.up ? 1 : 0); // screen Y (down = +1)
  if (x !== 0 && y !== 0) {
    const inv = Math.SQRT1_2;
    return { x: x * inv, y: y * inv };
  }
  return { x, y };
}

/**
 * Converts analog stick (x, y) in [-1, 1] into an 8-way Numpad direction using
 * configurable deadzone and diagonal sector width (degrees).
 * Standard Gamepad API: x > 0 is right, y > 0 is down.
 */
export function resolveAnalogDirection(
  rawX: number,
  rawY: number,
  calibration: AnalogCalibration
): Direction {
  const mag = Math.hypot(rawX, rawY);
  const deadzone = Math.max(0.05, Math.min(0.85, calibration.deadzone));
  if (mag < deadzone) return 5;

  // Convert screen Y (down positive) to math Y (up positive) unless inverted
  const dx = rawX;
  const dy = calibration.invertY ? rawY : -rawY;

  const angleDeg = ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360;
  const diagWidth = Math.max(10, Math.min(80, calibration.diagonalZoneDeg));
  const halfCard = (90 - diagWidth) / 2;

  if (angleDeg < halfCard || angleDeg >= 360 - halfCard) return 6;
  if (angleDeg < 90 - halfCard) return 9;
  if (angleDeg < 90 + halfCard) return 8;
  if (angleDeg < 180 - halfCard) return 7;
  if (angleDeg < 180 + halfCard) return 4;
  if (angleDeg < 270 - halfCard) return 1;
  if (angleDeg < 270 + halfCard) return 2;
  return 3;
}

/**
 * Mirrors horizontal directions when facing left (2P side).
 * In logical space, 6 is always "Forward" and 4 is always "Back".
 */
export function mirrorDirection(dir: Direction, side: FacingSide): Direction {
  if (side === '1P') return dir;
  switch (dir) {
    case 1:
      return 3;
    case 3:
      return 1;
    case 4:
      return 6;
    case 6:
      return 4;
    case 7:
      return 9;
    case 9:
      return 7;
    default:
      return dir;
  }
}

export const DIRECTION_ARROWS: Record<Direction, string> = {
  1: '↙',
  2: '↓',
  3: '↘',
  4: '←',
  5: '•',
  6: '→',
  7: '↖',
  8: '↑',
  9: '↗',
};

export const DIRECTION_LABELS_ZH: Record<Direction, string> = {
  1: '斜下后 ↙(1)',
  2: '下 ↓(2)',
  3: '斜下前 ↘(3)',
  4: '后 ←(4)',
  5: '回中 •(5)',
  6: '前 →(6)',
  7: '斜上后 ↖(7)',
  8: '上 ↑(8)',
  9: '斜上前 ↗(9)',
};
