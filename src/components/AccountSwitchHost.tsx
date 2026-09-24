import { useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';
import { onAccountSwitch, pendingAccountSwitch, resolveAccountSwitch } from '../services/cloudBackup';
import { isLaunchOverlayUp } from '../state/promptSurface';
import { useT } from '../i18n/useT';

// Account switch (owner 2026-09-24: "ask her"). She signs in as B on a phone
// whose progress was last restored for A. Until now the restore silently
// MERGED A's local prayers, notes and mood into B's cloud document — a leak on
// a shared phone, and for a woman who merely switched from Apple to Google
// sign-in it was the only thing that kept her progress. Neither answer is
// right for both, so cloudBackup parks the sign-in (no restore, no upload) and
// this host asks: add this phone's progress to the new account, or start from
// that account's own copy. A native Alert, not a sheet: it must be answered
// before anything else touches her data, and it can appear over a sign-in
// sheet or a cold start alike. Waits out the launch overlay so it never lands
// on the loading screen. Renders nothing; mounted once at the app root.

const RETRY_MS = 800;

export default function AccountSwitchHost() {
  const t = useT();
  const [pending, setPending] = useState(pendingAccountSwitch());
  useEffect(() => onAccountSwitch(setPending), []);

  // One ask per parked uid. A failed resolve (offline) tells her and lets the
  // next auth replay — every launch — ask again.
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!pending) { askedFor.current = null; return; }
    if (askedFor.current === pending.uid) return;
    let live = true;
    let tm: ReturnType<typeof setTimeout> | null = null;
    const ask = () => {
      if (!live) return;
      if (isLaunchOverlayUp() || AppState.currentState !== 'active') { tm = setTimeout(ask, RETRY_MS); return; }
      askedFor.current = pending.uid;
      const choose = (mode: 'merge' | 'replace') => {
        void resolveAccountSwitch(mode).then((ok) => {
          if (ok || !live) return;
          askedFor.current = null;
          Alert.alert(t('accountSwitch.title'), t('accountSwitch.offline'));
        });
      };
      Alert.alert(
        t('accountSwitch.title'),
        t('accountSwitch.body'),
        [
          { text: t('accountSwitch.fresh'), onPress: () => choose('replace') },
          { text: t('accountSwitch.merge'), onPress: () => choose('merge') },
        ],
        { cancelable: false },
      );
    };
    tm = setTimeout(ask, 300);
    return () => { live = false; if (tm) clearTimeout(tm); };
  }, [pending, t]);

  return null;
}
