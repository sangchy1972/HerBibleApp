import { useContext, useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

// Shared module-level AppState subscription so dozens of animated leaves don't
// each register their own native AppState listener.
let currentAppActive = AppState.currentState === 'active';
const appListeners = new Set<(active: boolean) => void>();
let appSub: { remove: () => void } | null = null;

function subscribeAppActive(cb: (active: boolean) => void): () => void {
  if (!appSub) {
    currentAppActive = AppState.currentState === 'active';
    appSub = AppState.addEventListener('change', (next: AppStateStatus) => {
      const active = next === 'active';
      if (active === currentAppActive) return;
      currentAppActive = active;
      appListeners.forEach(fn => {
        try { fn(active); } catch { /* isolate individual listeners */ }
      });
    });
  }
  appListeners.add(cb);
  return () => {
    appListeners.delete(cb);
    if (appListeners.size === 0 && appSub) {
      appSub.remove();
      appSub = null;
    }
  };
}

/**
 * True only while BOTH the containing React Navigation screen is focused
 * (defaults to `true` outside a navigator, e.g. root overlays / unit tests)
 * AND the OS app is foregrounded (`AppState === 'active'`).
 *
 * All four main tabs (Home, Bible, Plans, Profile) stay permanently mounted in
 * the background when the user switches tabs or pushes a full-screen route.
 * Gating infinite Reanimated `withRepeat` loops and periodic timers on this
 * hook eliminates off-screen GPU/JS work on low-end Android devices.
 */
export function useScreenActive(): boolean {
  const nav = useContext(NavigationContext);
  const [focused, setFocused] = useState<boolean>(() => (nav ? nav.isFocused() : true));
  const [appActive, setAppActive] = useState<boolean>(() => AppState.currentState === 'active');

  useEffect(() => {
    if (!nav) {
      setFocused(true);
      return undefined;
    }
    setFocused(nav.isFocused());
    const unsubFocus = nav.addListener('focus', () => setFocused(true));
    const unsubBlur = nav.addListener('blur', () => setFocused(false));
    return () => {
      unsubFocus();
      unsubBlur();
    };
  }, [nav]);

  useEffect(() => {
    setAppActive(AppState.currentState === 'active');
    return subscribeAppActive(setAppActive);
  }, []);

  return focused && appActive;
}
