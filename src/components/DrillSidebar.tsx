import React, { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { DrillCategory, DrillSpec, DrillStats } from '../types/sf6';
import { CATEGORY_META, CATEGORY_ORDER } from '../data/drills';

interface DrillSidebarProps {
  drills: DrillSpec[];
  selectedDrillId: string;
  allStats: Record<string, DrillStats>;
  frameless?: boolean;
  onSelectDrill: (id: string) => void;
  onOpenNewCustom: () => void;
  onEditCustom: (drill: DrillSpec) => void;
  onDeleteCustom: (id: string) => void;
}

function calcRate(attempts: number, successes: number): number | null {
  if (attempts === 0) return null;
  return Math.round((successes / attempts) * 100);
}

export const DrillSidebar: React.FC<DrillSidebarProps> = ({
  drills,
  selectedDrillId,
  allStats,
  frameless = false,
  onSelectDrill,
  onOpenNewCustom,
  onEditCustom,
  onDeleteCustom,
}) => {
  const [activeCategory, setActiveCategory] = useState<DrillCategory | 'all'>('all');

  const visibleDrills =
    activeCategory === 'all'
      ? drills
      : drills.filter((d) => d.category === activeCategory);

  const grouped = CATEGORY_ORDER.map((cat) => ({
    cat,
    items: visibleDrills.filter((d) => d.category === cat),
  })).filter((g) => g.items.length > 0);

  return (
    <aside
      className={`flex h-full flex-col overflow-hidden ${
        frameless
          ? 'bg-transparent'
          : 'rounded-xl border border-slate-800/90 bg-[#10141d]/95'
      }`}
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2.5 shrink-0">
        <h2 className="text-xs font-bold tracking-wider uppercase text-slate-200">
          SF6 专项题库
        </h2>
        <button
          type="button"
          onClick={onOpenNewCustom}
          className="inline-flex items-center gap-1 rounded-md border border-cyan-500/40 bg-cyan-500/15 px-2 py-1 text-[11px] font-semibold text-cyan-300 hover:bg-cyan-500/25 transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          自定义
        </button>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-1 border-b border-slate-800/70 bg-slate-950/50 p-2">
        <button
          type="button"
          onClick={() => setActiveCategory('all')}
          className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
            activeCategory === 'all'
              ? 'bg-amber-400 text-slate-950 font-bold'
              : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
          }`}
        >
          全部
        </button>
        {CATEGORY_ORDER.map((cat) => {
          const count = drills.filter((d) => d.category === cat).length;
          if (cat === 'custom' && count === 0) return null;
          const active = activeCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-amber-400 text-slate-950 font-bold'
                  : 'bg-slate-800/70 text-slate-400 hover:text-slate-200'
              }`}
            >
              {CATEGORY_META[cat].shortLabel}
            </button>
          );
        })}
      </div>

      {/* Drill List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {grouped.map(({ cat, items }) => (
          <div key={cat} className="space-y-1">
            <div className="px-1.5 py-0.5 flex items-center justify-between">
              <span
                className={`text-[10px] font-bold tracking-wider uppercase ${CATEGORY_META[cat].accent}`}
              >
                {CATEGORY_META[cat].label}
              </span>
              <span className="text-[10px] text-slate-600">{items.length}</span>
            </div>

            {items.map((drill) => {
              const selected = drill.id === selectedDrillId;
              const stats = allStats[drill.id];
              const rate1p = stats ? calcRate(stats['1P'].attempts, stats['1P'].successes) : null;
              const rate2p = stats ? calcRate(stats['2P'].attempts, stats['2P'].successes) : null;

              return (
                <div
                  key={drill.id}
                  className={`group relative rounded-lg border transition-all ${
                    selected
                      ? 'border-amber-400/70 bg-amber-400/12 shadow-[inset_3px_0_0_#fbbf24]'
                      : 'border-slate-800/60 bg-slate-900/40 hover:border-slate-700 hover:bg-slate-800/50'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectDrill(drill.id)}
                    className="w-full text-left px-2.5 py-2 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span
                        className={`text-xs font-bold leading-snug ${
                          selected ? 'text-amber-200' : 'text-slate-200'
                        }`}
                      >
                        {drill.name}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-1">
                      <span className="font-mono text-[10px] text-slate-400 truncate">
                        {drill.notation}
                      </span>
                      {(rate1p !== null || rate2p !== null) && (
                        <div className="flex shrink-0 items-center gap-1 font-mono text-[9px] tabular-nums">
                          {rate1p !== null && (
                            <span className="rounded bg-sky-500/15 px-1 py-0.5 text-sky-300">
                              1P {rate1p}%
                            </span>
                          )}
                          {rate2p !== null && (
                            <span className="rounded bg-rose-500/15 px-1 py-0.5 text-rose-300">
                              2P {rate2p}%
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </button>

                  {drill.isCustom && (
                    <div className="absolute right-1.5 top-1.5 flex lg:hidden items-center gap-0.5 lg:group-hover:flex bg-slate-900/95 rounded px-0.5 border border-slate-800/80">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onEditCustom(drill);
                        }}
                        title="编辑自定义训练项"
                        className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteCustom(drill.id);
                        }}
                        title="删除自定义训练项"
                        className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </aside>
  );
};
