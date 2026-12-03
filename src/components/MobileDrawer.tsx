import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface MobileDrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  placement?: 'bottom' | 'right';
  onClose: () => void;
  children: React.ReactNode;
}

export const MobileDrawer: React.FC<MobileDrawerProps> = ({
  open,
  title,
  subtitle,
  placement = 'bottom',
  onClose,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isRight = placement === 'right';

  return (
    <div
      className={`fixed inset-0 z-50 flex bg-black/70 backdrop-blur-xs ${
        isRight ? 'justify-end' : 'items-end'
      }`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex flex-col border-slate-700/80 bg-[#0d111a] shadow-2xl overflow-hidden ${
          isRight
            ? 'h-dvh w-[min(90vw,420px)] border-l pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]'
            : 'h-[82dvh] w-full rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]'
        }`}
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-2.5 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-black text-white truncate">{title}</h2>
            {subtitle && <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭抽屉"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">{children}</div>
      </div>
    </div>
  );
};
