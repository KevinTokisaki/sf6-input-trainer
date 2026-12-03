import { useEffect, useState } from 'react';

export interface ViewportState {
  width: number;
  height: number;
  isLandscape: boolean;
  /** True on phones (portrait or landscape) and narrow tablets */
  isMobileViewport: boolean;
  isCoarsePointer: boolean;
  isStandalone: boolean;
}

function readViewport(): ViewportState {
  if (typeof window === 'undefined') {
    return {
      width: 1280,
      height: 800,
      isLandscape: true,
      isMobileViewport: false,
      isCoarsePointer: false,
      isStandalone: false,
    };
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const isLandscape = width > height;
  // Phones in landscape often have width 667–932px and height 360–440px
  const isMobileViewport = width < 1024 || height < 540;
  const isCoarsePointer =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false;
  const navStandalone = (navigator as unknown as { standalone?: boolean }).standalone === true;
  const mediaStandalone =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(display-mode: standalone)').matches
      : false;

  return {
    width,
    height,
    isLandscape,
    isMobileViewport,
    isCoarsePointer,
    isStandalone: navStandalone || mediaStandalone,
  };
}

export function useViewportMode(): ViewportState {
  const [state, setState] = useState<ViewportState>(() => readViewport());

  useEffect(() => {
    const update = () => setState(readViewport());
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return state;
}
