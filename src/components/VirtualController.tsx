import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Gamepad2, Joystick, LayoutGrid } from 'lucide-react';
import type {
  AttackButton,
  CardinalState,
  ControllerViewMode,
  Direction,
  FrameInput,
  MacroButton,
  TouchButtonSize,
  TrainerSettings,
} from '../types/sf6';
import { formatKeyCode, type VirtualInputSink } from '../engine/inputManager';
import { directionToCardinals, resolveAnalogDirection } from '../engine/socd';
import { audioEngine } from '../utils/audio';
import { haptics } from '../utils/haptics';

export type ControllerLayoutVariant = 'desktop' | 'mobile_portrait' | 'mobile_landscape';

interface VirtualControllerProps {
  frame: FrameInput;
  settings: TrainerSettings;
  inputSink?: VirtualInputSink | null;
  layout?: ControllerLayoutVariant;
  onChangeView: (view: ControllerViewMode) => void;
}

const ATTACK_META: Record<
  AttackButton,
  { label: string; idle: string; active: string }
> = {
  LP: {
    label: 'LP',
    idle: 'border-sky-500/45 bg-sky-950/40 text-sky-300',
    active: 'border-sky-200 bg-sky-400 text-slate-950 shadow-[0_0_16px_rgba(56,189,248,0.85)] scale-95',
  },
  MP: {
    label: 'MP',
    idle: 'border-amber-500/45 bg-amber-950/40 text-amber-300',
    active: 'border-amber-100 bg-amber-400 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.85)] scale-95',
  },
  HP: {
    label: 'HP',
    idle: 'border-rose-500/45 bg-rose-950/40 text-rose-300',
    active: 'border-rose-200 bg-rose-500 text-white shadow-[0_0_16px_rgba(244,63,94,0.85)] scale-95',
  },
  LK: {
    label: 'LK',
    idle: 'border-cyan-500/45 bg-cyan-950/40 text-cyan-300',
    active: 'border-cyan-100 bg-cyan-400 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.85)] scale-95',
  },
  MK: {
    label: 'MK',
    idle: 'border-orange-500/45 bg-orange-950/40 text-orange-300',
    active: 'border-orange-100 bg-orange-400 text-slate-950 shadow-[0_0_16px_rgba(251,146,60,0.85)] scale-95',
  },
  HK: {
    label: 'HK',
    idle: 'border-pink-500/45 bg-pink-950/40 text-pink-300',
    active: 'border-pink-200 bg-pink-500 text-white shadow-[0_0_16px_rgba(236,72,153,0.85)] scale-95',
  },
};

const QUICK_MACROS: Array<{
  id: MacroButton;
  label: string;
  sub: string;
  idle: string;
  active: string;
}> = [
  {
    id: 'PARRY',
    label: '招架',
    sub: 'MP+MK',
    idle: 'border-emerald-500/45 bg-emerald-950/40 text-emerald-300',
    active: 'border-emerald-200 bg-emerald-400 text-slate-950 shadow-[0_0_12px_rgba(52,211,153,0.8)] scale-95',
  },
  {
    id: 'DI',
    label: '迸发',
    sub: 'HP+HK',
    idle: 'border-fuchsia-500/45 bg-fuchsia-950/40 text-fuchsia-300',
    active: 'border-fuchsia-200 bg-fuchsia-500 text-white shadow-[0_0_12px_rgba(217,70,239,0.8)] scale-95',
  },
  {
    id: 'OD_P',
    label: 'OD拳',
    sub: 'PP',
    idle: 'border-sky-500/45 bg-sky-950/40 text-sky-300',
    active: 'border-sky-100 bg-sky-400 text-slate-950 shadow-[0_0_12px_rgba(56,189,248,0.8)] scale-95',
  },
  {
    id: 'OD_K',
    label: 'OD脚',
    sub: 'KK',
    idle: 'border-amber-500/45 bg-amber-950/40 text-amber-300',
    active: 'border-amber-100 bg-amber-400 text-slate-950 shadow-[0_0_12px_rgba(251,191,36,0.8)] scale-95',
  },
];

type CardinalKey = keyof CardinalState;
const CARDINAL_KEYS: CardinalKey[] = ['left', 'down', 'right', 'up'];

interface SizingTokens {
  atkPx: number;
  hbDirPx: number;
  hbUpPx: number;
  stickPx: number;
  dpadPx: number;
  facePx: number;
  gapClass: string;
}

function getSizing(layout: ControllerLayoutVariant, size: TouchButtonSize): SizingTokens {
  if (layout === 'desktop') {
    return {
      atkPx: 48,
      hbDirPx: 44,
      hbUpPx: 52,
      stickPx: 116,
      dpadPx: 102,
      facePx: 42,
      gapClass: 'gap-2.5',
    };
  }
  if (layout === 'mobile_portrait') {
    if (size === 'sm') {
      return {
        atkPx: 44,
        hbDirPx: 44,
        hbUpPx: 50,
        stickPx: 132,
        dpadPx: 126,
        facePx: 42,
        gapClass: 'gap-1.5',
      };
    }
    if (size === 'lg') {
      return {
        atkPx: 52,
        hbDirPx: 50,
        hbUpPx: 56,
        stickPx: 156,
        dpadPx: 148,
        facePx: 48,
        gapClass: 'gap-1.5',
      };
    }
    return {
      atkPx: 48,
      hbDirPx: 47,
      hbUpPx: 53,
      stickPx: 144,
      dpadPx: 138,
      facePx: 45,
      gapClass: 'gap-1.5',
    };
  }
  // mobile_landscape (phones & tablets in immersive HUD)
  if (size === 'sm') {
    return {
      atkPx: 48,
      hbDirPx: 48,
      hbUpPx: 54,
      stickPx: 134,
      dpadPx: 130,
      facePx: 44,
      gapClass: 'gap-2',
    };
  }
  if (size === 'lg') {
    return {
      atkPx: 60,
      hbDirPx: 60,
      hbUpPx: 66,
      stickPx: 164,
      dpadPx: 156,
      facePx: 54,
      gapClass: 'gap-2.5',
    };
  }
  return {
    atkPx: 54,
    hbDirPx: 54,
    hbUpPx: 60,
    stickPx: 148,
    dpadPx: 142,
    facePx: 48,
    gapClass: 'gap-2',
  };
}

export const VirtualController: React.FC<VirtualControllerProps> = ({
  frame,
  settings,
  inputSink,
  layout = 'desktop',
  onChangeView,
}) => {
  const isTouchLayout = layout !== 'desktop';
  const sizing = getSizing(layout, settings.touch.buttonSize);
  const showMacroStrip = isTouchLayout && settings.touch.showMacroBar;

  const pressedSet = new Set(frame.pressed);
  const { rawCardinals, stickVector, rawDir } = frame;

  const isSocdHorizontal = rawCardinals.left && rawCardinals.right;
  const isSocdVertical = rawCardinals.up && rawCardinals.down;
  const isSocdTriggered = isSocdHorizontal || isSocdVertical;
  const isParryActive = pressedSet.has('MP') && pressedSet.has('MK');
  const isDIActive = pressedSet.has('HP') && pressedSet.has('HK');
  const isOdPActive = pressedSet.has('LP') && pressedSet.has('MP');
  const isOdKActive = pressedSet.has('LK') && pressedSet.has('MK');

  // --- Multi-touch tracking refs (zero re-render overhead on pointermove) ---
  const hitboxBtnRefs = useRef<Record<CardinalKey, HTMLDivElement | null>>({
    left: null,
    down: null,
    right: null,
    up: null,
  });
  const hitboxPointersRef = useRef<Map<number, CardinalKey[]>>(new Map());
  const prevHitboxDirRef = useRef<string>('');

  const attackBtnRefs = useRef<Partial<Record<AttackButton, HTMLDivElement | null>>>({});
  const macroBtnRefs = useRef<Partial<Record<MacroButton, HTMLDivElement | null>>>({});
  const rightPointersRef = useRef<
    Map<number, { attack: AttackButton | null; macro: MacroButton | null }>
  >(new Map());
  const prevRightButtonsRef = useRef<Set<string>>(new Set());

  // Analog stick drag state
  const stickZoneRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const stickOriginRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const prevStickDirRef = useRef<Direction>(5);
  const [liveStickDrag, setLiveStickDrag] = useState<{
    active: boolean;
    x: number;
    y: number;
    offsetX: number;
    offsetY: number;
  }>({ active: false, x: 0, y: 0, offsetX: 0, offsetY: 0 });

  // Gamepad 8-way slide D-pad state
  const dpadZoneRef = useRef<HTMLDivElement | null>(null);
  const dpadPointerIdRef = useRef<number | null>(null);
  const prevDpadDirRef = useRef<Direction>(5);

  const settingsRef = useRef(settings);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  const inputSinkRef = useRef(inputSink);
  useEffect(() => {
    inputSinkRef.current = inputSink;
  }, [inputSink]);

  const syncHitboxCardinals = useCallback(() => {
    const cards: CardinalState = { up: false, down: false, left: false, right: false };
    for (const dirs of hitboxPointersRef.current.values()) {
      for (const d of dirs) cards[d] = true;
    }
    const key = `${cards.up ? 1 : 0}${cards.down ? 1 : 0}${cards.left ? 1 : 0}${cards.right ? 1 : 0}`;
    if (key !== prevHitboxDirRef.current) {
      if (key !== '0000') {
        haptics.directionStep(settingsRef.current.touch.hapticsEnabled);
      }
      prevHitboxDirRef.current = key;
    }
    inputSinkRef.current?.setVirtualCardinals(cards);
  }, []);

  const syncRightButtons = useCallback(() => {
    const attacks = new Set<AttackButton>();
    const macros = new Set<MacroButton>();
    const combined = new Set<string>();
    for (const entry of rightPointersRef.current.values()) {
      if (entry.attack) {
        attacks.add(entry.attack);
        combined.add(entry.attack);
      }
      if (entry.macro) {
        macros.add(entry.macro);
        combined.add(entry.macro);
      }
    }
    // Haptic pulse only on newly pressed attack/macro edges
    let hasNewPress = false;
    for (const k of combined) {
      if (!prevRightButtonsRef.current.has(k)) {
        hasNewPress = true;
        break;
      }
    }
    if (hasNewPress) {
      haptics.tap(settingsRef.current.touch.hapticsEnabled);
    }
    prevRightButtonsRef.current = combined;
    inputSinkRef.current?.setVirtualButtons(attacks);
    inputSinkRef.current?.setVirtualMacros(macros);
  }, []);

  const clearAllTouchPointers = useCallback(() => {
    hitboxPointersRef.current.clear();
    rightPointersRef.current.clear();
    prevRightButtonsRef.current.clear();
    prevHitboxDirRef.current = '';
    stickPointerIdRef.current = null;
    dpadPointerIdRef.current = null;
    prevStickDirRef.current = 5;
    prevDpadDirRef.current = 5;
    setLiveStickDrag({ active: false, x: 0, y: 0, offsetX: 0, offsetY: 0 });
    inputSinkRef.current?.clearVirtualInput();
  }, []);

  // Reset active pointers when switching controller view or unmounting
  useEffect(() => {
    clearAllTouchPointers();
    return () => {
      clearAllTouchPointers();
    };
  }, [settings.controllerView, layout, clearAllTouchPointers]);

  // Global safety net so no touch pointer can ever stick on abrupt OS gestures/blur
  useEffect(() => {
    const handleGlobalCancel = () => {
      if (
        hitboxPointersRef.current.size > 0 ||
        rightPointersRef.current.size > 0 ||
        stickPointerIdRef.current !== null ||
        dpadPointerIdRef.current !== null
      ) {
        clearAllTouchPointers();
      }
    };
    window.addEventListener('blur', handleGlobalCancel);
    return () => {
      window.removeEventListener('blur', handleGlobalCancel);
    };
  }, [clearAllTouchPointers]);

  // --- Hitbox Multi-Finger + Diagonal-Seam Slide Handlers ---
  const hitTestHitbox = (clientX: number, clientY: number): CardinalKey[] => {
    const hits: CardinalKey[] = [];
    for (const dir of CARDINAL_KEYS) {
      const el = hitboxBtnRefs.current[dir];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = Math.max(rect.width, rect.height) / 2;
      const dist = Math.hypot(clientX - cx, clientY - cy);
      // 1.16x radius gives a natural ~2-4px diagonal seam when sliding one thumb from ↓ to →
      if (dist <= radius * 1.16) {
        hits.push(dir);
      }
    }
    return hits;
  };

  const handleHitboxPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    audioEngine.unlock();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unavailable
    }
    const dirs = hitTestHitbox(e.clientX, e.clientY);
    hitboxPointersRef.current.set(e.pointerId, dirs);
    syncHitboxCardinals();
  };

  const handleHitboxPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hitboxPointersRef.current.has(e.pointerId)) return;
    e.preventDefault();
    const dirs = hitTestHitbox(e.clientX, e.clientY);
    hitboxPointersRef.current.set(e.pointerId, dirs);
    syncHitboxCardinals();
  };

  const handleHitboxPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (hitboxPointersRef.current.delete(e.pointerId)) {
      syncHitboxCardinals();
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  // --- Virtual Analog Stick Slide Handlers ---
  const updateStickFromPointer = (clientX: number, clientY: number) => {
    const zone = stickZoneRef.current;
    if (!zone) return;
    const rect = zone.getBoundingClientRect();
    const maxRadius = Math.max(28, Math.min(rect.width, rect.height) * 0.36);

    const dx = clientX - stickOriginRef.current.x;
    const dy = clientY - stickOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);

    const nx = dist > 0.001 ? (Math.cos(angle) * clampedDist) / maxRadius : 0;
    const ny = dist > 0.001 ? (Math.sin(angle) * clampedDist) / maxRadius : 0;

    inputSinkRef.current?.setVirtualAnalog(nx, ny, true);

    const resolvedDir = resolveAnalogDirection(nx, ny, {
      ...settingsRef.current.analog,
      invertY: false,
    });
    if (resolvedDir !== prevStickDirRef.current) {
      if (resolvedDir !== 5) {
        haptics.directionStep(settingsRef.current.touch.hapticsEnabled);
      }
      prevStickDirRef.current = resolvedDir;
    }

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    setLiveStickDrag({
      active: true,
      x: nx,
      y: ny,
      offsetX: stickOriginRef.current.x - centerX,
      offsetY: stickOriginRef.current.y - centerY,
    });
  };

  const handleStickPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    audioEngine.unlock();
    e.preventDefault();
    if (stickPointerIdRef.current !== null) return;
    const zone = stickZoneRef.current;
    if (!zone) return;

    stickPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }

    const rect = zone.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    if (settingsRef.current.touch.floatingStick) {
      // Clamp floating origin inside pad so visual base never leaves the container
      const maxOffset = Math.min(rect.width, rect.height) * 0.22;
      const ox = Math.max(-maxOffset, Math.min(maxOffset, e.clientX - centerX));
      const oy = Math.max(-maxOffset, Math.min(maxOffset, e.clientY - centerY));
      stickOriginRef.current = { x: centerX + ox, y: centerY + oy };
    } else {
      stickOriginRef.current = { x: centerX, y: centerY };
    }

    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updateStickFromPointer(e.clientX, e.clientY);
  };

  const handleStickPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    stickPointerIdRef.current = null;
    prevStickDirRef.current = 5;
    setLiveStickDrag({ active: false, x: 0, y: 0, offsetX: 0, offsetY: 0 });
    inputSinkRef.current?.setVirtualAnalog(0, 0, false);
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  // --- Gamepad 8-Way Thumb-Slide D-Pad Handlers ---
  const updateDpadFromPointer = (clientX: number, clientY: number) => {
    const zone = dpadZoneRef.current;
    if (!zone) return;
    const rect = zone.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = Math.min(rect.width, rect.height) / 2;
    const nx = (clientX - cx) / Math.max(1, radius);
    const ny = (clientY - cy) / Math.max(1, radius);

    const dir = resolveAnalogDirection(nx, ny, {
      deadzone: 0.16,
      diagonalZoneDeg: 45,
      invertY: false,
    });
    if (dir !== prevDpadDirRef.current) {
      if (dir !== 5) {
        haptics.directionStep(settingsRef.current.touch.hapticsEnabled);
      }
      prevDpadDirRef.current = dir;
    }
    inputSinkRef.current?.setVirtualCardinals(directionToCardinals(dir));
  };

  const handleDpadPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    audioEngine.unlock();
    e.preventDefault();
    if (dpadPointerIdRef.current !== null) return;
    dpadPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    updateDpadFromPointer(e.clientX, e.clientY);
  };

  const handleDpadPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dpadPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updateDpadFromPointer(e.clientX, e.clientY);
  };

  const handleDpadPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dpadPointerIdRef.current !== e.pointerId) return;
    dpadPointerIdRef.current = null;
    prevDpadDirRef.current = 5;
    inputSinkRef.current?.setVirtualCardinals({
      up: false,
      down: false,
      left: false,
      right: false,
    });
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  // --- Right-Side Multi-Touch Attack & Macro Button Handlers ---
  const hitTestRightZone = (
    clientX: number,
    clientY: number
  ): { attack: AttackButton | null; macro: MacroButton | null } => {
    const pad = 4;
    let bestAttack: { btn: AttackButton; dist: number } | null = null;
    for (const [btn, el] of Object.entries(attackBtnRefs.current) as Array<
      [AttackButton, HTMLDivElement | null]
    >) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (
        clientX >= r.left - pad &&
        clientX <= r.right + pad &&
        clientY >= r.top - pad &&
        clientY <= r.bottom + pad
      ) {
        const d = Math.hypot(clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2));
        if (!bestAttack || d < bestAttack.dist) {
          bestAttack = { btn, dist: d };
        }
      }
    }
    if (bestAttack) return { attack: bestAttack.btn, macro: null };

    let bestMacro: { macro: MacroButton; dist: number } | null = null;
    for (const [macro, el] of Object.entries(macroBtnRefs.current) as Array<
      [MacroButton, HTMLDivElement | null]
    >) {
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (
        clientX >= r.left - pad &&
        clientX <= r.right + pad &&
        clientY >= r.top - pad &&
        clientY <= r.bottom + pad
      ) {
        const d = Math.hypot(clientX - (r.left + r.width / 2), clientY - (r.top + r.height / 2));
        if (!bestMacro || d < bestMacro.dist) {
          bestMacro = { macro, dist: d };
        }
      }
    }
    if (bestMacro) return { attack: null, macro: bestMacro.macro };

    return { attack: null, macro: null };
  };

  const handleRightPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    audioEngine.unlock();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    const hit = hitTestRightZone(e.clientX, e.clientY);
    rightPointersRef.current.set(e.pointerId, hit);
    syncRightButtons();
  };

  const handleRightPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!rightPointersRef.current.has(e.pointerId)) return;
    e.preventDefault();
    const hit = hitTestRightZone(e.clientX, e.clientY);
    rightPointersRef.current.set(e.pointerId, hit);
    syncRightButtons();
  };

  const handleRightPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightPointersRef.current.delete(e.pointerId)) {
      syncRightButtons();
    }
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
  };

  const isMacroActive = (id: MacroButton) => {
    if (id === 'PARRY') return isParryActive;
    if (id === 'DI') return isDIActive;
    if (id === 'OD_P') return isOdPActive;
    if (id === 'OD_K') return isOdKActive;
    return false;
  };

  const renderMacroBar = () => {
    if (!showMacroStrip) return null;
    return (
      <div className="mb-1.5 grid grid-cols-4 gap-1">
        {QUICK_MACROS.map((m) => {
          const active = isMacroActive(m.id);
          return (
            <div
              key={m.id}
              ref={(el) => {
                macroBtnRefs.current[m.id] = el;
              }}
              className={`flex flex-col items-center justify-center rounded-lg border px-1 py-1 font-mono transition-all duration-50 select-none ${
                active ? m.active : m.idle
              }`}
            >
              <span className="text-[10px] font-black leading-none">{m.label}</span>
              <span className="mt-0.5 text-[8px] opacity-75 leading-none">{m.sub}</span>
            </div>
          );
        })}
      </div>
    );
  };

  const renderArcadeSixButtons = () => {
    const topRow: AttackButton[] = ['LP', 'MP', 'HP'];
    const botRow: AttackButton[] = ['LK', 'MK', 'HK'];
    const sizeStyle = { width: `${sizing.atkPx}px`, height: `${sizing.atkPx}px` };

    return (
      <div
        className="touch-pad-surface flex flex-col items-center justify-center p-1"
        onPointerDown={handleRightPointerDown}
        onPointerMove={handleRightPointerMove}
        onPointerUp={handleRightPointerUp}
        onPointerCancel={handleRightPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="w-full">{renderMacroBar()}</div>
        <div className={`flex flex-col ${sizing.gapClass}`}>
          <div className={`flex items-center ${sizing.gapClass}`}>
            {topRow.map((btn, i) => {
              const active = pressedSet.has(btn);
              return (
                <div
                  key={btn}
                  ref={(el) => {
                    attackBtnRefs.current[btn] = el;
                  }}
                  style={{
                    ...sizeStyle,
                    transform: i === 0 ? 'translateY(4px)' : undefined,
                  }}
                  className={`flex flex-col items-center justify-center rounded-full border-2 font-mono transition-all duration-50 select-none cursor-pointer ${
                    active ? ATTACK_META[btn].active : ATTACK_META[btn].idle
                  }`}
                >
                  <span className="text-xs font-black leading-none">{btn}</span>
                  {!isTouchLayout && (
                    <span className="mt-0.5 text-[9px] opacity-75 leading-none">
                      {formatKeyCode(settings.keyboard[btn])}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
          <div className={`flex items-center ${sizing.gapClass}`}>
            {botRow.map((btn, i) => {
              const active = pressedSet.has(btn);
              return (
                <div
                  key={btn}
                  ref={(el) => {
                    attackBtnRefs.current[btn] = el;
                  }}
                  style={{
                    ...sizeStyle,
                    transform: i === 0 ? 'translateY(4px)' : undefined,
                  }}
                  className={`flex flex-col items-center justify-center rounded-full border-2 font-mono transition-all duration-50 select-none cursor-pointer ${
                    active ? ATTACK_META[btn].active : ATTACK_META[btn].idle
                  }`}
                >
                  <span className="text-xs font-black leading-none">{btn}</span>
                  {!isTouchLayout && (
                    <span className="mt-0.5 text-[9px] opacity-75 leading-none">
                      {formatKeyCode(settings.keyboard[btn])}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  const renderHitbox = () => {
    const dirBtn = (
      dirKey: CardinalKey,
      label: string,
      keyLabel: string,
      active: boolean,
      large = false
    ) => {
      const px = large ? sizing.hbUpPx : sizing.hbDirPx;
      return (
        <div
          ref={(el) => {
            hitboxBtnRefs.current[dirKey] = el;
          }}
          style={{ width: `${px}px`, height: `${px}px` }}
          className={`flex flex-col items-center justify-center rounded-full border-2 font-mono transition-all duration-50 select-none cursor-pointer ${
            active
              ? 'border-red-100 bg-red-500 text-white shadow-[0_0_16px_rgba(239,68,68,0.85)] scale-95'
              : 'border-red-500/45 bg-red-950/35 text-red-300'
          }`}
        >
          <span className={large ? 'text-base font-black leading-none' : 'text-sm font-black leading-none'}>
            {label}
          </span>
          {!isTouchLayout && (
            <span className="mt-0.5 text-[9px] opacity-80 leading-none">{keyLabel}</span>
          )}
        </div>
      );
    };

    return (
      <div
        className={`flex items-center w-full ${
          layout === 'mobile_landscape'
            ? 'justify-between px-2 sm:px-6'
            : layout === 'mobile_portrait'
              ? 'justify-between px-0.5'
              : 'flex-wrap justify-center gap-8 py-2'
        }`}
      >
        {/* Leverless 4 directional buttons (Multi-finger SOCD + Thumb-slide diagonal seam) */}
        <div
          className="touch-pad-surface relative flex flex-col items-center gap-2 p-1.5"
          onPointerDown={handleHitboxPointerDown}
          onPointerMove={handleHitboxPointerMove}
          onPointerUp={handleHitboxPointerUp}
          onPointerCancel={handleHitboxPointerUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className={`flex items-center ${sizing.gapClass}`}>
            {dirBtn('left', '←', formatKeyCode(settings.keyboard.LEFT), rawCardinals.left)}
            <div className="translate-y-1.5">
              {dirBtn('down', '↓', formatKeyCode(settings.keyboard.DOWN), rawCardinals.down)}
            </div>
            <div className="translate-y-3">
              {dirBtn('right', '→', formatKeyCode(settings.keyboard.RIGHT), rawCardinals.right)}
            </div>
          </div>
          <div className={layout === 'mobile_portrait' ? 'pl-10 pt-1.5' : 'pl-14 pt-1.5'}>
            {dirBtn('up', '↑', formatKeyCode(settings.keyboard.UP), rawCardinals.up, true)}
          </div>
        </div>

        {/* 6 Attack Buttons (+ optional mobile macro strip) */}
        {renderArcadeSixButtons()}
      </div>
    );
  };

  const renderArcadeStick = () => {
    const activeVecX = liveStickDrag.active ? liveStickDrag.x : stickVector.x;
    const activeVecY = liveStickDrag.active ? liveStickDrag.y : stickVector.y;
    const cx = 64 + activeVecX * 36;
    const cy = 64 + activeVecY * 36;

    return (
      <div
        className={`flex items-center w-full ${
          layout === 'mobile_landscape'
            ? 'justify-between px-2 sm:px-6'
            : layout === 'mobile_portrait'
              ? 'justify-between px-0.5'
              : 'flex-wrap justify-center gap-8 py-1.5'
        }`}
      >
        <div
          ref={stickZoneRef}
          style={{ width: `${sizing.stickPx}px`, height: `${sizing.stickPx}px` }}
          className="touch-pad-surface relative flex items-center justify-center rounded-full select-none cursor-grab active:cursor-grabbing"
          onPointerDown={handleStickPointerDown}
          onPointerMove={handleStickPointerMove}
          onPointerUp={handleStickPointerUp}
          onPointerCancel={handleStickPointerUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          <svg
            width={sizing.stickPx}
            height={sizing.stickPx}
            viewBox="0 0 128 128"
            className="drop-shadow-lg overflow-visible pointer-events-none"
            style={{
              transform:
                liveStickDrag.active && settings.touch.floatingStick
                  ? `translate(${liveStickDrag.offsetX}px, ${liveStickDrag.offsetY}px)`
                  : undefined,
            }}
          >
            {/* Outer touch guide halo */}
            <circle
              cx="64"
              cy="64"
              r="58"
              fill="rgba(15,23,42,0.72)"
              stroke={liveStickDrag.active ? '#f59e0b' : '#334155'}
              strokeWidth={liveStickDrag.active ? '2' : '1.5'}
              strokeDasharray={settings.touch.floatingStick ? '4 4' : undefined}
            />
            {/* Octagonal gate */}
            <polygon
              points="64,12 101,27 116,64 101,101 64,116 27,101 12,64 27,27"
              fill="#0f172a"
              stroke="#334155"
              strokeWidth="2.5"
            />
            {/* Deadzone circle indicator synced to calibration */}
            <circle
              cx="64"
              cy="64"
              r={36 * settings.analog.deadzone}
              fill="rgba(245,158,11,0.06)"
              stroke="rgba(245,158,11,0.35)"
              strokeWidth="1"
              strokeDasharray="2 2"
            />
            {/* 8 directional notches */}
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const nx = 64 + Math.cos(rad) * 46;
              const ny = 64 + Math.sin(rad) * 46;
              return <circle key={deg} cx={nx} cy={ny} r="2.2" fill="#475569" />;
            })}
            {/* Stick shaft */}
            <line
              x1="64"
              y1="64"
              x2={cx}
              y2={cy}
              stroke="#94a3b8"
              strokeWidth="6"
              strokeLinecap="round"
            />
            {/* Ball top */}
            <circle
              cx={cx}
              cy={cy}
              r="18"
              fill={rawDir !== 5 ? '#f59e0b' : '#dc2626'}
              stroke={rawDir !== 5 ? '#fef3c7' : '#fca5a5'}
              strokeWidth="2.2"
            />
            <circle cx={cx - 5} cy={cy - 6} r="5" fill="rgba(255,255,255,0.35)" />
          </svg>

          {isTouchLayout && (
            <span className="pointer-events-none absolute bottom-1 rounded bg-slate-900/90 px-1.5 py-0.5 font-mono text-[9px] text-slate-400 border border-slate-800">
              {rawDir === 5 ? (settings.touch.floatingStick ? '浮动滑搓' : '滑搓摇杆') : `方向 ${rawDir}`}
            </span>
          )}
        </div>

        {renderArcadeSixButtons()}
      </div>
    );
  };

  const renderGamepad = () => {
    const cellPx = Math.round(sizing.dpadPx / 3.3);
    const dpadCell = (active: boolean, glyph: string) => (
      <div
        style={{ width: `${cellPx}px`, height: `${cellPx}px` }}
        className={`flex items-center justify-center rounded-md border text-sm font-black transition-all pointer-events-none ${
          active
            ? 'border-amber-200 bg-amber-400 text-slate-950 shadow-[0_0_10px_rgba(251,191,36,0.75)]'
            : 'border-slate-700 bg-slate-800/85 text-slate-300'
        }`}
      >
        {glyph}
      </div>
    );

    const stickX = 36 + stickVector.x * 22;
    const stickY = 36 + stickVector.y * 22;

    const faceBtn = (btn: AttackButton, sub: string) => {
      const active = pressedSet.has(btn);
      return (
        <div
          ref={(el) => {
            attackBtnRefs.current[btn] = el;
          }}
          style={{ width: `${sizing.facePx}px`, height: `${sizing.facePx}px` }}
          className={`flex flex-col items-center justify-center rounded-full border-2 font-mono transition-all select-none cursor-pointer ${
            active ? ATTACK_META[btn].active : ATTACK_META[btn].idle
          }`}
        >
          <span className="text-[11px] font-black leading-none">{btn}</span>
          <span className="text-[8px] opacity-75 leading-none mt-0.5">{sub}</span>
        </div>
      );
    };

    const shoulderAttackBtn = (btn: AttackButton, label: string) => {
      const active = pressedSet.has(btn);
      return (
        <div
          ref={(el) => {
            attackBtnRefs.current[btn] = el;
          }}
          className={`rounded-md border px-2 py-1 text-[10px] font-mono font-bold transition-all select-none cursor-pointer ${
            active ? ATTACK_META[btn].active : 'border-slate-700 bg-slate-900/90 text-slate-300'
          }`}
        >
          {label} <span className="opacity-70">{btn}</span>
        </div>
      );
    };

    const shoulderMacroBtn = (
      macro: MacroButton,
      label: string,
      sub: string,
      active: boolean,
      activeCls: string
    ) => (
      <div
        ref={(el) => {
          macroBtnRefs.current[macro] = el;
        }}
        className={`rounded-md border px-2 py-1 text-[10px] font-mono font-bold transition-all select-none cursor-pointer ${
          active ? activeCls : 'border-slate-700 bg-slate-900/90 text-slate-300'
        }`}
      >
        {label} <span className="opacity-70">{sub}</span>
      </div>
    );

    const dpadElement = (
      <div
        ref={dpadZoneRef}
        style={{ width: `${sizing.dpadPx}px`, height: `${sizing.dpadPx}px` }}
        className="touch-pad-surface relative flex items-center justify-center rounded-full border border-slate-800/80 bg-slate-900/45 select-none cursor-pointer"
        onPointerDown={handleDpadPointerDown}
        onPointerMove={handleDpadPointerMove}
        onPointerUp={handleDpadPointerUp}
        onPointerCancel={handleDpadPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className="grid grid-cols-3 gap-0.5 pointer-events-none">
          <div />
          {dpadCell(rawCardinals.up, '↑')}
          <div />
          {dpadCell(rawCardinals.left, '←')}
          <div
            style={{ width: `${cellPx}px`, height: `${cellPx}px` }}
            className="rounded-md bg-slate-900/90 border border-slate-800 flex items-center justify-center text-[11px] text-amber-300/90 font-mono font-bold"
          >
            {rawDir}
          </div>
          {dpadCell(rawCardinals.right, '→')}
          <div />
          {dpadCell(rawCardinals.down, '↓')}
          <div />
        </div>
      </div>
    );

    const rightGamepadCluster = (
      <div
        className="touch-pad-surface flex flex-col items-center gap-1.5 p-1"
        onPointerDown={handleRightPointerDown}
        onPointerMove={handleRightPointerMove}
        onPointerUp={handleRightPointerUp}
        onPointerCancel={handleRightPointerUp}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Shoulders (R1/R2 + L2 Parry / L1 DI accessible to right thumb on touch) */}
        <div className="flex flex-wrap items-center justify-center gap-1">
          {shoulderMacroBtn(
            'PARRY',
            'L2 招架',
            '',
            isParryActive,
            'border-emerald-200 bg-emerald-400 text-slate-950 shadow-[0_0_12px_rgba(52,211,153,0.75)]'
          )}
          {shoulderMacroBtn(
            'DI',
            'L1 迸发',
            '',
            isDIActive,
            'border-fuchsia-200 bg-fuchsia-500 text-white shadow-[0_0_12px_rgba(217,70,239,0.75)]'
          )}
          {shoulderAttackBtn('HP', 'R1')}
          {shoulderAttackBtn('HK', 'R2')}
        </div>

        {/* Face diamond (Y/X/B/A -> MP/LP/MK/LK) */}
        <div className="grid grid-cols-3 gap-1 place-items-center">
          <div />
          {faceBtn('MP', '△/Y')}
          <div />
          {faceBtn('LP', '□/X')}
          <div className="h-4 w-4" />
          {faceBtn('MK', '○/B')}
          <div />
          {faceBtn('LK', '×/A')}
          <div />
        </div>
      </div>
    );

    if (isTouchLayout) {
      return (
        <div
          className={`flex items-center w-full ${
            layout === 'mobile_landscape'
              ? 'justify-between px-2 sm:px-6'
              : 'justify-between px-0.5'
          }`}
        >
          {dpadElement}
          {rightGamepadCluster}
        </div>
      );
    }

    // Desktop layout keeps the classic shoulders-on-top + D-pad + Analog Radar + Face Diamond
    return (
      <div className="flex flex-col items-center gap-3 py-1">
        <div
          className="touch-pad-surface flex w-full max-w-md items-center justify-between gap-2 px-2"
          onPointerDown={handleRightPointerDown}
          onPointerMove={handleRightPointerMove}
          onPointerUp={handleRightPointerUp}
          onPointerCancel={handleRightPointerUp}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="flex items-center gap-1.5">
            {shoulderMacroBtn(
              'PARRY',
              'L2 · 招架',
              'MP+MK',
              isParryActive,
              'border-emerald-200 bg-emerald-400 text-slate-950 shadow-[0_0_12px_rgba(52,211,153,0.75)]'
            )}
            {shoulderMacroBtn(
              'DI',
              'L1 · 迸发',
              'HP+HK',
              isDIActive,
              'border-fuchsia-200 bg-fuchsia-500 text-white shadow-[0_0_12px_rgba(217,70,239,0.75)]'
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {shoulderAttackBtn('HP', 'R1')}
            {shoulderAttackBtn('HK', 'R2')}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-6">
          {dpadElement}

          {/* Left Analog Radar */}
          <svg width="72" height="72" viewBox="0 0 72 72">
            <circle cx="36" cy="36" r="32" fill="#0f172a" stroke="#334155" strokeWidth="2" />
            <circle
              cx="36"
              cy="36"
              r={32 * settings.analog.deadzone}
              fill="rgba(245,158,11,0.08)"
              stroke="rgba(245,158,11,0.4)"
              strokeDasharray="2 2"
            />
            <line x1="36" y1="6" x2="36" y2="66" stroke="#1e293b" strokeWidth="1" />
            <line x1="6" y1="36" x2="66" y2="36" stroke="#1e293b" strokeWidth="1" />
            <circle
              cx={stickX}
              cy={stickY}
              r="8"
              fill={rawDir !== 5 ? '#38bdf8' : '#475569'}
              stroke="#e2e8f0"
              strokeWidth="1.5"
            />
          </svg>

          <div
            className="touch-pad-surface grid grid-cols-3 gap-1 place-items-center"
            onPointerDown={handleRightPointerDown}
            onPointerMove={handleRightPointerMove}
            onPointerUp={handleRightPointerUp}
            onPointerCancel={handleRightPointerUp}
            onContextMenu={(e) => e.preventDefault()}
          >
            <div />
            {faceBtn('MP', '△/Y')}
            <div />
            {faceBtn('LP', '□/X')}
            <div className="h-6 w-6" />
            {faceBtn('MK', '○/B')}
            <div />
            {faceBtn('LK', '×/A')}
            <div />
          </div>
        </div>
      </div>
    );
  };

  const viewTabs = (
    <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950/80 p-0.5 text-[11px]">
      {(
        [
          { id: 'hitbox', label: 'Hitbox', icon: LayoutGrid },
          { id: 'stick', label: '摇杆', icon: Joystick },
          { id: 'gamepad', label: '手柄', icon: Gamepad2 },
        ] as const
      ).map((item) => {
        const Icon = item.icon;
        const selected = settings.controllerView === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              audioEngine.unlock();
              onChangeView(item.id);
            }}
            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors cursor-pointer ${
              selected
                ? 'bg-amber-400 text-slate-950 font-bold'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Icon className="h-3 w-3" />
            {item.label}
          </button>
        );
      })}
    </div>
  );

  // Mobile Portrait or Landscape HUD container
  if (isTouchLayout) {
    return (
      <section
        className={`select-none ${
          layout === 'mobile_landscape'
            ? 'flex flex-col justify-end w-full'
            : 'rounded-t-2xl border-t border-slate-800/90 bg-[#0d111a]/95 px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_rgba(0,0,0,0.45)]'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 ${
            layout === 'mobile_landscape' ? 'mb-1 px-2 sm:px-6' : 'mb-1.5'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            {viewTabs}
            {isSocdTriggered && (
              <span className="rounded-full border border-cyan-400/50 bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-bold text-cyan-300 shrink-0">
                SOCD
              </span>
            )}
          </div>
          <span className="text-[10px] font-mono text-slate-500 truncate">
            {settings.controllerView === 'hitbox'
              ? '多指 SOCD · 支持滑指'
              : settings.controllerView === 'stick'
                ? settings.touch.floatingStick
                  ? '浮动摇杆 · 360°滑搓'
                  : '固定摇杆 · 360°滑搓'
                : '十字键滑动八向'}
          </span>
        </div>

        <div className="flex items-center justify-center py-0.5">
          {settings.controllerView === 'hitbox' && renderHitbox()}
          {settings.controllerView === 'stick' && renderArcadeStick()}
          {settings.controllerView === 'gamepad' && renderGamepad()}
        </div>
      </section>
    );
  }

  // Desktop container (exact visual compatibility with added direct click/touch support)
  return (
    <section className="rounded-xl border border-slate-800/90 bg-[#10141d]/95 p-3.5 select-none">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold tracking-wider uppercase text-slate-300">
            实时控制器视图
          </span>
          <span className="hidden xl:inline text-[10px] text-slate-500">
            (支持直接点按/触控)
          </span>
          {isSocdTriggered && (
            <span className="rounded-full border border-cyan-400/50 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-bold text-cyan-300">
              SOCD 触发 ({isSocdHorizontal ? '左右' : ''}
              {isSocdHorizontal && isSocdVertical ? '+' : ''}
              {isSocdVertical ? '上下' : ''})
            </span>
          )}
          {isParryActive && (
            <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
              PARRY 招架
            </span>
          )}
          {isDIActive && (
            <span className="rounded-full border border-fuchsia-400/50 bg-fuchsia-500/20 px-2 py-0.5 text-[10px] font-bold text-fuchsia-300">
              DI 斗气迸发
            </span>
          )}
        </div>

        {viewTabs}
      </div>

      <div className="rounded-lg border border-slate-800/70 bg-slate-950/60 px-3 py-2">
        {settings.controllerView === 'hitbox' && renderHitbox()}
        {settings.controllerView === 'stick' && renderArcadeStick()}
        {settings.controllerView === 'gamepad' && renderGamepad()}
      </div>
    </section>
  );
};
