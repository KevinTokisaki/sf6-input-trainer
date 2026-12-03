import React from 'react';
import { CheckCircle2, Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface InstallAppModalProps {
  open: boolean;
  canNativeInstall: boolean;
  isStandalone: boolean;
  onTriggerNativeInstall: () => void;
  onClose: () => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  open,
  canNativeInstall,
  isStandalone,
  onTriggerNativeInstall,
  onClose,
}) => {
  if (!open) return null;

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (typeof navigator !== 'undefined' &&
      navigator.platform === 'MacIntel' &&
      navigator.maxTouchPoints > 1);
  const isWeChatOrQQ = /MicroMessenger|QQ\//i.test(ua);
  const protocol = typeof window !== 'undefined' ? window.location.protocol : 'https:';
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const isSecureContext =
    protocol === 'https:' || hostname === 'localhost' || hostname === '127.0.0.1';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-2xl border border-slate-700/80 bg-[#0f131c] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-amber-400" />
            <h2 className="text-sm sm:text-base font-black text-white">
              安装到手机桌面（全屏离线使用）
            </h2>
          </div>
          <button
            type="button"
            aria-label="关闭安装指引"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5 text-xs text-slate-300">
          {isStandalone ? (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-emerald-200">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
              <span>当前已以桌面全屏独立应用模式运行，支持离线秒开训练。</span>
            </div>
          ) : (
            <>
              {isWeChatOrQQ && (
                <div className="rounded-xl border border-amber-400/50 bg-amber-500/12 p-3 text-amber-200 leading-relaxed">
                  <div className="font-bold flex items-center gap-1.5 mb-1">
                    <ExternalLink className="h-3.5 w-3.5" />
                    检测到微信 / QQ 内置浏览器
                  </div>
                  请先点击右上角 <strong className="text-white">「···」</strong> → 选择{' '}
                  <strong className="text-white">「在默认浏览器 / Safari 中打开」</strong>，再安装到桌面。
                </div>
              )}

              {!isSecureContext && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/25 p-3 text-rose-200 leading-relaxed">
                  当前地址不是 HTTPS（如本地文件或局域网 HTTP）。浏览器正常练招没问题，但完整的{' '}
                  <strong>PWA 离线缓存与一键桌面安装</strong> 需部署到 HTTPS 网站（如 GitHub Pages / Cloudflare Pages / Vercel）。
                </div>
              )}

              {canNativeInstall && (
                <button
                  type="button"
                  onClick={() => {
                    onTriggerNativeInstall();
                    onClose();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-3 text-sm font-black text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer shadow-[0_0_18px_rgba(251,191,36,0.35)]"
                >
                  <Download className="h-4 w-4" />
                  一键安装「SF6搓招室」到桌面
                </button>
              )}

              {/* iOS Safari Guide */}
              <div
                className={`rounded-xl border p-3.5 space-y-2 ${
                  isIOS
                    ? 'border-amber-400/50 bg-amber-400/10'
                    : 'border-slate-800 bg-slate-900/50'
                }`}
              >
                <div className="font-bold text-white flex items-center justify-between">
                  <span>苹果 iPhone / iPad (Safari)</span>
                  {isIOS && (
                    <span className="rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                      当前设备
                    </span>
                  )}
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
                  <li>
                    使用系统自带 <strong className="text-white">Safari</strong> 打开本页面。
                  </li>
                  <li>
                    点击底部工具栏的{' '}
                    <span className="inline-flex items-center gap-0.5 rounded bg-slate-800 px-1.5 py-0.5 font-bold text-sky-300">
                      <Share className="h-3 w-3" /> 分享
                    </span>{' '}
                    按钮。
                  </li>
                  <li>
                    下滑找到并点击 <strong className="text-white">「添加到主屏幕」</strong> → 点击右上角{' '}
                    <strong className="text-white">「添加」</strong>。
                  </li>
                </ol>
              </div>

              {/* Android Guide */}
              <div
                className={`rounded-xl border p-3.5 space-y-2 ${
                  !isIOS
                    ? 'border-emerald-400/40 bg-emerald-500/8'
                    : 'border-slate-800 bg-slate-900/50'
                }`}
              >
                <div className="font-bold text-white flex items-center justify-between">
                  <span>安卓手机 (Chrome / Edge / 系统浏览器)</span>
                  {!isIOS && (
                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                      推荐 Chrome / Edge
                    </span>
                  )}
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-[11px] text-slate-300 leading-relaxed">
                  <li>
                    若上方已出现「一键安装」按钮直接点击即可；或点击浏览器右上角{' '}
                    <strong className="text-white">「⋮」菜单</strong>。
                  </li>
                  <li>
                    选择 <strong className="text-white">「安装应用」</strong> 或{' '}
                    <strong className="text-white">「添加到主屏幕」</strong>。
                  </li>
                  <li>
                    从手机桌面图标打开后即可隐藏地址栏、真全屏横竖屏离线训练。
                  </li>
                </ol>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
