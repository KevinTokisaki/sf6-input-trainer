import type {
  AttackButton,
  ButtonRequirement,
  Direction,
  FrameInput,
  LiveChargeStatus,
  MotionMatchResult,
  MotionType,
  StrictnessMode,
} from '../types/sf6';

export const PUNCH_BUTTONS: AttackButton[] = ['LP', 'MP', 'HP'];
export const KICK_BUTTONS: AttackButton[] = ['LK', 'MK', 'HK'];

/** SF6 frame timing constants (at 60fps) */
export const SF6_TIMING = {
  STEP_MAX_GAP_NATIVE: 11,
  STEP_MAX_GAP_STRICT: 9,
  BUTTON_AFTER_MOTION_NATIVE: 10,
  BUTTON_AFTER_MOTION_STRICT: 7,
  SUPER_TOTAL_WINDOW_NATIVE: 34,
  SUPER_TOTAL_WINDOW_STRICT: 28,
  DASH_MAX_GAP_NATIVE: 12,
  DASH_MAX_GAP_STRICT: 10,
  DOUBLE_DOWN_MAX_GAP_NATIVE: 14,
  DOUBLE_DOWN_MAX_GAP_STRICT: 11,
  OD_SYNC_WINDOW_NATIVE: 2, // 0, 1, or 2 frames apart
  OD_SYNC_WINDOW_STRICT: 1, // 0 or 1 frame apart
  CHARGE_DEFAULT_FRAMES: 45,
  CHARGE_RELEASE_GRACE_NATIVE: 12,
  CHARGE_RELEASE_GRACE_STRICT: 9,
  SPD_360_WINDOW_NATIVE: 26,
  SPD_360_WINDOW_STRICT: 22,
  SPD_720_WINDOW_NATIVE: 44,
  SPD_720_WINDOW_STRICT: 38,
} as const;

export interface ParseOptions {
  strictness: StrictnessMode;
  negativeEdgeEnabled: boolean;
  chargeFrames?: number;
}

export interface ButtonTriggerCheck {
  matched: boolean;
  usedNegativeEdge: boolean;
  isOD: boolean;
  triggerButton?: AttackButton | 'PP' | 'KK' | 'PARRY' | 'NONE';
  /** If PP/KK/PARRY failed due to desync, reports frame gap */
  desyncGapFrames?: number;
}

export function isPunch(b: AttackButton): boolean {
  return b === 'LP' || b === 'MP' || b === 'HP';
}

export function isKick(b: AttackButton): boolean {
  return b === 'LK' || b === 'MK' || b === 'HK';
}

export function isBackDir(d: Direction): boolean {
  return d === 1 || d === 4 || d === 7;
}

export function isDownDir(d: Direction): boolean {
  return d === 1 || d === 2 || d === 3;
}

export function isForwardDir(d: Direction): boolean {
  return d === 3 || d === 6 || d === 9;
}

export function isUpDir(d: Direction): boolean {
  return d === 7 || d === 8 || d === 9;
}

/**
 * Checks whether the latest frame in `buffer` triggers the required button,
 * including SF6 Negative Edge (button release) and OD dual-button leniency window.
 */
export function checkButtonTrigger(
  buffer: FrameInput[],
  req: ButtonRequirement,
  options: ParseOptions,
  allowNegativeEdge = true
): ButtonTriggerCheck {
  if (buffer.length === 0) {
    return { matched: false, usedNegativeEdge: false, isOD: false };
  }
  const latest = buffer[buffer.length - 1];

  if (req === 'NONE') {
    return { matched: true, usedNegativeEdge: false, isOD: false, triggerButton: 'NONE' };
  }

  const odWindow =
    options.strictness === 'strict_clean'
      ? SF6_TIMING.OD_SYNC_WINDOW_STRICT
      : SF6_TIMING.OD_SYNC_WINDOW_NATIVE;

  const checkDualButtons = (
    pool: AttackButton[],
    exactPair: [AttackButton, AttackButton] | null,
    tag: 'PP' | 'KK' | 'PARRY'
  ): ButtonTriggerCheck => {
    const newMatches = latest.justPressed.filter((b) => pool.includes(b));
    if (newMatches.length >= 2) {
      if (!exactPair || (newMatches.includes(exactPair[0]) && newMatches.includes(exactPair[1]))) {
        return { matched: true, usedNegativeEdge: false, isOD: tag !== 'PARRY', triggerButton: tag };
      }
    }

    if (newMatches.length >= 1) {
      const currentBtn = newMatches[0];
      // Look back within OD sync window for a second distinct newly-pressed button in pool
      const minIdx = Math.max(0, buffer.length - 1 - odWindow);
      for (let i = buffer.length - 1; i >= minIdx; i--) {
        const f = buffer[i];
        for (const other of f.justPressed) {
          if (other !== currentBtn && pool.includes(other)) {
            if (!exactPair || (pool.includes(currentBtn) && pool.includes(other))) {
              return {
                matched: true,
                usedNegativeEdge: false,
                isOD: tag !== 'PARRY',
                triggerButton: tag,
              };
            }
          }
        }
      }

      // Check if a second button was pressed slightly outside window (3..10F ago) for diagnostics
      const diagMinIdx = Math.max(0, buffer.length - 1 - 10);
      for (let i = buffer.length - 2; i >= diagMinIdx; i--) {
        const f = buffer[i];
        for (const other of f.justPressed) {
          if (other !== currentBtn && pool.includes(other)) {
            return {
              matched: false,
              usedNegativeEdge: false,
              isOD: false,
              desyncGapFrames: buffer.length - 1 - i,
            };
          }
        }
      }
    }

    // Negative Edge for OD (PP / KK only, not Parry)
    if (allowNegativeEdge && options.negativeEdgeEnabled && tag !== 'PARRY') {
      const relMatches = latest.justReleased.filter((b) => pool.includes(b));
      if (relMatches.length >= 2) {
        return { matched: true, usedNegativeEdge: true, isOD: true, triggerButton: tag };
      }
      if (relMatches.length === 1) {
        const relBtn = relMatches[0];
        const minIdx = Math.max(0, buffer.length - 1 - odWindow);
        for (let i = buffer.length - 2; i >= minIdx; i--) {
          if (buffer[i].justReleased.some((b) => b !== relBtn && pool.includes(b))) {
            return { matched: true, usedNegativeEdge: true, isOD: true, triggerButton: tag };
          }
        }
      }
    }

    return { matched: false, usedNegativeEdge: false, isOD: false };
  };

  if (req === 'PP') {
    return checkDualButtons(PUNCH_BUTTONS, null, 'PP');
  }
  if (req === 'KK') {
    return checkDualButtons(KICK_BUTTONS, null, 'KK');
  }
  if (req === 'PARRY') {
    return checkDualButtons(['MP', 'MK'], ['MP', 'MK'], 'PARRY');
  }

  const matchesSingle = (b: AttackButton): boolean => {
    if (req === 'P') return isPunch(b);
    if (req === 'K') return isKick(b);
    return b === req;
  };

  // Rising edge first
  const pressedMatch = latest.justPressed.find(matchesSingle);
  if (pressedMatch) {
    // Also detect if user pressed OD (2P/2K) even when only P/K was requested
    const dualOd =
      (req === 'P' && checkDualButtons(PUNCH_BUTTONS, null, 'PP').matched) ||
      (req === 'K' && checkDualButtons(KICK_BUTTONS, null, 'KK').matched);
    return {
      matched: true,
      usedNegativeEdge: false,
      isOD: dualOd,
      triggerButton: dualOd ? (req === 'P' ? 'PP' : 'KK') : pressedMatch,
    };
  }

  // Negative Edge (button release)
  if (allowNegativeEdge && options.negativeEdgeEnabled) {
    const releasedMatch = latest.justReleased.find(matchesSingle);
    if (releasedMatch) {
      return {
        matched: true,
        usedNegativeEdge: true,
        isOD: false,
        triggerButton: releasedMatch,
      };
    }
  }

  return { matched: false, usedNegativeEdge: false, isOD: false };
}

/**
 * Computes current live back-charge and down-charge counters from the rolling frame buffer.
 */
export function computeChargeStatus(
  buffer: FrameInput[],
  targetFrames: number = SF6_TIMING.CHARGE_DEFAULT_FRAMES
): LiveChargeStatus {
  let backFrames = 0;
  for (let i = buffer.length - 1; i >= 0; i--) {
    if (isBackDir(buffer[i].dir)) backFrames++;
    else break;
  }

  let downFrames = 0;
  for (let i = buffer.length - 1; i >= 0; i--) {
    if (isDownDir(buffer[i].dir)) downFrames++;
    else break;
  }

  return {
    backFrames,
    downFrames,
    targetFrames,
    backReady: backFrames >= targetFrames,
    downReady: downFrames >= targetFrames,
  };
}

export interface ChargeScanResult {
  found: boolean;
  heldFrames: number;
  releaseGapFrames: number;
  chargeEndIdx: number;
}

/**
 * Scans backwards from `beforeIdx` to find the most recent continuous charge hold
 * (predicate e.g. isBackDir or isDownDir) and how many frames elapsed since releasing it.
 */
export function scanRecentCharge(
  buffer: FrameInput[],
  beforeIdx: number,
  predicate: (d: Direction) => boolean,
  maxSearchBack = 25
): ChargeScanResult {
  const startSearch = Math.min(beforeIdx, buffer.length - 1);
  let chargeEndIdx = -1;
  for (let i = startSearch; i >= Math.max(0, startSearch - maxSearchBack); i--) {
    if (predicate(buffer[i].dir)) {
      chargeEndIdx = i;
      break;
    }
  }

  if (chargeEndIdx === -1) {
    return { found: false, heldFrames: 0, releaseGapFrames: 999, chargeEndIdx: -1 };
  }

  let heldFrames = 0;
  for (let i = chargeEndIdx; i >= 0; i--) {
    if (predicate(buffer[i].dir)) heldFrames++;
    else break;
  }

  return {
    found: true,
    heldFrames,
    releaseGapFrames: startSearch - chargeEndIdx,
    chargeEndIdx,
  };
}

interface SequenceMatch {
  matched: boolean;
  indices: number[]; // matched frame indices in buffer
  startFrame: number;
  endFrame: number;
  strayInputs: number;
}

/**
 * Matches a sequence of direction predicates backwards from `endIdx` within SF6 step & button windows.
 */
function matchDirectionSequence(
  buffer: FrameInput[],
  endIdx: number,
  steps: Array<(d: Direction) => boolean>,
  maxStepGap: number,
  maxPostGap: number,
  maxTotalFrames?: number
): SequenceMatch {
  if (buffer.length === 0 || endIdx < 0 || steps.length === 0) {
    return { matched: false, indices: [], startFrame: 0, endFrame: 0, strayInputs: 0 };
  }

  const matchedIndices: number[] = new Array(steps.length).fill(-1);

  // Match last step within maxPostGap of endIdx
  const lastStep = steps[steps.length - 1];
  let cursor = -1;
  const minLast = Math.max(0, endIdx - maxPostGap);
  for (let i = endIdx; i >= minLast; i--) {
    if (lastStep(buffer[i].dir)) {
      cursor = i;
      break;
    }
  }
  if (cursor === -1) {
    return { matched: false, indices: [], startFrame: 0, endFrame: 0, strayInputs: 0 };
  }
  matchedIndices[steps.length - 1] = cursor;

  // Match preceding steps backwards
  for (let s = steps.length - 2; s >= 0; s--) {
    // Move to the earliest contiguous frame of the current step, or just step back from cursor - 1
    let searchFrom = cursor - 1;
    // Allow staying within maxStepGap frames before the *start* of the next step's press
    // (In SF6, holding `3` for 5 frames then `6` still counts from when `6` began!)
    let holdStart = cursor;
    while (holdStart > 0 && buffer[holdStart - 1].dir === buffer[cursor].dir) {
      holdStart--;
    }
    searchFrom = holdStart - 1;

    const minSearch = Math.max(0, holdStart - maxStepGap);
    let found = -1;
    for (let i = searchFrom; i >= minSearch; i--) {
      if (steps[s](buffer[i].dir)) {
        found = i;
        break;
      }
    }
    if (found === -1) {
      return { matched: false, indices: [], startFrame: 0, endFrame: 0, strayInputs: 0 };
    }
    matchedIndices[s] = found;
    cursor = found;
  }

  // Find true start frame (start of the first step's contiguous hold, capped reasonably)
  let firstIdx = matchedIndices[0];
  const firstDir = buffer[firstIdx].dir;
  let holdLen = 0;
  while (firstIdx > 0 && buffer[firstIdx - 1].dir === firstDir && holdLen < 8) {
    firstIdx--;
    holdLen++;
  }

  const startFrame = buffer[matchedIndices[0]].frameIndex;
  const endFrame = buffer[endIdx].frameIndex;

  if (maxTotalFrames !== undefined && endFrame - startFrame > maxTotalFrames) {
    return { matched: false, indices: [], startFrame, endFrame, strayInputs: 0 };
  }

  // Count stray distinct direction transitions between matchedIndices[0] and endIdx
  const expectedDirs = new Set<Direction>();
  for (const idx of matchedIndices) {
    expectedDirs.add(buffer[idx].dir);
  }
  let strayInputs = 0;
  let prevD: Direction | null = null;
  for (let i = matchedIndices[0]; i <= endIdx; i++) {
    const d = buffer[i].dir;
    if (d !== prevD) {
      if (!expectedDirs.has(d)) {
        strayInputs++;
      }
      prevD = d;
    }
  }

  return {
    matched: true,
    indices: matchedIndices,
    startFrame,
    endFrame,
    strayInputs,
  };
}

/**
 * Checks SF6 anti-DP rule: if player pressed Back (4) between the initial `6` of a DP
 * and the final `6` of a `236`, SF6 suppresses `623` in favor of `236` (the 41236 half-circle trick!).
 */
function hasBackInterruptBetween(buffer: FrameInput[], fromIdx: number, toIdx: number): boolean {
  for (let i = fromIdx + 1; i < toIdx; i++) {
    if (buffer[i].dir === 4) return true;
  }
  return false;
}

/**
 * Evaluates whether a specific motion's directional component is satisfied at `endIdx`.
 */
export function matchMotionDirections(
  buffer: FrameInput[],
  motion: MotionType,
  options: ParseOptions,
  endIdx: number = buffer.length - 1
): Omit<MotionMatchResult, 'usedNegativeEdge' | 'isOD' | 'triggerButton'> {
  const empty = {
    matched: false,
    motion,
    startFrame: 0,
    endFrame: 0,
    totalFrames: 0,
    usedShortcut: false,
    strayInputs: 0,
  };

  if (buffer.length === 0 || endIdx < 0) return empty;

  const isStrict = options.strictness === 'strict_clean';
  const stepGap = isStrict ? SF6_TIMING.STEP_MAX_GAP_STRICT : SF6_TIMING.STEP_MAX_GAP_NATIVE;
  const postGap = isStrict
    ? SF6_TIMING.BUTTON_AFTER_MOTION_STRICT
    : SF6_TIMING.BUTTON_AFTER_MOTION_NATIVE;

  const exact = (target: Direction) => (d: Direction) => d === target;

  switch (motion) {
    case '236': {
      const m = matchDirectionSequence(buffer, endIdx, [exact(2), exact(3), exact(6)], stepGap, postGap);
      if (!m.matched) return empty;
      if (isStrict && m.strayInputs > 0) return empty;
      return {
        matched: true,
        motion,
        startFrame: m.startFrame,
        endFrame: m.endFrame,
        totalFrames: Math.max(1, m.endFrame - m.startFrame + 1),
        usedShortcut: false,
        strayInputs: m.strayInputs,
      };
    }

    case '214': {
      const m = matchDirectionSequence(buffer, endIdx, [exact(2), exact(1), exact(4)], stepGap, postGap);
      if (!m.matched) return empty;
      if (isStrict && m.strayInputs > 0) return empty;
      return {
        matched: true,
        motion,
        startFrame: m.startFrame,
        endFrame: m.endFrame,
        totalFrames: Math.max(1, m.endFrame - m.startFrame + 1),
        usedShortcut: false,
        strayInputs: m.strayInputs,
      };
    }

    case '623': {
      // 1. Canonical 6 -> 2 -> 3 (note: 6323 or 6236 naturally satisfies this!)
      const canonical = matchDirectionSequence(
        buffer,
        endIdx,
        [exact(6), exact(2), exact(3)],
        stepGap,
        postGap
      );
      if (canonical.matched) {
        // SF6 41236 anti-DP rule: if user deliberately pressed 4 between initial 6 and 236,
        // and finished on 6 (not 3), SF6 treats it as 236 rather than 623!
        const interruptedByBack = hasBackInterruptBetween(
          buffer,
          canonical.indices[0],
          canonical.indices[1]
        );
        const endedOn6 = buffer[endIdx].dir === 6;
        if (!interruptedByBack || !endedOn6) {
          // For 6236 or 6323, 6 and 3 are expected transitions, don't penalize 6/3
          const allowed = new Set<Direction>([6, 2, 3]);
          let cleanStray = 0;
          let prevD: Direction | null = null;
          for (let i = canonical.indices[0]; i <= endIdx; i++) {
            const d = buffer[i].dir;
            if (d !== prevD) {
              if (!allowed.has(d)) cleanStray++;
              prevD = d;
            }
          }
          if (!isStrict || cleanStray === 0) {
            return {
              matched: true,
              motion,
              startFrame: canonical.startFrame,
              endFrame: canonical.endFrame,
              totalFrames: Math.max(1, canonical.endFrame - canonical.startFrame + 1),
              usedShortcut: false,
              strayInputs: cleanStray,
            };
          }
        }
      }

      if (isStrict) return empty;

      // 2. SF6 Native Shortcuts for 623 DP: 323, 313, 636
      const shortcuts: Array<{ seq: Direction[]; label: string }> = [
        { seq: [3, 2, 3], label: 'SF6 蹲升龙捷径 (323)' },
        { seq: [3, 1, 3], label: 'SF6 蹲防升龙捷径 (313)' },
        { seq: [6, 3, 6], label: 'SF6 前升龙捷径 (636)' },
      ];
      for (const sc of shortcuts) {
        const sm = matchDirectionSequence(
          buffer,
          endIdx,
          sc.seq.map(exact),
          stepGap,
          postGap
        );
        if (sm.matched) {
          // Suppress DP shortcut if Back (4) explicitly interrupted the sequence before finishing on 6 (41236 anti-DP rule)
          const interruptedByBack = hasBackInterruptBetween(
            buffer,
            sm.indices[0],
            sm.indices[sm.indices.length - 1]
          );
          if (interruptedByBack && buffer[endIdx].dir === 6) {
            continue;
          }
          return {
            matched: true,
            motion,
            startFrame: sm.startFrame,
            endFrame: sm.endFrame,
            totalFrames: Math.max(1, sm.endFrame - sm.startFrame + 1),
            usedShortcut: true,
            shortcutLabel: sc.label,
            strayInputs: sm.strayInputs,
          };
        }
      }
      return empty;
    }

    case '421': {
      const canonical = matchDirectionSequence(
        buffer,
        endIdx,
        [exact(4), exact(2), exact(1)],
        stepGap,
        postGap
      );
      if (canonical.matched) {
        const allowed = new Set<Direction>([4, 2, 1]);
        let cleanStray = 0;
        let prevD: Direction | null = null;
        for (let i = canonical.indices[0]; i <= endIdx; i++) {
          const d = buffer[i].dir;
          if (d !== prevD) {
            if (!allowed.has(d)) cleanStray++;
            prevD = d;
          }
        }
        if (!isStrict || cleanStray === 0) {
          return {
            matched: true,
            motion,
            startFrame: canonical.startFrame,
            endFrame: canonical.endFrame,
            totalFrames: Math.max(1, canonical.endFrame - canonical.startFrame + 1),
            usedShortcut: false,
            strayInputs: cleanStray,
          };
        }
      }

      if (isStrict) return empty;

      const revShortcuts: Array<{ seq: Direction[]; label: string }> = [
        { seq: [1, 2, 1], label: 'SF6 反升龙捷径 (121)' },
        { seq: [1, 3, 1], label: 'SF6 反升龙捷径 (131)' },
        { seq: [4, 1, 4], label: 'SF6 反升龙捷径 (414)' },
      ];
      for (const sc of revShortcuts) {
        const sm = matchDirectionSequence(
          buffer,
          endIdx,
          sc.seq.map(exact),
          stepGap,
          postGap
        );
        if (sm.matched) {
          return {
            matched: true,
            motion,
            startFrame: sm.startFrame,
            endFrame: sm.endFrame,
            totalFrames: Math.max(1, sm.endFrame - sm.startFrame + 1),
            usedShortcut: true,
            shortcutLabel: sc.label,
            strayInputs: sm.strayInputs,
          };
        }
      }
      return empty;
    }

    case '22': {
      const gap = isStrict
        ? SF6_TIMING.DOUBLE_DOWN_MAX_GAP_STRICT
        : SF6_TIMING.DOUBLE_DOWN_MAX_GAP_NATIVE;
      const steps = isStrict
        ? [exact(2), exact(5), exact(2)]
        : [isDownDir, (d: Direction) => !isDownDir(d), isDownDir];
      const m = matchDirectionSequence(buffer, endIdx, steps, gap, postGap);
      if (!m.matched) return empty;
      if (isStrict && m.strayInputs > 0) return empty;
      return {
        matched: true,
        motion,
        startFrame: m.startFrame,
        endFrame: m.endFrame,
        totalFrames: Math.max(1, m.endFrame - m.startFrame + 1),
        usedShortcut: false,
        strayInputs: m.strayInputs,
      };
    }

    case '236236': {
      const totalMax = isStrict
        ? SF6_TIMING.SUPER_TOTAL_WINDOW_STRICT
        : SF6_TIMING.SUPER_TOTAL_WINDOW_NATIVE;
      const canonical = matchDirectionSequence(
        buffer,
        endIdx,
        [exact(2), exact(3), exact(6), exact(2), exact(3), exact(6)],
        stepGap,
        postGap,
        totalMax
      );
      if (canonical.matched) {
        // Neutral 5 between first 6 and second 2 is completely normal on Stick/Hitbox!
        const allowed = new Set<Direction>([2, 3, 6, 5]);
        let cleanStray = 0;
        let prevD: Direction | null = null;
        for (let i = canonical.indices[0]; i <= endIdx; i++) {
          const d = buffer[i].dir;
          if (d !== prevD) {
            if (!allowed.has(d)) cleanStray++;
            prevD = d;
          }
        }
        if (!isStrict || cleanStray === 0) {
          return {
            matched: true,
            motion,
            startFrame: canonical.startFrame,
            endFrame: canonical.endFrame,
            totalFrames: Math.max(1, canonical.endFrame - canonical.startFrame + 1),
            usedShortcut: false,
            strayInputs: cleanStray,
          };
        }
      }

      if (isStrict) return empty;

      // SF6 Native Super Shortcuts: 23623 (button pressed on second 3) or 23626 (missed second 3)
      const saShortcuts: Array<{ seq: Direction[]; label: string }> = [
        { seq: [2, 3, 6, 2, 3], label: 'SF6 超杀省招捷径 (23623)' },
        { seq: [2, 3, 6, 2, 6], label: 'SF6 超杀宽松判定 (23626)' },
      ];
      for (const sc of saShortcuts) {
        const sm = matchDirectionSequence(
          buffer,
          endIdx,
          sc.seq.map(exact),
          stepGap,
          postGap,
          totalMax
        );
        if (sm.matched) {
          return {
            matched: true,
            motion,
            startFrame: sm.startFrame,
            endFrame: sm.endFrame,
            totalFrames: Math.max(1, sm.endFrame - sm.startFrame + 1),
            usedShortcut: true,
            shortcutLabel: sc.label,
            strayInputs: sm.strayInputs,
          };
        }
      }
      return empty;
    }

    case '214214': {
      const totalMax = isStrict
        ? SF6_TIMING.SUPER_TOTAL_WINDOW_STRICT
        : SF6_TIMING.SUPER_TOTAL_WINDOW_NATIVE;
      const canonical = matchDirectionSequence(
        buffer,
        endIdx,
        [exact(2), exact(1), exact(4), exact(2), exact(1), exact(4)],
        stepGap,
        postGap,
        totalMax
      );
      if (canonical.matched) {
        const allowed = new Set<Direction>([2, 1, 4, 5]);
        let cleanStray = 0;
        let prevD: Direction | null = null;
        for (let i = canonical.indices[0]; i <= endIdx; i++) {
          const d = buffer[i].dir;
          if (d !== prevD) {
            if (!allowed.has(d)) cleanStray++;
            prevD = d;
          }
        }
        if (!isStrict || cleanStray === 0) {
          return {
            matched: true,
            motion,
            startFrame: canonical.startFrame,
            endFrame: canonical.endFrame,
            totalFrames: Math.max(1, canonical.endFrame - canonical.startFrame + 1),
            usedShortcut: false,
            strayInputs: cleanStray,
          };
        }
      }

      if (isStrict) return empty;

      const saShortcuts: Array<{ seq: Direction[]; label: string }> = [
        { seq: [2, 1, 4, 2, 1], label: 'SF6 超杀省招捷径 (21421)' },
        { seq: [2, 1, 4, 2, 4], label: 'SF6 超杀宽松判定 (21424)' },
      ];
      for (const sc of saShortcuts) {
        const sm = matchDirectionSequence(
          buffer,
          endIdx,
          sc.seq.map(exact),
          stepGap,
          postGap,
          totalMax
        );
        if (sm.matched) {
          return {
            matched: true,
            motion,
            startFrame: sm.startFrame,
            endFrame: sm.endFrame,
            totalFrames: Math.max(1, sm.endFrame - sm.startFrame + 1),
            usedShortcut: true,
            shortcutLabel: sc.label,
            strayInputs: sm.strayInputs,
          };
        }
      }
      return empty;
    }

    case 'charge_46': {
      const reqCharge = options.chargeFrames ?? SF6_TIMING.CHARGE_DEFAULT_FRAMES;
      const grace = isStrict
        ? SF6_TIMING.CHARGE_RELEASE_GRACE_STRICT
        : SF6_TIMING.CHARGE_RELEASE_GRACE_NATIVE;

      // Must end with forward (exact 6 in strict, or any forward 3/6/9 in SF6 native) within postGap
      const forwardPred = isStrict ? exact(6) : isForwardDir;
      let fwdIdx = -1;
      for (let i = endIdx; i >= Math.max(0, endIdx - postGap); i--) {
        if (forwardPred(buffer[i].dir)) {
          fwdIdx = i;
          break;
        }
      }
      if (fwdIdx === -1) return empty;

      const charge = scanRecentCharge(buffer, fwdIdx - 1, isBackDir, grace + 4);
      if (!charge.found || charge.heldFrames < reqCharge) return empty;
      if (endIdx - charge.chargeEndIdx > grace) return empty;

      const stray = Math.max(0, fwdIdx - charge.chargeEndIdx - 2);
      return {
        matched: true,
        motion,
        startFrame: buffer[charge.chargeEndIdx].frameIndex,
        endFrame: buffer[endIdx].frameIndex,
        totalFrames: Math.max(1, endIdx - charge.chargeEndIdx + 1),
        usedShortcut: false,
        strayInputs: stray,
        chargeFramesHeld: charge.heldFrames,
      };
    }

    case 'charge_28': {
      const reqCharge = options.chargeFrames ?? SF6_TIMING.CHARGE_DEFAULT_FRAMES;
      const grace = isStrict
        ? SF6_TIMING.CHARGE_RELEASE_GRACE_STRICT
        : SF6_TIMING.CHARGE_RELEASE_GRACE_NATIVE;

      const upPred = isStrict ? exact(8) : isUpDir;
      let upIdx = -1;
      for (let i = endIdx; i >= Math.max(0, endIdx - postGap); i--) {
        if (upPred(buffer[i].dir)) {
          upIdx = i;
          break;
        }
      }
      if (upIdx === -1) return empty;

      const charge = scanRecentCharge(buffer, upIdx - 1, isDownDir, grace + 4);
      if (!charge.found || charge.heldFrames < reqCharge) return empty;
      if (endIdx - charge.chargeEndIdx > grace) return empty;

      const stray = Math.max(0, upIdx - charge.chargeEndIdx - 2);
      return {
        matched: true,
        motion,
        startFrame: buffer[charge.chargeEndIdx].frameIndex,
        endFrame: buffer[endIdx].frameIndex,
        totalFrames: Math.max(1, endIdx - charge.chargeEndIdx + 1),
        usedShortcut: false,
        strayInputs: stray,
        chargeFramesHeld: charge.heldFrames,
      };
    }

    case 'charge_4646': {
      const reqCharge = options.chargeFrames ?? SF6_TIMING.CHARGE_DEFAULT_FRAMES;
      const fwdPred = isStrict ? exact(6) : isForwardDir;
      const backPred = isStrict ? exact(4) : isBackDir;
      const tail = matchDirectionSequence(
        buffer,
        endIdx,
        [fwdPred, backPred, fwdPred],
        stepGap + 2,
        postGap,
        28
      );
      if (!tail.matched) return empty;

      const grace = isStrict ? 10 : 14;
      const charge = scanRecentCharge(buffer, tail.indices[0] - 1, isBackDir, grace + 4);
      if (!charge.found || charge.heldFrames < reqCharge) return empty;
      if (tail.indices[0] - charge.chargeEndIdx > grace) return empty;

      return {
        matched: true,
        motion,
        startFrame: buffer[charge.chargeEndIdx].frameIndex,
        endFrame: buffer[endIdx].frameIndex,
        totalFrames: Math.max(1, endIdx - charge.chargeEndIdx + 1),
        usedShortcut: false,
        strayInputs: tail.strayInputs,
        chargeFramesHeld: charge.heldFrames,
      };
    }

    case '360': {
      const win = isStrict ? SF6_TIMING.SPD_360_WINDOW_STRICT : SF6_TIMING.SPD_360_WINDOW_NATIVE;
      const fromIdx = Math.max(0, endIdx - win);
      let hasL = false;
      let hasR = false;
      let hasU = false;
      let hasD = false;
      let firstCardinalIdx = -1;
      const distinctNonNeutral = new Set<Direction>();

      for (let i = fromIdx; i <= endIdx; i++) {
        const d = buffer[i].dir;
        if (d === 5) continue;
        distinctNonNeutral.add(d);
        if (firstCardinalIdx === -1) firstCardinalIdx = i;
        if (isBackDir(d)) hasL = true;
        if (isForwardDir(d)) hasR = true;
        if (isUpDir(d)) hasU = true;
        if (isDownDir(d)) hasD = true;
      }

      if (hasL && hasR && hasU && hasD && (!isStrict || distinctNonNeutral.size >= 5)) {
        const isMinimal270 = distinctNonNeutral.size <= 4;
        return {
          matched: true,
          motion,
          startFrame: buffer[firstCardinalIdx].frameIndex,
          endFrame: buffer[endIdx].frameIndex,
          totalFrames: Math.max(1, buffer[endIdx].frameIndex - buffer[firstCardinalIdx].frameIndex + 1),
          usedShortcut: isMinimal270,
          shortcutLabel: isMinimal270 ? 'SF6 270° 四向简化一圈投' : undefined,
          strayInputs: 0,
        };
      }
      return empty;
    }

    case '720': {
      const win = isStrict ? SF6_TIMING.SPD_720_WINDOW_STRICT : SF6_TIMING.SPD_720_WINDOW_NATIVE;
      const fromIdx = Math.max(0, endIdx - win);
      // Count completed 4-cardinal cycles within the window
      let cycles = 0;
      let hasL = false;
      let hasR = false;
      let hasU = false;
      let hasD = false;
      let secondHalfCardinals = 0;
      let firstIdx = -1;

      for (let i = fromIdx; i <= endIdx; i++) {
        const d = buffer[i].dir;
        if (d === 5) continue;
        if (firstIdx === -1) firstIdx = i;
        if (isBackDir(d)) hasL = true;
        if (isForwardDir(d)) hasR = true;
        if (isUpDir(d)) hasU = true;
        if (isDownDir(d)) hasD = true;

        if (hasL && hasR && hasU && hasD) {
          cycles++;
          hasL = false;
          hasR = false;
          hasU = false;
          hasD = false;
        }
      }
      secondHalfCardinals = (hasL ? 1 : 0) + (hasR ? 1 : 0) + (hasU ? 1 : 0) + (hasD ? 1 : 0);

      // SF6 720 accepts 1.75 rotations (1 full 4-cardinal cycle + 3 cardinals = ~540°-630°!) in native mode,
      // and requires 2 full cycles in strict mode.
      const neededSecond = isStrict ? 4 : 3;
      const ok = cycles >= 2 || (cycles === 1 && secondHalfCardinals >= neededSecond);
      if (ok && firstIdx !== -1) {
        const isSimplified = cycles < 2;
        return {
          matched: true,
          motion,
          startFrame: buffer[firstIdx].frameIndex,
          endFrame: buffer[endIdx].frameIndex,
          totalFrames: Math.max(1, buffer[endIdx].frameIndex - buffer[firstIdx].frameIndex + 1),
          usedShortcut: isSimplified,
          shortcutLabel: isSimplified ? 'SF6 540°+ 简化两圈投' : undefined,
          strayInputs: 0,
        };
      }
      return empty;
    }

    case '66': {
      // Must have JUST entered `6` on endIdx
      if (buffer[endIdx].dir !== 6) return empty;
      if (endIdx > 0 && buffer[endIdx - 1].dir === 6) return empty;
      const gap = isStrict ? SF6_TIMING.DASH_MAX_GAP_STRICT : SF6_TIMING.DASH_MAX_GAP_NATIVE;
      const steps = isStrict
        ? [exact(6), exact(5), exact(6)]
        : [exact(6), (d: Direction) => d !== 6, exact(6)];
      const m = matchDirectionSequence(buffer, endIdx, steps, gap, 0);
      if (!m.matched) return empty;
      if (isStrict && m.strayInputs > 0) return empty;
      return {
        matched: true,
        motion,
        startFrame: m.startFrame,
        endFrame: m.endFrame,
        totalFrames: Math.max(1, m.endFrame - m.startFrame + 1),
        usedShortcut: false,
        strayInputs: m.strayInputs,
      };
    }

    case '44': {
      if (buffer[endIdx].dir !== 4) return empty;
      if (endIdx > 0 && buffer[endIdx - 1].dir === 4) return empty;
      const gap = isStrict ? SF6_TIMING.DASH_MAX_GAP_STRICT : SF6_TIMING.DASH_MAX_GAP_NATIVE;
      const steps = isStrict
        ? [exact(4), exact(5), exact(4)]
        : [exact(4), (d: Direction) => d !== 4, exact(4)];
      const m = matchDirectionSequence(buffer, endIdx, steps, gap, 0);
      if (!m.matched) return empty;
      if (isStrict && m.strayInputs > 0) return empty;
      return {
        matched: true,
        motion,
        startFrame: m.startFrame,
        endFrame: m.endFrame,
        totalFrames: Math.max(1, m.endFrame - m.startFrame + 1),
        usedShortcut: false,
        strayInputs: m.strayInputs,
      };
    }
  }
}

/**
 * Full motion + button evaluation at the latest frame in `buffer`.
 */
export function evaluateMotionWithButton(
  buffer: FrameInput[],
  motion: MotionType,
  buttonReq: ButtonRequirement,
  options: ParseOptions
): MotionMatchResult {
  const btnCheck = checkButtonTrigger(
    buffer,
    buttonReq,
    options,
    motion !== '66' && motion !== '44'
  );
  if (!btnCheck.matched) {
    return {
      matched: false,
      motion,
      startFrame: 0,
      endFrame: 0,
      totalFrames: 0,
      usedShortcut: false,
      usedNegativeEdge: false,
      isOD: false,
      strayInputs: 0,
    };
  }

  const dirMatch = matchMotionDirections(buffer, motion, options, buffer.length - 1);
  return {
    ...dirMatch,
    usedNegativeEdge: btnCheck.usedNegativeEdge,
    isOD: btnCheck.isOD,
    triggerButton: btnCheck.triggerButton,
  };
}

/**
 * Helper used to detect what motion SF6 would prioritize on a button press
 * (e.g., detecting when a player accidentally triggers 623 DP while trying 236 Fireball!).
 */
export function detectHighestPrioritySF6Special(
  buffer: FrameInput[],
  buttonReq: ButtonRequirement,
  options: ParseOptions
): MotionMatchResult | null {
  const priorityOrder: MotionType[] = [
    '720',
    '236236',
    '214214',
    'charge_4646',
    '360',
    '623',
    '421',
    'charge_46',
    'charge_28',
    '236',
    '214',
    '22',
  ];

  for (const m of priorityOrder) {
    const res = evaluateMotionWithButton(buffer, m, buttonReq, options);
    if (res.matched) return res;
  }
  return null;
}
