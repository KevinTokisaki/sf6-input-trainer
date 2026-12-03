import { describe, expect, it } from 'vitest';
import type { AttackButton, Direction, DrillSpec, FrameInput } from '../../types/sf6';
import { BUILTIN_DRILLS } from '../../data/drills';
import { DEFAULT_SETTINGS } from '../../utils/storage';
import { DrillEvaluator } from '../drillEvaluator';

interface ScriptStep {
  dir: Direction;
  frames?: number;
  press?: AttackButton[];
  hold?: AttackButton[];
}

function runDrillScript(
  drill: DrillSpec,
  steps: ScriptStep[],
  settings = DEFAULT_SETTINGS
) {
  const evaluator = new DrillEvaluator();
  const results = [];
  let frameIndex = 1;
  for (const s of steps) {
    const count = s.frames ?? 1;
    for (let i = 0; i < count; i++) {
      const justPressed = i === 0 ? (s.press ?? []) : [];
      const pressed = Array.from(new Set([...(s.hold ?? []), ...justPressed]));
      const frame: FrameInput = {
        frameIndex,
        rawDir: s.dir,
        dir: s.dir,
        pressed,
        justPressed,
        justReleased: [],
        rawCardinals: { up: false, down: false, left: false, right: false },
        stickVector: { x: 0, y: 0, source: 'keyboard' },
      };
      const tick = evaluator.processFrame(frame, drill, settings, '1P');
      if (tick.result) results.push(tick.result);
      frameIndex++;
    }
  }
  return results;
}

describe('SF6 Drill Evaluator & Precision Diagnostics', () => {
  it('diagnoses missed diagonal 3 on 236+P accurately', () => {
    const drill = BUILTIN_DRILLS.find((d) => d.id === 'basic-236p')!;
    const results = runDrillScript(drill, [
      { dir: 2, frames: 3 },
      { dir: 6, frames: 1, press: ['LP'] },
    ]);
    expect(results.length).toBe(1);
    expect(results[0].success).toBe(false);
    expect(results[0].headline).toContain('漏掉了斜向');
    expect(results[0].headline).toContain('3');
  });

  it('catches DP misinput on walk-forward 236 and rewards 41236 half-circle', () => {
    const drill = BUILTIN_DRILLS.find((d) => d.id === 'dp-anti-walk-236')!;

    const misinput = runDrillScript(drill, [
      { dir: 6, frames: 12 },
      { dir: 2, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 1, press: ['LP'] },
    ]);
    expect(misinput[0].success).toBe(false);
    expect(misinput[0].headline).toContain('升龙');

    const cleanHalfCircle = runDrillScript(drill, [
      { dir: 6, frames: 12 },
      { dir: 4, frames: 2 },
      { dir: 1, frames: 1 },
      { dir: 2, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 1, press: ['LP'] },
    ]);
    expect(cleanHalfCircle[0].success).toBe(true);
    expect(cleanHalfCircle[0].headline).toContain('41236');
  });

  it('evaluates 2MK -> 236P cancel window (success inside 16F, late diagnostic >16F)', () => {
    const drill = BUILTIN_DRILLS.find((d) => d.id === 'cancel-2mk-236p')!;

    const onTime = runDrillScript(drill, [
      { dir: 2, frames: 2, press: ['MK'] },
      { dir: 3, frames: 3 },
      { dir: 6, frames: 1, press: ['LP'] },
    ]);
    expect(onTime[0].success).toBe(true);
    expect(onTime[0].cancelGapFrames).toBeLessThanOrEqual(16);

    const tooLate = runDrillScript(drill, [
      { dir: 2, frames: 1, press: ['MK'] },
      { dir: 5, frames: 15 },
      { dir: 2, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 1, press: ['LP'] }, // 20F gap > 16F window
    ]);
    expect(tooLate[0].success).toBe(false);
    expect(tooLate[0].headline).toContain('取消过晚');
  });

  it('supports SF6 shared-motion Special -> SA3 cancel (236P + 236P)', () => {
    const drill = BUILTIN_DRILLS.find((d) => d.id === 'cancel-236p-sa3')!;
    const res = runDrillScript(drill, [
      { dir: 2, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 1, press: ['LP'] },
      { dir: 5, frames: 2 },
      { dir: 2, frames: 2 },
      { dir: 3, frames: 2 },
      { dir: 6, frames: 1, press: ['HP'] },
    ]);
    expect(res.length).toBe(1);
    expect(res[0].success).toBe(true);
    expect(res[0].shortcutLabel).toContain('省招取消');
  });

  it('validates Instant Raw Drive Rush and enforces SF6 Back-Guard rule on Parry CDR', () => {
    const rawDr = BUILTIN_DRILLS.find((d) => d.id === 'dr-raw')!;
    const instantRes = runDrillScript(rawDr, [
      { dir: 6, frames: 2 },
      { dir: 5, frames: 2 },
      { dir: 6, frames: 1, press: ['MP', 'MK'] },
    ]);
    expect(instantRes[0].success).toBe(true);
    expect(instantRes[0].headline).toContain('瞬发生绿冲');

    const cdrDrill = BUILTIN_DRILLS.find((d) => d.id === 'dr-cancel-2mk')!;
    const backBlocked = runDrillScript(cdrDrill, [
      { dir: 2, frames: 2, press: ['MK'] },
      { dir: 1, frames: 2 },
      { dir: 4, frames: 1, press: ['MP', 'MK'] }, // Holding Back blocks one-button Parry CDR in SF6!
    ]);
    expect(backBlocked[0].success).toBe(false);
    expect(backBlocked[0].headline).toContain('拉后');

    const cleanCdr = runDrillScript(cdrDrill, [
      { dir: 2, frames: 2, press: ['MK'] },
      { dir: 5, frames: 3 },
      { dir: 5, frames: 1, press: ['MP', 'MK'] },
    ]);
    expect(cleanCdr[0].success).toBe(true);
    expect(cleanCdr[0].headline).toContain('一键招架');
  });

  it('validates Cammy/Jamie Divekick forward-jump rule, min-height check, and Tiger Knee low-air', () => {
    const divekick = BUILTIN_DRILLS.find((d) => d.id === 'air-tk-divekick')!;

    // 1. Back jump (7) should be rejected on forward-only Divekick
    const wrongJump = runDrillScript(divekick, [
      { dir: 7, frames: 2 },
      { dir: 2, frames: 3 },
      { dir: 1, frames: 3 },
      { dir: 4, frames: 1, press: ['LK'] },
    ]);
    expect(wrongJump[0].success).toBe(false);
    expect(wrongJump[0].headline).toContain('起跳方向错误');

    // 2. Pressing K at jump frame 6 (< minAirFrames 8) fails with exact height diagnostic
    const tooLow = runDrillScript(divekick, [
      { dir: 2, frames: 2 },
      { dir: 1, frames: 2 },
      { dir: 4, frames: 2 },
      { dir: 9, frames: 5 }, // jumpFrame 1..5
      { dir: 5, frames: 1, press: ['LK'] }, // jumpFrame 6 < 8
    ]);
    expect(tooLow[0].success).toBe(false);
    expect(tooLow[0].headline).toContain('高度不足');

    // 3. Tiger Knee (214 -> 9 -> wait to jumpFrame 9 -> K) succeeds as Instant Low-Air TK!
    const perfectTk = runDrillScript(divekick, [
      { dir: 2, frames: 2 },
      { dir: 1, frames: 2 },
      { dir: 4, frames: 2 },
      { dir: 9, frames: 2 }, // jumpFrame 1..2 (TK buffered!)
      { dir: 5, frames: 6 }, // jumpFrame 3..8
      { dir: 5, frames: 1, press: ['LK'] }, // jumpFrame 9 (inside 8..16F golden low-air!)
    ]);
    expect(perfectTk[0].success).toBe(true);
    expect(perfectTk[0].airFrame).toBe(9);
    expect(perfectTk[0].headline).toContain('虎膝极致低空');

    // 4. Too high (jumpFrame 24 > 16) fails on strict Low-Air drill
    const tooHigh = runDrillScript(divekick, [
      { dir: 9, frames: 2 },
      { dir: 5, frames: 16 },
      { dir: 2, frames: 2 },
      { dir: 1, frames: 2 },
      { dir: 4, frames: 2, press: ['LK'] }, // jumpFrame 23 > 16
    ]);
    expect(tooHigh[0].success).toBe(false);
    expect(tooHigh[0].headline).toContain('高度偏高');
  });

  it('validates Cammy Air SA2 (split-jump 214->9->214K, landing timeout) and Air-to-Air Cancel', () => {
    const airSa = BUILTIN_DRILLS.find((d) => d.id === 'air-sa-214214k')!;

    // Pro split-jump Cammy Air SA2: 214 on ground -> 9 jump -> 214+K in air (jumpFrame 10)
    const splitSa = runDrillScript(airSa, [
      { dir: 2, frames: 2 },
      { dir: 1, frames: 2 },
      { dir: 4, frames: 2 },
      { dir: 9, frames: 3 }, // jumpFrame 1..3
      { dir: 2, frames: 2 }, // jumpFrame 4..5
      { dir: 1, frames: 2 }, // jumpFrame 6..7
      { dir: 4, frames: 1, press: ['HK'] }, // jumpFrame 8
    ]);
    expect(splitSa[0].success).toBe(true);
    expect(splitSa[0].airFrame).toBe(8);

    // Landing timeout: 45F jump ends, then button pressed 3F after landing
    const landedLate = runDrillScript(airSa, [
      { dir: 9, frames: 2 },
      { dir: 5, frames: 45 }, // landed after 45F!
      { dir: 4, frames: 1, press: ['HK'] },
    ]);
    expect(landedLate[0].success).toBe(false);
    expect(landedLate[0].headline).toContain('落地超时');

    // Air-to-air cancel: jump -> airborne j.MP -> 214+K inside 14F
    const airCancel = BUILTIN_DRILLS.find((d) => d.id === 'air-cancel-jmp-214k')!;
    const cancelOk = runDrillScript(airCancel, [
      { dir: 9, frames: 2 },
      { dir: 5, frames: 8 }, // jumpFrame 10 (airborne)
      { dir: 5, frames: 1, press: ['MP'] }, // j.MP opens 14F cancel window
      { dir: 2, frames: 2 },
      { dir: 1, frames: 2 },
      { dir: 4, frames: 1, press: ['MK'] }, // 5F cancel gap!
    ]);
    expect(cancelOk[0].success).toBe(true);
    expect(cancelOk[0].cancelGapFrames).toBe(5);
    expect(cancelOk[0].headline).toContain('空对空取消成功');
  });
});
