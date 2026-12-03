import type {
  DrillSpec,
  DrillStats,
  SideStats,
  TrainerSettings,
} from '../types/sf6';
import {
  DEFAULT_GAMEPAD_MAPPING,
  HITBOX_KEYBOARD_PRESET,
} from '../engine/inputManager';

const SETTINGS_KEY = 'sf6_input_lab_settings_v1';
const CUSTOM_DRILLS_KEY = 'sf6_input_lab_custom_drills_v1';
const STATS_KEY = 'sf6_input_lab_stats_v1';

export const DEFAULT_SETTINGS: TrainerSettings = {
  socdMode: 'sf6_neutral',
  strictness: 'sf6_native',
  negativeEdgeEnabled: true,
  audioEnabled: true,
  audioVolume: 0.7,
  controllerView: 'hitbox',
  keyboardPreset: 'hitbox',
  keyboard: { ...HITBOX_KEYBOARD_PRESET },
  gamepad: { ...DEFAULT_GAMEPAD_MAPPING },
  analog: {
    deadzone: 0.3,
    diagonalZoneDeg: 45,
    invertY: false,
  },
  touch: {
    showMacroBar: true,
    buttonSize: 'md',
    floatingStick: false,
    hapticsEnabled: true,
    autoHideOnGamepad: true,
  },
};

export function createEmptySideStats(): SideStats {
  return {
    attempts: 0,
    successes: 0,
    perfects: 0,
    currentStreak: 0,
    bestStreak: 0,
    fastestFrames: null,
    totalSuccessFrames: 0,
  };
}

export function createEmptyDrillStats(): DrillStats {
  return {
    '1P': createEmptySideStats(),
    '2P': createEmptySideStats(),
  };
}

export function loadSettings(): TrainerSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<TrainerSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      keyboard: { ...DEFAULT_SETTINGS.keyboard, ...(parsed.keyboard ?? {}) },
      gamepad: { ...DEFAULT_SETTINGS.gamepad, ...(parsed.gamepad ?? {}) },
      analog: { ...DEFAULT_SETTINGS.analog, ...(parsed.analog ?? {}) },
      touch: { ...DEFAULT_SETTINGS.touch, ...(parsed.touch ?? {}) },
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: TrainerSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadCustomDrills(): DrillSpec[] {
  try {
    const raw = localStorage.getItem(CUSTOM_DRILLS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed as DrillSpec[];
  } catch {
    return [];
  }
}

export function saveCustomDrills(drills: DrillSpec[]): void {
  try {
    localStorage.setItem(CUSTOM_DRILLS_KEY, JSON.stringify(drills));
  } catch {
    // Ignore storage errors
  }
}

export function loadAllStats(): Record<string, DrillStats> {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, DrillStats>;
  } catch {
    return {};
  }
}

export function saveAllStats(stats: Record<string, DrillStats>): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage errors
  }
}
