export type Direction = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9;

export type AttackButton = 'LP' | 'MP' | 'HP' | 'LK' | 'MK' | 'HK';

export type MacroButton = 'PARRY' | 'DI' | 'OD_P' | 'OD_K' | 'PPP' | 'KKK';

export type BindableAction =
  | 'UP'
  | 'DOWN'
  | 'LEFT'
  | 'RIGHT'
  | AttackButton
  | MacroButton;

export type FacingSide = '1P' | '2P';

export type SocdMode = 'sf6_neutral' | 'up_priority' | 'last_input';

export type StrictnessMode = 'sf6_native' | 'strict_clean';

export type ControllerViewMode = 'stick' | 'hitbox' | 'gamepad';

export type ChallengeMode = 'free' | 'streak_10';

export type MotionType =
  | '236'
  | '214'
  | '623'
  | '421'
  | '22'
  | 'charge_46'
  | 'charge_28'
  | '360'
  | '720'
  | '236236'
  | '214214'
  | 'charge_4646'
  | '66'
  | '44';

export type ButtonRequirement =
  | 'P'
  | 'K'
  | 'PP'
  | 'KK'
  | AttackButton
  | 'PARRY'
  | 'NONE';

export type DrillCategory =
  | 'basic'
  | 'dp_anti'
  | 'charge'
  | 'grappler'
  | 'super'
  | 'air'
  | 'cancel'
  | 'drive_rush'
  | 'custom';

export type DrillKind =
  | 'motion'
  | 'anti_misinput'
  | 'air_special'
  | 'air_cancel'
  | 'cancel_special'
  | 'cancel_super_from_special'
  | 'raw_drive_rush'
  | 'cancel_drive_rush';

export interface AirDrillConfig {
  /** Total simulated SF6 jump arc duration in frames (standard SF6 jump = 45F) */
  totalJumpFrames: number;
  /** Pre-jump grounded startup frames (SF6 = 4F) */
  jumpStartupFrames: number;
  /** Minimum jump frame required to satisfy height restriction (e.g. Cammy/Jamie divekick >= 8F) */
  minAirFrames: number;
  /** Upper bound of the optimal Low-Air / Plus-Frame zone (e.g. 16F) */
  lowAirMaxFrames?: number;
  /** If true, passing the drill requires triggering inside [minAirFrames, lowAirMaxFrames] */
  requireLowAir?: boolean;
  /** Allowed jump directions: forward_only (9), forward_or_neutral (8/9), or any (7/8/9) */
  jumpDirection: 'any' | 'forward_only' | 'forward_or_neutral';
  /** Allow Tiger Knee input (pre-buffer motion on ground -> jump 7/8/9 -> button after minAirFrames) */
  allowTigerKnee: boolean;
}

export interface NormalSpec {
  /** Logical direction required when pressing the normal (e.g. 2 for 2MK, 5 for 5HP; null = any standing/crouching) */
  dir: Direction | null;
  button: ButtonRequirement;
  label: string;
}

export interface DrillSpec {
  id: string;
  name: string;
  subtitle: string;
  category: DrillCategory;
  kind: DrillKind;
  notation: string;
  description: string;
  tips: string;
  /** Primary target motion (for 'motion', 'anti_misinput', or second step of cancel) */
  motion?: MotionType;
  button?: ButtonRequirement;
  /** Required charge duration in frames (default 45F in SF6) */
  chargeFrames?: number;
  /** Starter normal for cancel_special / cancel_drive_rush */
  starterNormal?: NormalSpec;
  /** Starter special for cancel_super_from_special */
  starterSpecial?: {
    motion: MotionType;
    button: ButtonRequirement;
    label: string;
  };
  /** Cancel window in frames after starter hit/trigger (e.g. 16F for 2MK cancel) */
  cancelWindowFrames?: number;
  /** Minimum walk-forward frames required before 236 in anti_misinput drill */
  walkForwardFrames?: number;
  /** Air jump-arc and height constraints for air_special / air_cancel drills */
  airConfig?: AirDrillConfig;
  /** Whether this drill was created by the user */
  isCustom?: boolean;
}

export interface CardinalState {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}

export interface RawStickVector {
  x: number;
  y: number;
  source: 'none' | 'keyboard' | 'dpad' | 'analog' | 'touch_digital' | 'touch_analog';
}

export interface FrameInput {
  frameIndex: number;
  /** Physical screen direction (6 = right, 4 = left) */
  rawDir: Direction;
  /** Facing-relative logical direction (6 = forward, 4 = back) */
  dir: Direction;
  /** Buttons currently held on this frame */
  pressed: AttackButton[];
  /** Buttons newly pressed on this frame */
  justPressed: AttackButton[];
  /** Buttons newly released on this frame (for Negative Edge) */
  justReleased: AttackButton[];
  rawCardinals: CardinalState;
  stickVector: RawStickVector;
}

export interface InputHistoryEntry {
  id: number;
  startFrame: number;
  endFrame: number;
  duration: number;
  rawDir: Direction;
  dir: Direction;
  buttons: AttackButton[];
  /** Optional fault highlight tag set by diagnostics */
  highlight?: 'fault' | 'success' | 'shortcut' | 'cancel';
}

export type AttemptGrade =
  | 'PERFECT'
  | 'CLEAN'
  | 'PASS_SHORTCUT'
  | 'PASS_NEG_EDGE'
  | 'FAIL';

export interface AttemptResult {
  id: string;
  timestamp: number;
  drillId: string;
  side: FacingSide;
  success: boolean;
  grade: AttemptGrade;
  totalFrames: number;
  usedShortcut: boolean;
  shortcutLabel?: string;
  usedNegativeEdge: boolean;
  isOD: boolean;
  strayInputs: number;
  chargeFramesHeld?: number;
  cancelGapFrames?: number;
  /** Jump frame at which an air special / air super was triggered */
  airFrame?: number;
  /** Descriptive air height zone badge (e.g. "⚡ 极致低空", "常规高度") */
  airZoneLabel?: string;
  headline: string;
  details: string[];
  faultFrameRange?: [number, number];
}

export interface SideStats {
  attempts: number;
  successes: number;
  perfects: number;
  currentStreak: number;
  bestStreak: number;
  fastestFrames: number | null;
  totalSuccessFrames: number;
}

export interface DrillStats {
  '1P': SideStats;
  '2P': SideStats;
}

export interface KeyboardMapping {
  UP: string;
  DOWN: string;
  LEFT: string;
  RIGHT: string;
  LP: string;
  MP: string;
  HP: string;
  LK: string;
  MK: string;
  HK: string;
  PARRY: string;
  DI: string;
  OD_P: string;
  OD_K: string;
  PPP: string;
  KKK: string;
}

export interface GamepadMapping {
  UP: number | null;
  DOWN: number | null;
  LEFT: number | null;
  RIGHT: number | null;
  LP: number | null;
  MP: number | null;
  HP: number | null;
  LK: number | null;
  MK: number | null;
  HK: number | null;
  PARRY: number | null;
  DI: number | null;
  OD_P: number | null;
  OD_K: number | null;
  PPP: number | null;
  KKK: number | null;
}

export interface AnalogCalibration {
  deadzone: number; // 0.10 to 0.70, default 0.30
  diagonalZoneDeg: number; // 20 to 65 degrees width of each diagonal sector (45 = equal 8-way octants)
  invertY: boolean;
}

export type TouchButtonSize = 'sm' | 'md' | 'lg';

export interface TouchSettings {
  /** Show quick macro strip (PARRY / DI / OD_P / OD_K) above 6 buttons on touch controller */
  showMacroBar: boolean;
  /** Button size preset for mobile/tablet touch controller */
  buttonSize: TouchButtonSize;
  /** Floating stick center (origin snaps to touch-down point) vs fixed center */
  floatingStick: boolean;
  /** Haptic vibration feedback (Android Chrome supported; gracefully no-ops on iOS) */
  hapticsEnabled: boolean;
  /** Auto-collapse touch pad on mobile HUD when an external gamepad/stick is connected */
  autoHideOnGamepad: boolean;
}

export interface TrainerSettings {
  socdMode: SocdMode;
  strictness: StrictnessMode;
  negativeEdgeEnabled: boolean;
  audioEnabled: boolean;
  audioVolume: number; // 0 to 1
  controllerView: ControllerViewMode;
  keyboardPreset: 'hitbox' | 'wasd' | 'custom';
  keyboard: KeyboardMapping;
  gamepad: GamepadMapping;
  analog: AnalogCalibration;
  touch: TouchSettings;
}

export interface LiveChargeStatus {
  backFrames: number;
  downFrames: number;
  targetFrames: number;
  backReady: boolean;
  downReady: boolean;
}

export interface LiveCancelStatus {
  active: boolean;
  starterLabel: string;
  elapsedFrames: number;
  windowFrames: number;
}

export interface LiveJumpStatus {
  airborne: boolean;
  jumpFrame: number;
  totalJumpFrames: number;
  jumpStartupFrames: number;
  minAirFrames: number;
  lowAirMaxFrames?: number;
  jumpDir: 7 | 8 | 9 | null;
  heightNormalized: number;
  tkBuffered: boolean;
  tkMotionLabel?: string;
}

export interface MotionMatchResult {
  matched: boolean;
  motion: MotionType;
  startFrame: number;
  endFrame: number;
  totalFrames: number;
  usedShortcut: boolean;
  shortcutLabel?: string;
  usedNegativeEdge: boolean;
  isOD: boolean;
  strayInputs: number;
  chargeFramesHeld?: number;
  triggerButton?: AttackButton | 'PP' | 'KK' | 'PARRY' | 'NONE';
}
