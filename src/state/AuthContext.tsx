import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { importAvatar, migrateStoredAvatar, resolveAvatarUri, clearAvatarFiles } from '../services/avatarStore';
import { onAuthChanged, googleSignIn, facebookSignIn, appleFirebaseSignIn, firebaseSignOut, deleteAccount as fbDeleteAccount, sendEmailSignInLink, completeEmailSignIn, type AuthUser } from '../services/firebaseAuth';
import { setAnalyticsUser, logEvent, setUserProps } from '../services/firebase';
import { syncEmailProfileDevice, EMAIL_PROFILE_KEY, SOFT_ASK_PENDING_KEY, SOFT_ASK_SHOWN_KEY } from '../services/emailProfile';
import { backupNow, deleteCloudBackup, pendingAccountSwitch, triggerAppRemount } from '../services/cloudBackup';
import { BACKUP_KEYS } from '../services/progressMerge';
import { clearDeferredWrites } from '../services/storageBudget';
import { resetNotificationSoundCache } from '../constants/notificationSounds';
import { resetJourneyCache } from './journeyLog';
import { resetOverlayCardsCache } from './overlayCardsPrefs';
import { resetCommentLikesCache } from './verseCommentLikes';

export interface User {
  uid?: string;          // Firebase UID when signed in via Firebase (Google); undefined for legacy local sign-ins
  name: string;
  email: string;
  photoUri?: string;
}

interface AuthState {
  user: User | null;
  /** Native Google → Firebase. Resolves on success; throws 'CANCELLED' if dismissed. */
  signInWithGoogle: () => Promise<void>;
  /** Native Facebook (fbsdk) → Firebase. Resolves on success; throws 'CANCELLED' if dismissed. */
  signInWithFacebook: () => Promise<void>;
  /** Apple identity token → Firebase (same uid pool as Google/email). */
  signInWithApple: (identityToken: string, rawNonce: string, displayName?: string) => Promise<void>;
  /** Email magic-link (passwordless): sends a one-tap sign-in link to the email. */
  sendEmailLink: (email: string, appLanguage?: string) => Promise<void>;
  /** Completes magic-link sign-in from the tapped link (called by DeepLinkHandler). */
  completeEmailLink: (link: string) => Promise<void>;
  /** Redeeming a tapped link right now. The sheet shows a spinner rather than
   *  leaving "Check your email" on screen while the network round-trip runs. */
  emailLinkBusy: boolean;
  /** The last redemption failed (expired link, wrong device, no stored email).
   *  DeepLinkHandler used to swallow this, so a dead link looked exactly like a
   *  link she had not tapped yet. Cleared when she retries. */
  emailLinkFailed: boolean;
  clearEmailLinkError: () => void;
  /** Legacy local sign-in — still used by Apple until it migrates to Firebase. */
  signIn: (u: User) => void;
  signOut: () => void;
  /** Permanently delete the account (Firebase user, if any) AND clear all local
   *  identity/data. Throws 'REQUIRES_RECENT_LOGIN' if the provider needs a fresh
   *  sign-in first (caller should ask the user to sign in again and retry). */
  deleteAccount: () => Promise<void>;
  updateProfile: (patch: Partial<User>) => void;
}

const AuthContext = createContext<AuthState | null>(null);

// Legacy local user (Facebook/Apple, pre-Firebase). The Firebase user always
// takes precedence when present.
const LOCAL_USER_KEY = 'auth:user';
// A photo the user picked themselves (expo-image-picker) — layered on top of
// whatever avatar the identity provider returned. The stored value is the
// FILE NAME under Documents/avatar/ (services/avatarStore), never the picker's
// absolute cache path — that path dies on cache purges and on every update.
const PHOTO_OVERRIDE_KEY = 'auth:photo-override';
// How long a sign-out waits for the last backup upload before the auth user
// goes away. Online a Firestore write lands well inside it; offline the wait
// only delays the sign-out (backupNow's own cap is 20 s, too long for a tap
// that should visibly do something).
const SIGN_OUT_FLUSH_MS = 3000;

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<AuthUser | null>(null);
  const [localUser, setLocalUser] = useState<User | null>(null);
  const [photoOverride, setPhotoOverride] = useState<string | undefined>(undefined);

  // Firebase auth state drives the signed-in user. setAnalyticsUser ties every
  // event (and Crashlytics) to the uid; cleared to null on sign-out.
  useEffect(() => {
    return onAuthChanged((u) => {
      setFirebaseUser(u);
      setAnalyticsUser(u?.uid ?? null);
      // Keep the backup's email profile (address + device timezone/country)
      // current for the email Worker — deferred well past the cold-start
      // window; one storage read + write.
      if (u?.email) {
        const email = u.email;
        setTimeout(() => {
          if (pendingAccountSwitch()) return;
          syncEmailProfileDevice(email).catch(() => {});
        }, 4000);
      }
    });
  }, []);

  // Hydrate the legacy local user + the photo override on cold start.
  useEffect(() => {
    AsyncStorage.getItem(LOCAL_USER_KEY)
      .then(raw => { if (raw) { try { setLocalUser(JSON.parse(raw) as User); } catch {} } })
      .catch(() => {});
    // The override is validated on every launch: a legacy absolute path is
    // imported into Documents while its file still exists, a token whose file
    // is gone is dropped (initials, not a blank circle), a remote URL passes.
    AsyncStorage.getItem(PHOTO_OVERRIDE_KEY)
      .then(async p => {
        if (!p) return;
        const stored = await migrateStoredAvatar(p);
        if (stored !== p) {
          if (stored) AsyncStorage.setItem(PHOTO_OVERRIDE_KEY, stored).catch(() => {});
          else AsyncStorage.removeItem(PHOTO_OVERRIDE_KEY).catch(() => {});
        }
        setPhotoOverride(resolveAvatarUri(stored));
      })
      .catch(() => {});
  }, []);

  // Firebase user wins; fall back to the legacy local user. The self-chosen
  // photo override (if any) sits on top of the provider avatar.
  const base: User | null = firebaseUser
    ? { uid: firebaseUser.uid, name: firebaseUser.name, email: firebaseUser.email, photoUri: firebaseUser.photoUri }
    : localUser;
  const user: User | null = base ? { ...base, photoUri: photoOverride ?? base.photoUri } : null;

  // Fires `login` on every sign-in, and `sign_up` (Firebase Recommended) ONCE —
  // on the user's first-ever authentication (persisted flag). `prompt_source`
  // attributes the conversion to whichever login prompt was last shown (written
  // by the onboarding login screen / LoginPromptContext). Also sets the durable
  // `is_signed_up` user property for BigQuery cohorting.
  const recordSignInEvent = useCallback(async (method: string) => {
    logEvent('login', { method });
    try {
      const done = await AsyncStorage.getItem('auth:signed-up:v1');
      if (done !== '1') {
        const src = (await AsyncStorage.getItem('loginPrompt:lastTrigger')) || 'unknown';
        logEvent('sign_up', { method, prompt_source: src });
        setUserProps({ is_signed_up: 'yes' });
        await AsyncStorage.setItem('auth:signed-up:v1', '1');
      }
    } catch { /* analytics best-effort */ }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await googleSignIn();   // onAuthChanged fires with the new user
    recordSignInEvent('google');
  }, [recordSignInEvent]);

  const signInWithFacebook = useCallback(async () => {
    await facebookSignIn();   // onAuthChanged fires with the new user
    recordSignInEvent('facebook');
  }, [recordSignInEvent]);

  const signInWithApple = useCallback(async (identityToken: string, rawNonce: string, displayName?: string) => {
    await appleFirebaseSignIn(identityToken, rawNonce, displayName);   // onAuthChanged fires with the new user
    recordSignInEvent('apple');
  }, [recordSignInEvent]);

  // Pass the app's current language so Firebase picks the matching email
  // template — a CUSTOMISED template is never auto-localised, so without this
  // a Spanish user gets the English mail.
  const sendEmailLink = useCallback(async (email: string, appLanguage?: string) => {
    await sendEmailSignInLink(email, appLanguage);
  }, []);

  // Redemption state, surfaced so the sheet can stop lying. The call is made
  // by DeepLinkHandler, which has no UI of its own and was discarding the
  // rejection — an expired or already-used link left her on "Check your email"
  // indefinitely, indistinguishable from not having tapped it.
  const [emailLinkBusy, setEmailLinkBusy] = useState(false);
  const [emailLinkFailed, setEmailLinkFailed] = useState(false);
  const clearEmailLinkError = useCallback(() => setEmailLinkFailed(false), []);

  const completeEmailLink = useCallback(async (link: string) => {
    setEmailLinkBusy(true);
    setEmailLinkFailed(false);
    try {
      await completeEmailSignIn(link);   // onAuthChanged fires with the new user
      recordSignInEvent('email_link');
    } catch (e) {
      setEmailLinkFailed(true);
      throw e;                            // callers may still want to know
    } finally {
      setEmailLinkBusy(false);
    }
  }, [recordSignInEvent]);

  const signIn = useCallback((u: User) => {
    setLocalUser(u);
    AsyncStorage.setItem(LOCAL_USER_KEY, JSON.stringify(u)).catch(() => {});
    recordSignInEvent('apple');   // legacy local path = Apple today
  }, [recordSignInEvent]);

  const signOut = useCallback(() => {
    // Her last session goes to HER cloud document before the auth user changes:
    // backupNow uploads to whichever uid is current when it runs, and after
    // firebaseSignOut that is nobody — the next sign-in on this phone would
    // then MERGE this session into that account's document at restore. The
    // merge itself on an account switch is the owner's open decision (see
    // cloudBackup.initCloudBackup); this only makes sure the switch starts
    // from a complete copy. The Profile alert calls this synchronously, hence
    // the chain rather than an await; bounded, and nothing in it can throw
    // (review 2026-09-24).
    Promise.race([backupNow(true).catch(() => {}), new Promise<void>(r => setTimeout(r, SIGN_OUT_FLUSH_MS))])
      .then(async () => {
        await AsyncStorage.multiRemove([EMAIL_PROFILE_KEY, SOFT_ASK_PENDING_KEY, SOFT_ASK_SHOWN_KEY]).catch(() => {});
        await firebaseSignOut();
      })
      .catch(() => {});
    setLocalUser(null);
    setPhotoOverride(undefined);
    AsyncStorage.multiRemove([LOCAL_USER_KEY, PHOTO_OVERRIDE_KEY]).catch(() => {});
    void clearAvatarFiles();
    setAnalyticsUser(null);
  }, []);

  // Delete the server account first (throws on failure so the UI can react),
  // THEN wipe every trace of local identity + data and sign out. Order matters:
  // if the delete fails (e.g. needs re-auth) we must NOT pretend it succeeded.
  const deleteAccount = useCallback(async () => {
    // Re-authenticates first when the session is >4m old, then deletes the
    // Firestore backup while still authenticated, then deletes the Auth user.
    await fbDeleteAccount(() => deleteCloudBackup());
    clearDeferredWrites();
    setLocalUser(null);
    setPhotoOverride(undefined);
    await clearAvatarFiles();
    const extraGraceKeys = await AsyncStorage.getAllKeys()
      .then(keys => keys.filter(k => k.startsWith('graceWalk:v1:')))
      .catch(() => [] as string[]);
    const wipeKeys = [
      LOCAL_USER_KEY,
      PHOTO_OVERRIDE_KEY,
      'auth:signed-up:v1',
      'quiz:session:v1',
      'bible:parallel-preview:v1',
      'graceWalkKeys:v1',
      'scriptureMemoryLevels:v1',
      SOFT_ASK_PENDING_KEY,
      SOFT_ASK_SHOWN_KEY,
      ...extraGraceKeys,
      ...BACKUP_KEYS.filter(k => k !== 'onboarding:done:v1'),
    ];
    await AsyncStorage.multiRemove(Array.from(new Set(wipeKeys))).catch(() => {});
    resetJourneyCache();
    resetOverlayCardsCache();
    resetCommentLikesCache();
    resetNotificationSoundCache();
    try { await firebaseSignOut(); } catch {}
    setAnalyticsUser(null);
    logEvent('account_delete');
    // Remount the entire provider tree so every mounted context discards the
    // deleted account's in-memory state instead of re-persisting it on the next edit.
    triggerAppRemount();
  }, []);

  const updateProfile = useCallback((patch: Partial<User>) => {
    if (patch.photoUri !== undefined) {
      const picked = patch.photoUri;
      // Show the picker's file at once, then move it somewhere permanent and
      // point the state at the copy. If the copy fails (an exotic URI), the
      // raw value is stored as before — the hydrate migration retries later.
      setPhotoOverride(picked || undefined);
      if (!picked) {
        AsyncStorage.removeItem(PHOTO_OVERRIDE_KEY).catch(() => {});
        void clearAvatarFiles();
      } else {
        importAvatar(picked).then(token => {
          const stored = token ?? picked;
          AsyncStorage.setItem(PHOTO_OVERRIDE_KEY, stored).catch(() => {});
          if (token) setPhotoOverride(resolveAvatarUri(token));
        }).catch(() => {
          AsyncStorage.setItem(PHOTO_OVERRIDE_KEY, picked).catch(() => {});
        });
      }
    }
    // Name/email edits only apply to a legacy local user (the Firebase profile
    // is owned by the provider). No-op when signed in via Firebase.
    setLocalUser(prev => {
      if (!prev) return prev;
      const next = { ...prev, ...patch };
      AsyncStorage.setItem(LOCAL_USER_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  const value = useMemo<AuthState>(() => ({
    user, signInWithGoogle, signInWithFacebook, signInWithApple, sendEmailLink, completeEmailLink, signIn, signOut, deleteAccount, updateProfile,
    emailLinkBusy, emailLinkFailed, clearEmailLinkError,
  }), [user, signInWithGoogle, signInWithFacebook, signInWithApple, sendEmailLink, completeEmailLink, signIn, signOut, deleteAccount, updateProfile,
       emailLinkBusy, emailLinkFailed, clearEmailLinkError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
