import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Pressable, ActivityIndicator, TextInput, Keyboard, BackHandler } from 'react-native';
import Svg, { Path, G } from 'react-native-svg';
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, { FadeIn, Easing, useSharedValue, useAnimatedStyle, withTiming, withSpring } from 'react-native-reanimated';
import { safeEntering } from '../utils/safeEntering';
import { ROSE, BTN_RADIUS, TXT, TXTSUB, P } from '../constants/theme';
import { isConfigured } from '../constants/oauth';
import { useAuth } from '../state/AuthContext';
import { warmupGoogleSignIn } from '../services/firebaseAuth';
import { useProviderSignIn } from '../hooks/useProviderSignIn';
import { isStrictRegion, readEmailProfile, setEmailConsent } from '../services/emailProfile';
import { deviceRegion } from '../services/deviceRegion';
import { useSheetSurface } from '../state/promptSurface';
import { useT } from '../i18n/useT';
import { useUILanguage } from '../state/UILanguageContext';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import type { RootStackParamList } from '../navigation/types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface Props {
  onClose: () => void;
  onError?: (msg: string) => void;
  /** Rendered inline inside a tab screen (Profile): the tab bar below already
   *  carries the bottom inset, so the sheet must not add it again. */
  inTab?: boolean;
}

export default function SignInSheet({ onClose, onError, inTab = false }: Props) {
  const insets = useSafeAreaInsets();
  const { sendEmailLink, user, emailLinkBusy, emailLinkFailed, clearEmailLinkError } = useAuth();
  const t = useT();
  const { lang: uiLang } = useUILanguage();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  // Shared OAuth flows (Google / Apple / Facebook) — `busy` = the provider
  // mid-flight; drives the in-button spinner + disables the sibling rows.
  // Email consent (workers/herbible-email, 1.6.2). Opt-in jurisdictions
  // (EU/UK/CH/NO/CA/BR — and "unknown", conservatively) get an UNCHECKED
  // checkbox; everywhere else a one-line disclosure. Recorded the moment a
  // sign-in succeeds, with the copy version, into the backup's email profile.
  const strict = useMemo(() => isStrictRegion(deviceRegion()), []);
  const [emailOptIn, setEmailOptIn] = useState(false);
  const optInRef = useRef(false);
  optInRef.current = emailOptIn;
  const consentDone = useRef(false);
  const persistConsent = useCallback(() => {
    if (consentDone.current) return;
    consentDone.current = true;
    if (strict && !optInRef.current) return;   // no box ticked → nothing granted, stays pending
    void (async () => {
      if (!strict) {
        const existing = await readEmailProfile();
        if (existing.consent?.marketing === 'denied') return;
      }
      await setEmailConsent({ marketing: 'granted', habit: true, badge: true }, strict ? 'signup_form' : 'signup_disclosure');
    })();
  }, [strict]);
  const { busy, onGoogle, onApple, onFacebook } = useProviderSignIn({
    onSuccess: () => { persistConsent(); onClose(); },
    onError,
  });
  // Email magic-link sub-flow: 'providers' = the OAuth list, 'email' = the
  // email-entry form, then `emailSent` swaps to the "check your inbox" state.
  const [mode, setMode] = useState<'providers' | 'email'>('providers');
  const [email, setEmail] = useState('');
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const onSendEmail = async () => {
    if (emailBusy || !emailValid) return;
    setEmailBusy(true);
    try {
      await sendEmailLink(email.trim(), uiLang);
      setEmailSent(true);
    } catch {
      onError?.(t('signIn.email.error'));
    } finally {
      setEmailBusy(false);
    }
  };

  // SIGNED IN — the one state this sheet was missing.
  //
  // The email link is opened in a MAIL APP, not here. She leaves, taps the
  // link, and the OS brings this app forward; DeepLinkHandler completes the
  // sign-in silently and the sheet was left sitting on "Check your email"
  // forever, with no way to tell whether it had worked. She had to guess.
  //
  // Keyed on `user` rather than on the deep link, so it also covers Google,
  // Apple and Facebook — and it does not care WHICH of the three mount points
  // (Profile, Achievements, the login nudge) rendered the sheet.
  //
  // `signedInHere`: only celebrate a sign-in that happened WHILE this sheet was
  // open. Without the ref the sheet would flash a success screen every time an
  // already-signed-in user opened it, which is not what it means.
  const wasSignedOut = useRef(!user);
  const signedInHere = !!user && wasSignedOut.current;
  useEffect(() => { if (!user) wasSignedOut.current = true; }, [user]);
  // The magic-link path signs in while the sheet is still mounted (no
  // onSuccess callback fires) — record the consent choice here too.
  useEffect(() => { if (signedInHere) persistConsent(); }, [signedInHere, persistConsent]);

  // Profile / Achievements mount this sheet directly (not via the nudge
  // coordinator): hold the prompt surface so no queued nudge is granted and
  // rendered on top of a half-finished sign-in.
  useSheetSurface(true);

  // Pre-warm Google's native stack the moment the sheet opens — configure +
  // Play Services check happen while the user reads the sheet, instead of
  // being paid inside the button tap (was a multi-second silent stall).
  useEffect(() => { warmupGoogleSignIn(); }, []);

  // Keyboard lift. This app runs edge-to-edge on Android, so the window does
  // NOT resize when the keyboard opens — without this the keyboard slides up
  // OVER the bottom-anchored sheet and hides the email field + Send button
  // entirely (user-reported P0). We measure the live keyboard height and pad
  // the flex-end overlay by it, pushing the whole sheet up above the keyboard
  // on every device (the same deterministic pattern the reflection sheet uses;
  // KeyboardAvoidingView was flaky across Androids).
  const [kbHeight, setKbHeight] = useState(0);
  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const onShow = Keyboard.addListener(showEvt, (e) => setKbHeight(e.endCoordinates?.height ?? 0));
    const onHide = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => { onShow.remove(); onHide.remove(); };
  }, []);

  // Shared-value entrance + watchdog, NOT `entering=`.
  //
  // This is mounted at APP ROOT (LoginPromptHost), and its root view is a
  // colourless alpha-1 absolute-fill: if a dropped layout animation left the
  // backdrop at opacity 0, the whole app was invisibly untappable with the
  // dismiss target inside an opacity-0 subtree. box-none below makes the root
  // itself harmless; this makes the sheet actually arrive.
  const backdropO = useSharedValue(0);
  const enterY = useSharedValue(SHEET_TRAVEL);
  useEffect(() => {
    backdropO.value = withTiming(1, { duration: 300 });
    enterY.value = withTiming(0, { duration: 500, easing: Easing.out(Easing.cubic) });
    const wd = setTimeout(() => { backdropO.value = 1; enterY.value = 0; }, 1000);
    return () => clearTimeout(wd);
  }, [backdropO, enterY]);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropO.value }));
  const enterStyle = useAnimatedStyle(() => ({ transform: [{ translateY: enterY.value }] }));

  // Android hardware BACK. Without this the press goes to the navigator, which
  // pops the screen (or exits to the launcher from the home tab) while this
  // scrim stays up over whatever is now underneath.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);

  return (
    <View style={[styles.overlay, kbHeight ? { paddingBottom: kbHeight } : null]} pointerEvents="box-none">
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, styles.backdrop, backdropStyle]}
      />
      <TouchableOpacity style={StyleSheet.absoluteFillObject} activeOpacity={1} onPress={onClose} />
      {/* The keyboard case keeps its old geometry (the overlay already lifts
          by kbHeight); otherwise the sheet clears the Android nav bar / iOS
          home indicator, which used to cover the bottom of "Not now". */}
      <Animated.View style={[styles.sheet, { paddingBottom: kbHeight ? 36 : (inTab ? 0 : insets.bottom) + 36 }, enterStyle]}>
        <View style={styles.handle} />

        {signedInHere ? (
          <SignedIn user={user} onDone={onClose} t={t} />
        ) : (
        <>
        <Text style={styles.title}>{t('signIn.sheet.title')}</Text>
        {mode === 'providers' ? (
        <>
        <Text style={styles.desc}>{t('signIn.sub')}</Text>

        {Platform.OS === 'ios' && (
          // Apple HIG requires Sign in with Apple to sit at-or-above any
          // other social sign-in option, so it leads the stack on iOS.
          <ProviderButton
            onPress={onApple}
            style={[styles.providerBtn, styles.providerBtnApple]}
            busy={busy === 'apple'}
            disabled={busy !== null}
            spinnerColor="#fff"
            glyph={<AppleGlyph />}
          >
            <Text style={[styles.providerText, { color: '#fff' }]}>{t('signIn.apple')}</Text>
          </ProviderButton>
        )}

        <ProviderButton
          onPress={onGoogle}
          style={styles.providerBtn}
          busy={busy === 'google'}
          disabled={busy !== null}
          spinnerColor={ROSE}
          glyph={<GoogleGlyph />}
        >
          <Text style={styles.providerText}>{t('signIn.google')}</Text>
        </ProviderButton>

        {/* Facebook hidden until real FB App ID / clientToken are configured
            (app.json fbsdk plugin + FACEBOOK_APP_ID). Shipping a button that
            always fails is worse than not showing it; it auto-reappears once
            isConfigured.facebook() is true. */}
        {isConfigured.facebook() && (
          <ProviderButton
            onPress={onFacebook}
            style={[styles.providerBtn, styles.providerBtnFb]}
            busy={busy === 'facebook'}
            disabled={busy !== null}
            spinnerColor="#fff"
            glyph={<FacebookGlyph />}
          >
            <Text style={[styles.providerText, { color: '#fff' }]}>{t('signIn.facebook')}</Text>
          </ProviderButton>
        )}

        {/* Email magic-link (passwordless): no password, no OAuth — Firebase
            emails a one-tap sign-in link. */}
        <ProviderButton
          onPress={() => setMode('email')}
          style={styles.providerBtn}
          busy={false}
          disabled={busy !== null}
          spinnerColor={ROSE}
          glyph={<Feather name="mail" size={20} color={TXT} />}
        >
          <Text style={styles.providerText}>{t('signIn.email')}</Text>
        </ProviderButton>
        </>
        ) : (
        <View style={styles.emailForm}>
          <TouchableOpacity onPress={() => { setMode('providers'); setEmailSent(false); }} hitSlop={10} style={styles.emailBack}>
            <Feather name="chevron-left" size={22} color={TXTSUB} />
            <Text style={styles.emailBackText}>{t('signIn.email.back')}</Text>
          </TouchableOpacity>
          {!emailSent ? (
            <>
              <Text style={styles.emailTitle}>{t('signIn.email.title')}</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder={t('signIn.email.placeholder')}
                placeholderTextColor={TXTSUB}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                editable={!emailBusy}
                style={styles.emailInput}
                onSubmitEditing={onSendEmail}
                returnKeyType="send"
              />
              <TouchableOpacity
                onPress={onSendEmail}
                disabled={!emailValid || emailBusy}
                style={[styles.emailSendBtn, (!emailValid || emailBusy) && { opacity: 0.5 }]}
                activeOpacity={0.9}
              >
                {emailBusy ? <ActivityIndicator color="#fff" /> : <Text style={styles.emailSendText}>{t('signIn.email.send')}</Text>}
              </TouchableOpacity>
            </>
          ) : (
            <View style={styles.emailSentWrap}>
              {/* Three states, not one. She comes back to this screen from her
                  mail app, and it has to tell her which of the three happened:
                  still waiting, redeeming right now, or the link was no good. */}
              {emailLinkBusy ? (
                <>
                  <ActivityIndicator color={ROSE} style={{ marginBottom: 12 }} />
                  <Text style={styles.emailTitle}>{t('signIn.email.verifying')}</Text>
                </>
              ) : emailLinkFailed ? (
                <>
                  <Feather name="alert-circle" size={34} color={ROSE} style={{ marginBottom: 12 }} />
                  <Text style={styles.emailTitle}>{t('signIn.email.linkFailed.title')}</Text>
                  <Text style={styles.emailSentBody}>{t('signIn.email.linkFailed.body')}</Text>
                  <TouchableOpacity onPress={() => { clearEmailLinkError(); setEmailSent(false); }} hitSlop={8}>
                    <Text style={styles.emailChange}>{t('signIn.email.linkFailed.retry')}</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Feather name="mail" size={34} color={ROSE} style={{ marginBottom: 12 }} />
                  <Text style={styles.emailTitle}>{t('signIn.email.sent.title')}</Text>
                  <Text style={styles.emailSentBody}>{t('signIn.email.sent.body', { email: email.trim() })}</Text>
                  {/* Spam is where these land more often than anyone likes. */}
                  <Text style={styles.emailSpamHint}>{t('signIn.email.sent.spamHint')}</Text>
                  <TouchableOpacity onPress={() => setEmailSent(false)} hitSlop={8}>
                    <Text style={styles.emailChange}>{t('signIn.email.changeEmail')}</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          )}
        </View>
        )}

        {mode === 'providers' && (strict ? (
          <Pressable
            onPress={() => setEmailOptIn(v => !v)}
            style={styles.consentRow}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: emailOptIn }}
            hitSlop={6}
          >
            <Feather name={emailOptIn ? 'check-square' : 'square'} size={20} color={emailOptIn ? ROSE : TXTSUB} />
            <Text style={styles.consentText}>{t('signIn.emailConsent.checkbox')}</Text>
          </Pressable>
        ) : (
          <Text style={styles.consentNote}>{t('signIn.emailConsent.disclosure')}</Text>
        ))}

        {mode === 'providers' && (
        <LegalText
          template={t('signIn.legal')}
          termsLabel={t('signIn.legal.terms')}
          privacyLabel={t('signIn.legal.privacy')}
          onOpenTerms={() => { onClose(); navigation.navigate('Policy', { id: 'terms' }); }}
          onOpenPrivacy={() => { onClose(); navigation.navigate('Policy', { id: 'privacy' }); }}
        />
        )}
        </>
        )}

        <TouchableOpacity onPress={onClose} hitSlop={10} style={styles.cancel}>
          <Feather name="x" size={18} color={TXTSUB} />
          <Text style={styles.cancelText}>{t('signIn.notNow')}</Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}

// Provider row with tactile press feedback + an in-flight spinner (per user:
// the Google button previously gave NO reaction on tap, then the system
// account picker took seconds to appear with zero feedback in between).
//   • Press-in shrinks the row to 96 %; release springs it back.
//   • While `busy`, the brand glyph is swapped for an ActivityIndicator so
//     the wait between tap and the native dialog reads as "working".
//   • `disabled` greys nothing while THIS row is busy (the spinner is the
//     signal) but dims the other rows so only one flow runs at a time.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
// Entrance travel for the sheet. Generous: it only has to start off-screen.
const SHEET_TRAVEL = 900;

/**
 * The confirmation the sheet never had.
 *
 * She left this app for her mail app, tapped a link, and the OS brought her
 * back. Landing on the same "Check your email" screen she left is the worst
 * possible answer to "did that work?" — she has no way to tell the difference
 * between success and a link that silently failed, so she taps it again, or
 * gives up and assumes sign-in is broken.
 *
 * NO AUTO-DISMISS. She has just switched apps twice; a screen that vanishes on
 * a timer is one she may never actually read. She closes it herself.
 */
function SignedIn({ user, onDone, t }: {
  user: { name?: string; email?: string } | null;
  onDone: () => void;
  t: (k: string, p?: Record<string, string | number>) => string;
}) {
  // Name if the provider gave one, e-mail otherwise, nothing rather than a
  // placeholder. "Signed in as undefined" is worse than no line at all.
  const who = (user?.name || '').trim() || (user?.email || '').trim();
  return (
    <Animated.View entering={safeEntering(FadeIn.duration(260))} style={styles.doneWrap}>
      <View style={styles.doneRing}>
        <Feather name="check" size={30} color="#FFFFFF" />
      </View>
      <Text style={styles.doneTitle} numberOfLines={2} maxFontSizeMultiplier={1.3}>
        {t('signIn.done.title')}
      </Text>
      {who ? (
        <Text style={styles.doneWho} numberOfLines={1} maxFontSizeMultiplier={1.2}>{who}</Text>
      ) : null}
      <Text style={styles.doneBody} maxFontSizeMultiplier={1.3}>{t('signIn.done.body')}</Text>
      <TouchableOpacity style={styles.doneCta} activeOpacity={0.9} onPress={onDone} accessibilityRole="button">
        <Text style={styles.doneCtaText} numberOfLines={1} maxFontSizeMultiplier={1.3}>
          {t('signIn.done.cta')}
        </Text>
      </TouchableOpacity>
    </Animated.View>
  );
}

function ProviderButton({
  onPress, style, busy, disabled, spinnerColor, glyph, children,
}: {
  onPress: () => void;
  style: any;
  busy: boolean;
  disabled: boolean;
  spinnerColor: string;
  glyph: React.ReactNode;
  children: React.ReactNode;
}) {
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => { scale.value = withTiming(0.96, { duration: 90 }); }}
      onPressOut={() => { scale.value = withSpring(1, { damping: 16, stiffness: 320 }); }}
      style={[style, pressStyle, disabled && !busy && { opacity: 0.5 }]}
    >
      {busy ? <ActivityIndicator size="small" color={spinnerColor} /> : glyph}
      {children}
    </AnimatedPressable>
  );
}

// Render the legal sentence with clickable Terms / Privacy links inline.
// The template comes from i18n (`signIn.legal`) and contains `{terms}` and
// `{privacy}` tokens; we replace them with tappable <Text> spans so the
// word order in each language survives translation. The data-scope
// sentence ("We only request your name, email, and profile picture.") is
// baked into the template itself — different languages place it at
// different points in the paragraph, so a single key is cleaner than
// splitting into two concatenated strings.
function LegalText({
  template, termsLabel, privacyLabel, onOpenTerms, onOpenPrivacy,
}: {
  template: string; termsLabel: string; privacyLabel: string;
  onOpenTerms: () => void; onOpenPrivacy: () => void;
}) {
  // Links open the IN-APP Terms / Privacy pages (the same Policy screen the
  // About tab uses) — not an external website. The documents already ship in
  // the app, so this keeps everything offline-safe and avoids the old
  // example.com placeholder that went nowhere.
  const parts = template.split(/(\{terms\}|\{privacy\})/g);
  return (
    <Text style={styles.legal}>
      {parts.map((p, i) => {
        if (p === '{terms}') return <Text key={i} style={styles.legalLink} onPress={onOpenTerms}>{termsLabel}</Text>;
        if (p === '{privacy}') return <Text key={i} style={styles.legalLink} onPress={onOpenPrivacy}>{privacyLabel}</Text>;
        return p;
      })}
    </Text>
  );
}


export function GoogleGlyph() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <G>
        <Path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
        <Path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
        <Path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
        <Path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303c-.792 2.237-2.231 4.166-4.087 5.571.001-.001.002-.001.003-.002l6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
      </G>
    </Svg>
  );
}

// Use Ionicons' "logo-apple" — the SVG path I had hand-rolled here was
// malformed (the bite-out arc was placed wrong, so the apple looked like
// it had a chunk cut from the side instead of the top-right). Ionicons
// ships the canonical SF-Symbols-style Apple mark and renders identically
// across iOS / Android. `marginTop: -2` nudges the optical centre to
// match the Google + Facebook glyphs sitting beside it in the row.
export function AppleGlyph({ color = '#FFFFFF' }: { color?: string }) {
  return <Ionicons name="logo-apple" size={20} color={color} style={{ marginTop: -2 }} />;
}

function FacebookGlyph() {

  return (
    <Svg width={20} height={20} viewBox="0 0 24 24">
      <Path
        fill="#FFFFFF"
        d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987H7.898V12h2.54V9.797c0-2.506 1.493-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46H15.19c-1.243 0-1.628.771-1.628 1.562V12h2.773l-.443 2.891h-2.33v6.987C18.343 21.128 22 16.991 22 12z"
      />
    </Svg>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    zIndex: 100, elevation: 100,
  },
  backdrop: { backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: P,
    paddingTop: 14,
    paddingBottom: 36,
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(30,27,46,0.16)',
    alignSelf: 'center',
    marginBottom: 22,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: TXT,
    marginBottom: 8,
    textAlign: 'center',
  },
  desc: {
    fontSize: 15,
    color: TXTSUB,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 24,
    paddingHorizontal: 12,
  },
  providerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 14,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(30,27,46,0.10)',
    backgroundColor: '#fff',
    marginBottom: 12,
  },
  providerBtnFb: {
    backgroundColor: '#1877F2',
    borderColor: '#1877F2',
  },
  providerBtnApple: {
    backgroundColor: '#000',
    borderColor: '#000',
  },
  providerText: {
    fontSize: 16,
    fontWeight: '600',
    color: TXT,
    letterSpacing: 0.2,
  },
  legal: {
    fontSize: 12,
    lineHeight: 18,
    color: TXTSUB,
    textAlign: 'center',
    marginTop: 16,
    paddingHorizontal: 8,
  },
  legalLink: {
    color: ROSE,
    fontWeight: '600',
  },
  consentRow: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    marginTop: 6, paddingHorizontal: 4, paddingVertical: 6,
  },
  consentText: { flex: 1, fontSize: 13, lineHeight: 19, color: TXT },
  consentNote: {
    fontSize: 12, lineHeight: 18, color: TXTSUB, textAlign: 'center',
    marginTop: 8, paddingHorizontal: 8,
  },
  emailForm: { paddingTop: 4 },
  emailBack: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start', marginBottom: 10, paddingVertical: 4 },
  emailBackText: { fontSize: 15, color: TXTSUB, fontWeight: '500' },
  emailTitle: { fontSize: 18, fontWeight: '700', color: TXT, textAlign: 'center', marginBottom: 14 },
  emailInput: {
    height: 52, borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(30,27,46,0.12)',
    paddingHorizontal: 16, fontSize: 16, color: TXT, backgroundColor: '#fff', marginBottom: 14,
  },
  emailSendBtn: {
    height: 52, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center', marginBottom: 4,
  },
  emailSendText: { fontSize: 16, fontWeight: '700', color: '#fff', letterSpacing: 0.2 },
  emailSentWrap: { alignItems: 'center', paddingHorizontal: 8, paddingVertical: 8 },
  emailSentBody: { fontSize: 14.5, lineHeight: 21, color: TXTSUB, textAlign: 'center', marginBottom: 16, paddingHorizontal: 8 },
  emailChange: { fontSize: 14, fontWeight: '700', color: ROSE },
  emailSpamHint: {
    fontSize: 13, lineHeight: 19, color: TXTSUB, textAlign: 'center',
    marginTop: -8, marginBottom: 16, paddingHorizontal: 8, opacity: 0.85,
  },
  doneWrap: { alignItems: 'center', paddingTop: 6, paddingBottom: 4 },
  doneRing: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center', marginBottom: 16,
  },
  doneTitle: { fontSize: 21, fontWeight: '700', color: TXT, textAlign: 'center' },
  doneWho: { fontSize: 15, fontWeight: '600', color: ROSE, textAlign: 'center', marginTop: 6 },
  doneBody: {
    fontSize: 14.5, lineHeight: 21, color: TXTSUB, textAlign: 'center',
    marginTop: 10, marginBottom: 22, paddingHorizontal: 8,
  },
  doneCta: {
    alignSelf: 'stretch', height: 52, borderRadius: BTN_RADIUS, backgroundColor: ROSE,
    alignItems: 'center', justifyContent: 'center',
  },
  doneCtaText: { color: '#FFFFFF', fontSize: 17.5, fontWeight: '700', letterSpacing: 0.3 },   // CTA size unified at 17.5 (was 16.5) — per user
  cancel: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 16,
    paddingVertical: 8,
  },
  cancelText: {
    fontSize: 14,
    color: TXTSUB,
    fontWeight: '500',
  },
});
