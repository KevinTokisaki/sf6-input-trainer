import React, { useEffect, useState } from 'react';
import { PlusCircle, X } from 'lucide-react';
import type {
  AirDrillConfig,
  AttackButton,
  ButtonRequirement,
  Direction,
  DrillKind,
  DrillSpec,
  MotionType,
} from '../types/sf6';

interface CustomDrillModalProps {
  open: boolean;
  editingDrill: DrillSpec | null;
  onSave: (drill: DrillSpec) => void;
  onClose: () => void;
}

const MOTION_OPTIONS: Array<{ value: MotionType; label: string; notation: string }> = [
  { value: '236', label: '236 (波动 / 前1/4圈)', notation: '↓↘→' },
  { value: '214', label: '214 (旋风 / 后1/4圈)', notation: '↓↙←' },
  { value: '623', label: '623 (升龙 / Z字)', notation: '→↓↘' },
  { value: '421', label: '421 (反升龙 / 反Z字)', notation: '←↓↙' },
  { value: '22', label: '22 (下下)', notation: '↓•↓' },
  { value: 'charge_46', label: '4蓄~6 (后前蓄力)', notation: '←(蓄)→' },
  { value: 'charge_28', label: '2蓄~8 (下上蓄力)', notation: '↓(蓄)↑' },
  { value: 'charge_4646', label: '4蓄~646 (蓄力超杀)', notation: '←(蓄)→←→' },
  { value: '360', label: '360 (一圈投 270°)', notation: '360°' },
  { value: '720', label: '720 (两圈投)', notation: '720°' },
  { value: '236236', label: '236236 (双波动超杀)', notation: '↓↘→↓↘→' },
  { value: '214214', label: '214214 (双反波超杀)', notation: '↓↙←↓↙←' },
  { value: '66', label: '66 (前冲)', notation: '→•→' },
  { value: '44', label: '44 (后撤步)', notation: '←•←' },
];

const BUTTON_OPTIONS: Array<{ value: ButtonRequirement; label: string }> = [
  { value: 'P', label: '任意拳 (P)' },
  { value: 'K', label: '任意脚 (K)' },
  { value: 'PP', label: 'OD 双拳 (PP)' },
  { value: 'KK', label: 'OD 双脚 (KK)' },
  { value: 'LP', label: '轻拳 (LP)' },
  { value: 'MP', label: '中拳 (MP)' },
  { value: 'HP', label: '重拳 (HP)' },
  { value: 'LK', label: '轻脚 (LK)' },
  { value: 'MK', label: '中脚 (MK)' },
  { value: 'HK', label: '重脚 (HK)' },
  { value: 'NONE', label: '无按键（纯方向如 66/44）' },
];

const STARTER_NORMALS: Array<{ dir: Direction; button: AttackButton; label: string }> = [
  { dir: 2, button: 'MK', label: '2MK (下中脚)' },
  { dir: 2, button: 'MP', label: '2MP (下中拳)' },
  { dir: 2, button: 'LP', label: '2LP (下轻拳)' },
  { dir: 2, button: 'HP', label: '2HP (下重拳)' },
  { dir: 5, button: 'HP', label: '5HP (站重拳)' },
  { dir: 5, button: 'MP', label: '5MP (站中拳)' },
  { dir: 5, button: 'MK', label: '5MK (站中脚)' },
  { dir: 5, button: 'HK', label: '5HK (站重脚)' },
];

export const CustomDrillModal: React.FC<CustomDrillModalProps> = ({
  open,
  editingDrill,
  onSave,
  onClose,
}) => {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<DrillKind>('motion');
  const [motion, setMotion] = useState<MotionType>('236');
  const [button, setButton] = useState<ButtonRequirement>('P');
  const [starterNormalIdx, setStarterNormalIdx] = useState(0);
  const [starterSpecialMotion, setStarterSpecialMotion] = useState<MotionType>('236');
  const [starterSpecialBtn, setStarterSpecialBtn] = useState<ButtonRequirement>('P');
  const [cancelWindowFrames, setCancelWindowFrames] = useState(16);
  const [chargeFrames, setChargeFrames] = useState(45);
  const [airJumpDir, setAirJumpDir] = useState<AirDrillConfig['jumpDirection']>('forward_only');
  const [airMinFrames, setAirMinFrames] = useState(8);
  const [airRequireLow, setAirRequireLow] = useState(false);
  const [airStarterBtn, setAirStarterBtn] = useState<AttackButton>('MP');
  const [tips, setTips] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingDrill) {
      setName(editingDrill.name);
      setKind(editingDrill.kind);
      setMotion(editingDrill.motion ?? '236');
      setButton(editingDrill.button ?? 'P');
      setCancelWindowFrames(editingDrill.cancelWindowFrames ?? 16);
      setChargeFrames(editingDrill.chargeFrames ?? 45);
      setAirJumpDir(editingDrill.airConfig?.jumpDirection ?? 'forward_only');
      setAirMinFrames(editingDrill.airConfig?.minAirFrames ?? 8);
      setAirRequireLow(Boolean(editingDrill.airConfig?.requireLowAir));
      if (editingDrill.kind === 'air_cancel' && editingDrill.starterNormal) {
        setAirStarterBtn(editingDrill.starterNormal.button as AttackButton);
      }
      setTips(editingDrill.tips);
      if (editingDrill.starterNormal) {
        const idx = STARTER_NORMALS.findIndex(
          (n) =>
            n.dir === editingDrill.starterNormal?.dir &&
            n.button === editingDrill.starterNormal?.button
        );
        setStarterNormalIdx(idx >= 0 ? idx : 0);
      }
      if (editingDrill.starterSpecial) {
        setStarterSpecialMotion(editingDrill.starterSpecial.motion);
        setStarterSpecialBtn(editingDrill.starterSpecial.button);
      }
    } else {
      setName('');
      setKind('motion');
      setMotion('623');
      setButton('HP');
      setStarterNormalIdx(0);
      setStarterSpecialMotion('236');
      setStarterSpecialBtn('P');
      setCancelWindowFrames(16);
      setChargeFrames(45);
      setAirJumpDir('forward_only');
      setAirMinFrames(8);
      setAirRequireLow(false);
      setAirStarterBtn('MP');
      setTips('');
    }
  }, [open, editingDrill]);

  if (!open) return null;

  const isCharge =
    motion === 'charge_46' || motion === 'charge_28' || motion === 'charge_4646';
  const motionMeta = MOTION_OPTIONS.find((m) => m.value === motion);
  const starterNormal = STARTER_NORMALS[starterNormalIdx] ?? STARTER_NORMALS[0];

  const autoNotation = (() => {
    const mStr = motionMeta?.notation ?? motion;
    const bStr = button === 'NONE' ? '' : ` + ${button}`;
    if (kind === 'air_special') {
      const jumpTag =
        airJumpDir === 'forward_only' ? '↗(前跳)' : airJumpDir === 'forward_or_neutral' ? '↗/↑' : '跳';
      return `${jumpTag} ➔ ${mStr}${bStr}${airRequireLow ? ' (低空)' : ''}`;
    }
    if (kind === 'air_cancel') {
      return `跳 ➔ j.${airStarterBtn} ➔ ${mStr}${bStr}`;
    }
    if (kind === 'cancel_special') {
      return `${starterNormal.dir}${starterNormal.button} ➔ ${mStr}${bStr}`;
    }
    if (kind === 'cancel_drive_rush') {
      return `${starterNormal.dir}${starterNormal.button} ➔ 招架 / 66`;
    }
    if (kind === 'cancel_super_from_special') {
      return `${starterSpecialMotion}+${starterSpecialBtn} ➔ ${mStr}${bStr}`;
    }
    return `${mStr}${bStr}`;
  })();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = name.trim() || `自定义 · ${autoNotation}`;
    const isAir = kind === 'air_special' || kind === 'air_cancel';
    const drill: DrillSpec = {
      id: editingDrill?.id ?? `custom-${Date.now()}`,
      name: finalName,
      subtitle: isAir ? 'Custom Air Drill' : 'Custom User Drill',
      category: 'custom',
      kind,
      notation: autoNotation,
      description: `用户自定义专项训练（${autoNotation}）`,
      tips:
        tips.trim() ||
        (isAir
          ? '支持起跳后空中手搓与虎膝 (TK) 预输入，观察上方 45F 抛物线调整出手高度！'
          : '建议先在 SF6 原生模式下练顺手感，再切换至纯净严格模式检验零杂键稳定度。'),
      motion: kind === 'cancel_drive_rush' ? undefined : motion,
      button: kind === 'cancel_drive_rush' ? undefined : button,
      chargeFrames: isCharge ? chargeFrames : undefined,
      airConfig: isAir
        ? {
            totalJumpFrames: 45,
            jumpStartupFrames: 4,
            minAirFrames: airMinFrames,
            lowAirMaxFrames: Math.max(airMinFrames + 8, 16),
            requireLowAir: kind === 'air_special' ? airRequireLow : false,
            jumpDirection: kind === 'air_special' ? airJumpDir : 'any',
            allowTigerKnee: kind === 'air_special',
          }
        : undefined,
      starterNormal:
        kind === 'cancel_special' || kind === 'cancel_drive_rush'
          ? {
              dir: starterNormal.dir,
              button: starterNormal.button,
              label: `${starterNormal.dir}${starterNormal.button}`,
            }
          : kind === 'air_cancel'
            ? {
                dir: null,
                button: airStarterBtn,
                label: `j.${airStarterBtn}`,
              }
            : undefined,
      starterSpecial:
        kind === 'cancel_super_from_special'
          ? {
              motion: starterSpecialMotion,
              button: starterSpecialBtn,
              label: `${starterSpecialMotion}${starterSpecialBtn}`,
            }
          : undefined,
      cancelWindowFrames:
        kind === 'cancel_special' ||
        kind === 'cancel_drive_rush' ||
        kind === 'cancel_super_from_special' ||
        kind === 'air_cancel'
          ? cancelWindowFrames
          : undefined,
      isCustom: true,
    };
    onSave(drill);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs">
      <div className="flex max-h-[92dvh] w-full max-w-lg flex-col rounded-2xl border border-slate-700/80 bg-[#0f131c] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 sm:px-5 py-3 shrink-0">
          <div className="flex items-center gap-2">
            <PlusCircle className="h-5 w-5 text-cyan-400" />
            <h2 className="text-sm sm:text-base font-black text-white">
              {editingDrill ? '编辑自定义训练项' : '新建自定义 SF6 训练项'}
            </h2>
          </div>
          <button
            type="button"
            aria-label="关闭自定义训练项弹窗"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          <div>
            <label className="block font-bold text-slate-300 mb-1">训练名称</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`例如：豪鬼下中脚取消重升龙（留空自动生成：${autoNotation}）`}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="block font-bold text-slate-300 mb-1">训练类型</label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as DrillKind)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 focus:border-cyan-400 focus:outline-none"
            >
              <option value="motion">单一搓招 / 蓄力 / 投技 / 超杀</option>
              <option value="air_special">空中必杀 / 空中超杀 / 虎膝低空技</option>
              <option value="air_cancel">空对空取消（空中普通技 ➔ 空中必杀/超杀）</option>
              <option value="cancel_special">普通技取消必杀 / 超杀</option>
              <option value="cancel_super_from_special">必杀取消超杀 SA3 (支持省招)</option>
              <option value="cancel_drive_rush">普通技取消绿冲 (PARRY / 66)</option>
            </select>
          </div>

          {kind === 'air_special' && (
            <div className="space-y-3 rounded-lg border border-indigo-500/30 bg-indigo-950/20 p-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-300 mb-1">起跳方向限制</label>
                  <select
                    value={airJumpDir}
                    onChange={(e) =>
                      setAirJumpDir(e.target.value as AirDrillConfig['jumpDirection'])
                    }
                    className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-slate-100"
                  >
                    <option value="forward_only">仅前跳 ↗(9)（嘉米/杰米空剑）</option>
                    <option value="forward_or_neutral">前跳/垂直跳 ↗/↑（斩空波动）</option>
                    <option value="any">任意方向起跳 7/8/9（空中 SA）</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-300 mb-1">
                    最低离地高度 ({airMinFrames}F)
                  </label>
                  <input
                    type="range"
                    min={5}
                    max={14}
                    value={airMinFrames}
                    onChange={(e) => setAirMinFrames(parseInt(e.target.value, 10))}
                    className="w-full mt-2 accent-indigo-400"
                  />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer text-slate-200">
                <input
                  type="checkbox"
                  checked={airRequireLow}
                  onChange={(e) => setAirRequireLow(e.target.checked)}
                  className="accent-emerald-400"
                />
                仅判定「黄金低空区间」（起跳 {airMinFrames}~{Math.max(airMinFrames + 8, 16)}F 内出手才算过关）
              </label>
            </div>
          )}

          {kind === 'air_cancel' && (
            <div className="grid grid-cols-2 gap-3 rounded-lg border border-indigo-500/30 bg-indigo-950/20 p-3">
              <div>
                <label className="block font-bold text-slate-300 mb-1">起手空中普通技</label>
                <select
                  value={airStarterBtn}
                  onChange={(e) => setAirStarterBtn(e.target.value as AttackButton)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                >
                  <option value="MP">j.MP (空中中拳)</option>
                  <option value="HP">j.HP (空中重拳)</option>
                  <option value="MK">j.MK (空中中脚)</option>
                  <option value="HK">j.HK (空中重脚)</option>
                  <option value="LP">j.LP (空中轻拳)</option>
                  <option value="LK">j.LK (空中轻脚)</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  空中取消窗口 ({cancelWindowFrames}F)
                </label>
                <input
                  type="range"
                  min={8}
                  max={22}
                  value={cancelWindowFrames}
                  onChange={(e) => setCancelWindowFrames(parseInt(e.target.value, 10))}
                  className="w-full mt-2 accent-indigo-400"
                />
              </div>
            </div>
          )}

          {(kind === 'cancel_special' || kind === 'cancel_drive_rush') && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-300 mb-1">起手普通技</label>
                <select
                  value={starterNormalIdx}
                  onChange={(e) => setStarterNormalIdx(parseInt(e.target.value, 10))}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                >
                  {STARTER_NORMALS.map((n, i) => (
                    <option key={n.label} value={i}>
                      {n.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  取消窗口 ({cancelWindowFrames}F)
                </label>
                <input
                  type="range"
                  min={8}
                  max={28}
                  value={cancelWindowFrames}
                  onChange={(e) => setCancelWindowFrames(parseInt(e.target.value, 10))}
                  className="w-full mt-2 accent-cyan-400"
                />
              </div>
            </div>
          )}

          {kind === 'cancel_super_from_special' && (
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block font-bold text-slate-300 mb-1">起手必杀方向</label>
                <select
                  value={starterSpecialMotion}
                  onChange={(e) => setStarterSpecialMotion(e.target.value as MotionType)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-slate-100"
                >
                  <option value="236">236</option>
                  <option value="214">214</option>
                  <option value="623">623</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">起手按键</label>
                <select
                  value={starterSpecialBtn}
                  onChange={(e) => setStarterSpecialBtn(e.target.value as ButtonRequirement)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-2 text-slate-100"
                >
                  <option value="P">P</option>
                  <option value="K">K</option>
                  <option value="HP">HP</option>
                  <option value="HK">HK</option>
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">
                  窗口 ({cancelWindowFrames}F)
                </label>
                <input
                  type="range"
                  min={12}
                  max={32}
                  value={cancelWindowFrames}
                  onChange={(e) => setCancelWindowFrames(parseInt(e.target.value, 10))}
                  className="w-full mt-2 accent-cyan-400"
                />
              </div>
            </div>
          )}

          {kind !== 'cancel_drive_rush' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-300 mb-1">目标搓招方向</label>
                <select
                  value={motion}
                  onChange={(e) => setMotion(e.target.value as MotionType)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                >
                  {MOTION_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-bold text-slate-300 mb-1">触发按键</label>
                <select
                  value={button}
                  onChange={(e) => setButton(e.target.value as ButtonRequirement)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100"
                >
                  {BUTTON_OPTIONS.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {isCharge && kind !== 'cancel_drive_rush' && (
            <div>
              <div className="flex justify-between mb-1">
                <label className="font-bold text-slate-300">蓄力帧数要求 (SF6 标准 45F)</label>
                <span className="font-mono text-emerald-400">{chargeFrames}F</span>
              </div>
              <input
                type="range"
                min={25}
                max={60}
                value={chargeFrames}
                onChange={(e) => setChargeFrames(parseInt(e.target.value, 10))}
                className="w-full accent-emerald-400"
              />
            </div>
          )}

          <div>
            <label className="block font-bold text-slate-300 mb-1">个人练习备忘（可选）</label>
            <input
              type="text"
              value={tips}
              onChange={(e) => setTips(e.target.value)}
              placeholder="写下你的手法要点或易错提醒..."
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100 placeholder:text-slate-500"
            />
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/80 px-3 py-2 flex items-center justify-between">
            <span className="text-slate-400">预览指令：</span>
            <span className="font-mono text-sm font-black text-amber-300">{autoNotation}</span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2 font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-lg bg-cyan-400 px-4 py-2 font-black text-slate-950 hover:bg-cyan-300 transition-colors cursor-pointer"
            >
              保存训练项
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
