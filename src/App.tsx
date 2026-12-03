import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronDown,
  Download,
  Gamepad2,
  History,
  Keyboard,
  ListFilter,
  Maximize2,
  Minimize2,
  Settings,
  Smartphone,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AttemptResult,
  ChallengeMode,
  ControllerViewMode,
  DrillSpec,
  DrillStats,
  FacingSide,
  FrameInput,
  InputHistoryEntry,
  LiveCancelStatus,
  LiveChargeStatus,
  LiveJumpStatus,
  TrainerSettings,
} from './types/sf6';
import { BUILTIN_DRILLS } from './data/drills';
import {
  HardwareInputManager,
  type ConnectedGamepadInfo,
} from './engine/inputManager';
import { DrillEvaluator } from './engine/drillEvaluator';
import { audioEngine } from './utils/audio';
import { haptics } from './utils/haptics';
import { useViewportMode } from './utils/useViewportMode';
import {
  createEmptyDrillStats,
  loadAllStats,
  loadCustomDrills,
  loadSettings,
  saveAllStats,
  saveCustomDrills,
  saveSettings,
} from './utils/storage';
import { DrillSidebar } from './components/DrillSidebar';
import { InputHistory } from './components/InputHistory';
import { TrainingStage } from './components/TrainingStage';
import { VirtualController } from './components/VirtualController';
import { SettingsModal } from './components/SettingsModal';
import { CustomDrillModal } from './components/CustomDrillModal';
import { MobileDrawer } from './components/MobileDrawer';
import {
  MobileStatsOverview,
  MobileTrainingHud,
} from './components/MobileTrainingHud';
import {
  InstallAppModal,
  type BeforeInstallPromptEvent,
} from './components/InstallAppModal';

const INITIAL_FRAME: FrameInput = {
  frameIndex: 0,
  rawDir: 5,
  dir: 5,
  pressed: [],
  justPressed: [],
  justReleased: [],
  rawCardinals: { up: false, down: false, left: false, right: false },
  stickVector: { x: 0, y: 0, source: 'none' },
};

const MAX_HISTORY_ENTRIES = 60;
const FIXED_FRAME_MS = 1000 / 60;

export default function App() {
  const viewport = useViewportMode();

  const [settings, setSettings] = useState<TrainerSettings>(() => loadSettings());
  const [customDrills, setCustomDrills] = useState<DrillSpec[]>(() => loadCustomDrills());
  const [allStats, setAllStats] = useState<Record<string, DrillStats>>(() => loadAllStats());

  const allDrills = useMemo(() => [...BUILTIN_DRILLS, ...customDrills], [customDrills]);

  const [selectedDrillId, setSelectedDrillId] = useState<string>(BUILTIN_DRILLS[0].id);
  const [side, setSide] = useState<FacingSide>('1P');
  const [challengeMode, setChallengeMode] = useState<ChallengeMode>('free');
  const [challengeProgress, setChallengeProgress] = useState(0);
  const [challengeCleared, setChallengeCleared] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [editingCustomDrill, setEditingCustomDrill] = useState<DrillSpec | null>(null);

  // Mobile HUD & drawer controls
  const [forceTouchHud, setForceTouchHud] = useState(false);
  const [manualTouchPad, setManualTouchPad] = useState<'auto' | 'show' | 'hide'>('auto');
  const [activeDrawer, setActiveDrawer] = useState<'none' | 'drills' | 'history_stats'>('none');
  const [historyDrawerTab, setHistoryDrawerTab] = useState<'history' | 'stats'>('history');
  const [collapsedMonitorTab, setCollapsedMonitorTab] = useState<'history' | 'stats'>('history');

  // PWA install prompt
  const deferredInstallRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [canNativeInstall, setCanNativeInstall] = useState(false);

  // Live 60fps UI state
  const [liveFrame, setLiveFrame] = useState<FrameInput>(INITIAL_FRAME);
  const [history, setHistory] = useState<InputHistoryEntry[]>([]);
  const [lastAttempt, setLastAttempt] = useState<AttemptResult | null>(null);
  const [activeGamepads, setActiveGamepads] = useState<ConnectedGamepadInfo[]>([]);
  const [rawAnalogAxes, setRawAnalogAxes] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [chargeStatus, setChargeStatus] = useState<LiveChargeStatus>({
    backFrames: 0,
    downFrames: 0,
    targetFrames: 45,
    backReady: false,
    downReady: false,
  });
  const [cancelStatus, setCancelStatus] = useState<LiveCancelStatus>({
    active: false,
    starterLabel: '',
    elapsedFrames: 0,
    windowFrames: 16,
  });
  const [jumpStatus, setJumpStatus] = useState<LiveJumpStatus>({
    airborne: false,
    jumpFrame: 0,
    totalJumpFrames: 45,
    jumpStartupFrames: 4,
    minAirFrames: 8,
    lowAirMaxFrames: 16,
    jumpDir: null,
    heightNormalized: 0,
    tkBuffered: false,
  });
  const [walkForwardFrames, setWalkForwardFrames] = useState(0);
  const [walkForwardReady, setWalkForwardReady] = useState(false);
  const [liveHint, setLiveHint] = useState<string | null>(null);

  const currentDrill = useMemo(
    () => allDrills.find((d) => d.id === selectedDrillId) ?? BUILTIN_DRILLS[0],
    [allDrills, selectedDrillId]
  );

  // Stable HardwareInputManager instance (always non-null for VirtualController inputSink)
  const [inputMgr] = useState<HardwareInputManager>(() => new HardwareInputManager());
  const evaluatorRef = useRef<DrillEvaluator>(new DrillEvaluator());
  const historyRef = useRef<InputHistoryEntry[]>([]);
  const historyIdRef = useRef(0);
  const settingsRef = useRef(settings);
  const drillRef = useRef(currentDrill);
  const sideRef = useRef(side);
  const challengeModeRef = useRef(challengeMode);
  const prevChargeReadyRef = useRef(false);
  const prevCancelActiveRef = useRef(false);

  const useMobileHud = viewport.isMobileViewport || forceTouchHud;
  const hudOrientation: 'portrait' | 'landscape' = viewport.isLandscape
    ? 'landscape'
    : 'portrait';

  const showTouchPad =
    manualTouchPad === 'show'
      ? true
      : manualTouchPad === 'hide'
        ? false
        : !(settings.touch.autoHideOnGamepad && activeGamepads.length > 0);

  // Unlock iOS Safari Web Audio on first user touch / click / keydown
  useEffect(() => {
    const unlock = () => audioEngine.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Capture Android / Chromium PWA beforeinstallprompt event
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredInstallRef.current = e as BeforeInstallPromptEvent;
      setCanNativeInstall(true);
    };
    const onInstalled = () => {
      deferredInstallRef.current = null;
      setCanNativeInstall(false);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const handleTriggerNativeInstall = useCallback(async () => {
    const promptEvent = deferredInstallRef.current;
    if (!promptEvent) return;
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === 'accepted') {
      deferredInstallRef.current = null;
      setCanNativeInstall(false);
    }
  }, []);

  useEffect(() => {
    settingsRef.current = settings;
    saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    drillRef.current = currentDrill;
    evaluatorRef.current.reset();
    setLastAttempt(null);
    setChallengeProgress(0);
    setChallengeCleared(false);
    setLiveHint(null);
    prevChargeReadyRef.current = false;
    prevCancelActiveRef.current = false;
  }, [currentDrill]);

  useEffect(() => {
    sideRef.current = side;
    evaluatorRef.current.reset();
    setChallengeProgress(0);
    setChallengeCleared(false);
  }, [side]);

  useEffect(() => {
    challengeModeRef.current = challengeMode;
  }, [challengeMode]);

  useEffect(() => {
    saveCustomDrills(customDrills);
  }, [customDrills]);

  useEffect(() => {
    saveAllStats(allStats);
  }, [allStats]);

  // Suspend input sampling into drills when modals or mobile drawers are open
  const isOverlayOpen =
    settingsOpen || customModalOpen || installModalOpen || activeDrawer !== 'none';

  useEffect(() => {
    inputMgr.setSuspended(isOverlayOpen);
  }, [inputMgr, isOverlayOpen]);

  // Tab hotkey to flip 1P / 2P side instantly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isOverlayOpen) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        setSide((prev) => (prev === '1P' ? '2P' : '1P'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOverlayOpen]);

  const recordAttempt = useCallback((attempt: AttemptResult) => {
    setLastAttempt(attempt);

    // Update persistent 1P / 2P stats
    setAllStats((prev) => {
      const existing = prev[attempt.drillId] ?? createEmptyDrillStats();
      const s = existing[attempt.side];
      const nextStreak = attempt.success ? s.currentStreak + 1 : 0;
      const nextSide = {
        attempts: s.attempts + 1,
        successes: s.successes + (attempt.success ? 1 : 0),
        perfects: s.perfects + (attempt.grade === 'PERFECT' ? 1 : 0),
        currentStreak: nextStreak,
        bestStreak: Math.max(s.bestStreak, nextStreak),
        fastestFrames:
          attempt.success && attempt.totalFrames > 0
            ? s.fastestFrames === null
              ? attempt.totalFrames
              : Math.min(s.fastestFrames, attempt.totalFrames)
            : s.fastestFrames,
        totalSuccessFrames:
          s.totalSuccessFrames + (attempt.success ? attempt.totalFrames : 0),
      };
      return {
        ...prev,
        [attempt.drillId]: {
          ...existing,
          [attempt.side]: nextSide,
        },
      };
    });

    // Audio, haptics & 10-streak challenge update
    const curSettings = settingsRef.current;
    if (attempt.success) {
      if (attempt.grade === 'PERFECT') {
        haptics.perfect(curSettings.touch.hapticsEnabled);
      } else {
        haptics.success(curSettings.touch.hapticsEnabled);
      }
      if (challengeModeRef.current === 'streak_10') {
        setChallengeProgress((prev) => {
          const next = Math.min(10, prev + 1);
          if (next === 10 && prev < 10) {
            setChallengeCleared(true);
            audioEngine.playChallengeComplete(curSettings.audioEnabled, curSettings.audioVolume);
          } else if (attempt.grade === 'PERFECT') {
            audioEngine.playPerfect(curSettings.audioEnabled, curSettings.audioVolume);
          } else if (attempt.grade === 'PASS_SHORTCUT') {
            audioEngine.playShortcut(curSettings.audioEnabled, curSettings.audioVolume);
          } else {
            audioEngine.playSuccess(curSettings.audioEnabled, curSettings.audioVolume);
          }
          return next;
        });
      } else {
        if (attempt.grade === 'PERFECT') {
          audioEngine.playPerfect(curSettings.audioEnabled, curSettings.audioVolume);
        } else if (attempt.grade === 'PASS_SHORTCUT') {
          audioEngine.playShortcut(curSettings.audioEnabled, curSettings.audioVolume);
        } else {
          audioEngine.playSuccess(curSettings.audioEnabled, curSettings.audioVolume);
        }
      }
    } else {
      haptics.fail(curSettings.touch.hapticsEnabled);
      audioEngine.playFail(curSettings.audioEnabled, curSettings.audioVolume);
      if (challengeModeRef.current === 'streak_10') {
        setChallengeProgress(0);
        setChallengeCleared(false);
      }
    }
  }, []);

  // Main fixed-timestep 60fps engine loop
  useEffect(() => {
    inputMgr.attach();

    let rafId = 0;
    let lastTime = performance.now();
    let accumulator = 0;
    let uiTickCounter = 0;

    const sameButtons = (a: string[], b: string[]) =>
      a.length === b.length && a.every((v, i) => v === b[i]);

    const step = (now: number) => {
      const delta = Math.min(80, Math.max(0, now - lastTime));
      lastTime = now;
      accumulator += delta;

      let latestSample: ReturnType<HardwareInputManager['sampleFrame']> | null = null;
      let latestTick: ReturnType<DrillEvaluator['processFrame']> | null = null;
      let historyChanged = false;

      while (accumulator >= FIXED_FRAME_MS) {
        accumulator -= FIXED_FRAME_MS;
        const curSettings = settingsRef.current;
        const curDrill = drillRef.current;
        const curSide = sideRef.current;

        const sample = inputMgr.sampleFrame(curSettings, curSide);
        latestSample = sample;

        const f = sample.frame;

        // Update SF6 vertical compressed Input History (newest at index 0)
        const list = historyRef.current;
        const top = list[0];
        if (top && top.rawDir === f.rawDir && sameButtons(top.buttons, f.pressed)) {
          top.duration += 1;
          top.endFrame = f.frameIndex;
          historyChanged = true;
        } else {
          // Only record non-idle transitions or neutral after an active input
          if (list.length > 0 || f.rawDir !== 5 || f.pressed.length > 0) {
            historyIdRef.current += 1;
            const newEntry: InputHistoryEntry = {
              id: historyIdRef.current,
              startFrame: f.frameIndex,
              endFrame: f.frameIndex,
              duration: 1,
              rawDir: f.rawDir,
              dir: f.dir,
              buttons: [...f.pressed],
            };
            list.unshift(newEntry);
            if (list.length > MAX_HISTORY_ENTRIES) {
              list.pop();
            }
            historyChanged = true;
          }
        }

        // Evaluate SF6 motion & drill rules
        const tick = evaluatorRef.current.processFrame(f, curDrill, curSettings, curSide);
        latestTick = tick;

        // Audio & haptic cue when charge reaches 45F full ready!
        const isBackCharge =
          curDrill.motion === 'charge_46' || curDrill.motion === 'charge_4646';
        const isDownCharge = curDrill.motion === 'charge_28';
        const nowReady = isBackCharge
          ? tick.chargeStatus.backReady
          : isDownCharge
            ? tick.chargeStatus.downReady
            : false;
        if (nowReady && !prevChargeReadyRef.current) {
          audioEngine.playChargeReady(curSettings.audioEnabled, curSettings.audioVolume);
          haptics.chargeReady(curSettings.touch.hapticsEnabled);
        }
        prevChargeReadyRef.current = nowReady;

        // Audio cue when cancel window opens on starter normal/special
        if (tick.cancelStatus.active && !prevCancelActiveRef.current) {
          audioEngine.playCancelOpen(curSettings.audioEnabled, curSettings.audioVolume);
        }
        prevCancelActiveRef.current = tick.cancelStatus.active;

        if (tick.result) {
          recordAttempt(tick.result);
        }
      }

      if (latestSample && latestTick) {
        uiTickCounter += 1;
        setLiveFrame(latestSample.frame);
        setChargeStatus(latestTick.chargeStatus);
        setCancelStatus(latestTick.cancelStatus);
        setJumpStatus(latestTick.jumpStatus);
        setWalkForwardFrames(latestTick.walkForwardFrames);
        setWalkForwardReady(latestTick.walkForwardReady);
        setLiveHint(latestTick.liveHint);
        setRawAnalogAxes(latestSample.rawAnalogAxes);

        if (historyChanged) {
          setHistory([...historyRef.current]);
        }

        // Update connected gamepad list roughly 4x/sec to avoid redundant renders
        if (uiTickCounter % 15 === 0) {
          setActiveGamepads(latestSample.activeGamepads);
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      inputMgr.detach();
    };
  }, [inputMgr, recordAttempt]);

  const handleClearHistory = () => {
    historyRef.current = [];
    setHistory([]);
    setLastAttempt(null);
  };

  const handleSaveCustomDrill = (drill: DrillSpec) => {
    setCustomDrills((prev) => {
      const exists = prev.some((d) => d.id === drill.id);
      return exists ? prev.map((d) => (d.id === drill.id ? drill : d)) : [...prev, drill];
    });
    setSelectedDrillId(drill.id);
  };

  const handleDeleteCustomDrill = (id: string) => {
    setCustomDrills((prev) => prev.filter((d) => d.id !== id));
    if (selectedDrillId === id) {
      setSelectedDrillId(BUILTIN_DRILLS[0].id);
    }
  };

  const handleResetCurrentDrillStats = () => {
    setAllStats((prev) => ({
      ...prev,
      [currentDrill.id]: createEmptyDrillStats(),
    }));
  };

  const toggleTouchPad = () => {
    setManualTouchPad((prev) => {
      if (prev === 'auto') return showTouchPad ? 'hide' : 'show';
      return prev === 'show' ? 'hide' : 'show';
    });
  };

  const handleToggleStrictness = () =>
    setSettings((s) => ({
      ...s,
      strictness: s.strictness === 'sf6_native' ? 'strict_clean' : 'sf6_native',
    }));

  const handleToggleNegativeEdge = () =>
    setSettings((s) => ({
      ...s,
      negativeEdgeEnabled: !s.negativeEdgeEnabled,
    }));

  const currentDrillStats = allStats[currentDrill.id] ?? createEmptyDrillStats();

  // Shared modals + mobile drawers
  const overlays = (
    <>
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        activeGamepads={activeGamepads}
        rawAnalogAxes={rawAnalogAxes}
        onUpdate={setSettings}
        onClose={() => setSettingsOpen(false)}
      />

      <CustomDrillModal
        open={customModalOpen}
        editingDrill={editingCustomDrill}
        onSave={handleSaveCustomDrill}
        onClose={() => setCustomModalOpen(false)}
      />

      <InstallAppModal
        open={installModalOpen}
        canNativeInstall={canNativeInstall}
        isStandalone={viewport.isStandalone}
        onTriggerNativeInstall={() => void handleTriggerNativeInstall()}
        onClose={() => setInstallModalOpen(false)}
      />

      {/* Mobile Drill Library Drawer */}
      <MobileDrawer
        open={activeDrawer === 'drills'}
        title="SF6 专项题库"
        subtitle="点击任意训练项即刻切换"
        placement={hudOrientation === 'landscape' ? 'right' : 'bottom'}
        onClose={() => setActiveDrawer('none')}
      >
        <DrillSidebar
          drills={allDrills}
          selectedDrillId={currentDrill.id}
          allStats={allStats}
          frameless
          onSelectDrill={(id) => {
            setSelectedDrillId(id);
            setActiveDrawer('none');
          }}
          onOpenNewCustom={() => {
            setEditingCustomDrill(null);
            setActiveDrawer('none');
            setCustomModalOpen(true);
          }}
          onEditCustom={(d) => {
            setEditingCustomDrill(d);
            setActiveDrawer('none');
            setCustomModalOpen(true);
          }}
          onDeleteCustom={handleDeleteCustomDrill}
        />
      </MobileDrawer>

      {/* Mobile Full Input History & 1P/2P Stats Drawer */}
      <MobileDrawer
        open={activeDrawer === 'history_stats'}
        title="指令历史与 1P / 2P 精准统计"
        subtitle={currentDrill.name}
        placement={hudOrientation === 'landscape' ? 'right' : 'bottom'}
        onClose={() => setActiveDrawer('none')}
      >
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-3 pt-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setHistoryDrawerTab('history')}
            className={`border-b-2 px-3 py-1.5 text-xs font-bold cursor-pointer ${
              historyDrawerTab === 'history'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400'
            }`}
          >
            60fps 逐帧指令历史 ({history.length})
          </button>
          <button
            type="button"
            onClick={() => setHistoryDrawerTab('stats')}
            className={`border-b-2 px-3 py-1.5 text-xs font-bold cursor-pointer ${
              historyDrawerTab === 'stats'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-slate-400'
            }`}
          >
            1P / 2P 统计与招式要点
          </button>
        </div>

        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {historyDrawerTab === 'history' ? (
            <InputHistory
              entries={history}
              side={side}
              faultFrameRange={
                lastAttempt && !lastAttempt.success ? lastAttempt.faultFrameRange : undefined
              }
              frameless
              onClear={handleClearHistory}
            />
          ) : (
            <MobileStatsOverview
              drill={currentDrill}
              side={side}
              drillStats={currentDrillStats}
              onResetDrillStats={handleResetCurrentDrillStats}
            />
          )}
        </div>
      </MobileDrawer>
    </>
  );

  // ============================================================================
  // MOBILE / IMMERSIVE TOUCH HUD MODE (Portrait Split-Screen & Landscape Handheld)
  // ============================================================================
  if (useMobileHud) {
    const isLand = hudOrientation === 'landscape';

    return (
      <div className="h-dvh w-full overflow-hidden sf6-grid-bg text-slate-100 flex flex-col select-none">
        {/* Compact Safe-Area Top Bar */}
        <header
          className={`shrink-0 border-b border-slate-800/90 bg-[#0b0e15]/95 backdrop-blur-md pt-[env(safe-area-inset-top)] ${
            isLand
              ? 'pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))]'
              : 'px-2.5'
          }`}
        >
          <div className={`flex items-center justify-between gap-1.5 ${isLand ? 'h-9' : 'h-11'}`}>
            {/* Left: Drill picker (flex-shrinks cleanly) + 1P/2P + quick landscape rule chips */}
            <div className="flex flex-1 items-center gap-1 min-w-0 overflow-hidden">
              <button
                type="button"
                onClick={() => setActiveDrawer('drills')}
                className={`inline-flex items-center gap-1 rounded-lg border border-amber-400/45 bg-amber-400/12 px-2 py-1 text-xs font-black text-amber-200 hover:bg-amber-400/20 min-w-0 cursor-pointer ${
                  isLand ? 'max-w-[260px]' : 'flex-1 max-w-full'
                }`}
              >
                <ListFilter className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                <span className="truncate">{currentDrill.name}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-75" />
              </button>

              <button
                type="button"
                onClick={() => setSide((s) => (s === '1P' ? '2P' : '1P'))}
                className={`inline-flex items-center gap-0.5 rounded-lg border px-1.5 py-1 text-[11px] font-black shrink-0 cursor-pointer ${
                  side === '1P'
                    ? 'border-sky-400/60 bg-sky-500/15 text-sky-200'
                    : 'border-rose-400/60 bg-rose-500/15 text-rose-200'
                }`}
              >
                <ArrowLeftRight className="h-3 w-3 shrink-0" />
                <span>{side}</span>
              </button>

              {isLand && (
                <>
                  <button
                    type="button"
                    onClick={handleToggleStrictness}
                    className={`hidden sm:inline-flex rounded-md border px-2 py-1 text-[10px] font-bold shrink-0 cursor-pointer ${
                      settings.strictness === 'strict_clean'
                        ? 'border-rose-400/60 bg-rose-500/15 text-rose-200'
                        : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                    }`}
                  >
                    {settings.strictness === 'strict_clean' ? '严格' : '原生'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setChallengeMode((m) => (m === 'free' ? 'streak_10' : 'free'))
                    }
                    className={`hidden sm:inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10px] font-bold shrink-0 cursor-pointer ${
                      challengeMode === 'streak_10'
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    <Trophy className="h-3 w-3" />
                    10连
                  </button>
                </>
              )}
            </div>

            {/* Right: History/Stats, Virtual Pad toggle, Install, Sound, Settings */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setHistoryDrawerTab('stats');
                  setActiveDrawer('history_stats');
                }}
                title="完整指令历史与 1P/2P 统计"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-slate-900/90 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:text-white cursor-pointer"
              >
                <History className="h-3.5 w-3.5 text-amber-400" />
                {isLand && <span>历史/统计</span>}
              </button>

              <button
                type="button"
                onClick={toggleTouchPad}
                title={showTouchPad ? '收起虚拟控制器（适合外接手柄）' : '展开虚拟触控控制器'}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer ${
                  showTouchPad
                    ? 'border-slate-700 bg-slate-900/90 text-slate-200'
                    : activeGamepads.length > 0
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-amber-400/50 bg-amber-400/15 text-amber-200'
                }`}
              >
                {activeGamepads.length > 0 ? (
                  <Gamepad2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Smartphone className="h-3.5 w-3.5 text-amber-400" />
                )}
                <span>{showTouchPad ? '藏键' : '触控'}</span>
              </button>

              {!viewport.isStandalone && (
                <button
                  type="button"
                  onClick={() => setInstallModalOpen(true)}
                  title="安装到手机桌面（全屏离线使用）"
                  className="rounded-lg border border-slate-800 bg-slate-900/90 p-1.5 text-cyan-300 hover:border-cyan-500/50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  audioEngine.unlock();
                  setSettings((s) => ({ ...s, audioEnabled: !s.audioEnabled }));
                }}
                title={settings.audioEnabled ? '静音' : '开启音效'}
                className="rounded-lg border border-slate-800 bg-slate-900/90 p-1.5 text-slate-300 cursor-pointer"
              >
                {settings.audioEnabled ? (
                  <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5 text-slate-500" />
                )}
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                title="设置与触屏手感"
                className="rounded-lg border border-amber-400/45 bg-amber-400/15 p-1.5 text-amber-200 cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5" />
              </button>

              {!viewport.isMobileViewport && forceTouchHud && (
                <button
                  type="button"
                  onClick={() => setForceTouchHud(false)}
                  title="退出全屏触控 HUD 返回桌面三栏"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>三栏</span>
                </button>
              )}
            </div>
          </div>
        </header>

        {/* Main Zero-Scroll Mobile / Tablet HUD Stage */}
        {isLand ? (
          <main className="flex flex-1 min-h-0 flex-col justify-between gap-1.5 pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] pt-1.5 pb-[max(0.25rem,env(safe-area-inset-bottom))] overflow-hidden">
            <MobileTrainingHud
              mode="landscape"
              drill={currentDrill}
              side={side}
              challengeMode={challengeMode}
              challengeProgress={challengeProgress}
              challengeCleared={challengeCleared}
              settings={settings}
              lastAttempt={lastAttempt}
              history={history}
              chargeStatus={chargeStatus}
              cancelStatus={cancelStatus}
              jumpStatus={jumpStatus}
              walkForwardFrames={walkForwardFrames}
              walkForwardReady={walkForwardReady}
              liveHint={liveHint}
              drillStats={currentDrillStats}
              onChangeChallengeMode={(mode) => {
                setChallengeMode(mode);
                setChallengeProgress(0);
                setChallengeCleared(false);
              }}
              onResetChallenge={() => {
                setChallengeProgress(0);
                setChallengeCleared(false);
              }}
              onToggleStrictness={handleToggleStrictness}
              onToggleNegativeEdge={handleToggleNegativeEdge}
              onOpenHistoryDrawer={() => {
                setHistoryDrawerTab('history');
                setActiveDrawer('history_stats');
              }}
            />

            {showTouchPad ? (
              <div className="shrink-0">
                <VirtualController
                  frame={liveFrame}
                  settings={settings}
                  inputSink={inputMgr}
                  layout="mobile_landscape"
                  onChangeView={(view: ControllerViewMode) =>
                    setSettings((s) => ({ ...s, controllerView: view }))
                  }
                />
              </div>
            ) : (
              /* External gamepad / collapsed pad -> full 2-column landscape monitor */
              <div className="grid flex-1 min-h-0 grid-cols-[240px_1fr] gap-2 overflow-hidden pb-1">
                <InputHistory
                  entries={history}
                  side={side}
                  faultFrameRange={
                    lastAttempt && !lastAttempt.success ? lastAttempt.faultFrameRange : undefined
                  }
                  onClear={handleClearHistory}
                />
                <div className="flex flex-col rounded-xl border border-slate-800/90 bg-[#10141d]/95 overflow-hidden min-h-0">
                  <MobileStatsOverview
                    drill={currentDrill}
                    side={side}
                    drillStats={currentDrillStats}
                    onResetDrillStats={handleResetCurrentDrillStats}
                  />
                </div>
              </div>
            )}
          </main>
        ) : (
          <main className="flex flex-1 min-h-0 flex-col overflow-hidden">
            {showTouchPad ? (
              <>
                <div className="flex flex-1 min-h-0 flex-col px-2.5 pt-2 pb-1.5 overflow-hidden">
                  <MobileTrainingHud
                    mode="portrait"
                    drill={currentDrill}
                    side={side}
                    challengeMode={challengeMode}
                    challengeProgress={challengeProgress}
                    challengeCleared={challengeCleared}
                    settings={settings}
                    lastAttempt={lastAttempt}
                    history={history}
                    chargeStatus={chargeStatus}
                    cancelStatus={cancelStatus}
                    jumpStatus={jumpStatus}
                    walkForwardFrames={walkForwardFrames}
                    walkForwardReady={walkForwardReady}
                    liveHint={liveHint}
                    drillStats={currentDrillStats}
                    onChangeChallengeMode={(mode) => {
                      setChallengeMode(mode);
                      setChallengeProgress(0);
                      setChallengeCleared(false);
                    }}
                    onResetChallenge={() => {
                      setChallengeProgress(0);
                      setChallengeCleared(false);
                    }}
                    onToggleStrictness={handleToggleStrictness}
                    onToggleNegativeEdge={handleToggleNegativeEdge}
                    onOpenHistoryDrawer={() => {
                      setHistoryDrawerTab('history');
                      setActiveDrawer('history_stats');
                    }}
                  />
                </div>

                <div className="shrink-0">
                  <VirtualController
                    frame={liveFrame}
                    settings={settings}
                    inputSink={inputMgr}
                    layout="mobile_portrait"
                    onChangeView={(view: ControllerViewMode) =>
                      setSettings((s) => ({ ...s, controllerView: view }))
                    }
                  />
                </div>
              </>
            ) : (
              /* Portrait with touch pad collapsed (external gamepad): compact stage + full history/stats */
              <div className="flex flex-1 min-h-0 flex-col gap-2 px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] overflow-hidden">
                <div className="shrink-0 max-h-[42%] flex flex-col overflow-hidden">
                  <MobileTrainingHud
                    mode="portrait"
                    drill={currentDrill}
                    side={side}
                    challengeMode={challengeMode}
                    challengeProgress={challengeProgress}
                    challengeCleared={challengeCleared}
                    settings={settings}
                    lastAttempt={lastAttempt}
                    history={history}
                    chargeStatus={chargeStatus}
                    cancelStatus={cancelStatus}
                    jumpStatus={jumpStatus}
                    walkForwardFrames={walkForwardFrames}
                    walkForwardReady={walkForwardReady}
                    liveHint={liveHint}
                    drillStats={currentDrillStats}
                    onChangeChallengeMode={(mode) => {
                      setChallengeMode(mode);
                      setChallengeProgress(0);
                      setChallengeCleared(false);
                    }}
                    onResetChallenge={() => {
                      setChallengeProgress(0);
                      setChallengeCleared(false);
                    }}
                    onToggleStrictness={handleToggleStrictness}
                    onToggleNegativeEdge={handleToggleNegativeEdge}
                    onOpenHistoryDrawer={() => {
                      setHistoryDrawerTab('history');
                      setActiveDrawer('history_stats');
                    }}
                  />
                </div>

                <div className="flex flex-1 min-h-0 flex-col rounded-xl border border-slate-800/90 bg-[#10141d]/95 overflow-hidden">
                  <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/60 px-2.5 pt-1.5 shrink-0">
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setCollapsedMonitorTab('history')}
                        className={`border-b-2 px-2.5 py-1 text-xs font-bold cursor-pointer ${
                          collapsedMonitorTab === 'history'
                            ? 'border-amber-400 text-amber-300'
                            : 'border-transparent text-slate-400'
                        }`}
                      >
                        完整指令历史
                      </button>
                      <button
                        type="button"
                        onClick={() => setCollapsedMonitorTab('stats')}
                        className={`border-b-2 px-2.5 py-1 text-xs font-bold cursor-pointer ${
                          collapsedMonitorTab === 'stats'
                            ? 'border-amber-400 text-amber-300'
                            : 'border-transparent text-slate-400'
                        }`}
                      >
                        1P / 2P 统计
                      </button>
                    </div>
                    <span className="text-[10px] text-emerald-300/90 pb-1">
                      {activeGamepads.length > 0 ? '外接硬件模式' : '虚拟键已收起'}
                    </span>
                  </div>
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {collapsedMonitorTab === 'history' ? (
                      <InputHistory
                        entries={history}
                        side={side}
                        faultFrameRange={
                          lastAttempt && !lastAttempt.success
                            ? lastAttempt.faultFrameRange
                            : undefined
                        }
                        frameless
                        onClear={handleClearHistory}
                      />
                    ) : (
                      <MobileStatsOverview
                        drill={currentDrill}
                        side={side}
                        drillStats={currentDrillStats}
                        onResetDrillStats={handleResetCurrentDrillStats}
                      />
                    )}
                  </div>
                </div>
              </div>
            )}
          </main>
        )}

        {overlays}
      </div>
    );
  }

  // ============================================================================
  // CLASSIC DESKTOP 3-COLUMN ARENA (Zero regression + direct touch/click + HUD toggle)
  // ============================================================================
  return (
    <div className="min-h-screen sf6-grid-bg text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#0b0e15]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1600px] items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 font-black text-sm shadow-[0_0_16px_rgba(251,191,36,0.4)]">
              SF6
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-black tracking-tight text-white">
                  街霸6 搓招精准度训练室
                </span>
                <span className="hidden sm:inline rounded bg-amber-400/15 border border-amber-400/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                  60FPS CLASSIC ENGINE
                </span>
              </div>
              <p className="hidden md:block text-[11px] text-slate-400">
                原生捷径 · 松键出招 · OD 双键窗口 · 蓄力/取消/绿冲监测 · 键盘/手柄/摇杆/Hitbox/触屏全适配
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Hardware Device Status Pill */}
            <div
              onClick={() => setSettingsOpen(true)}
              title="点击配置键位与手柄校准"
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                activeGamepads.length > 0
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  : 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-slate-600'
              }`}
            >
              {activeGamepads.length > 0 ? (
                <>
                  <Gamepad2 className="h-3.5 w-3.5" />
                  <span className="max-w-[140px] truncate">
                    已连手柄/摇杆 ({activeGamepads.length})
                  </span>
                </>
              ) : (
                <>
                  <Keyboard className="h-3.5 w-3.5 text-amber-400" />
                  <span>键盘就绪（插手柄按键即连）</span>
                </>
              )}
            </div>

            {/* One-click Fullscreen Touch HUD toggle (ideal for iPad landscape / touchscreen laptops) */}
            <button
              type="button"
              onClick={() => setForceTouchHud(true)}
              title="切换为平板/掌机全屏触控 HUD 模式"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-900/90 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:border-amber-400/50 hover:text-amber-200 transition-colors cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden xl:inline">触控 HUD</span>
            </button>

            {!viewport.isStandalone && (
              <button
                type="button"
                onClick={() => setInstallModalOpen(true)}
                title="查看手机/桌面 PWA 离线安装方法"
                className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20 transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">手机安装</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                setSettings((s) => ({ ...s, audioEnabled: !s.audioEnabled }))
              }
              title={settings.audioEnabled ? '点击静音' : '开启合成音效'}
              className="rounded-lg border border-slate-800 bg-slate-900/90 p-2 text-slate-300 hover:border-slate-700 hover:text-white transition-colors cursor-pointer"
            >
              {settings.audioEnabled ? (
                <Volume2 className="h-4 w-4 text-amber-400" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-500" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-400/25 transition-colors cursor-pointer"
            >
              <Settings className="h-3.5 w-3.5" />
              改键 / SOCD / 校准
            </button>
          </div>
        </div>
      </header>

      {/* Main 3-Column Training Arena */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 grid-cols-1 lg:grid-cols-[225px_1fr_290px] gap-3.5 p-3.5">
        {/* Left: SF6 Vertical Input History */}
        <div className="order-2 lg:order-1 h-[360px] lg:h-[calc(100vh-88px)] lg:sticky lg:top-[68px]">
          <InputHistory
            entries={history}
            side={side}
            faultFrameRange={
              lastAttempt && !lastAttempt.success ? lastAttempt.faultFrameRange : undefined
            }
            onClear={handleClearHistory}
          />
        </div>

        {/* Center: Target Stage + Diagnostics + Stats + Virtual Controller */}
        <div className="order-1 lg:order-2 flex flex-col gap-3.5 min-w-0">
          <TrainingStage
            drill={currentDrill}
            side={side}
            challengeMode={challengeMode}
            challengeProgress={challengeProgress}
            challengeCleared={challengeCleared}
            settings={settings}
            lastAttempt={lastAttempt}
            chargeStatus={chargeStatus}
            cancelStatus={cancelStatus}
            jumpStatus={jumpStatus}
            walkForwardFrames={walkForwardFrames}
            walkForwardReady={walkForwardReady}
            liveHint={liveHint}
            drillStats={currentDrillStats}
            onToggleSide={() => setSide((s) => (s === '1P' ? '2P' : '1P'))}
            onChangeChallengeMode={(mode) => {
              setChallengeMode(mode);
              setChallengeProgress(0);
              setChallengeCleared(false);
            }}
            onResetChallenge={() => {
              setChallengeProgress(0);
              setChallengeCleared(false);
            }}
            onResetDrillStats={handleResetCurrentDrillStats}
            onToggleStrictness={handleToggleStrictness}
            onToggleNegativeEdge={handleToggleNegativeEdge}
          />

          <VirtualController
            frame={liveFrame}
            settings={settings}
            inputSink={inputMgr}
            layout="desktop"
            onChangeView={(view: ControllerViewMode) =>
              setSettings((s) => ({ ...s, controllerView: view }))
            }
          />
        </div>

        {/* Right: Categorized SF6 Drill Library */}
        <div className="order-3 h-[420px] lg:h-[calc(100vh-88px)] lg:sticky lg:top-[68px]">
          <DrillSidebar
            drills={allDrills}
            selectedDrillId={currentDrill.id}
            allStats={allStats}
            onSelectDrill={(id) => setSelectedDrillId(id)}
            onOpenNewCustom={() => {
              setEditingCustomDrill(null);
              setCustomModalOpen(true);
            }}
            onEditCustom={(d) => {
              setEditingCustomDrill(d);
              setCustomModalOpen(true);
            }}
            onDeleteCustom={handleDeleteCustomDrill}
          />
        </div>
      </main>

      {overlays}
    </div>
  );
}
