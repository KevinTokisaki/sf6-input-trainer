import type {
  AttackButton,
  CardinalState,
  Direction,
  FacingSide,
  FrameInput,
  GamepadMapping,
  KeyboardMapping,
  MacroButton,
  RawStickVector,
  TrainerSettings,
} from '../types/sf6';
import {
  createSocdTracker,
  directionToCardinals,
  directionToUnitVector,
  mirrorDirection,
  resolveAnalogDirection,
  resolveSocdDirection,
  type SocdTrackerState,
} from './socd';

export const ATTACK_BUTTONS: AttackButton[] = ['LP', 'MP', 'HP', 'LK', 'MK', 'HK'];

export const MACRO_EXPANSION: Record<MacroButton, AttackButton[]> = {
  PARRY: ['MP', 'MK'],
  DI: ['HP', 'HK'],
  OD_P: ['LP', 'MP'],
  OD_K: ['LK', 'MK'],
  PPP: ['LP', 'MP', 'HP'],
  KKK: ['LK', 'MK', 'HK'],
};

export const HITBOX_KEYBOARD_PRESET: KeyboardMapping = {
  UP: 'Space',
  DOWN: 'KeyS',
  LEFT: 'KeyA',
  RIGHT: 'KeyD',
  LP: 'KeyU',
  MP: 'KeyI',
  HP: 'KeyO',
  LK: 'KeyJ',
  MK: 'KeyK',
  HK: 'KeyL',
  PARRY: 'KeyN',
  DI: 'KeyH',
  OD_P: 'KeyP',
  OD_K: 'Semicolon',
  PPP: 'BracketLeft',
  KKK: 'Quote',
};

export const WASD_KEYBOARD_PRESET: KeyboardMapping = {
  UP: 'KeyW',
  DOWN: 'KeyS',
  LEFT: 'KeyA',
  RIGHT: 'KeyD',
  LP: 'KeyU',
  MP: 'KeyI',
  HP: 'KeyO',
  LK: 'KeyJ',
  MK: 'KeyK',
  HK: 'KeyL',
  PARRY: 'KeyN',
  DI: 'KeyH',
  OD_P: 'KeyP',
  OD_K: 'Semicolon',
  PPP: 'BracketLeft',
  KKK: 'Quote',
};

export const DEFAULT_GAMEPAD_MAPPING: GamepadMapping = {
  UP: 12,
  DOWN: 13,
  LEFT: 14,
  RIGHT: 15,
  LP: 2, // X / Square
  MP: 3, // Y / Triangle
  HP: 5, // RB / R1
  LK: 0, // A / Cross
  MK: 1, // B / Circle
  HK: 7, // RT / R2
  PARRY: 6, // LT / L2
  DI: 4, // LB / L1
  OD_P: null,
  OD_K: null,
  PPP: null,
  KKK: null,
};

export interface ConnectedGamepadInfo {
  index: number;
  id: string;
  buttonsCount: number;
  axesCount: number;
}

export function formatKeyCode(code: string): string {
  if (!code) return '未绑定';
  if (code === 'Space') return 'SPACE';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Semicolon') return ';';
  if (code === 'Quote') return "'";
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code === 'Comma') return ',';
  if (code === 'Period') return '.';
  if (code === 'Slash') return '/';
  if (code === 'ArrowUp') return '↑';
  if (code === 'ArrowDown') return '↓';
  if (code === 'ArrowLeft') return '←';
  if (code === 'ArrowRight') return '→';
  if (code === 'ShiftLeft') return 'L-Shift';
  if (code === 'ShiftRight') return 'R-Shift';
  return code;
}

export function formatGamepadButton(index: number | null): string {
  if (index === null || index === undefined) return '未绑定';
  const labels: Record<number, string> = {
    0: 'B0 (A / ×)',
    1: 'B1 (B / ○)',
    2: 'B2 (X / □)',
    3: 'B3 (Y / △)',
    4: 'B4 (LB / L1)',
    5: 'B5 (RB / R1)',
    6: 'B6 (LT / L2)',
    7: 'B7 (RT / R2)',
    8: 'B8 (Back/Share)',
    9: 'B9 (Start/Opt)',
    10: 'B10 (L3)',
    11: 'B11 (R3)',
    12: 'B12 (D-Up)',
    13: 'B13 (D-Down)',
    14: 'B14 (D-Left)',
    15: 'B15 (D-Right)',
  };
  return labels[index] ?? `Button ${index}`;
}

export interface InputSampleResult {
  frame: FrameInput;
  activeGamepads: ConnectedGamepadInfo[];
  rawAnalogAxes: { x: number; y: number };
}

export interface VirtualInputSink {
  setVirtualCardinals(cardinals: CardinalState): void;
  setVirtualAnalog(x: number, y: number, active: boolean): void;
  setVirtualButtons(buttons: Iterable<AttackButton>): void;
  setVirtualMacros(macros: Iterable<MacroButton>): void;
  clearVirtualInput(): void;
}

const EMPTY_CARDINALS: CardinalState = {
  up: false,
  down: false,
  left: false,
  right: false,
};

/**
 * Unified 60fps Hardware & Touch Input Sampler:
 * Merges Keyboard + Web Gamepad API (D-Pad, Analog Stick, Fightstick, Hitbox)
 * + Multi-Touch Virtual Controller (Digital SOCD / Analog Slide / Buttons / Macros)
 * with SF6 SOCD cleaning, macro expansion, and rising/falling edge detection.
 */
export class HardwareInputManager implements VirtualInputSink {
  private heldKeys = new Set<string>();
  private prevPressedButtons = new Set<AttackButton>();
  private socdTracker: SocdTrackerState = createSocdTracker();
  private frameIndex = 0;
  private suspended = false;

  // Virtual touch controller input state (with 1-frame tap latching so sub-16ms taps never drop)
  private virtualCardinals: CardinalState = { ...EMPTY_CARDINALS };
  private virtualCardinalsLatched: CardinalState = { ...EMPTY_CARDINALS };
  private virtualAnalog = { x: 0, y: 0, active: false };
  private virtualButtonsHeld = new Set<AttackButton>();
  private virtualButtonsLatched = new Set<AttackButton>();
  private virtualMacrosHeld = new Set<MacroButton>();
  private virtualMacrosLatched = new Set<MacroButton>();

  private keyDownListener: (e: KeyboardEvent) => void;
  private keyUpListener: (e: KeyboardEvent) => void;
  private blurListener: () => void;
  private visibilityListener: () => void;

  constructor() {
    this.keyDownListener = (e: KeyboardEvent) => {
      if (this.suspended) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      // Prevent page scroll when pressing Space / Arrow keys during training
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      this.heldKeys.add(e.code);
    };

    this.keyUpListener = (e: KeyboardEvent) => {
      this.heldKeys.delete(e.code);
    };

    this.blurListener = () => {
      this.heldKeys.clear();
      this.clearVirtualInput();
    };

    this.visibilityListener = () => {
      if (typeof document !== 'undefined' && document.hidden) {
        this.heldKeys.clear();
        this.clearVirtualInput();
      }
    };
  }

  public attach(): void {
    window.addEventListener('keydown', this.keyDownListener);
    window.addEventListener('keyup', this.keyUpListener);
    window.addEventListener('blur', this.blurListener);
    document.addEventListener('visibilitychange', this.visibilityListener);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.keyDownListener);
    window.removeEventListener('keyup', this.keyUpListener);
    window.removeEventListener('blur', this.blurListener);
    document.removeEventListener('visibilitychange', this.visibilityListener);
    this.heldKeys.clear();
    this.clearVirtualInput();
  }

  public setSuspended(flag: boolean): void {
    this.suspended = flag;
    if (flag) {
      this.heldKeys.clear();
      this.clearVirtualInput();
    }
  }

  public setVirtualCardinals(cardinals: CardinalState): void {
    if (this.suspended) return;
    if (cardinals.up && !this.virtualCardinals.up) this.virtualCardinalsLatched.up = true;
    if (cardinals.down && !this.virtualCardinals.down) this.virtualCardinalsLatched.down = true;
    if (cardinals.left && !this.virtualCardinals.left) this.virtualCardinalsLatched.left = true;
    if (cardinals.right && !this.virtualCardinals.right) this.virtualCardinalsLatched.right = true;
    this.virtualCardinals = { ...cardinals };
  }

  public setVirtualAnalog(x: number, y: number, active: boolean): void {
    if (this.suspended) return;
    this.virtualAnalog = active
      ? {
          x: Math.max(-1, Math.min(1, x)),
          y: Math.max(-1, Math.min(1, y)),
          active: true,
        }
      : { x: 0, y: 0, active: false };
  }

  public setVirtualButtons(buttons: Iterable<AttackButton>): void {
    if (this.suspended) return;
    const next = new Set(buttons);
    for (const b of next) {
      if (!this.virtualButtonsHeld.has(b)) {
        this.virtualButtonsLatched.add(b);
      }
    }
    this.virtualButtonsHeld = next;
  }

  public setVirtualMacros(macros: Iterable<MacroButton>): void {
    if (this.suspended) return;
    const next = new Set(macros);
    for (const m of next) {
      if (!this.virtualMacrosHeld.has(m)) {
        this.virtualMacrosLatched.add(m);
      }
    }
    this.virtualMacrosHeld = next;
  }

  public clearVirtualInput(): void {
    this.virtualCardinals = { ...EMPTY_CARDINALS };
    this.virtualCardinalsLatched = { ...EMPTY_CARDINALS };
    this.virtualAnalog = { x: 0, y: 0, active: false };
    this.virtualButtonsHeld.clear();
    this.virtualButtonsLatched.clear();
    this.virtualMacrosHeld.clear();
    this.virtualMacrosLatched.clear();
  }

  public getFrameIndex(): number {
    return this.frameIndex;
  }

  public resetState(): void {
    this.prevPressedButtons.clear();
    this.socdTracker = createSocdTracker();
    this.clearVirtualInput();
  }

  private isGamepadBtnPressed(gp: Gamepad, btnIndex: number | null): boolean {
    if (btnIndex === null || btnIndex < 0 || btnIndex >= gp.buttons.length) {
      return false;
    }
    const b = gp.buttons[btnIndex];
    return b.pressed || b.value > 0.35;
  }

  /**
   * Samples one discrete 1/60s SF6 frame.
   */
  public sampleFrame(settings: TrainerSettings, side: FacingSide): InputSampleResult {
    this.frameIndex += 1;

    const kb = settings.keyboard;
    const gpMap = settings.gamepad;

    // 1. Keyboard cardinals & buttons
    const kbUp = !this.suspended && this.heldKeys.has(kb.UP);
    const kbDown = !this.suspended && this.heldKeys.has(kb.DOWN);
    const kbLeft = !this.suspended && this.heldKeys.has(kb.LEFT);
    const kbRight = !this.suspended && this.heldKeys.has(kb.RIGHT);

    const pressedSet = new Set<AttackButton>();

    if (!this.suspended) {
      for (const btn of ATTACK_BUTTONS) {
        if (this.heldKeys.has(kb[btn])) {
          pressedSet.add(btn);
        }
      }
      for (const macro of Object.keys(MACRO_EXPANSION) as MacroButton[]) {
        if (this.heldKeys.has(kb[macro])) {
          for (const expanded of MACRO_EXPANSION[macro]) {
            pressedSet.add(expanded);
          }
        }
      }
    }

    // 2. Gamepad API polling (supports D-Pad, Fightsticks, Leverless, and Left Analog Stick)
    const activeGamepads: ConnectedGamepadInfo[] = [];
    let gpDpadUp = false;
    let gpDpadDown = false;
    let gpDpadLeft = false;
    let gpDpadRight = false;
    let gpAnalogX = 0;
    let gpAnalogY = 0;

    const rawPads =
      typeof navigator !== 'undefined' && navigator.getGamepads
        ? navigator.getGamepads()
        : [];

    for (const gp of rawPads) {
      if (!gp || !gp.connected) continue;
      activeGamepads.push({
        index: gp.index,
        id: gp.id,
        buttonsCount: gp.buttons.length,
        axesCount: gp.axes.length,
      });

      if (this.suspended) continue;

      if (this.isGamepadBtnPressed(gp, gpMap.UP)) gpDpadUp = true;
      if (this.isGamepadBtnPressed(gp, gpMap.DOWN)) gpDpadDown = true;
      if (this.isGamepadBtnPressed(gp, gpMap.LEFT)) gpDpadLeft = true;
      if (this.isGamepadBtnPressed(gp, gpMap.RIGHT)) gpDpadRight = true;

      for (const btn of ATTACK_BUTTONS) {
        if (this.isGamepadBtnPressed(gp, gpMap[btn])) {
          pressedSet.add(btn);
        }
      }
      for (const macro of Object.keys(MACRO_EXPANSION) as MacroButton[]) {
        if (this.isGamepadBtnPressed(gp, gpMap[macro])) {
          for (const expanded of MACRO_EXPANSION[macro]) {
            pressedSet.add(expanded);
          }
        }
      }

      // Analog Left Stick / Fightstick Axes 0 & 1
      if (gp.axes.length >= 2) {
        const ax = gp.axes[0] ?? 0;
        const ay = gp.axes[1] ?? 0;
        if (Math.hypot(ax, ay) > Math.hypot(gpAnalogX, gpAnalogY)) {
          gpAnalogX = ax;
          gpAnalogY = ay;
        }
      }
    }

    // 3. Virtual touch controller inputs (buttons, macros, digital cardinals, analog vector)
    const touchUp =
      !this.suspended && (this.virtualCardinals.up || this.virtualCardinalsLatched.up);
    const touchDown =
      !this.suspended && (this.virtualCardinals.down || this.virtualCardinalsLatched.down);
    const touchLeft =
      !this.suspended && (this.virtualCardinals.left || this.virtualCardinalsLatched.left);
    const touchRight =
      !this.suspended && (this.virtualCardinals.right || this.virtualCardinalsLatched.right);

    if (!this.suspended) {
      for (const btn of this.virtualButtonsHeld) pressedSet.add(btn);
      for (const btn of this.virtualButtonsLatched) pressedSet.add(btn);
      for (const macro of this.virtualMacrosHeld) {
        for (const expanded of MACRO_EXPANSION[macro]) pressedSet.add(expanded);
      }
      for (const macro of this.virtualMacrosLatched) {
        for (const expanded of MACRO_EXPANSION[macro]) pressedSet.add(expanded);
      }
    }

    // Clear 1-frame latches now that they've been sampled into this discrete frame
    this.virtualCardinalsLatched = { ...EMPTY_CARDINALS };
    this.virtualButtonsLatched.clear();
    this.virtualMacrosLatched.clear();

    const gpMag = Math.hypot(gpAnalogX, gpAnalogY);
    const touchAnalogActive = !this.suspended && this.virtualAnalog.active;
    const touchMag = touchAnalogActive
      ? Math.hypot(this.virtualAnalog.x, this.virtualAnalog.y)
      : 0;

    const useTouchAnalog = touchAnalogActive && touchMag >= gpMag;
    const analogX = useTouchAnalog ? this.virtualAnalog.x : gpAnalogX;
    const analogY = useTouchAnalog ? this.virtualAnalog.y : gpAnalogY;

    let analogDir: Direction = 5;
    if (!this.suspended) {
      analogDir = resolveAnalogDirection(
        analogX,
        analogY,
        useTouchAnalog ? { ...settings.analog, invertY: false } : settings.analog
      );
    }

    // Merge digital sources (keyboard + gamepad D-Pad/Hitbox + touch Hitbox/D-Pad) through SOCD first
    const digitalCardinals: CardinalState = {
      up: kbUp || gpDpadUp || touchUp,
      down: kbDown || gpDpadDown || touchDown,
      left: kbLeft || gpDpadLeft || touchLeft,
      right: kbRight || gpDpadRight || touchRight,
    };

    const hasDigital =
      digitalCardinals.up ||
      digitalCardinals.down ||
      digitalCardinals.left ||
      digitalCardinals.right;

    let rawDir: Direction;
    let rawCardinals: CardinalState;
    let stickVector: RawStickVector;

    if (hasDigital) {
      rawDir = resolveSocdDirection(digitalCardinals, settings.socdMode, this.socdTracker);
      rawCardinals = digitalCardinals;
      const vec = directionToUnitVector(rawDir);
      const hasGpDigital = gpDpadUp || gpDpadDown || gpDpadLeft || gpDpadRight;
      const hasTouchDigital = touchUp || touchDown || touchLeft || touchRight;
      stickVector = {
        x: vec.x,
        y: vec.y,
        source: hasGpDigital ? 'dpad' : hasTouchDigital ? 'touch_digital' : 'keyboard',
      };
    } else if (analogDir !== 5) {
      // Update tracker with analog cardinals so releasing into neutral stays synced
      const analogCards = directionToCardinals(analogDir);
      resolveSocdDirection(analogCards, settings.socdMode, this.socdTracker);
      rawDir = analogDir;
      rawCardinals = analogCards;
      const resolvedY = useTouchAnalog
        ? analogY
        : settings.analog.invertY
          ? -analogY
          : analogY;
      stickVector = {
        x: Math.max(-1, Math.min(1, analogX)),
        y: Math.max(-1, Math.min(1, resolvedY)),
        source: useTouchAnalog ? 'touch_analog' : 'analog',
      };
    } else {
      rawDir = resolveSocdDirection(
        { up: false, down: false, left: false, right: false },
        settings.socdMode,
        this.socdTracker
      );
      rawCardinals = { up: false, down: false, left: false, right: false };
      stickVector = {
        x: analogX,
        y: useTouchAnalog ? analogY : settings.analog.invertY ? -analogY : analogY,
        source: touchAnalogActive ? 'touch_analog' : 'none',
      };
    }

    const logicalDir = mirrorDirection(rawDir, side);

    const pressed = ATTACK_BUTTONS.filter((b) => pressedSet.has(b));
    const justPressed = pressed.filter((b) => !this.prevPressedButtons.has(b));
    const justReleased = ATTACK_BUTTONS.filter(
      (b) => this.prevPressedButtons.has(b) && !pressedSet.has(b)
    );

    this.prevPressedButtons = new Set(pressed);

    return {
      frame: {
        frameIndex: this.frameIndex,
        rawDir,
        dir: logicalDir,
        pressed,
        justPressed,
        justReleased,
        rawCardinals,
        stickVector,
      },
      activeGamepads,
      rawAnalogAxes: { x: analogX, y: analogY },
    };
  }
}
