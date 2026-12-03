import React, { useEffect, useState } from 'react';
import {
  Gamepad2,
  Keyboard,
  RotateCcw,
  Sliders,
  Smartphone,
  Volume2,
  X,
} from 'lucide-react';
import type {
  BindableAction,
  SocdMode,
  TouchButtonSize,
  TrainerSettings,
} from '../types/sf6';
import {
  DEFAULT_GAMEPAD_MAPPING,
  formatGamepadButton,
  formatKeyCode,
  HITBOX_KEYBOARD_PRESET,
  WASD_KEYBOARD_PRESET,
  type ConnectedGamepadInfo,
} from '../engine/inputManager';
import { DIRECTION_ARROWS, resolveAnalogDirection } from '../engine/socd';
import { audioEngine } from '../utils/audio';

interface SettingsModalProps {
  open: boolean;
  settings: TrainerSettings;
  activeGamepads: ConnectedGamepadInfo[];
  rawAnalogAxes: { x: number; y: number };
  onUpdate: (next: TrainerSettings) => void;
  onClose: () => void;
}

const ACTION_GROUPS: Array<{
  title: string;
  items: Array<{ action: BindableAction; label: string; hint?: string }>;
}> = [
  {
    title: '方向输入 (4向)',
    items: [
      { action: 'UP', label: '上 (↑ / 跳)' },
      { action: 'DOWN', label: '下 (↓ / 蹲)' },
      { action: 'LEFT', label: '左 (←)' },
      { action: 'RIGHT', label: '右 (→)' },
    ],
  },
  {
    title: '6 键攻击 (经典模式)',
    items: [
      { action: 'LP', label: '轻拳 LP' },
      { action: 'MP', label: '中拳 MP' },
      { action: 'HP', label: '重拳 HP' },
      { action: 'LK', label: '轻脚 LK' },
      { action: 'MK', label: '中脚 MK' },
      { action: 'HK', label: '重脚 HK' },
    ],
  },
  {
    title: 'SF6 快捷宏键（可选）',
    items: [
      { action: 'PARRY', label: '招架 Parry', hint: 'MP + MK' },
      { action: 'DI', label: '斗气迸发 DI', hint: 'HP + HK' },
      { action: 'OD_P', label: 'OD 双拳', hint: 'LP + MP' },
      { action: 'OD_K', label: 'OD 双脚', hint: 'LK + MK' },
      { action: 'PPP', label: '三拳 PPP', hint: 'LP+MP+HP' },
      { action: 'KKK', label: '三脚 KKK', hint: 'LK+MK+HK' },
    ],
  },
];

function polarPoint(cx: number, cy: number, r: number, angleDegMath: number) {
  // Math angle (0=right, 90=up) to SVG screen coordinates (y down)
  const rad = (angleDegMath * Math.PI) / 180;
  return {
    x: cx + Math.cos(rad) * r,
    y: cy - Math.sin(rad) * r,
  };
}

function wedgePath(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const p1 = polarPoint(cx, cy, r, startDeg);
  const p2 = polarPoint(cx, cy, r, endDeg);
  return `M ${cx} ${cy} L ${p1.x} ${p1.y} A ${r} ${r} 0 0 0 ${p2.x} ${p2.y} Z`;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  activeGamepads,
  rawAnalogAxes,
  onUpdate,
  onClose,
}) => {
  const [tab, setTab] = useState<'rules' | 'touch' | 'keyboard' | 'gamepad'>('rules');
  const [listeningKb, setListeningKb] = useState<BindableAction | null>(null);
  const [listeningGp, setListeningGp] = useState<BindableAction | null>(null);

  // Keyboard rebind capture
  useEffect(() => {
    if (!open || !listeningKb) return;
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setListeningKb(null);
        return;
      }
      onUpdate({
        ...settings,
        keyboardPreset: 'custom',
        keyboard: {
          ...settings.keyboard,
          [listeningKb]: e.code,
        },
      });
      setListeningKb(null);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [open, listeningKb, settings, onUpdate]);

  // Gamepad button capture polling
  useEffect(() => {
    if (!open || !listeningGp) return;
    let rafId = 0;
    const baseline = new Map<string, boolean>();
    const initialPads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of initialPads) {
      if (!gp) continue;
      gp.buttons.forEach((b, idx) => {
        baseline.set(`${gp.index}:${idx}`, b.pressed || b.value > 0.5);
      });
    }

    const poll = () => {
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const gp of pads) {
        if (!gp || !gp.connected) continue;
        for (let idx = 0; idx < gp.buttons.length; idx++) {
          const pressed = gp.buttons[idx].pressed || gp.buttons[idx].value > 0.5;
          const wasPressed = baseline.get(`${gp.index}:${idx}`) ?? false;
          if (pressed && !wasPressed) {
            onUpdate({
              ...settings,
              gamepad: {
                ...settings.gamepad,
                [listeningGp]: idx,
              },
            });
            setListeningGp(null);
            return;
          }
          if (!pressed && wasPressed) {
            baseline.set(`${gp.index}:${idx}`, false);
          }
        }
      }
      rafId = requestAnimationFrame(poll);
    };
    rafId = requestAnimationFrame(poll);

    const escHandler = (e: KeyboardEvent) => {
      if (e.code === 'Escape') setListeningGp(null);
    };
    window.addEventListener('keydown', escHandler);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', escHandler);
    };
  }, [open, listeningGp, settings, onUpdate]);

  if (!open) return null;

  const liveAnalogDir = resolveAnalogDirection(
    rawAnalogAxes.x,
    rawAnalogAxes.y,
    settings.analog
  );
  const diagWidth = settings.analog.diagonalZoneDeg;
  const halfCard = (90 - diagWidth) / 2;
  const diagSectors: Array<[number, number]> = [
    [halfCard, 90 - halfCard], // 9
    [90 + halfCard, 180 - halfCard], // 7
    [180 + halfCard, 270 - halfCard], // 1
    [270 + halfCard, 360 - halfCard], // 3
  ];

  const dotX = 80 + Math.max(-1, Math.min(1, rawAnalogAxes.x)) * 64;
  const dotY =
    80 +
    Math.max(-1, Math.min(1, settings.analog.invertY ? -rawAnalogAxes.y : rawAnalogAxes.y)) *
      64;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2.5 sm:p-4 backdrop-blur-xs">
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col rounded-2xl border border-slate-700/80 bg-[#0f131c] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 px-4 sm:px-5 py-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Sliders className="h-5 w-5 text-amber-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-black text-white truncate">
              硬件映射、触屏手感、SOCD 与判定设置
            </h2>
          </div>
          <button
            type="button"
            aria-label="关闭设置"
            onClick={() => {
              setListeningKb(null);
              setListeningGp(null);
              onClose();
            }}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-800 bg-slate-950/60 px-3 sm:px-5 pt-2 gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              { id: 'rules', label: '判定规则 · SOCD · 音效', icon: Sliders },
              { id: 'touch', label: '触屏操控 (手机/平板)', icon: Smartphone },
              { id: 'keyboard', label: '键盘改键', icon: Keyboard },
              { id: 'gamepad', label: '手柄 / 摇杆校准', icon: Gamepad2 },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setListeningKb(null);
                setListeningGp(null);
                setTab(id);
              }}
              className={`inline-flex items-center gap-1.5 border-b-2 px-2.5 sm:px-3 py-2 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                tab === id
                  ? 'border-amber-400 text-amber-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {tab === 'rules' && (
            <>
              {/* Strictness */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  搓招判定严格度
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onUpdate({ ...settings, strictness: 'sf6_native' })}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      settings.strictness === 'sf6_native'
                        ? 'border-emerald-400 bg-emerald-500/12'
                        : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-bold text-white">SF6 原生实机判定</div>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      完整还原街霸 6 实机宽容度：支持 323/636 升龙捷径、23623 超杀省招、270° 四向 360、必杀取消 SA3 省招缓冲与 2F OD 双键窗口。
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdate({ ...settings, strictness: 'strict_clean' })}
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      settings.strictness === 'strict_clean'
                        ? 'border-rose-400 bg-rose-500/12'
                        : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-sm font-bold text-white">纯净严格模式（纠手癖专练）</div>
                    <p className="mt-1 text-xs text-slate-400 leading-relaxed">
                      禁用升龙/超杀捷径，零多余杂键容忍，收紧每步帧数与 OD 同步窗口（1F）。若触发了原生捷径会明确提示纠正！
                    </p>
                  </button>
                </div>
              </div>

              {/* SOCD */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  SOCD 冲突清洗规则（键盘 / Hitbox / 无摇杆）
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        mode: 'sf6_neutral' as SocdMode,
                        title: 'SF6 官方规则（推荐）',
                        desc: '左+右 = 回中 (5)，上+下 = 回中 (5)。与 Capcom Cup 及 SF6 实机完全一致。',
                      },
                      {
                        mode: 'up_priority' as SocdMode,
                        title: '经典 Hitbox 上优先',
                        desc: '左+右 = 回中 (5)，上+下 = 上 (8)。适合练习传统上优先 SOCD 蓄力脚刀技巧。',
                      },
                      {
                        mode: 'last_input' as SocdMode,
                        title: '后按优先 (Last Input)',
                        desc: '水平与垂直轴均以后按下的方向覆盖前一个，方便体会快速反拉手感。',
                      },
                    ]
                  ).map((item) => (
                    <button
                      key={item.mode}
                      type="button"
                      onClick={() => onUpdate({ ...settings, socdMode: item.mode })}
                      className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        settings.socdMode === item.mode
                          ? 'border-amber-400 bg-amber-400/12'
                          : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">{item.title}</div>
                      <p className="mt-1 text-[11px] text-slate-400 leading-relaxed">
                        {item.desc}
                      </p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Negative Edge & Audio */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white">
                      松键出招 (Negative Edge / 按键释放输入)
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      开启后，先按住拳脚再搓方向、松开按键瞬间也可触发必杀/超杀（与 SF6 实机设置同步）。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        negativeEdgeEnabled: !settings.negativeEdgeEnabled,
                      })
                    }
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                      settings.negativeEdgeEnabled
                        ? 'bg-violet-500 text-white'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {settings.negativeEdgeEnabled ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-white">
                      <Volume2 className="h-4 w-4 text-amber-400" />
                      合成提示音效
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdate({ ...settings, audioEnabled: !settings.audioEnabled })
                      }
                      className={`rounded-full px-3 py-0.5 text-xs font-bold cursor-pointer ${
                        settings.audioEnabled
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {settings.audioEnabled ? '已开启' : '静音'}
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.audioVolume}
                      onChange={(e) =>
                        onUpdate({ ...settings, audioVolume: parseFloat(e.target.value) })
                      }
                      className="flex-1 accent-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => audioEngine.playPerfect(true, settings.audioVolume)}
                      className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:bg-slate-700 cursor-pointer"
                    >
                      试听
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}

          {tab === 'touch' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-amber-400/25 bg-amber-400/8 p-3 text-xs text-amber-100/90 leading-relaxed">
                触控输入与键鼠/手柄共用同一套 60fps SF6 引擎：虚拟摇杆直接套用「手柄 / 摇杆校准」里的死区与斜向角度；Hitbox 支持多指同按触发 SOCD 清洗及单拇指滑指。
              </div>

              {/* Button Size Preset */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  触控按键尺寸档位（手机 / 平板 HUD）
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'sm' as TouchButtonSize, label: '紧凑 (小)', desc: '小屏手机双拇指更省空间' },
                      { id: 'md' as TouchButtonSize, label: '标准 (推荐)', desc: '均衡命中面积与视野比例' },
                      { id: 'lg' as TouchButtonSize, label: '大号 (大)', desc: '大屏手机或平板平放练 Hitbox' },
                    ]
                  ).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        onUpdate({
                          ...settings,
                          touch: { ...settings.touch, buttonSize: item.id },
                        })
                      }
                      className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                        settings.touch.buttonSize === item.id
                          ? 'border-amber-400 bg-amber-400/15'
                          : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-white">{item.label}</div>
                      <p className="mt-1 text-[11px] text-slate-400">{item.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Stick Origin Mode */}
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  虚拟摇杆圆心定位模式
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        touch: { ...settings.touch, floatingStick: false },
                      })
                    }
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      !settings.touch.floatingStick
                        ? 'border-amber-400 bg-amber-400/12'
                        : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold text-white">固定圆心（推荐）</div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      八角挡板圆心固定不动，肌肉记忆稳定，适合精准连搓 623 / 236236 / 360。
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        touch: { ...settings.touch, floatingStick: true },
                      })
                    }
                    className={`rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      settings.touch.floatingStick
                        ? 'border-amber-400 bg-amber-400/12'
                        : 'border-slate-800 bg-slate-900/50 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-bold text-white">浮动圆心</div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      手指落点即为临时中心（带边界限位），更贴近主流格斗/动作手游拇指滑控习惯。
                    </p>
                  </button>
                </div>
              </div>

              {/* Toggle Switches */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white">
                      显示顶部快捷宏键条
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      在 6 键上方显示一键「招架 / 迸发 / OD拳 / OD脚」，单拇指也能 0 误差出绿冲与 OD。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        touch: {
                          ...settings.touch,
                          showMacroBar: !settings.touch.showMacroBar,
                        },
                      })
                    }
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                      settings.touch.showMacroBar
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {settings.touch.showMacroBar ? '已显示' : '已隐藏'}
                  </button>
                </div>

                <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white">
                      触控震动反馈 (Haptics)
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      按键、方向切换与出招判定时轻微震动（Android Chrome 支持；iOS 网页端系统暂不支持震动）。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        touch: {
                          ...settings.touch,
                          hapticsEnabled: !settings.touch.hapticsEnabled,
                        },
                      })
                    }
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                      settings.touch.hapticsEnabled
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {settings.touch.hapticsEnabled ? '已开启' : '已关闭'}
                  </button>
                </div>

                <div className="sm:col-span-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3.5 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-bold text-white">
                      连接外接手柄 / OTG 摇杆时自动收起虚拟按键
                    </div>
                    <p className="mt-1 text-[11px] text-slate-400">
                      手机外接蓝牙手柄或街机摇杆后自动折叠触控面板，腾出屏幕完整显示 60fps 指令历史与 1P/2P 统计（随时可在顶栏手动展开）。
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        touch: {
                          ...settings.touch,
                          autoHideOnGamepad: !settings.touch.autoHideOnGamepad,
                        },
                      })
                    }
                    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                      settings.touch.autoHideOnGamepad
                        ? 'bg-sky-400 text-slate-950'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {settings.touch.autoHideOnGamepad ? '自动收起' : '始终保留'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'keyboard' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/50 p-3">
                <div className="text-xs text-slate-300">
                  点击任意键位后按键盘即可重新绑定（按 <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px]">Esc</kbd> 取消）
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        keyboardPreset: 'hitbox',
                        keyboard: { ...HITBOX_KEYBOARD_PRESET },
                      })
                    }
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      settings.keyboardPreset === 'hitbox'
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    Hitbox 预设 (ASD+空格)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate({
                        ...settings,
                        keyboardPreset: 'wasd',
                        keyboard: { ...WASD_KEYBOARD_PRESET },
                      })
                    }
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold cursor-pointer ${
                      settings.keyboardPreset === 'wasd'
                        ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                        : 'border-slate-700 bg-slate-800 text-slate-300 hover:text-white'
                    }`}
                  >
                    WASD 预设
                  </button>
                </div>
              </div>

              {ACTION_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-400">{group.title}</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {group.items.map(({ action, label, hint }) => {
                      const listening = listeningKb === action;
                      return (
                        <div
                          key={action}
                          className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-200 truncate">
                              {label}
                            </div>
                            {hint && (
                              <div className="text-[10px] text-slate-500 font-mono">{hint}</div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setListeningKb(listening ? null : action)}
                            className={`ml-2 shrink-0 rounded-md border px-2.5 py-1 font-mono text-xs font-bold transition-colors cursor-pointer ${
                              listening
                                ? 'border-amber-300 bg-amber-400 text-slate-950 animate-pulse'
                                : 'border-slate-700 bg-slate-950 text-amber-300 hover:border-amber-400/60'
                            }`}
                          >
                            {listening ? '请按键...' : formatKeyCode(settings.keyboard[action])}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}

          {tab === 'gamepad' && (
            <>
              {/* Connected status */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                <div>
                  <div className="text-xs font-bold text-white">
                    已连接手柄 / 摇杆 / Hitbox ({activeGamepads.length})
                  </div>
                  {activeGamepads.length === 0 ? (
                    <p className="mt-0.5 text-[11px] text-amber-300/90">
                      未检测到设备。请连接 USB / 蓝牙控制器，并按下控制器上的任意键激活浏览器 Gamepad API。
                    </p>
                  ) : (
                    <ul className="mt-1 space-y-0.5 text-[11px] text-emerald-300 font-mono">
                      {activeGamepads.map((gp) => (
                        <li key={gp.index}>
                          #{gp.index}: {gp.id} ({gp.buttonsCount} 键 / {gp.axesCount} 轴)
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdate({
                      ...settings,
                      gamepad: { ...DEFAULT_GAMEPAD_MAPPING },
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-700 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  恢复默认映射
                </button>
              </div>

              {/* Analog Calibration Radar */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-4">
                <h4 className="text-xs font-bold text-slate-200 mb-3">
                  左摇杆死区与八向斜向角度校准（实时预览）
                </h4>
                <div className="flex flex-col sm:flex-row items-center gap-6">
                  <div className="relative shrink-0">
                    <svg width="160" height="160" viewBox="0 0 160 160">
                      <circle
                        cx="80"
                        cy="80"
                        r="68"
                        fill="#0a0e17"
                        stroke="#334155"
                        strokeWidth="2"
                      />
                      {/* Diagonal sector wedges (highlighted in amber) */}
                      {diagSectors.map(([s, e], i) => (
                        <path
                          key={i}
                          d={wedgePath(80, 80, 66, s, e)}
                          fill="rgba(251,191,36,0.14)"
                          stroke="rgba(251,191,36,0.35)"
                          strokeWidth="1"
                        />
                      ))}
                      {/* Deadzone circle */}
                      <circle
                        cx="80"
                        cy="80"
                        r={66 * settings.analog.deadzone}
                        fill="rgba(244,63,94,0.16)"
                        stroke="rgba(244,63,94,0.7)"
                        strokeWidth="1.5"
                        strokeDasharray="3 2"
                      />
                      {/* Axes crosshairs */}
                      <line x1="80" y1="12" x2="80" y2="148" stroke="#1e293b" strokeWidth="1" />
                      <line x1="12" y1="80" x2="148" y2="80" stroke="#1e293b" strokeWidth="1" />
                      {/* Live stick point */}
                      <circle
                        cx={dotX}
                        cy={dotY}
                        r="6"
                        fill="#38bdf8"
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                    </svg>
                    <div className="mt-1 text-center font-mono text-[11px] text-slate-300 tabular-nums">
                      当前判定: <span className="font-bold text-amber-300">{DIRECTION_ARROWS[liveAnalogDir]} ({liveAnalogDir})</span>
                      <span className="ml-2 text-slate-500">
                        X:{rawAnalogAxes.x.toFixed(2)} Y:{rawAnalogAxes.y.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="flex-1 w-full space-y-3.5 text-xs">
                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="text-slate-300 font-semibold">死区半径 (Deadzone)</span>
                        <span className="font-mono text-amber-300 tabular-nums">
                          {Math.round(settings.analog.deadzone * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={0.7}
                        step={0.02}
                        value={settings.analog.deadzone}
                        onChange={(e) =>
                          onUpdate({
                            ...settings,
                            analog: {
                              ...settings.analog,
                              deadzone: parseFloat(e.target.value),
                            },
                          })
                        }
                        className="w-full accent-rose-400"
                      />
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        摇杆有漂移或回弹串招时调大此值；想更灵敏调小。
                      </p>
                    </div>

                    <div>
                      <div className="flex justify-between mb-1">
                        <span className="text-slate-300 font-semibold">
                          斜向扇区宽度 (1/3/7/9 琥珀区)
                        </span>
                        <span className="font-mono text-amber-300 tabular-nums">
                          {settings.analog.diagonalZoneDeg}° (正方向 {90 - settings.analog.diagonalZoneDeg}°)
                        </span>
                      </div>
                      <input
                        type="range"
                        min={20}
                        max={65}
                        step={1}
                        value={settings.analog.diagonalZoneDeg}
                        onChange={(e) =>
                          onUpdate({
                            ...settings,
                            analog: {
                              ...settings.analog,
                              diagonalZoneDeg: parseInt(e.target.value, 10),
                            },
                          })
                        }
                        className="w-full accent-amber-400"
                      />
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        标准八向为 45°；若摇杆总漏 ↘(3) 可适当调宽斜向角度，若蹲防总误跳可调窄。
                      </p>
                    </div>

                    <label className="inline-flex items-center gap-2 cursor-pointer text-slate-300">
                      <input
                        type="checkbox"
                        checked={settings.analog.invertY}
                        onChange={(e) =>
                          onUpdate({
                            ...settings,
                            analog: { ...settings.analog, invertY: e.target.checked },
                          })
                        }
                        className="accent-amber-400"
                      />
                      反转 Y 轴（仅部分特殊摇杆驱动需要）
                    </label>
                  </div>
                </div>
              </div>

              {/* Gamepad button remapping */}
              {ACTION_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-400">{group.title}</h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {group.items.map(({ action, label, hint }) => {
                      const listening = listeningGp === action;
                      return (
                        <div
                          key={action}
                          className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/60 px-2.5 py-2"
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-200 truncate">
                              {label}
                            </div>
                            {hint && (
                              <div className="text-[10px] text-slate-500 font-mono">{hint}</div>
                            )}
                          </div>
                          <div className="flex items-center gap-1 ml-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setListeningGp(listening ? null : action)}
                              className={`rounded-md border px-2 py-1 font-mono text-[11px] font-bold transition-colors cursor-pointer ${
                                listening
                                  ? 'border-amber-300 bg-amber-400 text-slate-950 animate-pulse'
                                  : 'border-slate-700 bg-slate-950 text-sky-300 hover:border-sky-400/60'
                              }`}
                            >
                              {listening
                                ? '请按手柄...'
                                : formatGamepadButton(settings.gamepad[action])}
                            </button>
                            {settings.gamepad[action] !== null && (
                              <button
                                type="button"
                                title="清除绑定"
                                onClick={() =>
                                  onUpdate({
                                    ...settings,
                                    gamepad: { ...settings.gamepad, [action]: null },
                                  })
                                }
                                className="rounded p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400 cursor-pointer"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
