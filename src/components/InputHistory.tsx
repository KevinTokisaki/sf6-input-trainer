import React from 'react';
import { Trash2 } from 'lucide-react';
import type { AttackButton, Direction, FacingSide, InputHistoryEntry } from '../types/sf6';
import { DIRECTION_ARROWS } from '../engine/socd';

interface InputHistoryProps {
  entries: InputHistoryEntry[];
  side: FacingSide;
  faultFrameRange?: [number, number];
  frameless?: boolean;
  onClear: () => void;
}

const BUTTON_STYLES: Record<AttackButton, string> = {
  LP: 'bg-sky-500/90 text-slate-950 border-sky-300',
  MP: 'bg-amber-400/95 text-slate-950 border-amber-200',
  HP: 'bg-rose-500/95 text-white border-rose-300',
  LK: 'bg-cyan-400/90 text-slate-950 border-cyan-200',
  MK: 'bg-orange-400/95 text-slate-950 border-orange-200',
  HK: 'bg-pink-500/95 text-white border-pink-300',
};

function DirectionGlyph({ dir }: { dir: Direction }) {
  if (dir === 5) {
    return (
      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-slate-800/80 text-[11px] font-bold text-slate-500 border border-slate-700/80">
        •
      </span>
    );
  }
  const isDiagonal = dir === 1 || dir === 3 || dir === 7 || dir === 9;
  return (
    <span
      className={`inline-flex h-6 w-6 items-center justify-center rounded-md text-sm font-black leading-none border ${
        isDiagonal
          ? 'bg-amber-500/20 text-amber-300 border-amber-400/40'
          : 'bg-slate-800 text-slate-100 border-slate-600/80'
      }`}
    >
      {DIRECTION_ARROWS[dir]}
    </span>
  );
}

export const InputHistory: React.FC<InputHistoryProps> = ({
  entries,
  side,
  faultFrameRange,
  frameless = false,
  onClear,
}) => {
  return (
    <aside
      className={`flex h-full flex-col overflow-hidden ${
        frameless
          ? 'bg-transparent'
          : 'rounded-xl border border-slate-800/90 bg-[#10141d]/95'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5 shrink-0">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]" />
          <h2 className="text-xs font-bold tracking-wider uppercase text-slate-200">
            指令历史 (60fps)
          </h2>
        </div>
        <button
          type="button"
          onClick={onClear}
          title="清空指令历史"
          className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-slate-400 hover:bg-slate-800 hover:text-slate-200 transition-colors cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
          清空
        </button>
      </div>

      <div className="flex items-center justify-between border-b border-slate-800/60 bg-slate-900/50 px-3 py-1 text-[10px] font-medium text-slate-400">
        <span>帧数 / 物理方向{side === '2P' ? ' (逻辑)' : ''}</span>
        <span>拳脚按键</span>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-1.5 space-y-1">
        {entries.length === 0 ? (
          <div className="flex h-40 flex-col items-center justify-center text-center text-xs text-slate-500 px-3">
            <p className="font-medium text-slate-400">等待输入...</p>
            <p className="mt-1 text-[11px] leading-relaxed">
              按下键盘、手柄或摇杆即可在此逐帧记录每步指令与帧数
            </p>
          </div>
        ) : (
          entries.map((entry, idx) => {
            const isFault =
              faultFrameRange !== undefined &&
              entry.endFrame >= faultFrameRange[0] &&
              entry.startFrame <= faultFrameRange[1];

            const displayDuration = Math.min(99, entry.duration);
            const isFast = entry.duration <= 3;

            return (
              <div
                key={entry.id}
                className={`flex items-center justify-between rounded-lg px-2 py-1 text-xs transition-colors border ${
                  isFault
                    ? 'bg-rose-950/50 border-rose-500/50'
                    : idx === 0
                      ? 'bg-slate-800/70 border-slate-700/80'
                      : 'bg-slate-900/40 border-transparent hover:bg-slate-800/40'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 text-right font-mono text-[11px] tabular-nums ${
                      isFault
                        ? 'text-rose-300 font-bold'
                        : isFast
                          ? 'text-emerald-400 font-bold'
                          : 'text-slate-400'
                    }`}
                  >
                    {displayDuration}
                  </span>

                  <DirectionGlyph dir={entry.rawDir} />

                  <span className="font-mono text-[10px] text-slate-500 w-7 tabular-nums">
                    {side === '2P' ? `${entry.dir}` : entry.rawDir === 5 ? 'N' : entry.rawDir}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1">
                  {entry.buttons.map((btn) => (
                    <span
                      key={btn}
                      className={`inline-flex items-center justify-center rounded px-1.5 py-0.5 font-mono text-[10px] font-black leading-none border shadow-xs ${BUTTON_STYLES[btn]}`}
                    >
                      {btn}
                    </span>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="border-t border-slate-800/80 bg-slate-950/60 px-3 py-1.5 text-[10px] text-slate-500 flex items-center justify-between">
        <span>黄标 = 斜向 (1/3/7/9)</span>
        <span>红框 = 失误诊断区间</span>
      </div>
    </aside>
  );
};
