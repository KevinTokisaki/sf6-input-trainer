import React from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Flame,
  Info,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import type {
  AttemptResult,
  ChallengeMode,
  DrillSpec,
  DrillStats,
  FacingSide,
  LiveCancelStatus,
  LiveChargeStatus,
  LiveJumpStatus,
  SideStats,
  TrainerSettings,
} from '../types/sf6';
import { CATEGORY_META } from '../data/drills';
import { DIRECTION_ARROWS } from '../engine/socd';

interface TrainingStageProps {
  drill: DrillSpec;
  side: FacingSide;
  challengeMode: ChallengeMode;
  challengeProgress: number;
  challengeCleared: boolean;
  settings: TrainerSettings;
  lastAttempt: AttemptResult | null;
  chargeStatus: LiveChargeStatus;
  cancelStatus: LiveCancelStatus;
  jumpStatus: LiveJumpStatus;
  walkForwardFrames: number;
  walkForwardReady: boolean;
  liveHint: string | null;
  drillStats: DrillStats;
  onToggleSide: () => void;
  onChangeChallengeMode: (mode: ChallengeMode) => void;
  onResetChallenge: () => void;
  onResetDrillStats: () => void;
  onToggleStrictness: () => void;
  onToggleNegativeEdge: () => void;
}

/** Mirrors directional arrow symbols in notation string when viewing on 2P side */
function mirrorNotationFor2P(notation: string, side: FacingSide): string {
  if (side === '1P') return notation;
  const map: Record<string, string> = {
    '→': '←',
    '←': '→',
    '↘': '↙',
    '↙': '↘',
    '↗': '↖',
    '↖': '↗',
  };
  return notation
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('');
}

function formatSideMetrics(stats: SideStats) {
  const rate =
    stats.attempts > 0 ? Math.round((stats.successes / stats.attempts) * 100) : null;
  const perfectRate =
    stats.successes > 0 ? Math.round((stats.perfects / stats.successes) * 100) : null;
  const avgFrames =
    stats.successes > 0
      ? (stats.totalSuccessFrames / stats.successes).toFixed(1)
      : null;
  return { rate, perfectRate, avgFrames };
}

export const TrainingStage: React.FC<TrainingStageProps> = ({
  drill,
  side,
  challengeMode,
  challengeProgress,
  challengeCleared,
  settings,
  lastAttempt,
  chargeStatus,
  cancelStatus,
  jumpStatus,
  walkForwardFrames,
  walkForwardReady,
  liveHint,
  drillStats,
  onToggleSide,
  onChangeChallengeMode,
  onResetChallenge,
  onResetDrillStats,
  onToggleStrictness,
  onToggleNegativeEdge,
}) => {
  const isChargeDrill =
    drill.motion === 'charge_46' ||
    drill.motion === 'charge_28' ||
    drill.motion === 'charge_4646';
  const isBackCharge = drill.motion === 'charge_46' || drill.motion === 'charge_4646';
  const isCancelDrill =
    drill.kind === 'cancel_special' ||
    drill.kind === 'cancel_super_from_special' ||
    drill.kind === 'cancel_drive_rush' ||
    drill.kind === 'air_cancel';
  const isAirDrill = drill.kind === 'air_special' || drill.kind === 'air_cancel';

  const currentChargeFrames = isBackCharge
    ? chargeStatus.backFrames
    : chargeStatus.downFrames;
  const chargePct = Math.min(
    100,
    Math.round((currentChargeFrames / Math.max(1, chargeStatus.targetFrames)) * 100)
  );
  const chargeReady = isBackCharge ? chargeStatus.backReady : chargeStatus.downReady;

  const displayNotation = mirrorNotationFor2P(drill.notation, side);

  const metrics1P = formatSideMetrics(drillStats['1P']);
  const metrics2P = formatSideMetrics(drillStats['2P']);

  const socdLabel =
    settings.socdMode === 'sf6_neutral'
      ? 'SF6 回中'
      : settings.socdMode === 'up_priority'
        ? '上优先'
        : '后按优先';

  const renderGradeBadge = (attempt: AttemptResult) => {
    switch (attempt.grade) {
      case 'PERFECT':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300/60 bg-amber-400/20 px-2.5 py-1 text-xs font-black tracking-wide text-amber-200">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            PERFECT 完美纯净
          </span>
        );
      case 'CLEAN':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/60 bg-emerald-500/20 px-2.5 py-1 text-xs font-black tracking-wide text-emerald-200">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            SUCCESS 成功出招
          </span>
        );
      case 'PASS_SHORTCUT':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/60 bg-cyan-500/20 px-2.5 py-1 text-xs font-black tracking-wide text-cyan-200">
            <Zap className="h-3.5 w-3.5 text-cyan-300" />
            PASS · SF6 捷径
          </span>
        );
      case 'PASS_NEG_EDGE':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-violet-400/60 bg-violet-500/20 px-2.5 py-1 text-xs font-black tracking-wide text-violet-200">
            <Zap className="h-3.5 w-3.5 text-violet-300" />
            PASS · 松键出招
          </span>
        );
      case 'FAIL':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/60 bg-rose-500/20 px-2.5 py-1 text-xs font-black tracking-wide text-rose-200">
            <AlertTriangle className="h-3.5 w-3.5 text-rose-400" />
            FAIL 精准度失误
          </span>
        );
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Main Drill Target Banner */}
      <section className="rounded-xl border border-slate-800/90 bg-[#10141d]/95 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-md bg-slate-800/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${CATEGORY_META[drill.category].accent}`}
              >
                {CATEGORY_META[drill.category].label}
              </span>
              <span className="text-xs text-slate-400 font-mono">{drill.subtitle}</span>
            </div>
            <h1 className="mt-1.5 text-xl font-black tracking-tight text-white">
              {drill.name}
            </h1>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed max-w-2xl">
              {drill.description}
            </p>
          </div>

          {/* 1P / 2P & Mode Controls */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleSide}
              title="切换 1P / 2P 面向（快捷键 Tab）"
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                side === '1P'
                  ? 'border-sky-400/60 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25'
                  : 'border-rose-400/60 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              {side === '1P' ? '1P 朝右 →' : '← 2P 朝左'}
              <kbd className="ml-1 rounded bg-slate-900/80 px-1 py-0.5 text-[9px] text-slate-400">
                Tab
              </kbd>
            </button>

            <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950/80 p-0.5 text-xs">
              <button
                type="button"
                onClick={() => onChangeChallengeMode('free')}
                className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  challengeMode === 'free'
                    ? 'bg-slate-700 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                自由刷练
              </button>
              <button
                type="button"
                onClick={() => onChangeChallengeMode('streak_10')}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                  challengeMode === 'streak_10'
                    ? 'bg-amber-400 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Trophy className="h-3 w-3" />
                10 连挑战
              </button>
            </div>
          </div>
        </div>

        {/* Target Notation Display + Quick Rule Toggles */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/80 px-4 py-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-500">
              目标指令 · {side === '1P' ? '1P 物理方向 (朝右)' : '2P 物理方向 (已自动镜像朝左)'}
            </div>
            <div className="mt-1 font-mono text-2xl sm:text-3xl font-black tracking-wide text-amber-300">
              {displayNotation}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={onToggleStrictness}
              title="点击切换 SF6 原生判定 / 纯净严格模式"
              className={`rounded-md border px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                settings.strictness === 'strict_clean'
                  ? 'border-rose-400/60 bg-rose-500/15 text-rose-200'
                  : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
              }`}
            >
              {settings.strictness === 'strict_clean'
                ? '严格模式（禁捷径/零杂键）'
                : 'SF6 原生判定（含捷径）'}
            </button>

            <button
              type="button"
              onClick={onToggleNegativeEdge}
              title="点击独立开关 SF6 松键出招 (Negative Edge)"
              className={`rounded-md border px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                settings.negativeEdgeEnabled
                  ? 'border-violet-400/50 bg-violet-500/15 text-violet-200'
                  : 'border-slate-700 bg-slate-900 text-slate-400'
              }`}
            >
              松键出招: {settings.negativeEdgeEnabled ? '开' : '关'}
            </button>

            <span className="rounded-md border border-slate-700/80 bg-slate-900 px-2 py-1 text-slate-300">
              SOCD: {socdLabel}
            </span>
          </div>
        </div>

        {/* 10-Streak Challenge Tracker */}
        {challengeMode === 'streak_10' && (
          <div className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/8 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-xs mb-2">
              <div className="flex items-center gap-2 font-bold text-amber-200">
                <Trophy className="h-4 w-4 text-amber-400" />
                {challengeCleared
                  ? `🎉 ${side} 连续 10 次完美达标！建议按 Tab 换边挑战另一侧！`
                  : `${side} 连续成功挑战：${challengeProgress} / 10（失误将归零）`}
              </div>
              <button
                type="button"
                onClick={onResetChallenge}
                className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] text-amber-300/80 hover:bg-amber-500/20 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                重置本轮
              </button>
            </div>
            <div className="grid grid-cols-10 gap-1.5">
              {Array.from({ length: 10 }).map((_, idx) => {
                const filled = idx < challengeProgress;
                return (
                  <div
                    key={idx}
                    className={`h-2.5 rounded-full transition-all ${
                      filled
                        ? challengeCleared
                          ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                          : 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.6)]'
                        : 'bg-slate-800'
                    }`}
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* Dynamic Live Gauges (Charge / Cancel Window / Walk-Forward Anti-Misinput) */}
        {isChargeDrill && (
          <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/75 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-slate-300">
                {isBackCharge ? '后方向蓄力槽 (1/4/7)' : '下方向蓄力槽 (1/2/3)'}
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  chargeReady ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {currentChargeFrames}F / {chargeStatus.targetFrames}F{' '}
                {chargeReady ? '✓ 已满帧可发招！' : ''}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all duration-75 ${
                  chargeReady
                    ? 'bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.9)]'
                    : 'bg-amber-400'
                }`}
                style={{ width: `${chargePct}%` }}
              />
            </div>
          </div>
        )}

        {/* Live 45F SF6 Jump Arc & Air-Height Zone Visualizer */}
        {isAirDrill && (() => {
          const total = Math.max(1, jumpStatus.totalJumpFrames);
          const startupPct = (jumpStatus.jumpStartupFrames / total) * 100;
          const minPct = (jumpStatus.minAirFrames / total) * 100;
          const lowMaxPct = jumpStatus.lowAirMaxFrames
            ? (jumpStatus.lowAirMaxFrames / total) * 100
            : minPct;

          const activeJump = jumpStatus.jumpFrame > 0;
          const orbX = activeJump ? (jumpStatus.jumpFrame / total) * 340 + 10 : 10;
          const orbY = 54 - jumpStatus.heightNormalized * 42;
          const inLowZone =
            activeJump &&
            jumpStatus.jumpFrame >= jumpStatus.minAirFrames &&
            jumpStatus.lowAirMaxFrames !== undefined &&
            jumpStatus.jumpFrame <= jumpStatus.lowAirMaxFrames;
          const inLegalAir = activeJump && jumpStatus.jumpFrame >= jumpStatus.minAirFrames;

          return (
            <div className="mt-3 rounded-lg border border-indigo-500/30 bg-slate-950/80 px-3.5 py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs mb-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-indigo-200">
                    SF6 45F 跳跃高度与低空窗口监测
                  </span>
                  {jumpStatus.tkBuffered && (
                    <span className="rounded-full border border-amber-300/60 bg-amber-400/20 px-2 py-0.5 text-[10px] font-black text-amber-200 animate-pulse">
                      ⚡ 虎膝 (TK) 方向已预存
                    </span>
                  )}
                </div>
                <span
                  className={`font-mono font-bold tabular-nums ${
                    inLowZone
                      ? 'text-emerald-400'
                      : inLegalAir
                        ? 'text-indigo-300'
                        : activeJump
                          ? 'text-amber-300'
                          : 'text-slate-500'
                  }`}
                >
                  {!activeJump
                    ? '地面待机（输入起跳 ↗/↑/↖ 开始）'
                    : jumpStatus.jumpFrame <= jumpStatus.jumpStartupFrames
                      ? `起跳硬直 ${jumpStatus.jumpFrame}/${jumpStatus.jumpStartupFrames}F (未离地)`
                      : jumpStatus.jumpFrame < jumpStatus.minAirFrames
                        ? `上升中 ${jumpStatus.jumpFrame}F (需 ≥ ${jumpStatus.minAirFrames}F 最低高度)`
                        : `${jumpStatus.jumpDir ? DIRECTION_ARROWS[jumpStatus.jumpDir] : ''} 滞空 ${jumpStatus.jumpFrame}/${total}F${inLowZone ? ' ⚡ 黄金低空!' : ''}`}
                </span>
              </div>

              {/* SVG Parabolic Jump Arc */}
              <svg
                viewBox="0 0 360 62"
                className="w-full h-14 overflow-visible rounded bg-slate-900/70 border border-slate-800/80"
                preserveAspectRatio="none"
              >
                {/* Ground line */}
                <line x1="8" y1="54" x2="352" y2="54" stroke="#334155" strokeWidth="1" />

                {/* Startup zone shading */}
                <rect
                  x="10"
                  y="4"
                  width={(jumpStatus.jumpStartupFrames / total) * 340}
                  height="50"
                  fill="rgba(244,63,94,0.14)"
                />
                {/* Below min height shading */}
                {jumpStatus.minAirFrames > jumpStatus.jumpStartupFrames && (
                  <rect
                    x={10 + (jumpStatus.jumpStartupFrames / total) * 340}
                    y="4"
                    width={((jumpStatus.minAirFrames - jumpStatus.jumpStartupFrames) / total) * 340}
                    height="50"
                    fill="rgba(245,158,11,0.12)"
                  />
                )}
                {/* Low-Air golden window shading */}
                {jumpStatus.lowAirMaxFrames && jumpStatus.lowAirMaxFrames > jumpStatus.minAirFrames && (
                  <rect
                    x={10 + (jumpStatus.minAirFrames / total) * 340}
                    y="4"
                    width={((jumpStatus.lowAirMaxFrames - jumpStatus.minAirFrames) / total) * 340}
                    height="50"
                    fill="rgba(16,185,129,0.16)"
                  />
                )}

                {/* Parabolic trajectory curve */}
                <path
                  d={`M ${10 + (jumpStatus.jumpStartupFrames / total) * 340} 54 Q ${
                    10 + ((jumpStatus.jumpStartupFrames + total) / 2 / total) * 340
                  } -28 350 54`}
                  fill="none"
                  stroke="#6366f1"
                  strokeWidth="2"
                  strokeDasharray="4 3"
                  opacity="0.7"
                />

                {/* Live fighter orb */}
                <circle
                  cx={orbX}
                  cy={orbY}
                  r={activeJump ? 6 : 4}
                  fill={
                    inLowZone
                      ? '#34d399'
                      : inLegalAir
                        ? '#818cf8'
                        : activeJump
                          ? '#fbbf24'
                          : '#64748b'
                  }
                  stroke="#ffffff"
                  strokeWidth="1.5"
                />
              </svg>

              {/* Legend bar */}
              <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                <div className="bg-rose-500/80" style={{ width: `${startupPct}%` }} />
                <div
                  className="bg-amber-400/80"
                  style={{ width: `${Math.max(0, minPct - startupPct)}%` }}
                />
                {jumpStatus.lowAirMaxFrames && (
                  <div
                    className="bg-emerald-400"
                    style={{ width: `${Math.max(0, lowMaxPct - minPct)}%` }}
                  />
                )}
                <div
                  className="bg-indigo-500/70"
                  style={{ width: `${Math.max(0, 100 - lowMaxPct)}%` }}
                />
              </div>

              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-rose-500" />
                    1–{jumpStatus.jumpStartupFrames}F 起跳硬直
                  </span>
                  {jumpStatus.minAirFrames > jumpStatus.jumpStartupFrames && (
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full bg-amber-400" />
                      {jumpStatus.jumpStartupFrames + 1}–{jumpStatus.minAirFrames - 1}F 高度不足
                    </span>
                  )}
                  {jumpStatus.lowAirMaxFrames && (
                    <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      {jumpStatus.minAirFrames}–{jumpStatus.lowAirMaxFrames}F 黄金低空区
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-full bg-indigo-400" />
                    常规滞空区 (至 {total}F 落地)
                  </span>
                </div>
                {liveHint && <span className="font-semibold text-amber-300">{liveHint}</span>}
              </div>
            </div>
          );
        })()}

        {isCancelDrill && (
          <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/75 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-slate-300">
                取消窗口监测 ({drill.starterNormal?.label ?? drill.starterSpecial?.label ?? '起手技'} ➔ 取消)
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  cancelStatus.active ? 'text-lime-400' : 'text-slate-500'
                }`}
              >
                {cancelStatus.active
                  ? `窗口开启中！${cancelStatus.elapsedFrames}F / ${cancelStatus.windowFrames}F`
                  : `等待起手技 ${drill.starterNormal?.label ?? drill.starterSpecial?.label ?? ''}...`}
              </span>
            </div>
            <div className="h-3 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-none ${
                  cancelStatus.active
                    ? 'bg-gradient-to-r from-lime-400 to-amber-400 shadow-[0_0_12px_rgba(163,230,53,0.8)]'
                    : 'bg-slate-700/40'
                }`}
                style={{
                  width: cancelStatus.active
                    ? `${Math.max(
                        5,
                        100 - (cancelStatus.elapsedFrames / Math.max(1, cancelStatus.windowFrames)) * 100
                      )}%`
                    : '0%',
                }}
              />
            </div>
          </div>
        )}

        {drill.kind === 'anti_misinput' && (
          <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/75 px-3.5 py-2.5">
            <div className="flex items-center justify-between text-xs mb-1.5">
              <span className="font-semibold text-slate-300">
                前走立回蓄势监测（模拟实战前走带入 → 缓冲）
              </span>
              <span
                className={`font-mono font-bold tabular-nums ${
                  walkForwardReady ? 'text-emerald-400' : 'text-sky-300'
                }`}
              >
                {walkForwardReady
                  ? '✓ 前走就绪！立即 41236+P 防串升龙'
                  : `按住前方向：${walkForwardFrames}F / ${drill.walkForwardFrames ?? 10}F`}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all duration-75 ${
                  walkForwardReady ? 'bg-emerald-400' : 'bg-sky-400'
                }`}
                style={{
                  width: `${
                    walkForwardReady
                      ? 100
                      : Math.min(
                          100,
                          Math.round((walkForwardFrames / (drill.walkForwardFrames ?? 10)) * 100)
                        )
                  }%`,
                }}
              />
            </div>
            {liveHint && (
              <p className="mt-1.5 text-[11px] font-medium text-emerald-300">{liveHint}</p>
            )}
          </div>
        )}

        {/* Drill Tip */}
        <div className="mt-3 flex items-start gap-2 rounded-lg bg-slate-900/70 px-3 py-2 text-xs text-slate-400 border border-slate-800/70">
          <Info className="h-4 w-4 shrink-0 text-amber-400/90 mt-0.5" />
          <span>{drill.tips}</span>
        </div>
      </section>

      {/* Real-Time Diagnostic Verdict Panel */}
      <section
        key={lastAttempt?.id ?? 'idle'}
        className={`rounded-xl border p-4 transition-colors ${
          !lastAttempt
            ? 'border-slate-800/90 bg-[#10141d]/95'
            : lastAttempt.success
              ? 'border-emerald-500/45 bg-emerald-950/20 animate-flash-success'
              : 'border-rose-500/50 bg-rose-950/25 animate-flash-fail'
        }`}
      >
        {!lastAttempt ? (
          <div className="flex items-center justify-between gap-3 py-2">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                实时精准度诊断面板
              </div>
              <p className="mt-1 text-sm text-slate-300">
                请直接开始搓招！每次出招或失误都会在此精准分析：帧数耗时、漏斜向、抢键/晚按、串招、蓄力差帧或 OD 同步误差。
              </p>
            </div>
            <ShieldAlert className="h-8 w-8 shrink-0 text-slate-700" />
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {renderGradeBadge(lastAttempt)}
                <span className="text-sm sm:text-base font-extrabold text-white">
                  {lastAttempt.headline}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] tabular-nums">
                {lastAttempt.totalFrames > 0 && (
                  <span className="rounded bg-slate-900/90 border border-slate-700 px-2 py-0.5 text-amber-300">
                    总耗时 {lastAttempt.totalFrames}F
                  </span>
                )}
                {lastAttempt.cancelGapFrames !== undefined && (
                  <span className="rounded bg-slate-900/90 border border-slate-700 px-2 py-0.5 text-lime-300">
                    取消间隔 {lastAttempt.cancelGapFrames}F
                  </span>
                )}
                {lastAttempt.chargeFramesHeld !== undefined && (
                  <span className="rounded bg-slate-900/90 border border-slate-700 px-2 py-0.5 text-emerald-300">
                    蓄力 {lastAttempt.chargeFramesHeld}F
                  </span>
                )}
                {lastAttempt.airFrame !== undefined && (
                  <span className="rounded bg-slate-900/90 border border-indigo-500/50 px-2 py-0.5 text-indigo-300">
                    出手高度: 起跳第 {lastAttempt.airFrame}F
                    {lastAttempt.airZoneLabel ? ` · ${lastAttempt.airZoneLabel}` : ''}
                  </span>
                )}
                {lastAttempt.success && (
                  <span className="rounded bg-slate-900/90 border border-slate-700 px-2 py-0.5 text-slate-300">
                    杂键 {lastAttempt.strayInputs}
                  </span>
                )}
              </div>
            </div>

            {lastAttempt.details.length > 0 && (
              <ul className="mt-2.5 space-y-1 text-xs text-slate-300">
                {lastAttempt.details.map((line, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span
                      className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                        lastAttempt.success ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                    />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* 1P vs 2P Side-by-Side Precision Stats */}
      <section className="rounded-xl border border-slate-800/90 bg-[#10141d]/95 p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-amber-400" />
            <h3 className="text-xs font-bold tracking-wider uppercase text-slate-300">
              1P / 2P 两侧精准度统计对比（自动保存）
            </h3>
          </div>
          <button
            type="button"
            onClick={onResetDrillStats}
            className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            清空本招记录
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {(
            [
              { key: '1P' as const, title: '1P 朝右 →', stats: drillStats['1P'], m: metrics1P, accent: 'sky' },
              { key: '2P' as const, title: '← 2P 朝左', stats: drillStats['2P'], m: metrics2P, accent: 'rose' },
            ]
          ).map(({ key, title, stats, m, accent }) => {
            const isCurrent = side === key;
            return (
              <div
                key={key}
                className={`rounded-lg border p-3 transition-all ${
                  isCurrent
                    ? accent === 'sky'
                      ? 'border-sky-500/50 bg-sky-950/20'
                      : 'border-rose-500/50 bg-rose-950/20'
                    : 'border-slate-800 bg-slate-950/50 opacity-80'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span
                    className={`text-xs font-black ${
                      accent === 'sky' ? 'text-sky-300' : 'text-rose-300'
                    }`}
                  >
                    {title}
                    {isCurrent && (
                      <span className="ml-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] text-amber-300">
                        当前练习
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                    {stats.successes} / {stats.attempts} 次
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center font-mono tabular-nums">
                  <div className="rounded bg-slate-900/80 py-1.5 px-1">
                    <div className="text-[10px] text-slate-500">成功率</div>
                    <div className="text-sm font-black text-white">
                      {m.rate !== null ? `${m.rate}%` : '--'}
                    </div>
                  </div>
                  <div className="rounded bg-slate-900/80 py-1.5 px-1">
                    <div className="text-[10px] text-slate-500">最高连成</div>
                    <div className="text-sm font-black text-amber-300">
                      {stats.bestStreak}
                    </div>
                  </div>
                  <div className="rounded bg-slate-900/80 py-1.5 px-1">
                    <div className="text-[10px] text-slate-500">最快耗时</div>
                    <div className="text-sm font-black text-emerald-400">
                      {stats.fastestFrames !== null ? `${stats.fastestFrames}F` : '--'}
                    </div>
                  </div>
                  <div className="rounded bg-slate-900/80 py-1.5 px-1">
                    <div className="text-[10px] text-slate-500">平均帧速</div>
                    <div className="text-sm font-black text-cyan-300">
                      {m.avgFrames !== null ? `${m.avgFrames}F` : '--'}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
};
