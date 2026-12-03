import { describe, expect, it } from 'vitest';
import type { AttackButton, Direction, FrameInput } from '../../types/sf6';
import {
  checkButtonTrigger,
  evaluateMotionWithButton,
  type ParseOptions,
} from '../motionParser';

interface ScriptStep {
  dir: Direction;
  frames?: number;
  press?: AttackButton[];
  release?: AttackButton[];
  hold?: AttackButton[];
}

function buildBuffer(steps: ScriptStep[]): FrameInput[] {
  const buf: FrameInput[] = [];
  let frameIndex = 1;
  for (const s of steps) {
    const count = s.frames ?? 1;
    for (let i = 0; i < count; i++) {
      const justPressed = i === 0 ? (s.press ?? []) : [];
      const justReleased = i === 0 ? (s.release ?? []) : [];
      const pressed = Array.from(new Set([...(s.hold ?? []), ...justPressed]));
      buf.push({
        frameIndex,
        rawDir: s.dir,
        dir: s.dir,
        pressed,
        justPressed,
        justReleased,
        rawCardinals: { up: false, down: false, left: false, right: false },
        stickVector: { x: 0, y: 0, source: 'keyboard' },
      });
      frameIndex++;
    }
  }
  return buf;
}

const nativeOpts: ParseOptions = {
  strictness: 'sf6_native',
  negativeEdgeEnabled: true,
  chargeFrames: 45,
};

const strictOpts: ParseOptions = {
  strictness: 'strict_clean',
  negativeEdgeEnabled: false,
  chargeFrames: 45,
};

describe('SF6 Hardcore Motion Parser', () => {
  it('matches clean 236+P and rejects missing diagonal 2->6+P', () => {
    const clean = buildBuffer([
      { dir: 2, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 1, press: ['LP'] },
    ]);
    const res = evaluateMotionWithButton(clean, '236', 'P', nativeOpts);
    expect(res.matched).toBe(true);
    expect(res.strayInputs).toBe(0);
    expect(res.usedShortcut).toBe(false);

    const missedDiag = buildBuffer([
      { dir: 2, frames: 2 },
      { dir: 6, frames: 1, press: ['LP'] },
    ]);
    expect(evaluateMotionWithButton(missedDiag, '236', 'P', nativeOpts).matched).toBe(false);
  });

  it('supports SF6 DP shortcuts (323 / 636) in native mode and blocks them in strict mode', () => {
    const crouchDp = buildBuffer([
      { dir: 3, frames: 2 },
      { dir: 2, frames: 2 },
      { dir: 3, frames: 1, press: ['HP'] },
    ]);
    const nativeRes = evaluateMotionWithButton(crouchDp, '623', 'P', nativeOpts);
    expect(nativeRes.matched).toBe(true);
    expect(nativeRes.usedShortcut).toBe(true);
    expect(nativeRes.shortcutLabel).toContain('323');

    const strictRes = evaluateMotionWithButton(crouchDp, '623', 'P', strictOpts);
    expect(strictRes.matched).toBe(false);

    const fwdDp = buildBuffer([
      { dir: 6, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 1, press: ['MP'] },
    ]);
    const fwdNative = evaluateMotionWithButton(fwdDp, '623', 'P', nativeOpts);
    expect(fwdNative.matched).toBe(true);
    expect(fwdNative.usedShortcut).toBe(true);
    expect(fwdNative.shortcutLabel).toContain('636');
  });

  it('implements SF6 41236 half-circle anti-DP rule (back 4 suppresses 623)', () => {
    const halfCircle = buildBuffer([
      { dir: 6, frames: 10 },
      { dir: 4, frames: 2 },
      { dir: 1, frames: 1 },
      { dir: 2, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 1, press: ['LP'] },
    ]);
    expect(evaluateMotionWithButton(halfCircle, '623', 'P', nativeOpts).matched).toBe(false);
    expect(evaluateMotionWithButton(halfCircle, '236', 'P', nativeOpts).matched).toBe(true);
  });

  it('supports Negative Edge (button release trigger) when enabled', () => {
    const negEdgeBuf = buildBuffer([
      { dir: 2, frames: 2, hold: ['LP'] },
      { dir: 3, frames: 2, hold: ['LP'] },
      { dir: 6, frames: 1, release: ['LP'] },
    ]);
    const enabledRes = evaluateMotionWithButton(negEdgeBuf, '236', 'P', nativeOpts);
    expect(enabledRes.matched).toBe(true);
    expect(enabledRes.usedNegativeEdge).toBe(true);

    const disabledRes = evaluateMotionWithButton(negEdgeBuf, '236', 'P', {
      ...nativeOpts,
      negativeEdgeEnabled: false,
    });
    expect(disabledRes.matched).toBe(false);
  });

  it('supports OD dual-button 2F sync leniency and reports desync gap when >2F', () => {
    const staggeredOk = buildBuffer([
      { dir: 2, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 1, press: ['LP'] },
      { dir: 6, frames: 1, hold: ['LP'] },
      { dir: 6, frames: 1, hold: ['LP'], press: ['MP'] }, // 2F apart -> OK in SF6 native
    ]);
    const resOk = evaluateMotionWithButton(staggeredOk, '236', 'PP', nativeOpts);
    expect(resOk.matched).toBe(true);
    expect(resOk.isOD).toBe(true);

    const desynced = buildBuffer([
      { dir: 6, frames: 1, press: ['LP'] },
      { dir: 6, frames: 4, hold: ['LP'] },
      { dir: 6, frames: 1, hold: ['LP'], press: ['MP'] }, // 5F apart -> FAIL
    ]);
    const btnCheck = checkButtonTrigger(desynced, 'PP', nativeOpts);
    expect(btnCheck.matched).toBe(false);
    expect(btnCheck.desyncGapFrames).toBe(5);
  });

  it('enforces 45F charge duration and 12F release grace for charge_46 and charge_28', () => {
    const goodCharge = buildBuffer([
      { dir: 1, frames: 46 }, // down-back charges BOTH back and down!
      { dir: 5, frames: 2 },
      { dir: 6, frames: 1, press: ['HP'] },
    ]);
    const r46 = evaluateMotionWithButton(goodCharge, 'charge_46', 'P', nativeOpts);
    expect(r46.matched).toBe(true);
    expect(r46.chargeFramesHeld).toBe(46);

    const shortCharge = buildBuffer([
      { dir: 4, frames: 35 },
      { dir: 6, frames: 1, press: ['HP'] },
    ]);
    expect(evaluateMotionWithButton(shortCharge, 'charge_46', 'P', nativeOpts).matched).toBe(false);

    const flashKick = buildBuffer([
      { dir: 1, frames: 45 },
      { dir: 8, frames: 1, press: ['HK'] },
    ]);
    expect(evaluateMotionWithButton(flashKick, 'charge_28', 'K', nativeOpts).matched).toBe(true);
  });

  it('validates SF6 270-degree 4-cardinal 360 SPD and 23623 SA shortcut', () => {
    const standingSpd = buildBuffer([
      { dir: 6, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 2, frames: 2 },
      { dir: 1, frames: 2 },
      { dir: 4, frames: 2 },
      { dir: 7, frames: 1, press: ['LP'] },
    ]);
    expect(evaluateMotionWithButton(standingSpd, '360', 'P', nativeOpts).matched).toBe(true);

    const saShortcut = buildBuffer([
      { dir: 2, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 2 },
      { dir: 2, frames: 2 },
      { dir: 3, frames: 1, press: ['HP'] },
    ]);
    const saNative = evaluateMotionWithButton(saShortcut, '236236', 'P', nativeOpts);
    expect(saNative.matched).toBe(true);
    expect(saNative.usedShortcut).toBe(true);
    expect(evaluateMotionWithButton(saShortcut, '236236', 'P', strictOpts).matched).toBe(false);
  });
});
