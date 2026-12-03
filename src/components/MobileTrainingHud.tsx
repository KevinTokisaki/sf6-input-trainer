import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Flame,
  History,
  Info,
  RotateCcw,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react';
import type {
  AttackButton,
  AttemptResult,
  ChallengeMode,
  DrillSpec,
  DrillStats,
  FacingSide,
  InputHistoryEntry,
  LiveCancelStatus,
  LiveChargeStatus,
  LiveJumpStatus,
  SideStats,
  TrainerSettings,
} from '../types/sf6';
import { DIRECTION_ARROWS } from '../engine/socd';

const MINI_BUTTON_STYLES: Record<AttackButton, string> = {
  LP: 'bg-sky-500 text-slate-950',
  MP: 'bg-amber-400 text-slate-950',
  HP: 'bg-rose-500 text-white',
  LK: 'bg-cyan-400 text-slate-950',
  MK: 'bg-orange-400 text-slate-950',
  HK: 'bg-pink-500 text-white',
};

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
  const avgFrames =
    stats.successes > 0
      ? (stats.totalSuccessFrames / stats.successes).toFixed(1)
      : null;
  return { rate, avgFrames };
}

interface MiniInputRibbonProps {
  entries: InputHistoryEntry[];
  faultFrameRange?: [number, number];
  maxItems?: number;
  onOpenFullHistory: () => void;
}

export const MiniInputRibbon: React.FC<MiniInputRibbonProps> = ({
  entries,
  faultFrameRange,
  maxItems = 10,
  onOpenFullHistory,
}) => {
  // Show chronological left-to-right (oldest -> newest on the right) for intuitive combo reading
  const recent = entries.slice(0, maxItems).reverse();

  return (
    <button
      type="button"
      onClick={onOpenFullHistory}
      className="flex w-full items-center gap-1.5 rounded-lg border border-slate-800/90 bg-slate-950/85 px-2 py-1 text-left overflow-hidden hover:border-slate-700 cursor-pointer shrink-0"
      title="点击查看完整 60fps 指令历史与 1P/2P 统计"
    >
      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-400 shrink-0">
        <History className="h-3 w-3 text-amber-400" />
        历史
      </span>

      <div className="flex flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
        {recent.length === 0 ? (
          <span className="text-[10px] text-slate-500">搓招后在此实时显示逐帧指令流...</span>
        ) : (
          recent.map((entry, idx) => {
            const isNewest = idx === recent.length - 1;
            const isFault =
              faultFrameRange !== undefined &&
              entry.endFrame >= faultFrameRange[0] &&
              entry.startFrame <= faultFrameRange[1];
            const isDiag =
              entry.rawDir === 1 ||
              entry.rawDir === 3 ||
              entry.rawDir === 7 ||
              entry.rawDir === 9;
            return (
              <span
                key={entry.id}
                className={`inline-flex items-center gap-0.5 rounded px-1 py-0.5 font-mono text-[10px] shrink-0 border ${
                  isFault
                    ? 'border-rose-500/70 bg-rose-950/65 text-rose-200'
                    : isNewest
                      ? 'border-amber-400/50 bg-slate-800/90 text-white'
                      : 'border-slate-800 bg-slate-900/80 text-slate-300'
                }`}
              >
                <span className="text-[9px] text-slate-400 tabular-nums">
                  {Math.min(99, entry.duration)}
                </span>
                <span className={`font-black ${isDiag ? 'text-amber-300' : ''}`}>
                  {DIRECTION_ARROWS[entry.rawDir]}
                </span>
                {entry.buttons.map((b) => (
                  <span
                    key={b}
                    className={`rounded px-0.5 text-[8px] font-black leading-tight ${MINI_BUTTON_STYLES[b]}`}
                  >
                    {b}
                  </span>
                ))}
              </span>
            );
          })
        )}
      </div>
    </button>
  );
};

interface MobileStatsOverviewProps {
  drill: DrillSpec;
  side: FacingSide;
  drillStats: DrillStats;
  onResetDrillStats: () => void;
}

export const MobileStatsOverview: React.FC<MobileStatsOverviewProps> = ({
  drill,
  side,
  drillStats,
  onResetDrillStats,
}) => {
  const m1 = formatSideMetrics(drillStats['1P']);
  const m2 = formatSideMetrics(drillStats['2P']);

  return (
    <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
      <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3">
        <div className="text-xs font-black text-white">{drill.name}</div>
        <p className="mt-1 text-xs text-slate-400 leading-relaxed">{drill.description}</p>
        <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-slate-950/70 p-2 text-[11px] text-amber-200/90 border border-slate-800">
          <Info className="h-3.5 w-3.5 shrink-0 text-amber-400 mt-0.5" />
          <span>{drill.tips}</span>
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
          <Flame className="h-4 w-4 text-amber-400" />
          1P / 2P 两侧精准度统计对比
        </div>
        <button
          type="button"
          onClick={onResetDrillStats}
          className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-slate-900 px-2 py-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" />
          清空本招
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {(
          [
            { key: '1P' as const, title: '1P 朝右 →', stats: drillStats['1P'], m: m1, accent: 'sky' },
            { key: '2P' as const, title: '← 2P 朝左', stats: drillStats['2P'], m: m2, accent: 'rose' },
          ]
        ).map(({ key, title, stats, m, accent }) => {
          const isCurrent = side === key;
          return (
            <div
              key={key}
              className={`rounded-xl border p-3 ${
                isCurrent
                  ? accent === 'sky'
                    ? 'border-sky-500/50 bg-sky-950/20'
                    : 'border-rose-500/50 bg-rose-950/20'
                  : 'border-slate-800 bg-slate-950/50 opacity-85'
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
                      当前
                    </span>
                  )}
                </span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {stats.successes} / {stats.attempts} 次
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 text-center font-mono tabular-nums">
                <div className="rounded bg-slate-900/90 py-1.5 px-1">
                  <div className="text-[10px] text-slate-500">成功率</div>
                  <div className="text-sm font-black text-white">
                    {m.rate !== null ? `${m.rate}%` : '--'}
                  </div>
                </div>
                <div className="rounded bg-slate-900/90 py-1.5 px-1">
                  <div className="text-[10px] text-slate-500">最高连成</div>
                  <div className="text-sm font-black text-amber-300">{stats.bestStreak}</div>
                </div>
                <div className="rounded bg-slate-900/90 py-1.5 px-1">
                  <div className="text-[10px] text-slate-500">最快耗时</div>
                  <div className="text-sm font-black text-emerald-400">
                    {stats.fastestFrames !== null ? `${stats.fastestFrames}F` : '--'}
                  </div>
                </div>
                <div className="rounded bg-slate-900/90 py-1.5 px-1">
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
    </div>
  );
};

interface MobileTrainingHudProps {
  mode: 'portrait' | 'landscape';
  drill: DrillSpec;
  side: FacingSide;
  challengeMode: ChallengeMode;
  challengeProgress: number;
  challengeCleared: boolean;
  settings: TrainerSettings;
  lastAttempt: AttemptResult | null;
  history: InputHistoryEntry[];
  chargeStatus: LiveChargeStatus;
  cancelStatus: LiveCancelStatus;
  jumpStatus: LiveJumpStatus;
  walkForwardFrames: number;
  walkForwardReady: boolean;
  liveHint: string | null;
  drillStats: DrillStats;
  onChangeChallengeMode: (mode: ChallengeMode) => void;
  onResetChallenge: () => void;
  onToggleStrictness: () => void;
  onToggleNegativeEdge: () => void;
  onOpenHistoryDrawer: () => void;
}

export const MobileTrainingHud: React.FC<MobileTrainingHudProps> = ({
  mode,
  drill,
  side,
  challengeMode,
  challengeProgress,
  challengeCleared,
  settings,
  lastAttempt,
  history,
  chargeStatus,
  cancelStatus,
  jumpStatus,
  walkForwardFrames,
  walkForwardReady,
  liveHint,
  drillStats,
  onChangeChallengeMode,
  onResetChallenge,
  onToggleStrictness,
  onToggleNegativeEdge,
  onOpenHistoryDrawer,
}) => {
  const displayNotation = mirrorNotationFor2P(drill.notation, side);
  const currentSideStats = drillStats[side];
  const sideRate =
    currentSideStats.attempts > 0
      ? Math.round((currentSideStats.successes / currentSideStats.attempts) * 100)
      : null;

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

  const currentChargeFrames = isBackCharge ? chargeStatus.backFrames : chargeStatus.downFrames;
  const chargePct = Math.min(
    100,
    Math.round((currentChargeFrames / Math.max(1, chargeStatus.targetFrames)) * 100)
  );
  const chargeReady = isBackCharge ? chargeStatus.backReady : chargeStatus.downReady;

  const renderGradeTag = (attempt: AttemptResult) => {
    switch (attempt.grade) {
      case 'PERFECT':
        return (
          <span className="inline-flex items-center gap-1 rounded border border-amber-300/60 bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-black text-amber-200 shrink-0">
            <Sparkles className="h-3 w-3 text-amber-300" />
            PERFECT
          </span>
        );
      case 'CLEAN':
        return (
          <span className="inline-flex items-center gap-1 rounded border border-emerald-400/60 bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black text-emerald-200 shrink-0">
            <CheckCircle2 className="h-3 w-3 text-emerald-400" />
            SUCCESS
          </span>
        );
      case 'PASS_SHORTCUT':
        return (
          <span className="inline-flex items-center gap-1 rounded border border-cyan-400/60 bg-cyan-500/20 px-1.5 py-0.5 text-[10px] font-black text-cyan-200 shrink-0">
            <Zap className="h-3 w-3 text-cyan-300" />
            捷径通过
          </span>
        );
      case 'PASS_NEG_EDGE':
        return (
          <span className="inline-flex items-center gap-1 rounded border border-violet-400/60 bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-black text-violet-200 shrink-0">
            <Zap className="h-3 w-3 text-violet-300" />
            松键出招
          </span>
        );
      case 'FAIL':
        return (
          <span className="inline-flex items-center gap-1 rounded border border-rose-500/60 bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-black text-rose-200 shrink-0">
            <AlertTriangle className="h-3 w-3 text-rose-400" />
            失误
          </span>
        );
    }
  };

  const renderCompactGauge = () => {
    if (isChargeDrill) {
      return (
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1">
          <span className="text-[10px] font-bold text-slate-400 shrink-0">
            {isBackCharge ? '后蓄力' : '下蓄力'}
          </span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full transition-all duration-75 ${
                chargeReady ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              style={{ width: `${chargePct}%` }}
            />
          </div>
          <span
            className={`font-mono text-[10px] font-bold tabular-nums shrink-0 ${
              chargeReady ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {currentChargeFrames}/{chargeStatus.targetFrames}F{chargeReady ? ' ✓' : ''}
          </span>
        </div>
      );
    }

    if (isAirDrill) {
      const total = Math.max(1, jumpStatus.totalJumpFrames);
      const activeJump = jumpStatus.jumpFrame > 0;
      const inLowZone =
        activeJump &&
        jumpStatus.jumpFrame >= jumpStatus.minAirFrames &&
        jumpStatus.lowAirMaxFrames !== undefined &&
        jumpStatus.jumpFrame <= jumpStatus.lowAirMaxFrames;
      const pct = Math.min(100, (jumpStatus.jumpFrame / total) * 100);
      const minPct = (jumpStatus.minAirFrames / total) * 100;
      const lowMaxPct = jumpStatus.lowAirMaxFrames
        ? (jumpStatus.lowAirMaxFrames / total) * 100
        : minPct;

      return (
        <div className="rounded-lg border border-indigo-500/35 bg-slate-950/80 px-2.5 py-1">
          <div className="flex items-center justify-between gap-2 text-[10px] mb-1">
            <span className="font-bold text-indigo-200 truncate">
              45F 跳跃高度{jumpStatus.tkBuffered ? ' ⚡TK预存' : ''}
            </span>
            <span
              className={`font-mono font-bold tabular-nums shrink-0 ${
                inLowZone ? 'text-emerald-400' : activeJump ? 'text-indigo-300' : 'text-slate-500'
              }`}
            >
              {!activeJump
                ? '起跳开始'
                : `${jumpStatus.jumpFrame}/${total}F${inLowZone ? ' 低空!' : ''}`}
            </span>
          </div>
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className="absolute inset-y-0 left-0 bg-rose-500/45"
              style={{ width: `${(jumpStatus.jumpStartupFrames / total) * 100}%` }}
            />
            {jumpStatus.lowAirMaxFrames && (
              <div
                className="absolute inset-y-0 bg-emerald-400/50"
                style={{
                  left: `${minPct}%`,
                  width: `${Math.max(0, lowMaxPct - minPct)}%`,
                }}
              />
            )}
            {activeJump && (
              <div
                className="absolute top-0 bottom-0 w-1.5 rounded-full bg-white shadow-[0_0_8px_#fff]"
                style={{ left: `calc(${pct}% - 3px)` }}
              />
            )}
          </div>
        </div>
      );
    }

    if (isCancelDrill) {
      const remainPct = cancelStatus.active
        ? Math.max(
            5,
            100 - (cancelStatus.elapsedFrames / Math.max(1, cancelStatus.windowFrames)) * 100
          )
        : 0;
      return (
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1">
          <span className="text-[10px] font-bold text-slate-400 shrink-0">取消窗</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full ${
                cancelStatus.active ? 'bg-gradient-to-r from-lime-400 to-amber-400' : 'bg-slate-700/40'
              }`}
              style={{ width: `${remainPct}%` }}
            />
          </div>
          <span
            className={`font-mono text-[10px] font-bold tabular-nums shrink-0 ${
              cancelStatus.active ? 'text-lime-400' : 'text-slate-500'
            }`}
          >
            {cancelStatus.active
              ? `${cancelStatus.elapsedFrames}/${cancelStatus.windowFrames}F`
              : `等 ${drill.starterNormal?.label ?? drill.starterSpecial?.label ?? '起手'}`}
          </span>
        </div>
      );
    }

    if (drill.kind === 'anti_misinput') {
      const targetF = drill.walkForwardFrames ?? 10;
      const pct = walkForwardReady ? 100 : Math.min(100, Math.round((walkForwardFrames / targetF) * 100));
      return (
        <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-950/80 px-2.5 py-1">
          <span className="text-[10px] font-bold text-slate-400 shrink-0">前走立回</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full ${walkForwardReady ? 'bg-emerald-400' : 'bg-sky-400'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <span
            className={`font-mono text-[10px] font-bold tabular-nums shrink-0 ${
              walkForwardReady ? 'text-emerald-400' : 'text-sky-300'
            }`}
          >
            {walkForwardReady ? '就绪 41236!' : `${walkForwardFrames}/${targetF}F`}
          </span>
        </div>
      );
    }

    return null;
  };

  // --- LANDSCAPE COMPACT HUD (fits in ~95-115px height above split touch deck!) ---
  if (mode === 'landscape') {
    return (
      <div className="flex flex-col gap-1.5 shrink-0">
        <div className="grid grid-cols-[1.15fr_1fr] gap-2 items-stretch">
          {/* Left HUD card: Notation + live gauge / streak */}
          <div className="flex flex-col justify-between gap-1 rounded-xl border border-slate-800/90 bg-[#10141d]/90 px-3 py-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <div className="font-mono text-lg sm:text-xl font-black tracking-wide text-amber-300 truncate">
                {displayNotation}
              </div>
              <div className="flex items-center gap-1 shrink-0 font-mono text-[10px] tabular-nums">
                {challengeMode === 'streak_10' ? (
                  <span className="inline-flex items-center gap-1 rounded bg-amber-400/20 border border-amber-400/50 px-1.5 py-0.5 font-bold text-amber-200">
                    <Trophy className="h-3 w-3 text-amber-400" />
                    {challengeProgress}/10
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenHistoryDrawer}
                    className="rounded bg-slate-900 border border-slate-700 px-1.5 py-0.5 text-slate-300 cursor-pointer"
                  >
                    {side} {sideRate !== null ? `${sideRate}%` : '--'} · 连{currentSideStats.currentStreak}
                  </button>
                )}
              </div>
            </div>

            {renderCompactGauge() ?? (
              <div className="text-[10px] text-slate-400 truncate">
                {liveHint ?? drill.tips}
              </div>
            )}
          </div>

          {/* Right HUD card: Real-time verdict */}
          <div
            key={lastAttempt?.id ?? 'idle-land'}
            className={`flex flex-col justify-center rounded-xl border px-3 py-1.5 min-w-0 transition-colors ${
              !lastAttempt
                ? 'border-slate-800/90 bg-[#10141d]/90'
                : lastAttempt.success
                  ? 'border-emerald-500/50 bg-emerald-950/30 animate-flash-success'
                  : 'border-rose-500/55 bg-rose-950/35 animate-flash-fail'
            }`}
          >
            {!lastAttempt ? (
              <div className="text-[11px] text-slate-400 leading-snug line-clamp-2">
                直接滑搓或按键开始训练，每次出招自动诊断帧数、漏斜向、串招与取消时机。
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {renderGradeTag(lastAttempt)}
                    <span className="text-xs font-extrabold text-white truncate">
                      {lastAttempt.headline}
                    </span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 font-mono text-[10px] tabular-nums">
                    {lastAttempt.totalFrames > 0 && (
                      <span className="rounded bg-slate-900/90 px-1.5 py-0.5 text-amber-300">
                        {lastAttempt.totalFrames}F
                      </span>
                    )}
                    {lastAttempt.cancelGapFrames !== undefined && (
                      <span className="rounded bg-slate-900/90 px-1.5 py-0.5 text-lime-300">
                        取{lastAttempt.cancelGapFrames}F
                      </span>
                    )}
                    {lastAttempt.airFrame !== undefined && (
                      <span className="rounded bg-slate-900/90 px-1.5 py-0.5 text-indigo-300">
                        空{lastAttempt.airFrame}F
                      </span>
                    )}
                  </div>
                </div>
                {lastAttempt.details[0] && (
                  <p className="mt-0.5 text-[10px] text-slate-300 truncate">
                    {lastAttempt.details[0]}
                  </p>
                )}
              </>
            )}
          </div>
        </div>

        <MiniInputRibbon
          entries={history}
          faultFrameRange={lastAttempt && !lastAttempt.success ? lastAttempt.faultFrameRange : undefined}
          maxItems={14}
          onOpenFullHistory={onOpenHistoryDrawer}
        />
      </div>
    );
  }

  // --- PORTRAIT COMPACT STAGE (Zero-scroll upper screen above fixed bottom touch dock) ---
  return (
    <div className="flex flex-1 min-h-0 flex-col gap-2 overflow-hidden">
      {/* Target Notation + Quick Toggles */}
      <section className="rounded-xl border border-slate-800/90 bg-[#10141d]/95 p-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] font-bold text-slate-500">
              {side === '1P' ? '1P 目标指令 (朝右)' : '2P 镜像指令 (朝左)'}
            </div>
            <div className="font-mono text-xl font-black tracking-wide text-amber-300 truncate">
              {displayNotation}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenHistoryDrawer}
            className="flex flex-col items-end rounded-lg border border-slate-800 bg-slate-950/80 px-2 py-1 font-mono text-[10px] tabular-nums shrink-0 cursor-pointer"
          >
            <span className="text-slate-300 font-bold">
              {side} {sideRate !== null ? `${sideRate}%` : '--'}
            </span>
            <span className="text-amber-300/90">
              连成 {currentSideStats.currentStreak} · 最佳 {currentSideStats.bestStreak}
            </span>
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px]">
          <button
            type="button"
            onClick={onToggleStrictness}
            className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
              settings.strictness === 'strict_clean'
                ? 'border-rose-400/60 bg-rose-500/15 text-rose-200'
                : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {settings.strictness === 'strict_clean' ? '严格模式' : 'SF6 原生'}
          </button>
          <button
            type="button"
            onClick={onToggleNegativeEdge}
            className={`rounded border px-2 py-0.5 font-semibold cursor-pointer ${
              settings.negativeEdgeEnabled
                ? 'border-violet-400/50 bg-violet-500/15 text-violet-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            松键:{settings.negativeEdgeEnabled ? '开' : '关'}
          </button>
          <button
            type="button"
            onClick={() =>
              onChangeChallengeMode(challengeMode === 'free' ? 'streak_10' : 'free')
            }
            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-semibold cursor-pointer ${
              challengeMode === 'streak_10'
                ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                : 'border-slate-700 bg-slate-900 text-slate-400'
            }`}
          >
            <Trophy className="h-2.5 w-2.5" />
            {challengeMode === 'streak_10' ? `10连 ${challengeProgress}/10` : '10连挑战'}
          </button>
          {challengeMode === 'streak_10' && (
            <button
              type="button"
              onClick={onResetChallenge}
              className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-slate-400 cursor-pointer"
            >
              重置
            </button>
          )}
        </div>

        {/* 10-streak progress bar */}
        {challengeMode === 'streak_10' && (
          <div className="mt-1.5 grid grid-cols-10 gap-1">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div
                key={idx}
                className={`h-1.5 rounded-full ${
                  idx < challengeProgress
                    ? challengeCleared
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                    : 'bg-slate-800'
                }`}
              />
            ))}
          </div>
        )}

        {/* Dynamic live gauge if applicable */}
        {(() => {
          const gauge = renderCompactGauge();
          return gauge ? <div className="mt-2">{gauge}</div> : null;
        })()}
      </section>

      {/* Horizontal Mini Input Ribbon */}
      <MiniInputRibbon
        entries={history}
        faultFrameRange={lastAttempt && !lastAttempt.success ? lastAttempt.faultFrameRange : undefined}
        maxItems={10}
        onOpenFullHistory={onOpenHistoryDrawer}
      />

      {/* Diagnostic Verdict Card (absorbs remaining upper space cleanly without page scrolling) */}
      <section
        key={lastAttempt?.id ?? 'idle-port'}
        className={`flex-1 min-h-0 overflow-y-auto rounded-xl border p-2.5 transition-colors ${
          !lastAttempt
            ? 'border-slate-800/90 bg-[#10141d]/95'
            : lastAttempt.success
              ? 'border-emerald-500/45 bg-emerald-950/25 animate-flash-success'
              : 'border-rose-500/50 bg-rose-950/30 animate-flash-fail'
        }`}
      >
        {!lastAttempt ? (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-300">
              <Info className="h-3.5 w-3.5 shrink-0" />
              练习提示
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{drill.tips}</p>
            {liveHint && <p className="text-[11px] font-semibold text-emerald-300">{liveHint}</p>}
          </div>
        ) : (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 min-w-0">
                {renderGradeTag(lastAttempt)}
                <span className="text-xs font-extrabold text-white truncate">
                  {lastAttempt.headline}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1 font-mono text-[10px] tabular-nums">
                {lastAttempt.totalFrames > 0 && (
                  <span className="rounded bg-slate-900/90 border border-slate-700 px-1.5 py-0.5 text-amber-300">
                    {lastAttempt.totalFrames}F
                  </span>
                )}
                {lastAttempt.cancelGapFrames !== undefined && (
                  <span className="rounded bg-slate-900/90 border border-slate-700 px-1.5 py-0.5 text-lime-300">
                    取消 {lastAttempt.cancelGapFrames}F
                  </span>
                )}
                {lastAttempt.chargeFramesHeld !== undefined && (
                  <span className="rounded bg-slate-900/90 border border-slate-700 px-1.5 py-0.5 text-emerald-300">
                    蓄力 {lastAttempt.chargeFramesHeld}F
                  </span>
                )}
                {lastAttempt.airFrame !== undefined && (
                  <span className="rounded bg-slate-900/90 border border-indigo-500/50 px-1.5 py-0.5 text-indigo-300">
                    高度 {lastAttempt.airFrame}F
                  </span>
                )}
              </div>
            </div>

            {lastAttempt.details.length > 0 && (
              <ul className="space-y-1 text-[11px] text-slate-300 leading-snug">
                {lastAttempt.details.slice(0, 2).map((line, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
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
    </div>
  );
};
