import { describe, expect, it } from 'vitest';
import { BUILTIN_DRILLS } from '../../data/drills';
import { DEFAULT_SETTINGS } from '../../utils/storage';
import { DrillEvaluator } from '../drillEvaluator';
import { HardwareInputManager } from '../inputManager';

describe('Virtual Multi-Touch Input Integration', () => {
  it('routes virtual Hitbox multi-finger cardinals through SF6 SOCD cleaner', () => {
    const mgr = new HardwareInputManager();
    mgr.setVirtualCardinals({ up: false, down: false, left: true, right: true });
    const neutral = mgr.sampleFrame(DEFAULT_SETTINGS, '1P').frame;
    expect(neutral.rawDir).toBe(5);
    expect(neutral.stickVector.source).toBe('touch_digital');

    const upPrioSettings = { ...DEFAULT_SETTINGS, socdMode: 'up_priority' as const };
    mgr.setVirtualCardinals({ up: true, down: true, left: false, right: false });
    const upRes = mgr.sampleFrame(upPrioSettings, '1P').frame;
    expect(upRes.rawDir).toBe(8);
  });

  it('latches sub-frame quick taps so rapid touch taps never drop, then emits clean release', () => {
    const mgr = new HardwareInputManager();
    // Simulate finger tap down + release inside <16ms before sampleFrame executes
    mgr.setVirtualButtons(['LP']);
    mgr.setVirtualButtons([]);

    const f1 = mgr.sampleFrame(DEFAULT_SETTINGS, '1P').frame;
    expect(f1.pressed).toEqual(['LP']);
    expect(f1.justPressed).toEqual(['LP']);
    expect(f1.justReleased).toEqual([]);

    const f2 = mgr.sampleFrame(DEFAULT_SETTINGS, '1P').frame;
    expect(f2.pressed).toEqual([]);
    expect(f2.justReleased).toEqual(['LP']);
  });

  it('avoids false SOCD conflict when releasing left and pressing right in the same frame', () => {
    const mgr = new HardwareInputManager();
    mgr.setVirtualCardinals({ up: false, down: false, left: true, right: false });
    expect(mgr.sampleFrame(DEFAULT_SETTINGS, '1P').frame.rawDir).toBe(4);

    // Release left, then press right before next frame tick
    mgr.setVirtualCardinals({ up: false, down: false, left: false, right: false });
    mgr.setVirtualCardinals({ up: false, down: false, left: false, right: true });
    expect(mgr.sampleFrame(DEFAULT_SETTINGS, '1P').frame.rawDir).toBe(6);
  });

  it('expands virtual touch macros (PARRY / OD_P / DI) and clears cleanly on suspend', () => {
    const mgr = new HardwareInputManager();
    mgr.setVirtualMacros(['PARRY']);
    const f1 = mgr.sampleFrame(DEFAULT_SETTINGS, '1P').frame;
    expect(f1.pressed).toEqual(['MP', 'MK']);
    expect(f1.justPressed).toEqual(['MP', 'MK']);

    mgr.setSuspended(true);
    const f2 = mgr.sampleFrame(DEFAULT_SETTINGS, '1P').frame;
    expect(f2.pressed).toEqual([]);
    expect(f2.justReleased).toEqual(['MP', 'MK']);
  });

  it('resolves virtual analog stick with deadzone & diagonal calibration without inverting screen Y', () => {
    const mgr = new HardwareInputManager();
    const settings = {
      ...DEFAULT_SETTINGS,
      analog: { deadzone: 0.3, diagonalZoneDeg: 45, invertY: true },
    };

    // Inside deadzone -> neutral 5
    mgr.setVirtualAnalog(0.1, 0.1, true);
    expect(mgr.sampleFrame(settings, '1P').frame.rawDir).toBe(5);

    // Screen up (y = -0.9) must still resolve to 8 even when physical stick invertY is true
    mgr.setVirtualAnalog(0, -0.9, true);
    const upFrame = mgr.sampleFrame(settings, '1P').frame;
    expect(upFrame.rawDir).toBe(8);
    expect(upFrame.stickVector.source).toBe('touch_analog');

    // Screen down-right (x = 0.7, y = 0.7) -> 3 on 1P, mirrored to 1 on 2P
    mgr.setVirtualAnalog(0.7, 0.7, true);
    const dr2p = mgr.sampleFrame(settings, '2P').frame;
    expect(dr2p.rawDir).toBe(3);
    expect(dr2p.dir).toBe(1);
  });

  it('evaluates a full virtual touch-stick 236+P fireball as PERFECT through DrillEvaluator', () => {
    const mgr = new HardwareInputManager();
    const evaluator = new DrillEvaluator();
    const drill = BUILTIN_DRILLS.find((d) => d.id === 'basic-236p')!;

    const results = [];
    const sequence: Array<{ x: number; y: number; btns?: ('LP')[] }> = [
      { x: 0, y: 0.9 }, // 2
      { x: 0, y: 0.9 }, // 2
      { x: 0.7, y: 0.7 }, // 3
      { x: 0.7, y: 0.7 }, // 3
      { x: 0.9, y: 0, btns: ['LP'] }, // 6 + LP
    ];

    for (const step of sequence) {
      mgr.setVirtualAnalog(step.x, step.y, true);
      mgr.setVirtualButtons(step.btns ?? []);
      const sample = mgr.sampleFrame(DEFAULT_SETTINGS, '1P');
      const tick = evaluator.processFrame(sample.frame, drill, DEFAULT_SETTINGS, '1P');
      if (tick.result) results.push(tick.result);
    }

    expect(results.length).toBe(1);
    expect(results[0].success).toBe(true);
    expect(results[0].grade).toBe('PERFECT');
  });
});
