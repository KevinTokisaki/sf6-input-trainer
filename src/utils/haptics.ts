/**
 * Lightweight haptic vibration helper for mobile touch controls.
 * Works on Android Chrome/Edge; gracefully no-ops on iOS Safari & desktop browsers.
 */
function vibrate(enabled: boolean, pattern: number | number[]): void {
  if (!enabled) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore blocked or unsupported vibrate calls
    }
  }
}

export const haptics = {
  tap(enabled: boolean): void {
    vibrate(enabled, 10);
  },
  directionStep(enabled: boolean): void {
    vibrate(enabled, 6);
  },
  success(enabled: boolean): void {
    vibrate(enabled, [12, 22, 16]);
  },
  perfect(enabled: boolean): void {
    vibrate(enabled, [14, 20, 24]);
  },
  fail(enabled: boolean): void {
    vibrate(enabled, 32);
  },
  chargeReady(enabled: boolean): void {
    vibrate(enabled, 16);
  },
};
