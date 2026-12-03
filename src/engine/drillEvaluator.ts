import type {
  AirDrillConfig,
  AttackButton,
  AttemptGrade,
  AttemptResult,
  ButtonRequirement,
  Direction,
  DrillSpec,
  FacingSide,
  FrameInput,
  LiveCancelStatus,
  LiveChargeStatus,
  LiveJumpStatus,
  MotionMatchResult,
  MotionType,
  NormalSpec,
  TrainerSettings,
} from '../types/sf6';
import {
  checkButtonTrigger,
  computeChargeStatus,
  evaluateMotionWithButton,
  isBackDir,
  isDownDir,
  isForwardDir,
  isKick,
  isPunch,
  isUpDir,
  matchMotionDirections,
  scanRecentCharge,
  SF6_TIMING,
  type ParseOptions,
} from './motionParser';
import { DIRECTION_LABELS_ZH } from './socd';

interface PendingDualButton {
  firstButton: AttackButton;
  firstFrameIndex: number;
  framesRemaining: number;
}

interface ActiveCancelWindow {
  starterFrameIndex: number;
  starterLabel: string;
  windowFrames: number;
  /** Whether the starter itself already provided the first 236/214 for SA3 shared-motion cancel */
  sharedMotion?: '236' | '214';
}

interface PendingLateCancelCheck {
  starterFrameIndex: number;
  starterLabel: string;
  windowFrames: number;
  expiresAtFrame: number;
  sharedMotion?: '236' | '214';
}

interface ActiveJumpState {
  startFrameIndex: number;
  jumpDir: 7 | 8 | 9;
  totalJumpFrames: number;
  jumpStartupFrames: number;
  minAirFrames: number;
  lowAirMaxFrames?: number;
  tkMatch: Omit<MotionMatchResult, 'usedNegativeEdge' | 'isOD' | 'triggerButton'> | null;
  tkExpiresAtFrame: number;
}

export interface EvaluatorTickOutput {
  result: AttemptResult | null;
  chargeStatus: LiveChargeStatus;
  cancelStatus: LiveCancelStatus;
  jumpStatus: LiveJumpStatus;
  walkForwardFrames: number;
  walkForwardReady: boolean;
  /** Non-scoring live hint (e.g. "前走已就绪，请搓 236P") */
  liveHint: string | null;
}

const DEFAULT_AIR_CONFIG: AirDrillConfig = {
  totalJumpFrames: 45,
  jumpStartupFrames: 4,
  minAirFrames: 7,
  lowAirMaxFrames: 16,
  requireLowAir: false,
  jumpDirection: 'any',
  allowTigerKnee: true,
};

/**
 * Stateful per-frame SF6 Drill Evaluator.
 * Processes 60Hz FrameInputs against the currently selected DrillSpec,
 * emits AttemptResults with detailed failure diagnostics, and exposes live gauges
 * (charge bar, cancel window bar, 45F jump-arc height bar, walk-forward readiness).
 */
export class DrillEvaluator {
  private buffer: FrameInput[] = [];
  private readonly maxBufferFrames = 140;

  private pendingDual: PendingDualButton | null = null;
  private activeCancel: ActiveCancelWindow | null = null;
  private lateCancelWatch: PendingLateCancelCheck | null = null;
  private activeJump: ActiveJumpState | null = null;
  private lastLandedFrameIndex = -999;
  private prevDirWasUp = false;
  private walkForwardFrames = 0;
  private lastWalkReadyFrame = -999;
  private lastTriggerFrame = -999;
  private attemptCounter = 0;

  public reset(): void {
    this.buffer = [];
    this.pendingDual = null;
    this.activeCancel = null;
    this.lateCancelWatch = null;
    this.activeJump = null;
    this.lastLandedFrameIndex = -999;
    this.prevDirWasUp = false;
    this.walkForwardFrames = 0;
    this.lastWalkReadyFrame = -999;
    this.lastTriggerFrame = -999;
  }

  public getBuffer(): FrameInput[] {
    return this.buffer;
  }

  private nextAttemptId(): string {
    this.attemptCounter += 1;
    return `att-${Date.now()}-${this.attemptCounter}`;
  }

  private getParseOptions(settings: TrainerSettings, drill: DrillSpec): ParseOptions {
    return {
      strictness: settings.strictness,
      negativeEdgeEnabled: settings.negativeEdgeEnabled,
      chargeFrames: drill.chargeFrames ?? SF6_TIMING.CHARGE_DEFAULT_FRAMES,
    };
  }

  public processFrame(
    frame: FrameInput,
    drill: DrillSpec,
    settings: TrainerSettings,
    side: FacingSide
  ): EvaluatorTickOutput {
    this.buffer.push(frame);
    if (this.buffer.length > this.maxBufferFrames) {
      this.buffer.shift();
    }

    const options = this.getParseOptions(settings, drill);
    const targetCharge = drill.chargeFrames ?? SF6_TIMING.CHARGE_DEFAULT_FRAMES;
    const chargeStatus = computeChargeStatus(this.buffer, targetCharge);

    // Track walk-forward counter (for anti-misinput drill)
    if (frame.dir === 6) {
      this.walkForwardFrames += 1;
      const reqWalk = drill.walkForwardFrames ?? 10;
      if (this.walkForwardFrames >= reqWalk) {
        this.lastWalkReadyFrame = frame.frameIndex;
      }
    } else {
      this.walkForwardFrames = 0;
    }

    const reqWalk = drill.walkForwardFrames ?? 10;
    const walkForwardReady =
      this.walkForwardFrames >= reqWalk || frame.frameIndex - this.lastWalkReadyFrame <= 18;

    const isAirDrill = drill.kind === 'air_special' || drill.kind === 'air_cancel';
    const airCfg = drill.airConfig ?? DEFAULT_AIR_CONFIG;

    // Update simulated 45F SF6 jump arc for air drills
    if (isAirDrill) {
      this.updateJumpArc(frame, drill, options, airCfg);
    } else {
      this.activeJump = null;
    }

    let result: AttemptResult | null = null;
    let liveHint: string | null = null;

    switch (drill.kind) {
      case 'motion':
        result = this.evalMotionDrill(frame, drill, options, side);
        break;
      case 'anti_misinput':
        result = this.evalAntiMisinputDrill(frame, drill, options, side, walkForwardReady);
        if (walkForwardReady && !result) {
          liveHint = '前走缓冲已就绪！立即输入 41236+P（或短暂回中接 236+P）防止串成升龙';
        }
        break;
      case 'air_special': {
        const airOut = this.evalAirSpecialDrill(frame, drill, options, side, airCfg);
        result = airOut.result;
        liveHint = airOut.hint;
        break;
      }
      case 'air_cancel': {
        const airOut = this.evalAirCancelDrill(frame, drill, options, side, airCfg);
        result = airOut.result;
        liveHint = airOut.hint;
        break;
      }
      case 'cancel_special':
        result = this.evalCancelSpecialDrill(frame, drill, options, side);
        break;
      case 'cancel_super_from_special':
        result = this.evalCancelSuperFromSpecialDrill(frame, drill, options, side);
        break;
      case 'raw_drive_rush':
        result = this.evalRawDriveRushDrill(frame, drill, options, side);
        break;
      case 'cancel_drive_rush':
        result = this.evalCancelDriveRushDrill(frame, drill, options, side);
        break;
    }

    this.prevDirWasUp = isUpDir(frame.dir);

    // Build live jump arc status for UI
    let jumpStatus: LiveJumpStatus = {
      airborne: false,
      jumpFrame: 0,
      totalJumpFrames: airCfg.totalJumpFrames,
      jumpStartupFrames: airCfg.jumpStartupFrames,
      minAirFrames: airCfg.minAirFrames,
      lowAirMaxFrames: airCfg.lowAirMaxFrames,
      jumpDir: null,
      heightNormalized: 0,
      tkBuffered: false,
    };

    if (this.activeJump) {
      const jf = frame.frameIndex - this.activeJump.startFrameIndex + 1;
      const airDuration = Math.max(
        1,
        this.activeJump.totalJumpFrames - this.activeJump.jumpStartupFrames
      );
      const airElapsed = Math.max(0, jf - this.activeJump.jumpStartupFrames);
      const t = Math.min(1, airElapsed / airDuration);
      const heightNorm = jf <= this.activeJump.jumpStartupFrames ? 0 : Math.sin(Math.PI * t);
      const tkStillValid =
        this.activeJump.tkMatch !== null && frame.frameIndex <= this.activeJump.tkExpiresAtFrame;

      jumpStatus = {
        airborne: jf > this.activeJump.jumpStartupFrames,
        jumpFrame: jf,
        totalJumpFrames: this.activeJump.totalJumpFrames,
        jumpStartupFrames: this.activeJump.jumpStartupFrames,
        minAirFrames: this.activeJump.minAirFrames,
        lowAirMaxFrames: this.activeJump.lowAirMaxFrames,
        jumpDir: this.activeJump.jumpDir,
        heightNormalized: heightNorm,
        tkBuffered: tkStillValid,
        tkMotionLabel: tkStillValid ? drill.motion : undefined,
      };
    }

    // Build live cancel window status for UI
    let cancelStatus: LiveCancelStatus = {
      active: false,
      starterLabel: '',
      elapsedFrames: 0,
      windowFrames: drill.cancelWindowFrames ?? 16,
    };

    if (this.activeCancel) {
      const elapsed = frame.frameIndex - this.activeCancel.starterFrameIndex;
      if (elapsed <= this.activeCancel.windowFrames) {
        cancelStatus = {
          active: true,
          starterLabel: this.activeCancel.starterLabel,
          elapsedFrames: elapsed,
          windowFrames: this.activeCancel.windowFrames,
        };
      } else {
        // Window expired — transition to late-cancel watch so if player finishes slightly late we diagnose it!
        this.lateCancelWatch = {
          starterFrameIndex: this.activeCancel.starterFrameIndex,
          starterLabel: this.activeCancel.starterLabel,
          windowFrames: this.activeCancel.windowFrames,
          expiresAtFrame: frame.frameIndex + 22,
          sharedMotion: this.activeCancel.sharedMotion,
        };
        this.activeCancel = null;
      }
    }

    if (this.lateCancelWatch && frame.frameIndex > this.lateCancelWatch.expiresAtFrame) {
      this.lateCancelWatch = null;
    }

    return {
      result,
      chargeStatus,
      cancelStatus,
      jumpStatus,
      walkForwardFrames: this.walkForwardFrames,
      walkForwardReady,
      liveHint,
    };
  }

  private matchesNormal(frame: FrameInput, spec: NormalSpec, strict: boolean): boolean {
    const btnOk = this.frameJustPressedMatches(frame, spec.button);
    if (!btnOk) return false;
    if (spec.dir === null) return true;
    if (strict) return frame.dir === spec.dir;
    // Native leniency: crouching normal (2) accepts 1, 2, 3; standing (5) accepts 4, 5, 6
    if (spec.dir === 2) return isDownDir(frame.dir);
    if (spec.dir === 5) return frame.dir === 4 || frame.dir === 5 || frame.dir === 6;
    return frame.dir === spec.dir;
  }

  private frameJustPressedMatches(frame: FrameInput, req: ButtonRequirement): boolean {
    if (req === 'NONE') return false;
    if (req === 'P') return frame.justPressed.some(isPunch);
    if (req === 'K') return frame.justPressed.some(isKick);
    if (req === 'PP') return frame.justPressed.filter(isPunch).length >= 2;
    if (req === 'KK') return frame.justPressed.filter(isKick).length >= 2;
    if (req === 'PARRY')
      return frame.pressed.includes('MP') && frame.pressed.includes('MK') &&
        (frame.justPressed.includes('MP') || frame.justPressed.includes('MK'));
    return frame.justPressed.includes(req);
  }

  private gradeFromMatch(m: MotionMatchResult): AttemptGrade {
    if (m.usedShortcut) return 'PASS_SHORTCUT';
    if (m.usedNegativeEdge) return 'PASS_NEG_EDGE';
    if (m.strayInputs === 0) return 'PERFECT';
    return 'CLEAN';
  }

  private buildSuccessResult(
    drill: DrillSpec,
    side: FacingSide,
    m: MotionMatchResult,
    extraHeadline?: string,
    extraDetails: string[] = [],
    cancelGapFrames?: number,
    airMeta?: { airFrame: number; airZoneLabel: string }
  ): AttemptResult {
    const grade = this.gradeFromMatch(m);
    const details: string[] = [...extraDetails];

    if (m.usedShortcut && m.shortcutLabel) {
      details.push(`触发了 ${m.shortcutLabel}`);
    }
    if (m.usedNegativeEdge) {
      details.push('通过 SF6 松键出招（Negative Edge）触发');
    }
    if (m.isOD) {
      details.push('成功判定为 OD 强化招式（双键同步）');
    }
    if (m.chargeFramesHeld !== undefined) {
      details.push(`蓄力时长 ${m.chargeFramesHeld}F（达标）`);
    }
    if (m.strayInputs > 0) {
      details.push(`包含 ${m.strayInputs} 个多余方向杂键，可继续精简手势`);
    } else if (!m.usedShortcut && !m.usedNegativeEdge) {
      details.push('零杂键、标准路径，帧数衔接干净利落！');
    }

    let headline = extraHeadline;
    if (!headline) {
      if (grade === 'PERFECT') headline = `完美纯净！耗时 ${m.totalFrames}F`;
      else if (grade === 'PASS_SHORTCUT') headline = `通过（${m.shortcutLabel ?? 'SF6 捷径'}）· ${m.totalFrames}F`;
      else if (grade === 'PASS_NEG_EDGE') headline = `通过（松键出招）· ${m.totalFrames}F`;
      else headline = `成功出招 · 耗时 ${m.totalFrames}F`;
    }

    return {
      id: this.nextAttemptId(),
      timestamp: Date.now(),
      drillId: drill.id,
      side,
      success: true,
      grade,
      totalFrames: m.totalFrames,
      usedShortcut: m.usedShortcut,
      shortcutLabel: m.shortcutLabel,
      usedNegativeEdge: m.usedNegativeEdge,
      isOD: m.isOD,
      strayInputs: m.strayInputs,
      chargeFramesHeld: m.chargeFramesHeld,
      cancelGapFrames,
      airFrame: airMeta?.airFrame,
      airZoneLabel: airMeta?.airZoneLabel,
      headline,
      details,
    };
  }

  // ==================== Simulated 45F SF6 Jump Arc & Air Mechanics ====================
  private updateJumpArc(
    frame: FrameInput,
    drill: DrillSpec,
    options: ParseOptions,
    airCfg: AirDrillConfig
  ): void {
    // Check if current jump has landed
    if (this.activeJump) {
      const jf = frame.frameIndex - this.activeJump.startFrameIndex + 1;
      if (jf > this.activeJump.totalJumpFrames) {
        this.activeJump = null;
        this.lastLandedFrameIndex = frame.frameIndex;
        // Landing cancels any unfinished air-to-air cancel window
        if (drill.kind === 'air_cancel') {
          this.activeCancel = null;
        }
      }
    }

    // Start new jump on rising edge of Up (7 / 8 / 9) while grounded
    if (!this.activeJump && isUpDir(frame.dir) && !this.prevDirWasUp) {
      const jumpDir = frame.dir as 7 | 8 | 9;
      let tkMatch: Omit<MotionMatchResult, 'usedNegativeEdge' | 'isOD' | 'triggerButton'> | null =
        null;

      if (airCfg.allowTigerKnee && drill.motion && this.buffer.length >= 2) {
        // Check right before the Up frame (and ignore up to 2 frames of neutral 5 transition)
        let probeIdx = this.buffer.length - 2;
        let neutralSkips = 0;
        while (probeIdx > 0 && this.buffer[probeIdx].dir === 5 && neutralSkips < 3) {
          probeIdx--;
          neutralSkips++;
        }
        const m = matchMotionDirections(this.buffer, drill.motion, options, probeIdx);
        if (m.matched) {
          tkMatch = m;
        }
      }

      this.activeJump = {
        startFrameIndex: frame.frameIndex,
        jumpDir,
        totalJumpFrames: airCfg.totalJumpFrames,
        jumpStartupFrames: airCfg.jumpStartupFrames,
        minAirFrames: airCfg.minAirFrames,
        lowAirMaxFrames: airCfg.lowAirMaxFrames,
        tkMatch,
        tkExpiresAtFrame: frame.frameIndex + Math.max(16, airCfg.minAirFrames + 9),
      };
    }
  }

  private isJumpDirAllowed(jumpDir: 7 | 8 | 9, rule: AirDrillConfig['jumpDirection']): boolean {
    if (rule === 'any') return true;
    if (rule === 'forward_only') return jumpDir === 9;
    return jumpDir === 8 || jumpDir === 9;
  }

  private evalAirSpecialDrill(
    frame: FrameInput,
    drill: DrillSpec,
    options: ParseOptions,
    side: FacingSide,
    airCfg: AirDrillConfig
  ): { result: AttemptResult | null; hint: string | null } {
    const motion = drill.motion ?? '214';
    const buttonReq = drill.button ?? 'K';

    let hint: string | null = null;
    if (this.activeJump) {
      const jf = frame.frameIndex - this.activeJump.startFrameIndex + 1;
      const tkAlive =
        this.activeJump.tkMatch !== null && frame.frameIndex <= this.activeJump.tkExpiresAtFrame;
      if (!this.isJumpDirAllowed(this.activeJump.jumpDir, airCfg.jumpDirection)) {
        hint = `起跳方向不符（当前 ${DIRECTION_LABELS_ZH[this.activeJump.jumpDir]}）：此招仅限前跳 ↗(9)！`;
      } else if (tkAlive) {
        if (jf < airCfg.minAirFrames) {
          hint = `⚡ 虎膝 (TK) 缓冲已就绪！等待达到最低高度（${jf}/${airCfg.minAirFrames}F）再按 ${buttonReq}`;
        } else {
          hint = `⚡ 虎膝已达最低高度（${jf}F）！立刻按 ${buttonReq} 瞬发低空！`;
        }
      } else if (jf >= airCfg.minAirFrames && airCfg.lowAirMaxFrames && jf <= airCfg.lowAirMaxFrames) {
        hint = `黄金低空区间（${jf}F）！立即完成 ${motion}+${buttonReq}`;
      }
    }

    const btnCheck = checkButtonTrigger(this.buffer, buttonReq, options, true);
    if (!btnCheck.matched) return { result: null, hint };
    if (btnCheck.usedNegativeEdge && frame.frameIndex - this.lastTriggerFrame <= 14) {
      return { result: null, hint };
    }

    // Case 1: Player is grounded (never jumped, OR just landed right before pressing button!)
    if (!this.activeJump) {
      if (btnCheck.usedNegativeEdge) return { result: null, hint };
      this.lastTriggerFrame = frame.frameIndex;

      const framesSinceLand = frame.frameIndex - this.lastLandedFrameIndex;
      if (framesSinceLand >= 0 && framesSinceLand <= 12) {
        return {
          hint: null,
          result: {
            id: this.nextAttemptId(),
            timestamp: Date.now(),
            drillId: drill.id,
            side,
            success: false,
            grade: 'FAIL',
            totalFrames: 0,
            usedShortcut: false,
            usedNegativeEdge: false,
            isOD: false,
            strayInputs: 0,
            headline: `落地超时：在 45F 滞空落地后晚了 ${framesSinceLand}F 才按 ${buttonReq}`,
            details: [
              `角色已完成整个 ${airCfg.totalJumpFrames}F 跳跃并落回地面，空中指令未能及时出手。`,
              '建议起跳离地后立刻开始滚动方向，或在起跳前用虎膝 (TK) 提前预输入方向！',
            ],
            faultFrameRange: [frame.frameIndex - 15, frame.frameIndex],
          },
        };
      }

      return {
        hint: null,
        result: {
          id: this.nextAttemptId(),
          timestamp: Date.now(),
          drillId: drill.id,
          side,
          success: false,
          grade: 'FAIL',
          totalFrames: 0,
          usedShortcut: false,
          usedNegativeEdge: false,
          isOD: false,
          strayInputs: 0,
          headline: '未起跳（地面误触发）：空中技必须在跳跃滞空期间释放',
          details: [
            airCfg.jumpDirection === 'forward_only'
              ? `请先输入前跳 ↗(9) 离开地面（≥ ${airCfg.minAirFrames}F）再搓 ${motion}+${buttonReq}，或使用虎膝 ${motion}9 → 稍等离地按 ${buttonReq}！`
              : `请先输入起跳方向（7/8/9）离开地面再搓 ${motion}+${buttonReq}，或使用虎膝预输入！`,
          ],
          faultFrameRange: [frame.frameIndex - 12, frame.frameIndex],
        },
      };
    }

    // Case 2: Player is inside the 45F jump arc!
    const jumpState = this.activeJump;
    const jf = frame.frameIndex - jumpState.startFrameIndex + 1;

    // 2a. Check allowed jump direction (e.g. Cammy/Jamie Divekick requires Forward Jump 9!)
    if (!this.isJumpDirAllowed(jumpState.jumpDir, airCfg.jumpDirection)) {
      if (btnCheck.usedNegativeEdge) return { result: null, hint };
      this.activeJump = null;
      this.lastTriggerFrame = frame.frameIndex;
      return {
        hint: null,
        result: {
          id: this.nextAttemptId(),
          timestamp: Date.now(),
          drillId: drill.id,
          side,
          success: false,
          grade: 'FAIL',
          totalFrames: jf,
          usedShortcut: false,
          usedNegativeEdge: false,
          isOD: false,
          strayInputs: 1,
          airFrame: jf,
          airZoneLabel: '跳向错误',
          headline: `起跳方向错误：仅限${airCfg.jumpDirection === 'forward_only' ? '前跳 ↗(9)' : '前跳 ↗(9) 或垂直跳 ↑(8)'}`,
          details: [
            `检测到本次起跳为 ${DIRECTION_LABELS_ZH[jumpState.jumpDir]}。在 SF6 实机中，嘉米/杰米空剑等技能无法在后跳或垂直跳时发动！`,
            '摇杆/手柄玩家注意：若用虎膝 2149，推向 ↗(9) 时避免先蹭到 ↖(7) 或 ↑(8) 锁死起跳方向。',
          ],
          faultFrameRange: [jumpState.startFrameIndex, frame.frameIndex],
        },
      };
    }

    // 2b. Check whether motion was completed either in-air, via Tiger Knee pre-buffer,
    // or via SF6 split-jump Air Super (e.g. 214 -> 9 -> 214+K for Cammy SA2)!
    const airMatch = evaluateMotionWithButton(this.buffer, motion, buttonReq, options);
    const hasAirborneMotion =
      airMatch.matched &&
      (airCfg.allowTigerKnee || airMatch.startFrame >= jumpState.startFrameIndex);
    const hasTkMotion =
      airCfg.allowTigerKnee &&
      jumpState.tkMatch !== null &&
      frame.frameIndex <= jumpState.tkExpiresAtFrame;

    if (!hasAirborneMotion && !hasTkMotion) {
      if (btnCheck.usedNegativeEdge) return { result: null, hint };
      this.activeJump = null;
      this.lastTriggerFrame = frame.frameIndex;
      // Check if TK buffer expired because player waited too long after jumping!
      if (jumpState.tkMatch !== null && frame.frameIndex > jumpState.tkExpiresAtFrame) {
        const overdue = frame.frameIndex - jumpState.tkExpiresAtFrame;
        return {
          hint: null,
          result: {
            id: this.nextAttemptId(),
            timestamp: Date.now(),
            drillId: drill.id,
            side,
            success: false,
            grade: 'FAIL',
            totalFrames: jf,
            usedShortcut: false,
            usedNegativeEdge: false,
            isOD: false,
            strayInputs: 0,
            airFrame: jf,
            airZoneLabel: 'TK 缓冲过期',
            headline: `虎膝 (TK) 缓冲已过期：起跳后隔了 ${jf}F 才按 ${buttonReq}（超时 ${overdue}F）`,
            details: [
              `起跳前的 ${motion} 预输入已生效，但等待太久才按 ${buttonReq}，导致指令缓冲失效。`,
              `建议在起跳后第 ${airCfg.minAirFrames}~${airCfg.lowAirMaxFrames ?? airCfg.minAirFrames + 6}F 之间果断落键！`,
            ],
            faultFrameRange: [jumpState.startFrameIndex, frame.frameIndex],
          },
        };
      }
      return {
        hint: null,
        result: this.diagnoseMotionFailure(drill, motion, buttonReq, options, side, false),
      };
    }

    // 2c. Motion IS valid! Now check SF6 Jump Startup & Minimum Height & Low-Air rules!
    if (jf <= airCfg.jumpStartupFrames) {
      this.activeJump = null;
      this.lastTriggerFrame = frame.frameIndex;
      return {
        hint: null,
        result: {
          id: this.nextAttemptId(),
          timestamp: Date.now(),
          drillId: drill.id,
          side,
          success: false,
          grade: 'FAIL',
          totalFrames: jf,
          usedShortcut: false,
          usedNegativeEdge: btnCheck.usedNegativeEdge,
          isOD: btnCheck.isOD,
          strayInputs: 0,
          airFrame: jf,
          airZoneLabel: '起跳硬直过早',
          headline: `按键过早（起跳第 ${jf}F）：仍在 ${airCfg.jumpStartupFrames}F 地面起跳硬直内！`,
          details: [
            `SF6 角色输入起跳后前 ${airCfg.jumpStartupFrames}F 仍处于地面起跳帧（Jump Startup），此时按 ${buttonReq} 无法触发空中技（会变成空跳或地面技）。`,
            `请稍晚 ${airCfg.minAirFrames - jf + 1}F 再按下 ${buttonReq}！`,
          ],
          faultFrameRange: [jumpState.startFrameIndex, frame.frameIndex],
        },
      };
    }

    if (jf < airCfg.minAirFrames) {
      this.activeJump = null;
      this.lastTriggerFrame = frame.frameIndex;
      return {
        hint: null,
        result: {
          id: this.nextAttemptId(),
          timestamp: Date.now(),
          drillId: drill.id,
          side,
          success: false,
          grade: 'FAIL',
          totalFrames: jf,
          usedShortcut: false,
          usedNegativeEdge: btnCheck.usedNegativeEdge,
          isOD: btnCheck.isOD,
          strayInputs: 0,
          airFrame: jf,
          airZoneLabel: '高度不足',
          headline: `离地高度不足（起跳第 ${jf}F）：低于最低高度限制（需 ≥ ${airCfg.minAirFrames}F）`,
          details: [
            `SF6 对空剑/空中必杀有最低高度门槛（约起跳第 ${airCfg.minAirFrames}F），再晚 ${airCfg.minAirFrames - jf}F 按 ${buttonReq} 即可打出极致贴地低空！`,
            '提示：这是练低空空剑最宝贵的节奏微调——你只差几帧就能卡出完美最低空！',
          ],
          faultFrameRange: [jumpState.startFrameIndex, frame.frameIndex],
        },
      };
    }

    if (airCfg.requireLowAir && airCfg.lowAirMaxFrames && jf > airCfg.lowAirMaxFrames) {
      this.activeJump = null;
      this.lastTriggerFrame = frame.frameIndex;
      return {
        hint: null,
        result: {
          id: this.nextAttemptId(),
          timestamp: Date.now(),
          drillId: drill.id,
          side,
          success: false,
          grade: 'FAIL',
          totalFrames: jf,
          usedShortcut: false,
          usedNegativeEdge: btnCheck.usedNegativeEdge,
          isOD: btnCheck.isOD,
          strayInputs: 0,
          airFrame: jf,
          airZoneLabel: '高度偏高',
          headline: `出手高度偏高（起跳第 ${jf}F）：超出低空目标区间（${airCfg.minAirFrames}~${airCfg.lowAirMaxFrames}F）`,
          details: [
            `招式已发出，但高度偏高（比目标低空晚了 ${jf - airCfg.lowAirMaxFrames}F）。实战中嘉米/杰米高空剑打中站防容易大不利被确反！`,
            '提速建议：尝试前跳 ↗(9) 后立刻衔接 214K，或用虎膝 2149 → 停顿约 8F → 按 K！',
          ],
          faultFrameRange: [jumpState.startFrameIndex, frame.frameIndex],
        },
      };
    }

    // 2d. SUCCESS! Build detailed height-aware verdict!
    const usedTk =
      (!airMatch.matched && hasTkMotion) ||
      (airMatch.matched && airMatch.startFrame < jumpState.startFrameIndex);
    const winningMatch: MotionMatchResult = airMatch.matched
      ? airMatch
      : {
          ...jumpState.tkMatch!,
          endFrame: frame.frameIndex,
          totalFrames: Math.max(1, frame.frameIndex - jumpState.tkMatch!.startFrame + 1),
          usedNegativeEdge: btnCheck.usedNegativeEdge,
          isOD: btnCheck.isOD,
          triggerButton: btnCheck.triggerButton,
        };

    const isLowAirZone =
      airCfg.lowAirMaxFrames !== undefined && jf <= airCfg.lowAirMaxFrames;
    const isApexZone = jf > (airCfg.lowAirMaxFrames ?? 16) && jf <= 32;

    const airZoneLabel = isLowAirZone
      ? usedTk
        ? '⚡ 虎膝极致低空'
        : '⚡ 极致低空'
      : isApexZone
        ? '中高空区间'
        : '下落低空区间';

    const headline = isLowAirZone
      ? usedTk
        ? `⚡ 虎膝极致低空成功 (TK)！起跳第 ${jf}F 出手`
        : `⚡ 极致低空成功！起跳第 ${jf}F 出手（有利帧黄金区）`
      : `空中出招成功！起跳第 ${jf}F 出手（${airZoneLabel}）`;

    const extraDetails: string[] = [
      usedTk
        ? `使用虎膝预输入（地面 ${motion} ➔ ${DIRECTION_LABELS_ZH[jumpState.jumpDir]} ➔ 第 ${jf}F 落键），实战贴脚踝极难对空！`
        : `空中手搓完成（起跳 ${DIRECTION_LABELS_ZH[jumpState.jumpDir]} 后第 ${jf}F 出手，总滞空 ${airCfg.totalJumpFrames}F）。`,
    ];
    if (!isLowAirZone && airCfg.lowAirMaxFrames) {
      extraDetails.push(
        `进阶目标：可将出手时机压进 ${airCfg.minAirFrames}~${airCfg.lowAirMaxFrames}F 黄金低空区间，获得更佳有利帧！`
      );
    }

    this.activeJump = null;
    this.lastTriggerFrame = frame.frameIndex;
    return {
      hint: null,
      result: this.buildSuccessResult(
        drill,
        side,
        winningMatch,
        headline,
        extraDetails,
        undefined,
        { airFrame: jf, airZoneLabel }
      ),
    };
  }

  private evalAirCancelDrill(
    frame: FrameInput,
    drill: DrillSpec,
    options: ParseOptions,
    side: FacingSide,
    airCfg: AirDrillConfig
  ): { result: AttemptResult | null; hint: string | null } {
    const starter = drill.starterNormal;
    const motion = drill.motion ?? '214';
    const btnReq = drill.button ?? 'K';
    const winFrames = drill.cancelWindowFrames ?? 14;

    let hint: string | null = null;
    if (this.activeJump) {
      const jf = frame.frameIndex - this.activeJump.startFrameIndex + 1;
      if (this.activeCancel) {
        hint = `空中取消窗口开启！立即输入 ${motion}+${btnReq}`;
      } else if (jf > airCfg.jumpStartupFrames) {
        hint = `滞空中 (${jf}/${airCfg.totalJumpFrames}F)：按 ${starter?.label ?? 'j.MP'} 命中后立即取消 ${motion}+${btnReq}`;
      }
    }

    // Step 2a: Inside active air cancel window
    if (this.activeCancel && this.activeJump && frame.frameIndex > this.activeCancel.starterFrameIndex) {
      const gap = frame.frameIndex - this.activeCancel.starterFrameIndex;
      const jf = frame.frameIndex - this.activeJump.startFrameIndex + 1;
      const btnCheck = checkButtonTrigger(this.buffer, btnReq, options, true);
      if (btnCheck.matched) {
        const match = evaluateMotionWithButton(this.buffer, motion, btnReq, options);
        if (match.matched) {
          const starterLabel = this.activeCancel.starterLabel;
          this.activeCancel = null;
          this.lateCancelWatch = null;
          this.activeJump = null;
          this.lastTriggerFrame = frame.frameIndex;
          return {
            hint: null,
            result: this.buildSuccessResult(
              drill,
              side,
              match,
              `空对空取消成功！${starterLabel} 后第 ${gap}F 取消（滞空第 ${jf}F）`,
              [`空中取消衔接间隔：${gap}F / ${winFrames}F，顺利在落地前完成空中必杀/超杀！`],
              gap,
              { airFrame: jf, airZoneLabel: '空中取消' }
            ),
          };
        }

        if (!btnCheck.usedNegativeEdge) {
          this.activeCancel = null;
          this.activeJump = null;
          this.lastTriggerFrame = frame.frameIndex;
          return {
            hint: null,
            result: this.diagnoseMotionFailure(drill, motion, btnReq, options, side, true, gap),
          };
        }
      }
    }

    // Step 2b: Late cancel watch
    if (this.lateCancelWatch) {
      const btnCheck = checkButtonTrigger(this.buffer, btnReq, options, true);
      if (btnCheck.matched && !btnCheck.usedNegativeEdge) {
        const gap = frame.frameIndex - this.lateCancelWatch.starterFrameIndex;
        const match = evaluateMotionWithButton(this.buffer, motion, btnReq, options);
        const starterLabel = this.lateCancelWatch.starterLabel;
        this.lateCancelWatch = null;
        this.activeJump = null;
        this.lastTriggerFrame = frame.frameIndex;
        if (match.matched) {
          return {
            hint: null,
            result: {
              id: this.nextAttemptId(),
              timestamp: Date.now(),
              drillId: drill.id,
              side,
              success: false,
              grade: 'FAIL',
              totalFrames: match.totalFrames,
              usedShortcut: match.usedShortcut,
              usedNegativeEdge: false,
              isOD: match.isOD,
              strayInputs: match.strayInputs,
              cancelGapFrames: gap,
              headline: `空中取消过晚：超出 ${winFrames}F 窗口（实际间隔 ${gap}F）`,
              details: [
                `${starterLabel} 后隔了 ${gap}F 才完成 ${motion}+${btnReq}，实战空对空已经无法取消连段。`,
                '建议在空中按下普通技的同时就开始推 214 / 214214 方向！',
              ],
              faultFrameRange: [frame.frameIndex - gap, frame.frameIndex],
            },
          };
        }
      }
    }

    // Step 1: Detect airborne starter normal (e.g. j.MP)
    if (starter && this.matchesNormal(frame, starter, false)) {
      if (this.activeJump) {
        const jf = frame.frameIndex - this.activeJump.startFrameIndex + 1;
        if (jf > airCfg.jumpStartupFrames) {
          this.activeCancel = {
            starterFrameIndex: frame.frameIndex,
            starterLabel: starter.label,
            windowFrames: winFrames,
          };
          this.lateCancelWatch = null;
        } else {
          hint = `起跳第 ${jf}F 尚未离地，请离地（>4F）后再按 ${starter.label}`;
        }
      } else {
        hint = `请先起跳（7/8/9），在空中按 ${starter.label} 触发取消窗口！`;
      }
    }

    return { result: null, hint };
  }

  // ==================== 1. Standard Motion Drill ====================
  private evalMotionDrill(
    frame: FrameInput,
    drill: DrillSpec,
    options: ParseOptions,
    side: FacingSide
  ): AttemptResult | null {
    const motion = drill.motion ?? '236';
    const buttonReq = drill.button ?? 'P';

    // Direction-only motions (66 / 44)
    if (buttonReq === 'NONE') {
      const m = evaluateMotionWithButton(this.buffer, motion, 'NONE', options);
      if (m.matched && frame.frameIndex - this.lastTriggerFrame > 4) {
        this.lastTriggerFrame = frame.frameIndex;
        return this.buildSuccessResult(drill, side, m);
      }
      return null;
    }

    // Handle OD dual-button pending delay (so staggered 2-frame LP -> MP doesn't false-fail on LP)
    if (buttonReq === 'PP' || buttonReq === 'KK') {
      const pool = buttonReq === 'PP' ? (b: AttackButton) => isPunch(b) : (b: AttackButton) => isKick(b);
      const odMatch = evaluateMotionWithButton(this.buffer, motion, buttonReq, options);
      if (odMatch.matched && frame.frameIndex - this.lastTriggerFrame > 4) {
        this.pendingDual = null;
        this.lastTriggerFrame = frame.frameIndex;
        return this.buildSuccessResult(drill, side, odMatch);
      }

      // Check if user pressed 2nd button right now (within OD window or slightly late)
      const btnCheck = checkButtonTrigger(this.buffer, buttonReq, options);
      if (btnCheck.matched) {
        // Dual buttons succeeded, but motion failed!
        this.pendingDual = null;
        this.lastTriggerFrame = frame.frameIndex;
        return this.diagnoseMotionFailure(drill, motion, buttonReq, options, side, false);
      }

      if (btnCheck.desyncGapFrames !== undefined) {
        this.pendingDual = null;
        this.lastTriggerFrame = frame.frameIndex;
        return {
          id: this.nextAttemptId(),
          timestamp: Date.now(),
          drillId: drill.id,
          side,
          success: false,
          grade: 'FAIL',
          totalFrames: 0,
          usedShortcut: false,
          usedNegativeEdge: false,
          isOD: false,
          strayInputs: 0,
          headline: `OD 双键不同步（相差 ${btnCheck.desyncGapFrames}F）`,
          details: [
            `两颗${buttonReq === 'PP' ? '拳' : '脚'}键按下间隔了 ${btnCheck.desyncGapFrames}F，超出了 SF6 的 ${options.strictness === 'strict_clean' ? 1 : 2}F 宽容同步窗口。`,
            '提示：可练双指同时落键，或在设置中绑定 OD 快捷宏键测试节奏。',
          ],
          faultFrameRange: [frame.frameIndex - btnCheck.desyncGapFrames, frame.frameIndex],
        };
      }

      // Single button pressed from pool -> defer failure check by 3 frames to allow 2nd button
      const newlyPressed = frame.justPressed.find(pool);
      if (newlyPressed && !this.pendingDual) {
        this.pendingDual = {
          firstButton: newlyPressed,
          firstFrameIndex: frame.frameIndex,
          framesRemaining: 3,
        };
        return null;
      }

      if (this.pendingDual) {
        this.pendingDual.framesRemaining -= 1;
        if (this.pendingDual.framesRemaining <= 0) {
          const firstF = this.pendingDual.firstFrameIndex;
          this.pendingDual = null;
          this.lastTriggerFrame = frame.frameIndex;
          return {
            id: this.nextAttemptId(),
            timestamp: Date.now(),
            drillId: drill.id,
            side,
            success: false,
            grade: 'FAIL',
            totalFrames: 0,
            usedShortcut: false,
            usedNegativeEdge: false,
            isOD: false,
            strayInputs: 0,
            headline: `仅按下单键（未触发 OD ${buttonReq}）`,
            details: [
              `目标招式需要同时按下两个${buttonReq === 'PP' ? '拳键 (LP/MP/HP 任选其二)' : '脚键 (LK/MK/HK 任选其二)'}。`,
            ],
            faultFrameRange: [firstF, frame.frameIndex],
          };
        }
      }
      return null;
    }

    // Standard single-button (P / K / specific button)
    const btnCheck = checkButtonTrigger(this.buffer, buttonReq, options, true);
    if (!btnCheck.matched) return null;

    // Avoid double-triggering on negative edge right after a rising-edge success of the same press
    if (btnCheck.usedNegativeEdge && frame.frameIndex - this.lastTriggerFrame <= 14) {
      return null;
    }

    const match = evaluateMotionWithButton(this.buffer, motion, buttonReq, options);
    if (match.matched) {
      // Check SF6 DP Priority trap when drilling 236!
      // If user is practicing 236, and in SF6 native rules 623 ALSO matched (due to stray preceding 6),
      // SF6 actually outputs DP (623), NOT Fireball (236)!
      if (motion === '236') {
        const dpCheck = matchMotionDirections(
          this.buffer,
          '623',
          { ...options, strictness: 'sf6_native' },
          this.buffer.length - 1
        );
        if (dpCheck.matched && !dpCheck.usedShortcut) {
          this.lastTriggerFrame = frame.frameIndex;
          return {
            id: this.nextAttemptId(),
            timestamp: Date.now(),
            drillId: drill.id,
            side,
            success: false,
            grade: 'FAIL',
            totalFrames: dpCheck.totalFrames,
            usedShortcut: false,
            usedNegativeEdge: btnCheck.usedNegativeEdge,
            isOD: btnCheck.isOD,
            strayInputs: dpCheck.strayInputs,
            headline: '串招警告：触发了升龙 (623) 而非波动 (236)！',
            details: [
              '在输入 236 之前的缓冲窗口内残留了 →(6)，SF6 会优先判定为 623 升龙。',
              '防串招解法：输入前先轻点 ←(4) 搓半圈 41236+P，或放开 →(6) 回中稍作停顿后再搓 236。',
            ],
            faultFrameRange: [dpCheck.startFrame, frame.frameIndex],
          };
        }
      }

      this.lastTriggerFrame = frame.frameIndex;
      return this.buildSuccessResult(drill, side, match);
    }

    // Don't emit noisy failures on accidental negative-edge button release when user wasn't trying neg-edge
    if (btnCheck.usedNegativeEdge) return null;

    // Diagnose why the motion failed on this button press
    this.lastTriggerFrame = frame.frameIndex;
    return this.diagnoseMotionFailure(drill, motion, buttonReq, options, side, false);
  }

  // ==================== 2. Anti-Misinput Drill (Walk 6 -> 236 without 623) ====================
  private evalAntiMisinputDrill(
    frame: FrameInput,
    drill: DrillSpec,
    options: ParseOptions,
    side: FacingSide,
    walkForwardReady: boolean
  ): AttemptResult | null {
    const buttonReq = drill.button ?? 'P';
    const btnCheck = checkButtonTrigger(this.buffer, buttonReq, options, true);
    if (!btnCheck.matched) return null;
    if (btnCheck.usedNegativeEdge && frame.frameIndex - this.lastTriggerFrame <= 14) return null;

    // If user hasn't walked forward first, still evaluate but remind them to walk forward!
    if (!walkForwardReady) {
      if (btnCheck.usedNegativeEdge) return null;
      this.lastTriggerFrame = frame.frameIndex;
      return {
        id: this.nextAttemptId(),
        timestamp: Date.now(),
        drillId: drill.id,
        side,
        success: false,
        grade: 'FAIL',
        totalFrames: 0,
        usedShortcut: false,
        usedNegativeEdge: false,
        isOD: false,
        strayInputs: 0,
        headline: `未先向前步行（需先按住 →(6) 至少 ${drill.walkForwardFrames ?? 10}F）`,
        details: [
          '防串招训练需要先模拟「前走立回」：先按住前 →(6) 让缓冲带入前方向，再转入波动 236+P。',
        ],
      };
    }

    const dpNative = matchMotionDirections(
      this.buffer,
      '623',
      { ...options, strictness: 'sf6_native' },
      this.buffer.length - 1
    );
    const qcfMatch = evaluateMotionWithButton(this.buffer, '236', buttonReq, options);

    if (dpNative.matched && !dpNative.usedShortcut) {
      this.lastTriggerFrame = frame.frameIndex;
      this.lastWalkReadyFrame = -999;
      return {
        id: this.nextAttemptId(),
        timestamp: Date.now(),
        drillId: drill.id,
        side,
        success: false,
        grade: 'FAIL',
        totalFrames: dpNative.totalFrames,
        usedShortcut: false,
        usedNegativeEdge: btnCheck.usedNegativeEdge,
        isOD: btnCheck.isOD,
        strayInputs: dpNative.strayInputs,
        headline: '串招失败：前走后串成了升龙 (623)！',
        details: [
          '检测到前走留下的 →(6) 与随后的 236 合并成了 623 升龙。',
          '推荐改用半圈 41236+P（经过 ←(4) 会清除 SF6 升龙前缓冲）！',
        ],
        faultFrameRange: [dpNative.startFrame, frame.frameIndex],
      };
    }

    if (qcfMatch.matched) {
      this.lastTriggerFrame = frame.frameIndex;
      this.lastWalkReadyFrame = -999;
      // Check whether they used the 41236 half-circle technique!
      const recentDirs = this.buffer.slice(-24).map((f) => f.dir);
      const usedHalfCircle = recentDirs.includes(4);
      return this.buildSuccessResult(
        drill,
        side,
        { ...qcfMatch, strayInputs: 0 },
        usedHalfCircle
          ? `完美防串招（41236 半圈清缓冲）· ${qcfMatch.totalFrames}F`
          : `防串招成功（未串升龙）· ${qcfMatch.totalFrames}F`,
        [
          usedHalfCircle
            ? '检测到经过 ←(4) 清除升龙缓冲，这是 SF6 最稳的实战前走发波手法！'
            : '通过精准控制间隔成功避开了 623 升龙判定！',
        ]
      );
    }

    if (btnCheck.usedNegativeEdge) return null;
    this.lastTriggerFrame = frame.frameIndex;
    return this.diagnoseMotionFailure(drill, '236', buttonReq, options, side, false);
  }

  // ==================== 3. Normal -> Special / Super Cancel Drill ====================
  private evalCancelSpecialDrill(
    frame: FrameInput,
    drill: DrillSpec,
    options: ParseOptions,
    side: FacingSide
  ): AttemptResult | null {
    const starter = drill.starterNormal;
    const motion = drill.motion ?? '236';
    const btnReq = drill.button ?? 'P';
    const winFrames = drill.cancelWindowFrames ?? 16;

    // Step 2a: Inside active cancel window -> check target special/super
    if (this.activeCancel && frame.frameIndex > this.activeCancel.starterFrameIndex) {
      const gap = frame.frameIndex - this.activeCancel.starterFrameIndex;
      const btnCheck = checkButtonTrigger(this.buffer, btnReq, options, true);
      if (btnCheck.matched) {
        const match = evaluateMotionWithButton(this.buffer, motion, btnReq, options);
        if (match.matched) {
          const starterLabel = this.activeCancel.starterLabel;
          this.activeCancel = null;
          this.lateCancelWatch = null;
          this.lastTriggerFrame = frame.frameIndex;
          return this.buildSuccessResult(
            drill,
            side,
            match,
            `取消成功！${starterLabel} 后第 ${gap}F 触发（窗口 ${winFrames}F）`,
            [`取消衔接间隔：${gap}F / ${winFrames}F（越早越稳，实战不会漏连）`],
            gap
          );
        }

        if (!btnCheck.usedNegativeEdge) {
          this.activeCancel = null;
          this.lastTriggerFrame = frame.frameIndex;
          return this.diagnoseMotionFailure(drill, motion, btnReq, options, side, true, gap);
        }
      }
    }

    // Step 2b: Slightly late (window just expired) -> detect late cancel!
    if (this.lateCancelWatch) {
      const btnCheck = checkButtonTrigger(this.buffer, btnReq, options, true);
      if (btnCheck.matched && !btnCheck.usedNegativeEdge) {
        const gap = frame.frameIndex - this.lateCancelWatch.starterFrameIndex;
        const match = evaluateMotionWithButton(this.buffer, motion, btnReq, options);
        const starterLabel = this.lateCancelWatch.starterLabel;
        this.lateCancelWatch = null;
        this.lastTriggerFrame = frame.frameIndex;
        if (match.matched) {
          return {
            id: this.nextAttemptId(),
            timestamp: Date.now(),
            drillId: drill.id,
            side,
            success: false,
            grade: 'FAIL',
            totalFrames: match.totalFrames,
            usedShortcut: match.usedShortcut,
            usedNegativeEdge: false,
            isOD: match.isOD,
            strayInputs: match.strayInputs,
            cancelGapFrames: gap,
            headline: `取消过晚：超出 ${winFrames}F 窗口（实际间隔 ${gap}F，晚了 ${gap - winFrames}F）`,
            details: [
              `招式本身搓出来了，但比 ${starterLabel} 晚了 ${gap}F，实战中对手已经防住或断开连段。`,
              '技巧：在按下起手普通技的瞬间就开始推方向（例如按 2MK 时已经处于 ↓(2)，直接顺滑推 36+P）。',
            ],
            faultFrameRange: [frame.frameIndex - gap, frame.frameIndex],
          };
        }
      }
    }

    // Step 1: Detect starter normal trigger
    if (starter && this.matchesNormal(frame, starter, options.strictness === 'strict_clean')) {
      this.activeCancel = {
        starterFrameIndex: frame.frameIndex,
        starterLabel: starter.label,
        windowFrames: winFrames,
      };
      this.lateCancelWatch = null;
    }

    return null;
  }

  // ==================== 4. Special -> SA3 Super Cancel (SF6 Shared Motion!) ====================
  private evalCancelSuperFromSpecialDrill(
    frame: FrameInput,
    drill: DrillSpec,
    options: ParseOptions,
    side: FacingSide
  ): AttemptResult | null {
    const starter = drill.starterSpecial ?? { motion: '236', button: 'P', label: '236P' };
    const superMotion = drill.motion ?? '236236';
    const superBtn = drill.button ?? 'P';
    const winFrames = drill.cancelWindowFrames ?? 22;

    const sharedBase: '236' | '214' | undefined =
      starter.motion === '236' && superMotion === '236236'
        ? '236'
        : starter.motion === '214' && superMotion === '214214'
          ? '214'
          : undefined;

    // Step 2a: Inside active cancel window
    if (this.activeCancel && frame.frameIndex > this.activeCancel.starterFrameIndex + 1) {
      const gap = frame.frameIndex - this.activeCancel.starterFrameIndex;
      const btnCheck = checkButtonTrigger(this.buffer, superBtn, options, true);
      if (btnCheck.matched) {
        // First try full 236236 / 214214
        const fullSuper = evaluateMotionWithButton(this.buffer, superMotion, superBtn, options);
        if (fullSuper.matched) {
          const starterLabel = this.activeCancel.starterLabel;
          const starterFrame = this.activeCancel.starterFrameIndex;
          const reusedStarterMotion = Boolean(
            sharedBase && fullSuper.startFrame <= starterFrame
          );
          this.activeCancel = null;
          this.lateCancelWatch = null;
          this.lastTriggerFrame = frame.frameIndex;
          return this.buildSuccessResult(
            drill,
            side,
            {
              ...fullSuper,
              shortcutLabel: reusedStarterMotion
                ? `SF6 省招取消 (${starterLabel} + 补搓 ${sharedBase})`
                : fullSuper.shortcutLabel,
            },
            reusedStarterMotion
              ? `超杀省招取消成功！${starterLabel} 后第 ${gap}F 触发 SA`
              : `超杀取消成功！${starterLabel} 后第 ${gap}F 触发 SA`,
            [
              reusedStarterMotion
                ? `完美复用起手必杀的 ${sharedBase}，仅补搓一个 ${sharedBase} 即触发超杀（SF6 实战核心技巧）！`
                : `完整双波动取消衔接间隔：${gap}F / ${winFrames}F`,
              `取消衔接间隔：${gap}F / ${winFrames}F`,
            ],
            gap
          );
        }

        // SF6 Shared-Motion Shortcut: 236P -> +236P triggers 236236P!
        if (sharedBase && options.strictness === 'sf6_native') {
          const halfMatch = evaluateMotionWithButton(this.buffer, sharedBase, superBtn, options);
          if (halfMatch.matched) {
            const starterLabel = this.activeCancel.starterLabel;
            this.activeCancel = null;
            this.lateCancelWatch = null;
            this.lastTriggerFrame = frame.frameIndex;
            return this.buildSuccessResult(
              drill,
              side,
              {
                ...halfMatch,
                motion: superMotion,
                usedShortcut: true,
                shortcutLabel: `SF6 省招取消 (${starterLabel} + 补搓 ${sharedBase})`,
              },
              `超杀省招取消成功！第 ${gap}F 触发 SA`,
              [
                `完美复用起手必杀的 ${sharedBase}，仅补搓一个 ${sharedBase} 即可触发超杀（SF6 实战核心技巧）！`,
                `取消衔接间隔：${gap}F / ${winFrames}F`,
              ],
              gap
            );
          }
        }

        if (!btnCheck.usedNegativeEdge) {
          this.activeCancel = null;
          this.lastTriggerFrame = frame.frameIndex;
          return this.diagnoseMotionFailure(
            drill,
            sharedBase ?? superMotion,
            superBtn,
            options,
            side,
            true,
            gap
          );
        }
      }
    }

    // Step 2b: Late cancel watch
    if (this.lateCancelWatch) {
      const btnCheck = checkButtonTrigger(this.buffer, superBtn, options, true);
      if (btnCheck.matched && !btnCheck.usedNegativeEdge) {
        const gap = frame.frameIndex - this.lateCancelWatch.starterFrameIndex;
        const fullMatch = evaluateMotionWithButton(this.buffer, superMotion, superBtn, options);
        const halfMatch = sharedBase
          ? evaluateMotionWithButton(this.buffer, sharedBase, superBtn, options)
          : null;
        if (fullMatch.matched || halfMatch?.matched) {
          this.lateCancelWatch = null;
          this.lastTriggerFrame = frame.frameIndex;
          return {
            id: this.nextAttemptId(),
            timestamp: Date.now(),
            drillId: drill.id,
            side,
            success: false,
            grade: 'FAIL',
            totalFrames: (fullMatch.matched ? fullMatch : halfMatch!).totalFrames,
            usedShortcut: false,
            usedNegativeEdge: false,
            isOD: false,
            strayInputs: 0,
            cancelGapFrames: gap,
            headline: `超杀取消过晚：超出 ${winFrames}F 窗口（实际 ${gap}F）`,
            details: [
              `必杀后的第 ${gap}F 才完成超杀输入，错过了 ${winFrames}F 取消窗口。`,
              sharedBase
                ? `提速秘诀：不用重搓两圈！起手 ${starter.label} 后紧接着只补一个 ${sharedBase}+${superBtn} 即可！`
                : '请缩短必杀与超杀之间的衔接帧数。',
            ],
            faultFrameRange: [frame.frameIndex - gap, frame.frameIndex],
          };
        }
      }
    }

    // Step 1: Detect starter special
    const starterMatch = evaluateMotionWithButton(
      this.buffer,
      starter.motion,
      starter.button,
      options
    );
    if (starterMatch.matched && !this.activeCancel && frame.frameIndex - this.lastTriggerFrame > 6) {
      this.activeCancel = {
        starterFrameIndex: frame.frameIndex,
        starterLabel: starter.label,
        windowFrames: winFrames,
        sharedMotion: sharedBase,
      };
      this.lateCancelWatch = null;
    }

    return null;
  }

  // ==================== 5. Raw Drive Rush (Parry + 66 or 6 -> 6+Parry) ====================
  private evalRawDriveRushDrill(
    frame: FrameInput,
    drill: DrillSpec,
    options: ParseOptions,
    side: FacingSide
  ): AttemptResult | null {
    const dashMatch = matchMotionDirections(this.buffer, '66', options, this.buffer.length - 1);
    const holdingParry = frame.pressed.includes('MP') && frame.pressed.includes('MK');
    const parryJustPressed = checkButtonTrigger(this.buffer, 'PARRY', options, false).matched;

    // Case A: Classic Raw DR (holding Parry -> 66) OR Instant Raw DR (6 -> 5 -> 6+Parry on same frame)
    if (dashMatch.matched && frame.frameIndex - this.lastTriggerFrame > 6) {
      // Check if Parry is held now OR pressed within 1F before
      const recentParry =
        holdingParry ||
        (this.buffer.length >= 2 &&
          this.buffer[this.buffer.length - 2].pressed.includes('MP') &&
          this.buffer[this.buffer.length - 2].pressed.includes('MK'));

      if (recentParry) {
        // Was Parry already held before the first `6`, or pressed right on the second `6` (Instant Raw DR)?
        const firstSixIdx = Math.max(0, this.buffer.length - dashMatch.totalFrames);
        const parryHeldAtStart =
          this.buffer[firstSixIdx]?.pressed.includes('MP') &&
          this.buffer[firstSixIdx]?.pressed.includes('MK');
        const isInstantDR = !parryHeldAtStart;

        this.lastTriggerFrame = frame.frameIndex;
        return this.buildSuccessResult(
          drill,
          side,
          {
            ...dashMatch,
            usedNegativeEdge: false,
            isOD: false,
            triggerButton: 'PARRY',
          },
          isInstantDR
            ? `⚡ 瞬发生绿冲成功 (6→6+招架) · ${dashMatch.totalFrames}F`
            : `生绿冲成功 (招架+66) · ${dashMatch.totalFrames}F`,
          [
            isInstantDR
              ? '打出了职业级「瞬发生绿冲」（零招架蓝光前摇），突进速度最快！'
              : '招架状态接 66 成功触发绿冲！进阶可尝试 6 → 5 → 6+招架 消除蓝光前摇。',
          ]
        );
      }

      // Dashed 66 without Parry!
      this.lastTriggerFrame = frame.frameIndex;
      return {
        id: this.nextAttemptId(),
        timestamp: Date.now(),
        drillId: drill.id,
        side,
        success: false,
        grade: 'FAIL',
        totalFrames: dashMatch.totalFrames,
        usedShortcut: false,
        usedNegativeEdge: false,
        isOD: false,
        strayInputs: 0,
        headline: '仅触发普通前冲 (66)：未按住招架 (MP+MK)',
        details: [
          '生绿冲需要按住招架（MP+MK 或招架宏键）同时输入 66，或在第二次按 →(6) 时同步按下招架。',
        ],
        faultFrameRange: [dashMatch.startFrame, frame.frameIndex],
      };
    }

    // Case B: Instant Raw DR where Parry is pressed 1F AFTER the second 6 (valid SF6 1F leniency!)
    if (parryJustPressed && frame.dir === 6 && frame.frameIndex - this.lastTriggerFrame > 6) {
      if (this.buffer.length >= 2) {
        const prevDash = matchMotionDirections(this.buffer, '66', options, this.buffer.length - 2);
        if (prevDash.matched) {
          this.lastTriggerFrame = frame.frameIndex;
          return this.buildSuccessResult(
            drill,
            side,
            {
              ...prevDash,
              totalFrames: prevDash.totalFrames + 1,
              usedNegativeEdge: false,
              isOD: false,
              triggerButton: 'PARRY',
            },
            `⚡ 瞬发生绿冲成功 (6→6+招架) · ${prevDash.totalFrames + 1}F`,
            ['在第二个 →(6) 后 1F 精准衔接招架，成功触发零前摇生绿冲！']
          );
        }
      }
    }

    return null;
  }

  // ==================== 6. Attack Cancel Drive Rush (e.g. 2MK -> PARRY or 66) ====================
  private evalCancelDriveRushDrill(
    frame: FrameInput,
    drill: DrillSpec,
    options: ParseOptions,
    side: FacingSide
  ): AttemptResult | null {
    const starter = drill.starterNormal;
    const winFrames = drill.cancelWindowFrames ?? 16;

    // Step 2a: Inside active cancel window
    if (this.activeCancel && frame.frameIndex > this.activeCancel.starterFrameIndex) {
      const gap = frame.frameIndex - this.activeCancel.starterFrameIndex;
      const starterLabel = this.activeCancel.starterLabel;

      // Method 1: SF6 One-Button Cancel Drive Rush (Press MP+MK / Parry while NOT holding Back 4!)
      const parryCheck = checkButtonTrigger(this.buffer, 'PARRY', options, false);
      if (parryCheck.matched) {
        // Real SF6 rule: holding Back (4/1/7) disables one-button Parry CDR so players don't accidentally spend 3 drive bars!
        if (isBackDir(frame.dir)) {
          this.activeCancel = null;
          this.lastTriggerFrame = frame.frameIndex;
          return {
            id: this.nextAttemptId(),
            timestamp: Date.now(),
            drillId: drill.id,
            side,
            success: false,
            grade: 'FAIL',
            totalFrames: gap,
            usedShortcut: false,
            usedNegativeEdge: false,
            isOD: false,
            strayInputs: 1,
            cancelGapFrames: gap,
            headline: '一键取消绿冲失败：拉后 (←/↙) 时无法触发一键招架绿冲！',
            details: [
              'SF6 机制规定：按住后方向（1/4/7）时按 MP+MK 不会触发取消绿冲（防防御误触耗气）。',
              '请确保按招架时方向回到中立 •(5)、↓(2) 或 →(6)！',
            ],
            faultFrameRange: [frame.frameIndex - 1, frame.frameIndex],
          };
        }

        this.activeCancel = null;
        this.lateCancelWatch = null;
        this.lastTriggerFrame = frame.frameIndex;
        return this.buildSuccessResult(
          drill,
          side,
          {
            matched: true,
            motion: '66',
            startFrame: frame.frameIndex - gap,
            endFrame: frame.frameIndex,
            totalFrames: gap,
            usedShortcut: false,
            usedNegativeEdge: false,
            isOD: false,
            strayInputs: 0,
            triggerButton: 'PARRY',
          },
          `取消绿冲成功（一键招架）· ${starterLabel} 后第 ${gap}F`,
          [`使用 SF6 一键 MP+MK 取消绿冲，衔接间隔 ${gap}F / ${winFrames}F`],
          gap
        );
      }

      // Method 2: Classic 66 Forward Dash Cancel Drive Rush
      const dashMatch = matchMotionDirections(this.buffer, '66', options, this.buffer.length - 1);
      if (dashMatch.matched) {
        this.activeCancel = null;
        this.lateCancelWatch = null;
        this.lastTriggerFrame = frame.frameIndex;
        return this.buildSuccessResult(
          drill,
          side,
          {
            ...dashMatch,
            usedNegativeEdge: false,
            isOD: false,
            triggerButton: 'NONE',
          },
          `取消绿冲成功（前前 66）· ${starterLabel} 后第 ${gap}F`,
          [`使用 66 前前取消绿冲，衔接间隔 ${gap}F / ${winFrames}F`],
          gap
        );
      }
    }

    // Step 2b: Late cancel watch
    if (this.lateCancelWatch) {
      const gap = frame.frameIndex - this.lateCancelWatch.starterFrameIndex;
      const parryCheck = checkButtonTrigger(this.buffer, 'PARRY', options, false);
      const dashMatch = matchMotionDirections(this.buffer, '66', options, this.buffer.length - 1);
      if (parryCheck.matched || dashMatch.matched) {
        const starterLabel = this.lateCancelWatch.starterLabel;
        this.lateCancelWatch = null;
        this.lastTriggerFrame = frame.frameIndex;
        return {
          id: this.nextAttemptId(),
          timestamp: Date.now(),
          drillId: drill.id,
          side,
          success: false,
          grade: 'FAIL',
          totalFrames: gap,
          usedShortcut: false,
          usedNegativeEdge: false,
          isOD: false,
          strayInputs: 0,
          cancelGapFrames: gap,
          headline: `绿冲取消过晚：超出 ${winFrames}F 窗口（实际 ${gap}F，晚了 ${gap - winFrames}F）`,
          details: [
            `在 ${starterLabel} 之后第 ${gap}F 才触发绿冲输入，实战中将直接变成原地生招架或空前冲。`,
          ],
          faultFrameRange: [frame.frameIndex - gap, frame.frameIndex],
        };
      }
    }

    // Step 1: Detect starter normal
    if (starter && this.matchesNormal(frame, starter, options.strictness === 'strict_clean')) {
      this.activeCancel = {
        starterFrameIndex: frame.frameIndex,
        starterLabel: starter.label,
        windowFrames: winFrames,
      };
      this.lateCancelWatch = null;
    }

    return null;
  }

  // ==================== Detailed Failure Diagnostics Engine ====================
  private diagnoseMotionFailure(
    drill: DrillSpec,
    motion: MotionType,
    buttonReq: ButtonRequirement,
    options: ParseOptions,
    side: FacingSide,
    isCancelContext: boolean,
    cancelGapFrames?: number
  ): AttemptResult {
    const latest = this.buffer[this.buffer.length - 1];
    const recent35 = this.buffer.slice(-36);
    const compressedDirs = this.compressDirections(recent35);
    const details: string[] = [];
    let headline = isCancelContext ? '取消阶段搓招失败' : '搓招未判定';
    let chargeFramesHeld: number | undefined;

    // 1. Check if SF6 Native WOULD have succeeded while in Strict Clean mode!
    if (options.strictness === 'strict_clean') {
      const nativeMatch = evaluateMotionWithButton(this.buffer, motion, buttonReq, {
        ...options,
        strictness: 'sf6_native',
      });
      if (nativeMatch.matched) {
        headline = nativeMatch.usedShortcut
          ? `纯净严格模式未通过：使用了 ${nativeMatch.shortcutLabel ?? 'SF6 捷径'}`
          : '纯净严格模式未通过：包含多余杂键或节奏偏慢';
        if (nativeMatch.usedShortcut) {
          details.push(
            `实机 SF6 会通过「${nativeMatch.shortcutLabel}」出招，但当前为纯净严格模式，请练习完整标准路径。`
          );
        } else if (nativeMatch.strayInputs > 0) {
          details.push(
            `检测到 ${nativeMatch.strayInputs} 个多余杂键（例如过搓到 ↗(9) 或中途回中），请尝试更干净的手势。`
          );
        } else {
          details.push('输入节奏在 SF6 实机可勉强通过，但略超纯净严格模式的紧凑帧数窗口。');
        }
        return {
          id: this.nextAttemptId(),
          timestamp: Date.now(),
          drillId: drill.id,
          side,
          success: false,
          grade: 'FAIL',
          totalFrames: nativeMatch.totalFrames,
          usedShortcut: nativeMatch.usedShortcut,
          shortcutLabel: nativeMatch.shortcutLabel,
          usedNegativeEdge: false,
          isOD: false,
          strayInputs: nativeMatch.strayInputs,
          cancelGapFrames,
          headline,
          details,
          faultFrameRange: [nativeMatch.startFrame, latest.frameIndex],
        };
      }
    }

    // 2. Motion-specific precision diagnostics
    if (motion === '236' || motion === '214') {
      const diag: Direction = motion === '236' ? 3 : 1;
      const endDir: Direction = motion === '236' ? 6 : 4;
      const dirs = compressedDirs.map((d) => d.dir);

      const lastEndIdx = dirs.lastIndexOf(endDir);
      const lastDiagIdx = dirs.lastIndexOf(diag);
      const lastDownIdx = dirs.lastIndexOf(2);

      // Case A: Missed diagonal (2 -> 6 without 3)
      if (lastDownIdx !== -1 && lastEndIdx > lastDownIdx && (lastDiagIdx === -1 || lastDiagIdx < lastDownIdx)) {
        headline = `漏掉了斜向 ${DIRECTION_LABELS_ZH[diag]}`;
        details.push(
          `方向直接从 ↓(2) 跳到了 ${DIRECTION_LABELS_ZH[endDir]}，漏掉了关键的 ${DIRECTION_LABELS_ZH[diag]}。`
        );
        details.push('SF6 波动/旋风必须经过斜下方向！键盘/Hitbox 玩家请确保先按住下，再按下前，最后松开下。');
      }
      // Case B: Pressed button too early (on 3 or 2, never reached 6 yet)
      else if (latest.dir === diag && lastDownIdx !== -1 && lastDownIdx < lastDiagIdx) {
        headline = `按键过早（抢键）：在 ${DIRECTION_LABELS_ZH[diag]} 就按下了攻击键`;
        details.push(`拳脚按在 ${DIRECTION_LABELS_ZH[diag]} 帧，还没推到终点 ${DIRECTION_LABELS_ZH[endDir]}。`);
        details.push('提示：稍微延后 1~2F 按攻击键，确保先松开下键落到纯前/纯后方向。');
      }
      // Case C: Completed 236 / 214, but button was pressed too late!
      else {
        const looseEnd = this.findSequenceTooSlow(recent35, [2, diag, endDir]);
        if (looseEnd) {
          if (looseEnd.postGap > SF6_TIMING.BUTTON_AFTER_MOTION_NATIVE) {
            headline = `按键过晚：推完方向后隔了 ${looseEnd.postGap}F 才按攻击键`;
            details.push(
              `你在 ${looseEnd.postGap}F 前已完成 ${motion}，但攻击键晚按了（SF6 缓冲上限约 10F）。`
            );
          } else {
            headline = `搓招速度偏慢：步骤间隔 ${looseEnd.maxStepGap}F 超出窗口`;
            details.push(
              `方向衔接最慢一步耗时 ${looseEnd.maxStepGap}F（SF6 单步窗口约 11F），请加快方向滚动速度。`
            );
          }
        } else {
          headline = `方向路径不完整（当前轨迹：${dirs.slice(-6).join('→') || '无'}）`;
          details.push(`未检测到完整的 ${motion} 序列，当前落键方向为 ${DIRECTION_LABELS_ZH[latest.dir]}。`);
        }
      }
    } else if (motion === '623' || motion === '421') {
      const startD: Direction = motion === '623' ? 6 : 4;
      const diagD: Direction = motion === '623' ? 3 : 1;
      const dirs = compressedDirs.map((d) => d.dir);

      const hasStart = dirs.includes(startD);
      const hasDown = dirs.includes(2);
      const hasDiag = dirs.includes(diagD);

      if (!hasStart && hasDown && hasDiag) {
        headline = `缺少起手方向 ${DIRECTION_LABELS_ZH[startD]}`;
        details.push(`检测到 ↓(2) → ${DIRECTION_LABELS_ZH[diagD]}，但前面缺少起手 ${DIRECTION_LABELS_ZH[startD]}（搓成了波动）。`);
      } else if (hasStart && hasDown && !hasDiag) {
        headline = `漏掉了终点斜下 ${DIRECTION_LABELS_ZH[diagD]}`;
        details.push(`方向从 ↓(2) 直接跳到了 ${DIRECTION_LABELS_ZH[startD]} 或回中，漏掉了关键的 ${DIRECTION_LABELS_ZH[diagD]}。`);
      } else if (latest.dir === 2 && hasStart) {
        headline = '按键过早（抢键）：在 ↓(2) 就按了攻击键';
        details.push(`尚未推到 ${DIRECTION_LABELS_ZH[diagD]} 就提前落键，请等推到斜下后再按拳。`);
      } else {
        const loose = this.findSequenceTooSlow(recent35, [startD, 2, diagD]);
        if (loose) {
          headline =
            loose.postGap > SF6_TIMING.BUTTON_AFTER_MOTION_NATIVE
              ? `按键过晚：推完升龙后晚了 ${loose.postGap}F 才按攻击键`
              : `搓招速度偏慢：升龙步骤间隔达 ${loose.maxStepGap}F`;
          details.push('SF6 升龙每步间隔需在 11F 内，落键需在完成后的 10F 内。');
        } else {
          headline = `升龙路径不完整（轨迹：${dirs.slice(-6).join('→') || '无'}）`;
          details.push(`标准路径为 ${motion}（SF6 原生模式也支持 ${motion === '623' ? '323 / 636' : '121 / 414'} 捷径）。`);
        }
      }
    } else if (motion === 'charge_46' || motion === 'charge_28' || motion === 'charge_4646') {
      const reqCharge = options.chargeFrames ?? SF6_TIMING.CHARGE_DEFAULT_FRAMES;
      const isBack = motion === 'charge_46' || motion === 'charge_4646';
      const pred = isBack ? isBackDir : isDownDir;
      const endPred = isBack ? isForwardDir : isUpDir;
      const charge = scanRecentCharge(this.buffer, this.buffer.length - 1, pred, 40);
      chargeFramesHeld = charge.heldFrames;

      if (!charge.found || charge.heldFrames === 0) {
        headline = `未检测到${isBack ? '后方向 (1/4/7)' : '下方向 (1/2/3)'}蓄力`;
        details.push(`蓄力技需要先持续按住${isBack ? '后/斜下后' : '下/斜下'}满 ${reqCharge}F，再快速推向相反方向并按键。`);
      } else if (charge.heldFrames < reqCharge) {
        headline = `蓄力时间不足：仅蓄力 ${charge.heldFrames}F（还差 ${reqCharge - charge.heldFrames}F）`;
        details.push(`SF6 标准蓄力需满 ${reqCharge}F（约 0.75 秒），请观察蓄力槽变绿后再释放出招！`);
      } else if (!endPred(latest.dir) && !this.buffer.slice(-6).some((f) => endPred(f.dir))) {
        headline = `未推到终点方向${isBack ? ' →(6)' : ' ↑(8)'}（抢键过早）`;
        details.push(`蓄力已满 ${charge.heldFrames}F，但按键时还未推到${isBack ? '前方向' : '上方向'}！`);
      } else if (charge.releaseGapFrames > SF6_TIMING.CHARGE_RELEASE_GRACE_NATIVE) {
        headline = `蓄力释放过慢：松开蓄力已过去 ${charge.releaseGapFrames}F（窗口 12F）`;
        details.push('蓄力满帧后，松开蓄力到按键必须在约 12F 内完成，否则蓄力槽失效。');
      } else {
        headline = motion === 'charge_4646' ? '蓄力超杀尾段 6→4→6 不完整' : '蓄力衔接失败';
        details.push(
          motion === 'charge_4646'
            ? `蓄力已满 ${charge.heldFrames}F，请确认在释放后快速完成了 前(6)→后(4)→前(6)+按键。`
            : '请检查蓄力方向释放到终点方向的同步度。'
        );
      }
    } else if (motion === '360' || motion === '720') {
      const win = motion === '360' ? SF6_TIMING.SPD_360_WINDOW_NATIVE : SF6_TIMING.SPD_720_WINDOW_NATIVE;
      const slice = this.buffer.slice(-win);
      const missing: string[] = [];
      if (!slice.some((f) => isBackDir(f.dir))) missing.push('←(左)');
      if (!slice.some((f) => isDownDir(f.dir))) missing.push('↓(下)');
      if (!slice.some((f) => isForwardDir(f.dir))) missing.push('→(右)');
      if (!slice.some((f) => isUpDir(f.dir))) missing.push('↑(上)');

      if (motion === '360' && missing.length > 0) {
        headline = `一圈投缺少主方向：${missing.join('、')}`;
        details.push(`SF6 一圈投需在 ${win}F 内集齐「上下左右」四个主方向（斜向同时计入相邻两主向）。`);
        details.push('小技巧：可采用 6→3→2→1→4→7+P（在 ↖(7) 瞬间按拳，避免跳起来）！');
      } else if (motion === '720') {
        headline = `两圈投旋转不足（需在 ${win}F 内完成约 540°~720°）`;
        details.push(
          missing.length > 0
            ? `最近窗口缺少方向：${missing.join('、')}`
            : '第一圈已完成，但第二圈未在时间窗口内集齐至少 3 个主方向，请加快转圈速度！'
        );
      } else {
        headline = '转圈速度偏慢或方向重叠不足';
        details.push(`请确保在 ${win}F 内连续划过 270° 以上并同步按拳。`);
      }
    } else if (motion === '236236' || motion === '214214') {
      const base = motion === '236236' ? '236' : '214';
      const firstHalf = matchMotionDirections(
        this.buffer,
        base,
        { ...options, strictness: 'sf6_native' },
        this.buffer.length - 1
      );
      const dirs = compressedDirs.map((d) => d.dir);
      if (firstHalf.matched) {
        headline = `只判定了单次 ${base}（超杀需要连续两次 ${base}）`;
        details.push('第二次波动可能漏了关键方向，或第一次波动超出了 34F 超杀总缓冲窗口。');
        details.push(`当前输入轨迹：${dirs.slice(-10).join('→')}`);
      } else {
        headline = `超杀 ${motion} 轨迹不完整或速度过慢`;
        details.push(`最近轨迹：${dirs.slice(-10).join('→') || '无'}。标准超杀需在约 34F 内完成两次 ${base}。`);
      }
    } else if (motion === '22') {
      const dirs = compressedDirs.map((d) => d.dir);
      const downCount = dirs.filter((d) => isDownDir(d)).length;
      if (downCount < 2) {
        headline = '只检测到一次 ↓(2)（缺少回中或第二次按下）';
        details.push('下下招式必须完成 ↓(2) → 松开回中(5) → ↓(2) + 攻击键。');
      } else {
        headline = '两次 ↓(2) 间隔过长（超出 14F 窗口）';
        details.push('请更紧凑地连点两次下方向并在第二次按下时立即落键。');
      }
    }

    return {
      id: this.nextAttemptId(),
      timestamp: Date.now(),
      drillId: drill.id,
      side,
      success: false,
      grade: 'FAIL',
      totalFrames: 0,
      usedShortcut: false,
      usedNegativeEdge: false,
      isOD: false,
      strayInputs: 0,
      chargeFramesHeld,
      cancelGapFrames,
      headline,
      details,
      faultFrameRange: [Math.max(0, latest.frameIndex - 15), latest.frameIndex],
    };
  }

  private compressDirections(frames: FrameInput[]): Array<{ dir: Direction; frameIndex: number }> {
    const out: Array<{ dir: Direction; frameIndex: number }> = [];
    for (const f of frames) {
      if (out.length === 0 || out[out.length - 1].dir !== f.dir) {
        out.push({ dir: f.dir, frameIndex: f.frameIndex });
      }
    }
    return out;
  }

  private findSequenceTooSlow(
    frames: FrameInput[],
    seq: Direction[]
  ): { maxStepGap: number; postGap: number } | null {
    if (frames.length === 0) return null;
    const indices: number[] = new Array(seq.length).fill(-1);
    let searchEnd = frames.length - 1;

    for (let s = seq.length - 1; s >= 0; s--) {
      let found = -1;
      for (let i = searchEnd; i >= 0; i--) {
        if (frames[i].dir === seq[s]) {
          found = i;
          break;
        }
      }
      if (found === -1) return null;
      indices[s] = found;
      searchEnd = found - 1;
    }

    let maxStepGap = 0;
    for (let i = 1; i < indices.length; i++) {
      maxStepGap = Math.max(maxStepGap, indices[i] - indices[i - 1]);
    }
    const postGap = frames.length - 1 - indices[indices.length - 1];
    return { maxStepGap, postGap };
  }
}
