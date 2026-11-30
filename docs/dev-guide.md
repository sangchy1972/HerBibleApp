# HerBibleApp — Development Guide

The durable "how this app is built" reference. `CLAUDE.md` holds the owner's standing
process rules and settled decisions; `README.md` is the project map. **This file is the
module-by-module rulebook**: for each subsystem — where it lives, what the owner has
decided, the numbers that are deliberate, and the traps that have already cost us a day.

How to use it: skim §1–§3 once, then jump straight to the module you are touching.
Every section names its files, so `grep` from here, not from scratch.

**Keep it current.** When the owner changes a rule or a number, edit the relevant
section in the same commit. A doc that lies is worse than no doc.

---

## 0. Before every commit

```bash
npx tsc --noEmit && npx jest && npx tsx scripts/i18n_audit.mjs
```

Never commit red. TypeScript strict — fix types, never silence them. Data-pipeline
changes additionally require `node scripts/verify_alignment.mjs`.

Do **not** launch the Android emulator to "check" a change unless the owner asks —
it is token-expensive. Verify by types, tests and reading the code.

Never `git checkout` / `merge` / `stash` the working tree: parallel sessions edit this
same repo. Touch only the files you are changing. Commits auto-sync to GitHub; a manual
`git push` failing on credentials is expected, not a bug.

---

## 1. UI style — the rules that get accidentally reverted

### Home-screen type scale + section pattern (owner 2026-09-06 overhaul)
- **Four-tier scale, no more drifted decimals**: section titles **20 · Lora
  '600'**, row titles **17 · LatoBold**, meta **14 · Lato**, captions
  **12.5**. The historical ×1.08/×0.9 values (19.85 / 21 / 17.28 / 17.16 /
  14.04 / 12.52) were all normalized — do not reintroduce per-spot sizes.
- **One section pattern**: a white container card (CARD_RADIUS 14) with the
  section title INSIDE at top-left; rows inside are bare (no card-in-card).
  Exceptions that carry their own identity instead: the verse hero and the
  Gospel & Psalm banners (full-bleed photo cards with an in-card eyebrow +
  dark scrim — the TouchPoint style the owner picked).
- **Merriweather is for SCRIPTURE ONLY** (hero verse, flow verse pages,
  reader body). Quiz questions and every other UI string are Lato.
- Row thumbnails: shape follows content (plan covers 63×81 portrait, reading
  art 120×90 landscape 4:3), radius 10, gap 14 — the metrics are what unify.
- CTA labels stay 17.5 (standing owner decision — untouched by the scale).

### Colour
- **Never hardcode a colour.** Import from `src/constants/theme.ts`:
  `ROSE #E63F69`, `LAV #866BC0`, `TXT #1E1B2E`, `TXTSUB rgba(30,27,46,0.50)`,
  `BG #FBF7F6`, `SCREEN_BG #F9F7F7` (was #F2F2F2, owner 2026-08-21), `INK_06/10/28`, `GREEN_DONE #7DB87D`,
  `ROSE_LIGHT #F9A8C9` (the rose's light end — the avatar gradient's top; it was
  the last hand-typed rose in `src`, review 2026-09-24).
- Morning = `ROSE`, evening/night = `LAV`. Anything slot-aware takes an `accent` and
  passes it down; do not re-derive the pair locally.
- Backgrounds lean **white / grey-white**. Rose is an accent, never a wash. The one
  deliberate exception is the prayer flow's own gradient screens.

### Typography
- Titles / headings → serif (`FONTS.loraBold`, `FONTS.serif` + `SERIF_HEADING`).
  Body → `FONTS.lato*` (Latin) with CJK falling through to the system font — we
  deliberately do **not** bundle Noto Sans CJK (≈40 MB per weight).
- **`FONTS.loraBold` must always pair with `fontWeight: '600'`.** With `'700'` Android
  drops Lora and falls back to system sans. This has regressed more than once.
- **Type floor: no `fontSize` below `MIN_FONT_SIZE` (12, `theme.ts`) — owner
  2026-09-29.** Stylesheet, inline and `scaleFont()` alike (Android design value;
  iOS adds its ×1.05). The 26 sites that sat at 10–11.5 (badge NEW/×n tags, the
  weekday letters, tab labels, icon captions, chip and stat labels, the prayer
  flow's page counter) were raised together. A text with `adjustsFontSizeToFit`
  keeps `fontSize × minimumFontScale ≥ 12` — the tab bar no longer shrinks at
  all (`minimumFontScale={1}`; every tab label fits at 12 in all seven
  languages), the Bible drawer pills and book names shrink to 0.8, the
  remove-ads button to 0.86. `__tests__/typeFloor.test.ts` scans `src` and fails
  on a smaller size — lower the number there only with the owner.
- `serifVariation(size, weight)` for Source Serif 4 — opsz tracks ~70 % of the
  rendered size. Use it anywhere the font size is user-adjustable.
- Owner-specified type sizes are usually **percentage deltas off a previous value**
  (e.g. "+10 %", "−8 %"), which is why the codebase is full of values like `12.65`,
  `17.5`, `20.24`, `47.6`. They are not typos. Leave the trailing comment that records
  the delta — it is the only record of why the number is odd.

### Cards, radii, shadows
- **Corner-radius rule (owner 2026-08-21: everything −30%)**: buttons =
  `BTN_RADIUS` (**12**, was 17), cards = `CARD_RADIUS` (**14**, was 20) — both
  live in `theme.ts` and NOTHING hardcodes its own card/button radius. The
  home screen is fully converted; convert other screens' hardcoded 20s to
  `CARD_RADIUS` as you touch them. Inner elements (pills, badges, bars,
  circles) keep their own proportional values.
- `BTN_RADIUS` pairs with bold labels for primary buttons.
- Content cards: flat, `CARD_RADIUS`, `#FFFFFF`, **no shadow**. Stacked cards must
  share their radius and their horizontal inset — a 1–4 px mismatch reads as
  "misaligned" even though nobody can name the cause. `P = 17` is the screen padding;
  screens that use 16 must reconcile (see `quizWrap` in `WeeklyProgressView`).
- Secondary-CTA text size is **17.5** across all 11 sites. Do not reintroduce a
  second family (it used to be a mix of 16 and 16.5).

### Layout
- Adaptive iPhone SE → Pro Max. No fixed widths. Any screen whose content can grow
  past ~740 pt goes in a `ScrollView` (the weekly screen's CTAs used to fall off the
  bottom of a 4.7" screen with no way to reach them).
- `width: '100%'` inside a container that also has horizontal margins pushes content
  off-screen — it measures against the parent, not the remaining space. This is what
  put the quiz progress bar past the right edge.

### Sheets
- Every bottom sheet: dim backdrop + slide up from the bottom, **swipe-down
  dismissible** via `useSheetPan` (or an equivalent `Gesture.Pan`). Backdrop tap plus a
  drag handle alone is a regression.
- Set the sheet's translate shared value to off-screen **before** mounting, then
  animate to 0 — otherwise the first frame flashes the sheet at its final position.
- **The bottom band is not yours (2026-09-24).** `edgeToEdgeEnabled: true`
  means the Android navigation bar (48 dp in 3-button mode, ~24 dp gesture) is
  drawn OVER the bottom of every window and eats touches there; iOS has the
  34 pt home indicator. Every control that can rest within ~60 pt of the
  window bottom pads by `useSafeAreaInsets().bottom`: sticky footers
  `Math.max(insets.bottom, 12) + N`, scroll tails `insets.bottom + N`, a
  bottom sheet `paddingBottom: insets.bottom + N` inline on the sheet (the
  `useSheetPan`/`SheetBackdrop` helper does NOT pad). This applies inside RN
  `<Modal>`s too: under the edge-to-edge feature flag React Native forces
  `statusBarTranslucent` and `navigationBarTranslucent` on every Modal
  (`ReactModalHostView.kt`), so a Modal window is as edge-to-edge as the
  main one. Only the four tab screens are exempt — the custom `TabBar` pads
  `Math.max(insets.bottom, 11)` — and ONLY for content rendered inline in
  them while the bar has its box: in immersive reading the bar COLLAPSES to
  height 0 (next section), so a sheet that can open over the reader then
  adds the inset itself (`ReaderSheet`'s `bottomInset={immersiveLift}` —
  its last row sat under the nav bar, review 2026-09-24). The same sheet wrapped
  in a Modal or mounted at the app root is on the raw window again
  (`MakeupPrayerSheet`, `LoginPromptHost`'s `SignInSheet`). A literal
  `paddingBottom: 36` in a `styles.sheet` block with no `insets` in the file
  is the fingerprint of the bug — the owner saw "half a button" on eleven
  such sheets/overlays (2026-09-24 sweep: SignInSheet, LanguageBibleSheet,
  OverlayCardsSheet, StoryDoneSheet, MakeupPrayerSheet, LexiconSheet,
  ChapterDoneCelebration, PermissionCoachOverlay, the RemoveAds and
  onboarding trial sheets, PrayerFlow's local time picker) plus the four
  centred nudge cards, two scroll tails (Settings, MoodDashboard), the puzzle
  painting detail and PrayerFlow's page dots. A sheet with a FIXED height
  grows by the inset (`height: H + inset`) — paying it out of the height
  pushes the last child, the CTA, under the bar instead. A sheet rendered
  inline in a tab screen takes an `inTab` prop and skips the inset
  (`SignInSheet` in Profile), because the tab bar already carries it.
- **Confirmation toasts** (Saved / Copied / Removed) use
  `components/shared/SavedToast` — `useToast()` + `<SavedToast text bottom />`
  mounted LAST in the screen root, `pointerEvents="none"`, shared-value fade.
  It is the Bible reader's dark pill lifted out; the reader, plan reader and
  achievement sheet still carry their older private copies — do not add a
  fourth. A save that closes a sheet with no toast reads as "nothing happened"
  (owner 2026-09-24, the prayer-flow reflection).

### Vectors over emoji
Everywhere, with two respected exceptions the owner tuned by hand: `RatePromptSheet`'s
face and the reminder-toggle coach finger. Don't "fix" those.

### i18n — non-negotiable on every change
- Every `<Text>`, `Alert`, placeholder and accessibility label goes through `t()`.
- Every const table of user-visible strings is language-keyed.
- Every date format uses `localeFor(uiLang)`.
- Language source is `useUILanguage()`, **not** `useTranslation()`.
- Sentences that interpolate a number need per-language forms, not an English suffix
  glued on — see `ordinalFor()` in `WeeklyProgressView` (an English-only ordinal leaked
  `第 2nd 次` into Chinese).
- New key → `src/i18n/sourceCatalog.ts` (with a `context` line) **and** all 7
  languages in `src/i18n/strings.ts`. Audit must report `missing=0`.

---

## 2. Overlay & touch hazards

**Before you audit overlays for a "taps do nothing" report, decide which half of the
problem you have** — the two look identical and need opposite fixes:

- the touch never arrives (something is over the target, or its native hit region is
  stale), or
- the touch arrives and `navigate` does nothing.

Nothing in a screenshot or an overlay sweep distinguishes them, and guessing has now cost
two rounds on the same bug. Two ways to tell them apart:
- **On device:** does the row show its press feedback (`activeOpacity` dim)? Dim = the
  touch arrived. No dim = it never got there.
- **From the field:** every home-screen navigation logs `home_nav_tap` (PrayerScreen's
  `navTap`), and `logScreenView` already fires on every navigation-state change. In
  DebugView, `home_nav_tap` with no `screen_view` behind it means the tap landed and the
  navigation was dropped; no `home_nav_tap` at all means the touch never reached the row.
  Keep both — one event per deliberate tap is what makes this decidable at all.

**Class 4 is not an overlay at all: a Reanimated-owned subtree with stale hit regions.**
See §3 and `entranceSettle.ts`. It is the one that produces "the whole home screen
sometimes eats taps", because every `TabSection` re-arms together on focus.

Three classes of bug have each made the app dead to touch. Check all three whenever you
add anything that floats.

1. **RN `<Modal>` is its own native window** and swallows every app touch while
   mounted — even fully transparent, even zero-opacity. Twice the cause of
   "the screen stopped responding". Prefer a root-mounted absolute-fill view.
   When a Modal is unavoidable, **conditionally mount the element itself**
   (`{open && <Modal visible …>}`) — never toggle `visible` on a kept-mounted
   Modal. On iOS `_shouldShowModal()` is `visible || isRendered`, and
   `isRendered` clears only on the native onDismiss; if that callback is dropped
   (an app switch mid-dismiss — **sharing to WhatsApp/Instagram is exactly this**)
   the transparent window stays up forever with `onStartShouldSetResponder →
   true`. The conditional-CHILD fix protects sheetDepth but NOT the window;
   unmounting the element tears the window down regardless of `isRendered`.
   Applied to PrayerScreen (share + comments), PrayerFlow (share), PlanDayWalk
   (note + share) on 2026-08-13, after "I shared, came back, and the home screen
   was dead".
2. **An invisible touch shield**: a scrim that animates out but never unmounts, or one
   whose `pointerEvents` isn't released on the exit path. Every overlay needs an
   exactly-once exit and a watchdog (30 s) that force-clears it even if the animation
   never settles.
3. **Root-mounted host over an in-screen sheet.** `zIndex` only orders *siblings*: a
   host at app root with `zIndex: 60` paints over an in-screen sheet with `zIndex: 200`,
   because their parents are what get sorted. Android additionally sorts by `elevation`.
   Two overlays that can co-exist must be arbitrated (see §4), not z-fought.
4. **An RN `<Modal>` asked to present during a stack transition (iOS, 2026-09-28).**
   `onStateChange` fires when the navigation state commits — the START of the
   native transition. Every `presentation: 'fullScreenModal'` route is a presented
   view controller; an RN Modal presents from `reactViewController` (the root for a
   root-mounted host, the tab screen for a home-hosted one), and UIKit REFUSES a
   presentation while that root is still dismissing one ("while a presentation or
   dismissal is in progress"). Fabric's `RCTModalHostViewComponentView` sets
   `_isPresented = YES` before asking and never retries — the prompt is invisible,
   the JS thinks it is up, and its coordinator slot blocks every later prompt. The
   coordinator now waits `ROUTE_SETTLE_MS` (500 ms) after every route change before
   a NEW grant (`promptSurface.routeSettled`). A Modal you open yourself on a
   transition (a host's CTA that navigates, a screen-level effect) needs the same
   beat. Also: a non-`transparent` Modal on iOS shows the bare window — **black** —
   wherever its content has not painted (`RCTFabricModalHostViewController`'s view has
   no colour and a full-screen presentation removes the app's views); paint an opaque
   ground OUTSIDE any animated wrapper (AchievementUnlockSheet).

Related: `measureInWindow`'s window origin differs by device (Samsung/OneUI excludes the
status bar). Measure the target **and** the overlay root in the same pass and subtract —
never assume the window origin is the screen origin.

### The seven rules for anything that floats (pre-release audit, 2026-08-09)
A colourless, full-opacity, full-screen `View` with default `pointerEvents`
**swallows** touches — it does not pass them through (`LoadingOverlay` proved this).
Almost every overlay in this app is exactly that shape, with the dim colour on an
*animated child*. So:

1. **`pointerEvents="box-none"` on every overlay root.** Then the root itself can never
   capture; only the backdrop (a deliberate dismiss target) and the sheet do. If an
   entrance drops, the app stays usable instead of dead.
2. **Never `entering=` / `exiting=` inside an RN `<Modal>`** — and every shared-value
   entrance gets a **watchdog** that snaps it into place. `ShareVerseSheet` shipped for
   months as `entering={SlideInDown}` inside a Modal: one dropped animation was a
   screen-wide invisible shield in its own native window with no way out but relaunching.
3. **The dismiss target must not live inside the animated wrapper.** On iOS a view with
   `alpha <= 0.01` and its whole subtree are not hit-testable, so a backdrop stuck at
   opacity 0 takes its own close button with it.
4. **Every transient `<Modal>` must claim `useSheetSurface(open)`** — including the little
   hint/menu/confirm ones. Presenting a second native window over one that is already
   presenting is unrecoverable: RN sets `_isPresented = YES` before it knows UIKit
   accepted, and its later dismiss then targets the wrong window.
5. **Render a Modal's children conditionally, not just its `visible`.** On iOS
   `_shouldShowModal()` is `visible || state.isRendered`, and `isRendered` clears only on
   the native `onDismiss` — which never fires if `visible` flipped false before the
   presentation finished. A stranded child that holds `useSheetSurface` leaves
   `sheetDepth` at 1 and silences every prompt for the session.
6. **A `pointerEvents` blocker must be gated on the thing that makes it VISIBLE**, not on
   its own mount. Both spotlight shields were live while the scrim's opacity was still 0
   — invisible-and-dead, exactly "the screen sometimes ignores me, then recovers".
7. **Never put a translucent `backgroundColor` on a view that also has
   `elevation`.** Android's elevation shadow takes its outline from the view's
   background drawable, so a full-screen dim with `elevation: 60` casts a 60dp-scale
   shadow whose penumbra bleeds *inside* its own left and right edges — and at 45 %
   opacity you see it through itself: symmetric dark vertical bands over the content,
   lighter in the middle (owner photographed it on the widget dialog, 2026-08-09).
   Put the dim on the backdrop child; a background-less view has an empty outline and
   casts nothing, while still taking part in elevation ordering. Rule 1 already asks
   for that shape, which is why only the two hosts that predated it were affected.
8. **Never arm a `BackHandler` on state that outlives the screen.** `BackHandler` runs
   subscriptions last-registered-first, ahead of the navigator's, so a handler left armed
   eats the first back press on every other screen in the app.
   The flip side: an in-screen sheet that can sit OVER another handler owns BACK
   itself (`VerseNoteSheet` since 2026-09-24 — Profile → note card → Edit used to
   close `NoteDetailSheet` underneath and leave the editor orphaned): a ref-held
   `attemptDismiss` in an `[]` effect, mounted later so it is asked first.

### Keyboard
`edgeToEdgeEnabled: true` means the Android window does **not** resize for the IME, and an
absolutely-positioned overlay never moves on iOS either. Any bottom-anchored sheet with a
`TextInput` therefore needs the live keyboard-height listener and `paddingBottom: kbHeight`
— copy `SignInSheet`, which is the reference fix for exactly this (it was a reported P0,
and `ProfileScreen`'s edit-name sheet then shipped with the same bug). `KeyboardAvoidingView`
is not used in this repo; it was unreliable across Androids. Any scroll containing tappables
while a keyboard is up needs `keyboardShouldPersistTaps="handled"`, or the first tap is
swallowed as a dismissal. `Keyboard.dismiss()` alone leaves the input focused on Android —
always `blur()` first if any state mirrors "the keyboard is up".

---

## 3. React / RN traps that have actually bitten us

- **`entering=` / `exiting=` never go on a component directly** (2026-09-16).
  `exiting=` is gone; `entering=` only through `utils/safeEntering`, which drops
  it on Android — reanimated's layout-animation proxy rewriting mount
  transactions is the `Unable to find viewState for tag` crash family (§12
  ledger 2026-08-18 and 2026-09-16). Entrances that must exist on Android are
  shared values (`components/shared/ContentFadeIn`, the sheet pattern).

- **`nativeEvent.locationX` is relative to the view the touch LANDED on, not
  the responder** (2026-09-24, the reader's sliders). A PanResponder on a
  track that read `locationX` got 0–22 px whenever the finger was on the
  thumb, so the value snapped to `min` and the thumb strobed away from the
  finger. Any custom slider/scrubber: `Gesture.Pan()` from gesture-handler
  (its `x` is relative to the wrapped view), thumb/fill on shared values so
  the UI thread moves them under the finger, and cross to JS only when the
  STEPPED value changes — an `onChange` that re-renders a heavy screen sixty
  times a second is the other half of a "laggy" slider (`SliderRow`).

- **Day keys are LOCAL — never `toISOString().slice(0, 10)`** (2026-09-24,
  `PlanCompletionContext.completedPlanFinishedDates`): the achievements evaluator
  compares against a local cutoff, so the UTC date put a plan finished at 22:00 on
  the next day east of Greenwich. Every ymd in the app is `getFullYear/getMonth/getDate`.

- **A context that writes what it reads guards hydration** (2026-09-24,
  `ActivityContext`): the home screen's mount `markToday()` beat the read on a slow
  cold start, persisted `[today]` over the whole history, and on a second open that
  day nothing wrote it back — the streak was gone at the next launch. Pattern: a
  `hydrated` ref set in the read's `finally`, a UNION (never replace) on hydrate,
  writes before hydration only update state and are flushed once after
  (`QuizContext`, `PlanCompletionContext`, `ActivityContext`).

- **Reanimated layout animations (`entering=`) do not reliably run inside a Modal on the
  new architecture.** Use shared values + `useAnimatedStyle`. Give every entrance a
  watchdog so a dropped timing ends visible and tappable rather than stranded
  off-screen.
- **`backfaceVisibility: 'hidden'` is unreliable on new-architecture Android.** Shipped
  bug (2026-08-14): the mystery-card spread showed every card's FRONT text, mirrored —
  the rotated front simply painted over the satin back. Any two-face flip must ALSO
  swap face opacity in the rotation worklet (`opacity: flip < 0.5 ? 1 : 0` per face);
  the swap lands at 90° where the card is edge-on, so it is invisible. Keep
  backfaceVisibility for clean edges where it does work — but never rely on it.
- **Reanimated-owned views can freeze native touch regions on Android/Fabric.** Wrap
  tappables in an animated view only for the entrance, then hand back to a plain `View`
  once it settles (`QuizOptionsEntrance` is the reference implementation).
  This is the mechanism behind "the home-screen cards render but eat taps", and it is
  worth knowing in detail because it keeps coming back:
  - While a view carries an animated style, Reanimated pushes props straight to the
    native view and the subtree's hit regions stay pinned to the **attach-time** layout.
    Anything that moves afterwards is drawn in the new place and tappable in the old one.
  - `useTabFocusEntrance` bounds the window two ways: the animation's own completion
    callback, and an **early detach on any layout shift** (`entranceMustSettle`).
    `onLayout` comes from the shadow tree, so it still fires when the UI thread is busy
    decoding images — which is exactly when the entrance runs long and the window is
    widest. **The early-detach path is the reliable one; treat it as load-bearing.**
  - **The layout baseline must never be reset on re-focus.** It was, and that one line
    meant the first real shift of every later focus was consumed as a fresh baseline
    instead of triggering the detach — with usually no second layout pass behind it, so
    the section stayed Reanimated-owned for the rest of the entrance.
    `__tests__/entranceSettle.test.ts` demonstrates the miss; don't "tidy" it away.
  - Every `TabSection` on a screen re-arms **together** on focus, which is why the
    symptom is "the whole screen sometimes", not "one card".
  - The detach itself needs a React commit, so a blocked UI thread also delays the
    recovery. Shortening what the entrance owns beats lengthening the watchdog.
- **No hook below an early return.** A conditional hook throws the moment the condition
  flips. Also: a `const` referenced by an effect declared *above* it is a **TDZ crash** —
  declare the const first.
- **No side effects inside a `setState` updater.** React may replay it, and the effect
  double-counts. Keep a synchronous `…Ref` mirror and do the effect outside.
- **Hermes' Android `toLocaleDateString` can render a local-midnight `Date` in UTC**,
  producing the previous month/day. Format a **noon** anchor.
- **`NavigationContainer` skips `onStateChange` on first mount.** Any gate fed only from
  it starts unseeded — seed from `onReady` too.
- **Downloads must be atomic**: write to `<name>.part`, validate (JPEG = trailing
  `FF D9`), then rename. A truncated file left under the final cache name renders
  broken forever.
- **Guarded `require` for native modules** so older dev clients degrade to no-ops
  instead of crashing (pattern in `src/services/*`).
- **react-native-share's iOS `shareSingle` is a minefield (v12.3.1, sources read
  2026-08-13).** Three traps, all shipped as bugs once: WhatsAppShare.m returns
  **without resolving or rejecting** when `message` is absent (the await never
  settles → any `busy` flag guarding it freezes forever — pass `message: ''` on
  iOS and wrap every call in a timeout race); RNShare.mm's `isImageMimeType`
  only recognises `data:image` URLs, so a `file://` capture routed Instagram to
  a deep link with the file path pasted in as a Photos LocalIdentifier —
  Instagram opened on the camera roll's latest photo and the promise
  **resolved(true)**, logging a success (iOS Instagram now saves to Photos
  first, then opens `instagram://library`); and a resolved promise generally
  means "a URL was opened", not "the user shared". Android's implementation is
  a real `ACTION_SEND` with a `content://` stream and is fine — the forks in
  `ShareVerseSheet.shareSelected` are iOS-only on purpose.
- Never assume a context is loaded before its render gate passes. Defensive null checks
  at every boundary. Crash-free is non-negotiable.

---

### Saving a card to the gallery (2026-09-24)

`saveToLibraryAsync` needs **WRITE_EXTERNAL_STORAGE on Android 10–12** (API 29–32:
`requireSystemPermissions()` in expo-media-library) — from e09bee5 (2026-07-18)
to 2026-09-24 the permission was in `blockedPermissions`, so every "Save" on those
versions threw, invisibly on the Android 13+ phones we test on. Now:
`plugins/withWriteStorageMaxSdk.js` declares it with `maxSdkVersion="32"`, and
`services/cardShare.ensureGalleryWriteAccess()` asks write-only right before a
save on API < 33 (`showGalleryDenied` offers Settings). READ_* stay blocked —
Play's Photo & Video policy. iOS is untouched (add-only Photos prompt).

## 4. Prompt / nudge system

**Files** — `src/state/nudgePriority.ts` (pure rules + arbiter),
`src/state/NudgeCoordinatorContext.tsx` (the machine),
`src/state/promptSurface.ts` (the *where-is-she* gate), plus one host per prompt
(`MoodCheckInSheet`, `LoginPromptHost`, `WidgetInstallHost`, `SetReminderTimeHost`,
`RatePromptHost`, `QuizPromoHost`, `StreakGuideHost`, `PlanGuideHost`,
`AchievementUnlockHost`, `RemoveAdsPromptHost`, `MissedPrayerHost`, `BedtimePsalmHost`).

### The contract
The coordinator shows **at most one blocking prompt at a time**. It does *not* own each
prompt's gating. Every host: (1) `requestSlot` when it wants to show, (2) renders only
while `isActive(id)`, (3) `notifyDismissed(id)` when it closes, (4) `releaseSlot(id)`
when it goes ineligible.

- `canShow()` must read a **live ref**, not a captured value — the register effect
  re-runs rarely and a stale closure keeps an expired prompt eligible.
- `active` belongs in the request-effect deps: `notifyDismissed` *deletes* the request,
  so without it a long-lived session never re-registers and tomorrow's ask is lost.
- Shared slot ids (today: the two plan-guide triggers) pass an `owner` tag and release
  with `releaseSlot(id, owner)` — a blanket release deletes the *other* host's request.
- Arbitration **never preempts** a visible prompt; the next one is chosen on dismiss.

### Priorities (lower = first)
`firstRunTour 5` · `achievementUnlock 10` · `streakDaily 12` · `followHimOptin 20` · `setReminderTime 30` ·
`streakGuide 35` · `planGuide 38` · `bibleGuide 39` · `moodCheckIn 40` · `lexiconGuide 41` · `prayerJournalGuide 42` · `login 50` · `widgetInstall 60` ·
`overlayCards 62` ·
`quizPromo 65` · `bedtimePsalm 66` · `streakCongrats 70` · `rate 80` · `adInterstitial 90`.
`missedPrayer 9` sits between the weekly recap and the badge unlock (2026-09-24).

### Caps (owner 2026-08-08)
- `MAX_BLOCKING_PER_OPEN = 3` — total prompts per wave, rewards and guides included.
- `MAX_BUDGETED_PER_OPEN = 2` — promo-class prompts (those without `ignoresBudget`).
- `BUDGETED_NUDGE_FLOOR_MS = 30_000` between two budgeted prompts.
- `NUDGE_WAVE_QUIET_MS = 10_000` — 10 quiet seconds on a tab screen starts a new wave
  and resets the counters. Without this the 3-cap held a 7-deep day-one queue hostage
  until she happened to background the app.
- `ignoresBudget: true` is for rewards, daily rituals and once-ever tutorials only.
- When nothing can show but something is eligible, the coordinator **re-arms a timer**
  for whichever clock is holding it back. Without that, a queue blocked purely by a
  timer stalls with slots free (widget + rate were dropping out of day one).

### The surface gate — `promptSurface.ts`
A grant is refused unless she is on a **tab route** (`prayer`, `plan`, `profile` — note
`bible` is the reader and is excluded), with **no interstitial visible**, **no sheet
open** (`sheetDepth === 0`, via `useSheetSurface`) and **no launch overlay up**. New
grants only: a prompt already holding the slot keeps it, and a queued request waits.
- Seed the route from **both** `onReady` and `onStateChange` (§3).
- Any new full-screen flow or sheet must register with `useSheetSurface`, or prompts
  will ambush it. This is the one gate that covers every host at once.
- **A route change holds new grants for `ROUTE_SETTLE_MS` (500 ms)** and re-notifies
  when the beat is over (2026-09-28). The state commits at the START of the native
  transition; a Modal-based prompt granted in that tick is refused by UIKit on iOS
  while the flow she just left is still being dismissed, and never retried — §2
  rule 4. 500 ms = the ads' own iOS presenter settle; the longest stack animation
  is 380 ms.

### Full-screen gates
`reminderGateUp` (Follow-Him opt-in) and `tourGateUp` (first-run tour) hard-suppress
everything. Both are **observed** (`reminder.onScreen`, `tour.pending || tour.active`) —
never inferred from `ready && shouldShow`, which was true during the questionnaire too
and silenced every prompt for returning mid-onboarding users.

A **safety valve** clears an `activeId` whose request no longer exists (1.5 s), because
five hosts unmount without releasing when `ReminderInterstitialContext` swaps the tab
tree out mid-session.

### Individual cadences
| Prompt | Rule |
|---|---|
| `moodCheckIn` | daily, 8 h re-ask window, opens 1.8 s after mount |
| `streakDaily` | full-screen ritual, FIRST open of each local day, only while `currentStreak ≥ 1` (day-1 users → streak guide owns that moment; broken-streak users are spared the big "0"); `ignoresBudget`; back key = Continue. Keys everything off the CONSECUTIVE streak — StreakScreen keys off lifetime `totalComplete`; the two share the level ladder (`constants/streakLevels`) on purpose and must NOT be "unified" |
| `resumeReminders` | the >3-min-away **resume ritual** (owner 2026-08-21, `ResumeRitualHost`): a ~1.9s replay of the launch cover (`ResumeCoverSplash` — SAME photo/line via `peekRotation`, registers `useSheetSurface` + `setResumeSplashUp`; adFrequency defers the app_open decision one beat past it so the cover isn't cut at 600ms), then — notification-less users only — the standalone `RemindersOffScreen` pitch. Splash skips: ad-caused episodes, overlay-card entries (15s), stashed notification routes (`peekPendingRoute`), cold starts. Pitch bounds (swarm r2): **once per app-day** (makes the skip-copy's "again tomorrow" literally true; owner can lift via `PITCH_YMD_KEY`), skipped when the FollowHim gate owns the window, queued request self-releases after 30s un-granted (never a cold pop later). CTA: `canAskAgain` snapshotted BEFORE the request — soft deny closes quietly; only hard-denied goes to system settings, with `suppressNextHotStart()` so the return is ad-free **≥ 15 min away (2026-09-16)**: the launch replay (`services/launchReplay`, the same `LoadingOverlay` in `mode='resume'`) owns the cover moment and the ad; this host skips its cover splash and queues the pitch on `onLaunchReplayEnd` (nothing after a cancelled replay) |
| `login` | one-time triggers (`first_highlight`, `day1`) + a global 1-per-3-days cap; arms 3 s after boot |
| `setReminderTime` | first ask ~20 h after becoming eligible, then **once per local calendar day** (owner: the old escalating gap was too long); disappears when permission is granted |
| `widgetInstall` | from day 1, needs **≥ 1** core feature used (`FEATURES_REQUIRED = 0`, strictly greater); repeats daily; after 3 unacted asks backs off to every 3 days; silent once `WIDGET_PRESENT_KEY` exists |
| `overlayCards` | Android only; same ≥ 1-feature signal as the widget; asks every 4 days, after 3 unacted asks every 7; silent forever once "Appear on top" is granted (re-checked live on every foreground). On MIUI, ONE follow-up card after the grant points at Xiaomi's own "background pop-up" permission (flag written at show time — never loops). Respects the Profile master switch: flipped off → never nudges |
| `quizPromo` | gap grows `1 + promptCount` days, capped at 14; **terminal** once she has played |
| `missedPrayer` | **the photo card** (`components/shared/PromoCard`, owner 2026-09-24: "strong, illustrated popups"; width `min(384, winW − 40)` — the cap was 320 until the owner's +20 % on 2026-09-30, the clamp keeps 20 pt gutters on small phones; the guide/tour text tips (`TIP_MAX_W` 300) and the prayer-home text hint are NOT this family). One of the last 3 days has EXACTLY one prayer done → offer the other (`services/missedPrayer.findMakeupTarget`; neither done = never offered, two make-ups is not one card's job; most recent day first; the verse for that day must be on the device). Once per day (`nudge:missedPrayer:v1.lastShownYmd`, spent on show); "Not now" → a confirm step; "Leave it" retires that `ymd:kind` for good. `ignoresBudget`; backdrop does not dismiss; BACK = "Not now". CTA → `PrayerFlow { kind, day, makeupYmd }`, the week strip's own path |
| `bedtimePsalm` | the same photo card, 21:00–00:59 only, once per NIGHT (00:30 belongs to the evening before — `nightKey`), never while chapter narration plays; three "Not tonight" in a row rest it 14 days (`services/bedtimePsalm`). CTA → `Tabs/bible { focus: tonight's Psalm, bedtime: true }`: the reader dims to the dark theme for the visit (`effectiveTheme`, never persisted; cleared on blur or a manual theme pick) and, where the edition has narration, `openPlayer()` + a 15-min sleep timer (`BEDTIME_SLEEP_MIN`). Tonight's Psalm = the Gospels & Psalms evening slot's; once that slot is complete, a calm psalm by the day (`CALM_PSALMS`) |
| `rate` | "No" → 30 days. Dismissed → escalating 3, 4, 5, 6, 7 … capped at 15 days |
| `removeAds` | see §9 |

**Rate prompt is two stages** (owner 2026-08-16). "Yes" no longer talks to the store —
it swaps the sheet's content to an appreciation screen (five lit gold stars, the fifth
circled in rose with a hand-drawn arrow from "The best we can get"), and only that
screen's CTA ("Rate on Google Play" / "Rate on the App Store" — brand names, never
translated, never uppercased) starts the handoff machinery. The `busyRef` one-handoff
latch lives on the CTA, not on Yes; backdrop/X on either stage still record *dismissed*
(escalating cadence), so bailing at stage 2 costs nothing permanent. The stage swap is
deliberately **unanimated** — an opacity-owning Reanimated wrapper around the CTA is
the §3 frozen-hit-region class. Owner decision, recorded: no reward is offered for the
rating, so the screen is appreciation, not solicitation.

### Adding a prompt — checklist
1. Add the id to `NudgeId` + a priority in `NUDGE_PRIORITY`.
2. Host at app root, gated on `isActive(id)`; no screen gating of its own needed.
3. Live-ref `canShow`; `active` in the deps; release on ineligible **and** on unmount.
4. `ignoresBudget` only if it is a reward, a ritual or a once-ever tutorial.
5. If it renders a sheet, wire `useSheetPan` **and** `useSheetSurface`.
6. Confirm no hook sits below an early return.

---

### Mood check-in — the note field, the home card, manual opens (2026-09-24)

Files: `components/mood/MoodInputCard` (the 3×3 clay grid + note + Save),
`components/MoodCheckInSheet` (the daily sheet: input → verse → done),
`state/MoodCheckInContext` (one entry per day, `promptMode`),
`components/home/TodayMoodCard`, `components/mood/DayDetailSheet` (+ `MoodFace`).
- **Note field**: a WHITE box (`CARD_RADIUS`, 1 pt `INK_10` hairline, `ROSE`
  while focused, `minHeight 96 / maxHeight 176`), upright Lato — Lato has no
  italic face in the bundle. A `n/280` counter appears in the label row only
  from 200 characters, so nothing jitters.
- **"Today's mood" card** on the home tab (`<TabSection delay={36}>`, between
  the hero block and Her Story): fixed 90 pt in every state. Nothing logged →
  "How are you feeling today? · Tap to check in" → `openPrompt()` (the only
  manual way into the ritual once the morning sheet was dismissed). Logged →
  the clay face (`MoodFace`, 48 pt, clipped to the face), the time, the note
  or a rose "Add a note"; tap → `DayDetailSheet` for today (review → Edit →
  prefilled grid, Save reads "Update", `instant` skips the 3 s procession).
  Editing overwrites the day and refreshes `at`; `mood_check_in` events carry
  `edit: true` for those.
- **`promptMode`**: `'auto'` (the 1.8 s timer; arbitrated by the coordinator,
  burns `lastShownAt` only when GRANTED) vs `'manual'` (the card; bypasses the
  coordinator, holds `useSheetSurface` instead, burns nothing — the 8 h
  re-ask rule is untouched). The timer sets `p => p ?? 'auto'` so it can
  never downgrade a manual open. `computeShouldShow` is unchanged.
- **"Pray now" under the verse** (owner 2026-10-02): the mood ritual reached
  36 % of the week's users, the prayer flow 28 %, so the verse step hands over
  to the prayer the clock says is due (`prayerKindAt`) while it is still undone
  today — a filled rose button above a quiet outlined Continue; `onPray`
  dismisses the sheet and navigates to `PrayerFlow` 320 ms later (after the
  260 ms slide-out, never during it). No `mood_verse` interstitial on this
  path; the prayer's own `prayer_end` ad follows. Event `mood_verse_pray_tap`.
- `DayDetailSheet` shows the clay face too (`MoodFace` 96) — `MoodEmoji`'s
  SVG faces remain only in the calendar cells / slider.
- Tile labels: `numberOfLines={1}` + `maxFontSizeMultiplier={1.2}` — at the OS
  1.3× step a 9-character DE/PT label ellipsised on a 320 pt screen (review 2026-09-24).
- `MoodCheckInContext` keys `today` on `useCurrentDayYmd()` (a memo dep) and the
  writers take a fresh `todayKey()` at call time: the memo used to read the date
  only when state changed, so a check-in saved after midnight landed on
  yesterday's key and the home card held yesterday (review 2026-09-24).

### Mood verses — a deck of 100 per mood (2026-09-24)

`docs/handoff-mood-verses-engineering.md` is the writers' contract. Files:
`data/mood-verses.json` (the pool: 9 moods × 100 coordinates, KJV numbering,
`local` overrides for Luther/Segond Psalms, `lead` title fixes, seven-language
titles + subtitle), `scripts/build_mood_verses.mjs` → `constants/moodVersesData`
(bundled, ~115 KB; the script resolves all 900 × 11 texts against the local
corpus checkout and refuses to emit if any is missing or still opens with a
Psalm title), `services/moodVerseText` (§3 text rules, pure), `services/
moodVerses` (decks + draw + warm-up), `__tests__/moodVerses.test.ts`.
- **The card**: `MoodCheckInSheet`'s VerseStep draws `drawMoodVerse(mood,
  edition)` once per mount — the edition is the one she READS
  (`useTranslation().current`), the text comes from the corpus through the
  reader's own chapter cache (`fetchChapter`), the reference follows the
  edition's language and numbering ("Psalm 46:11" for Luther), and the
  heading is the pool's per-mood title (feminine forms in es/fr/pt on purpose)
  under the subtitle eyebrow. The old `mood.verseHeading` template is gone —
  a masculine adjective in three languages was the reason.
- **Decks**: `moodDeck:v1:<mood>` = `{order, pos, lastId, gen}`; gen 0 leads
  with the ~20 `core` verses; a re-deal never opens with the card she just
  saw; the deck advances only when a text is actually in hand AND the sheet
  still wants it (`wanted` — a card she left before it landed is not burned);
  a chapter that will not load is skipped (it returns next deal); the draw
  walks up to 12 cards inside a 4 s budget (a dead network fails fast, so an
  offline morning still finds a card whose chapter the reader or the warm-up
  cached), then shows the bundled -001 verse without moving the deck
  (`deckPos -1`, `fallback: true`; a -001 sitting next in line is moved to the
  back so the first real card is a new one); a dead card at the END of a deck
  re-deals instead, and the storage read shares the budget, so a hung read
  still yields a card. One writer per deck: the draw and the launch warm-up
  share a per-mood promise lock (`withDeckLock`), because the morning sheet
  rises at 1.8 s and the two used to race. Tapping a face already pulls that
  mood's next chapter (`prewarmMoodVerse` via `MoodInputCard.onPick`), so the
  text is usually cached before Save. Ids are language-independent, so an
  edition switch never reshuffles; a pool re-cut that drops ids re-deals at
  the same generation. The deck is device state; the VERSE SHE SAW rides on
  the day's mood entry (`MoodEntry.verse = {id, edition, ref}` via
  `attachTodayVerse`, cloud-merged with the entry): the home card names it
  when there is no note, the day sheet shows it again (`loadMoodVerseText`,
  chapter cache → corpus → bundled -001 text). A new pick drops it. The
  115 KB data module is `require`d on first use inside `services/moodVerses`
  (`moodPool`, `moodVerseSubtitle`) — never import `constants/moodVersesData`
  from a file on the cold-start path (the home card only reads the stored
  `ref` string for that reason).
- **The reveal** (VerseStep): heading 0–620 ms, card 450–1150, date 1100,
  then — once the text is in hand — reference, the typing beat (1050 ms),
  a stillness of 500 ms + 15 ms per token past 30 (≤ +900), Continue. Latin
  editions type by word (the space rides inside the word's Text), Chinese by
  character + trailing punctuation (和合本 has no spaces — a whitespace split
  gave ONE token and no beat). A late card keeps the spacing and starts when
  it lands; three soft lines breathe in the slot only if the typing beat is
  due with no card. Continue / "Go deeper" are `pointerEvents="none"` and
  hidden from screen readers until they are visible (`revealed`), and then
  render in a plain View so Fabric lays their hit regions out fresh (§3);
  the verse is ONE accessibility element and is announced when it lands;
  `useReducedMotion` shows everything at once (house rule). Card: 24/32 Lora
  title, `CARD_RADIUS`, StoryCard's 0.4 veil + 45 % fade, eyebrow-style date,
  40/48 padding (a three-verse German card keeps Continue on an SE; when it
  still overflows, the sheet scrolls to the end as the button appears).
- **Warm-up**: PrefetchManager wave F (7 s — after the puzzle art, the
  featured topics and the story have had the radio) pulls the NEXT card of
  every mood for her edition (≤ 9 chapter reads ≈ 3.4 KB each, cache hits
  after day one, stops after three straight failures, writes a deck only
  when it dealt one); each draw warms the card after it, which is why one per
  mood is enough. Steady state ≈ one small GET per launch per mood she uses.
  Storage: ≤ 258 distinct chapters per edition ≈ 0.9 MB, under the reader's
  own `bible:ch:` keys — no budget needed (resource review 2026-09-24).
- **"Go deeper: <topic>"** under the card → `TopicGuide` for the card's
  topic (every pool topic is in the Topics index — the test pins it), then the
  sheet dismisses. Events: `mood_verse_view {mood, verse_id, version,
  deck_pos, fallback}`, `mood_verse_topic_click {mood, verse_id, topic}`.
- **Continue → interstitial** (`mood_verse`, §5 Triggers): 400 ms after the
  tap, the done step already rendering underneath; not on "Go deeper"; timer
  in a ref (unmount clears it) and ignored once the sheet is closing. The
  morning auto path mostly falls inside the 60 s floor after the launch ad —
  the placement earns on manual / afternoon check-ins; measure
  `ad_impression_custom placement=mood_verse`, not taps.
- **Reviews 2026-09-24** (flow / UX / UI / crash-ANR / resources, five
  agents): all findings above are theirs; open by choice — the Done step of
  the calendar is skipped when she taps "Go deeper" (the entry is saved; the
  page is where she is going), `TopicGuide` still counts for the `nav`
  placement, and the first-ever check-in is not exempt from the ad (owner
  to decide).
- **Re-cut**: drop the new pool at `data/mood-verses.json`, run the script,
  run the tests. Bump `v` in the pool (→ `MOOD_VERSES_VERSION`) only when ids
  change meaning; the deck key carries it.
- **Tests**: a deck `newDeck()` deals is random. The "offline with cached
  chapters" walk lays its deck by hand and makes the 5th card the one whose
  chapter is unique in the pool — the sad core cards hold two same-chapter
  pairs (sad-023/-067 Romans 8, sad-035/-066 John 14), so a dealt deck put a
  chapter-mate ahead ~1 run in 27 and the draw rightly stopped on it, which
  read as a load flake (2026-10-02). A premise that rides a deal must be true
  by construction, never by seed; a budget trip shows as the -001 fallback.
- Corpus typos the writers found and worked around (not fixed in the corpus):
  Almeida Isaiah 33:2 / 25:1 "ç Senhor"; Luther Job 19:25 / John 14:16 editor
  notes; Luther Ecclesiastes 5:12 "Schaf" for "Schlaf".

## 5. Ads

**Files** — `src/services/ads.ts` (iOS + shared show path), `usInterstitial.ts` (iOS US
ladder), `adEngine.ts` / `adLadders.ts` / `adValueStore.ts` (the Android engine),
`adFrequency.ts` (when to *ask*), `src/constants/adPacing.ts`.
**Reference docs** — `docs/ad-routing.md`, `docs/ad-unit-ids.md`,
`docs/ad-waterfall-US.md`, `docs/ad-mediation-map.html`.

### SDK layer — GMA "Next-Gen" status (checked 2026-08-16, owner-sanctioned)
Google's Next-Gen Android SDK (`com.google.android.libraries.ads.mobile.sdk`,
announced 2026-07) **cannot be adopted yet**: we ride
`react-native-google-mobile-ads`, `16.4.0` is the LATEST release, and its
entire Android layer wraps the CLASSIC SDK (`play-services-ads:25.4.0`, every
import `com.google.android.gms.ads.*`). Upstream's open placeholder —
invertase/react-native-google-mobile-ads **#864** — says the maintainers are
"thinking through internally"; no timeline. Migrating today would mean forking
the native ads bridge that carries all revenue, plus an unresolved Meta-bidding
adapter question. Decision (owner asked, judge ruled, ruflo memory
`gma-next-gen-sdk-verdict-2026-08`): stay on classic — Google still ships it —
watch #864, and migrate the moment the wrapper does. Until then, "upgrade to
Next-Gen" emails are marketing aimed at native Android apps, not at us.
- The app renders **interstitials only**. No banners, no rewarded, no native.
- `MIN_AD_INTERVAL_MS = 60 * 1000` in `constants/adPacing.ts` is the **single global
  floor** (owner 2026-08-14: density felt too high; the 2026-08-08 spell at 30 s is also
  what made the ad-close hot-start chain reachable). It used to be re-typed in three
  files — never reintroduce a local copy.

### Triggers
| Placement | Rule |
|---|---|
| `prayer_end`, `plan_end` | baseline, every user |
| `nav` | every 3rd qualifying transition, **day ≥ 3 only**. A run of consecutive tab↔tab switches collapses to +1. Flow/utility screens never count and never trigger (`EXCLUDED` in `adFrequency.ts`). Both navigation placements present through `showInterstitialAfterNavigation` (iOS 500 ms settle, Android immediate — 2026-09-28): they fire inside `onStateChange`, the start of the transition, and a present asked mid-transition is refused by UIKit |
| `nav_churn` | **more than 5** screen switches **and** ≥ 60 s since an ad actually presented (owner 2026-08-09). Counts **every** switch — no tab-run collapsing, **no day gate**. Fires on the transition that crosses the threshold |
| `first_open_loading` | **first-open loading-ad gate** (owner 2026-08-22, `services/firstOpenAdGate.ts`, 10 unit tests): a brand-new user's LoadingOverlay HOLDS until the GMA SDK initialized and the first-open interstitial resolved — goal: one ad DURING loading. Shows through `maybeShowOnboardingInterstitial` (same once-latch as the onboarding flow — never double-fires; the flow's own step-transition attempts stay as catch-up). Exits: fill→shown→ad-close; real no-fill→**3s grace** (a late fill inside it still shows); NETWORK error→a house-styled centered dialog (white card, Try-again rose pill — the button re-kicks the iOS unit; automatic retries continue) and an unbounded hold (the engine retries forever; the iOS onboarding unit's 3× retry cap is LIFTED while the gate is active — swarm: capped retries made iOS a dead end); 12s silent watchdog for a stalled init/ATT. The overlay's 11s cap is suspended while the gate holds; the hot-start decision defers to an active gate (back-to-back double-interstitial race); a purchaser hydrating late releases on the next 400ms poll; the Android 6s init-deferral exemption widened from install-day to **onboarding-incomplete**. Progress bar persists into stage 2 (bottom) with "This process may contain ads." ⚠️ Play policy: an interstitial over the app's own loading screen sits near AdMob's ads-at-launch guidance — owner-decided risk, same family as `app_open`; do not re-open. |
| `app_open` | hot start after ≥ 15 s backgrounded, **every user from day 0** (owner 2026-08-08). `suppressNextHotStart()` exempts the store-review excursion for 10 min — and, since 2026-08-17, **any notification/widget tap that routes into PrayerFlow** (`suppressHotStartIfPrayer` in DeepLinkHandler, all three arrival paths): she answered our own reminder to pray, so the ad waits for the `prayer_end` PrayerFlow already fires on completion. To make that suppression win the warm-tap race ('active' fires before the notification listeners deliver), the decision now runs **600 ms after 'active'** (`HOTSTART_DECISION_DELAY_MS`; timer cancelled on re-backgrounding, suppress flag consumed at decision time, foreground re-checked at fire time). Overlay-card entries have their own veto (`overlayEntry`, native tap stamp). **A backgrounding caused by our own interstitial never counts** (fix 2026-08-14): on Android showing an ad backgrounds the app and closing it foregrounds it, so a ≥30s creative chained `app_open` off every ad close — "three ads in a row after night prayer". The cause is stamped at 'background' time (`bgCausedByAd`), because at 'active' time CLOSED has already cleared the visibility flag. Rule is the pure `shouldFireHotStart()`, 5 tests **≥ 15 min away → the launch replay owns it** (owner 2026-09-16, `services/launchReplay`): the return remounts `LoadingOverlay` in `mode='resume'` and the same `app_open` is shown ON its verse scene through `requestReplayAd()`; `decideHotStart` hands the episode over instead of firing — one return, one ad. See *The ≥15-min return replays the launch screen* below |
| `quiz_retry` | every tap of "Try those again", **uncapped** by design, 400 ms delay |
| `cold_start` | **the launch overlay's verse scene on a cold start** (owner 2026-09-24: "the loading screen entered the app and no ad played" — a process the OS had killed came back cold, and only the ≥15-min replay had an ad). Returning users only (`onboarding.done`; a first launch keeps its onboarding interstitial and never waits on loading, owner 2026-09-06). `LoadingOverlay` asks at stage-2 + `RISE_MS` through `adFrequency.requestLaunchAd()`: waits for `adsInitialized()` (App.tsx now starts `initAds` 2.5 s into every cold start, the day-0 stagger — was 6 s), then `maybeShowInterstitial('cold_start', { waitForFillMs })` with a 4 s window that ends inside the verse scene's 4.4 s dwell, so a no-fill launch is not longer; shown → the overlay holds under the ad, settles 500 ms after CLOSED, fades; vetoes: a prayer reminder she tapped (the pending route stash, OR the hot-start suppression DeepLinkHandler arms once it has routed into PrayerFlow — read after the stash and again at ask time for the body-tap path), an interstitial already up, the first-open gate, ad-free (resolves at once — no 4.6 s hold for nothing), and the overlay having left (`isLaunchOverlayUp()` at ask time; the overlay's `fadeOut` also calls `ads.cancelPendingFillWait()`, so a fill after the 11 s cap never presents over the home screen — review 2026-09-24); once per process. Same policy family as `app_open` / `first_open_loading` — owner-decided. Event `launch_ad {ad}` |
| `false_friend` | Next word / Finish deck after a False Friends card she just completed (owner 2026-09-24: one learned word = one natural break); not on a review flip; `showInterstitialAfterNavigation` (the card is replaced in the stack first — iOS presenter rule); the global 60 s floor is the only cap, so a fast reader sees fewer than one per word |
| `topic_page` | every forward step inside Topics (owner 2026-09-24: "browsing the whole module showed no ads"): the list → a topic (`TopicsScreen`), a topic → a question, a topic → a related topic (`TopicGuideScreen`); `showInterstitialAfterNavigation` after the navigate, the 60 s floor the only cap; the three Topics routes are in `nav`'s `EXCLUDED` so the impression is attributed here. Not on the home card's entry into a topic, not on the mood card's "Go deeper" |
| `mood_verse` | Continue on the mood check-in's verse card (owner 2026-09-24), every user, 400 ms delay (double-tap rule); "Go deeper" does not fire it — she is stepping into content. Same global 60 s floor and remove-ads gate as every other placement; nothing else is capped here |

Why two nav rules and not one tuned rule: `nav`'s tab-run collapse means pure
tab-hopping (`prayer→bible→plan→profile→…`) scores **+1 for the whole run** and
essentially never reaches its threshold — the most common idle-browsing pattern in the
app was unmonetized. `nav_churn` counts raw switches to catch exactly that, and pays for
the extra reach with a 60 s quiet period (matching the global floor) instead of a day gate.
The two counters are independent; when both come due on one transition only **one** ad is
requested and **both** counters reset. All of it lives in the pure, tested
`reduceNavigation()` — 16 cases in `__tests__/adFrequencyNav.test.ts`. Change the rule
there, not inline.

`nav_churn` reads `msSinceLastInterstitial()` from `interstitialVisibility.ts`, the one
shared clock stamped by all three show paths at the moment an ad **really presents**. The
paths' own `lastShownAt` variables stay private — **if you add a fourth show path, call
`noteInterstitialShown()` there too**, or every trigger gated on the clock will believe no
ad has ever shown and fire on the spot.

### The non-US iOS path asks again after a failed load (2026-10-07)
Owner, Greece, 1.7.3+: "ios 的广告播出绝对有问题，一个广告都刷不出来". Not consent
(28-day `ads_held_for_consent`: 20 users), not the entitlement, not AdMob (iOS
959 impressions / 7 d). The simple path — every non-US iPhone — made exactly
ONE request per session when the first load failed: the ERROR handler set
`loaded = false` and returned, while every re-request (`adsOnForeground`, an
opportunity in `maybeShowInterstitial`) preloaded only when the `interstitial`
object was MISSING. A no-fill seconds after init, a network blip or the EEA's
first request right after the consent sheet therefore ended ads for the whole
session — so since the first interstitial (c86b447, 2026-06-04). Now: one load
in flight at a time (`simpleLoading`), a failed load schedules a retry that
backs off 10 → 20 → 40 → 60 s ±15 % (`simpleLoadRetryDelayMs`, pure, tested),
`ad_load_failed` carries `retry_s`, and a foreground or a show opportunity
with nothing in flight asks at once instead of waiting for the timer;
remove-ads clears the timer. The Android engine and the US controller had
their own retries all along. Rule: a path that can fail must re-request or
schedule one on EVERY error branch — a request path with a single shot is a
session-long outage waiting for one bad second.

### iOS presenter rules — why an ad "dies before it finishes" (2026-09-29)
The bridge presents from the TOPMOST presented view controller
(`RNGoogleMobileAdsCommon.currentViewController`, skipping one that is being
dismissed), and the ad lives exactly as long as that controller. Owner: "我经常
看到广告没有播放完就被杀死了". Config was re-checked and is right (`iosAppId`
in app.json → `GADApplicationIdentifier`, 19 `SKAdNetworkItems`, the ATT
string, `GADDelayAppMeasurementInit` false, ATT before `initAds`). The
killers are in-app, and each now has a rule:
- **A `fullScreenModal` route dismissed under the ad.** Every placement that
  fires on a transition presents through `showInterstitialAfterNavigation`,
  which now waits for the JS thread to drain (`InteractionManager.
  runAfterInteractions`) and THEN 500 ms: the old fixed delay started at the
  call, but the native dismissal only starts once React commits, and a slow
  home re-render under a `popToTop` pushed that past 500 ms — the ad presented
  from the screen still about to go and went with it.
- **An RN `<Modal>` closed under the ad.** A Modal is a presented controller
  too, and some close THEMSELVES: the share sheet when the OS share sheet
  returns (a trip to WhatsApp and back is a hot start, so `app_open` presented
  over the share Modal 600 ms earlier and died when it closed), the unlock
  screen's share sub-modal, any sheet a flow closes on its own. `maybeShow
  Interstitial` on iOS now refuses while `promptSurface.sheetOpen()` and parks
  the opportunity, re-running it the moment the sheet closes inside
  `SHEET_DEFER_MS` (8 s), dropped after — a natural break she walked away from
  must not fire minutes later (`presenterBlockedBySheet`, tested). Every
  sheet/Modal must therefore register `useSheetSurface` (the §4 rule now
  protects ads as well as prompts); the unlock screen's share sub-modal does
  since this entry.
- **Things that unmount the navigator** dismiss every presented screen and
  any ad on it: the `treeEpoch` remount (cloud restore, JS-fatal recovery) and
  the notifications-off evening tab swap. Both run at moments no ad is asked
  for; do not add an ad opportunity near either.
- Android is untouched by all three: its interstitial is an Activity of its
  own.

### The app's own sound steps aside for an ad (2026-09-29)
Owner: "ios 这边广告经常有播放到一半然后就卡住" and "音频正在阅读的时候，广告
好像默认是静音播放的". Neither is a mediation adapter's doing — Liftoff AND Meta
are `enabled: true` in `plugins/withAdMobMediation.js` (Meta since 2026-07-26;
the 09-29 claim that Meta was disabled read only the head of the table), and
the mechanism is adapter-independent. Both come from iOS
having ONE `AVAudioSession` per process, shared by our expo-audio players and
the ad's own video player:
- **The freeze.** expo-audio deactivates the session (`setActive(false)`)
  100 ms after ANY pause or clip end of ours once no player of ours is still
  playing (`AudioModule.swift` `deactivateSession`), and every mode write is a
  `setCategory` + `setActive(true)`. With the narration or the prayer music
  left running under the ad (an in-process ad changes no AppState, so the
  AppState pauses never fired), the next chapter end, clip end, mode flip or
  pause reconfigured or deactivated the session the ad's video was playing on,
  and that video stalled mid-play. Fix: `services/adAudio.ts` — every screen
  that owns a player registers a pause/resume pair (`useAdAudioPause`:
  BibleScreen narration, PrayerFlow music + narration, GospelPsalmReader
  music); the shared visible flag (`interstitialVisibility`) pauses them all
  when it rises and resumes only those that were playing when it drops (the
  45 s stuck watchdog counts as a drop). `audioSession.ts` defers any mode
  write that arrives while an ad is up to the CLOSED flip and resolves the
  caller after it. Both platforms — on Android the narration used to keep
  reading under the ad's Activity too.
- **The mute.** The Google Mobile Ads SDK manages the session during its video
  (`GADAudioVideoManager`): it keeps our category to put back
  (`_savedAudioSessionCategory`), sets `Ambient` while its videos are muted and
  `SoloAmbient` once one is unmuted. Both of those categories obey the
  ring/silent switch; our narration runs under `Playback` (`playsInSilentMode`),
  which ignores it. So on a phone switched to silent she hears the chapter and
  the ad plays silent — the SDK's rule, not a bug of ours (it also reads
  `isOtherAudioPlaying`, the other-app case). The only way to make ads audible
  on a silent phone is `audioSessionIsApplicationManaged = YES`, a native call
  RNGMA does not expose; NOT done — an ad sounding through the silent switch is
  the kind of thing that earns one-star reviews. Owner's call if he wants it.
- Rules: a new player registers with `useAdAudioPause`; nobody writes the
  audio mode except through `audioSession.ts`; a resume path re-asserts the
  screen's mode (MIX / narration) before `play()`, because the ad's video ran
  under the SDK's category.

### A present refused after show() is an ERROR, not a CLOSED (2026-09-28)
The bridge resolves `show()` right after `presentFromRootViewController:` — before
the SDK decides. A refusal (UIKit while a fullScreenModal is still being dismissed;
`onAdFailedToShowFullScreenContent` on Android; an ad the SDK finds spent) arrives
as the **ERROR** event on the shown ad, and CLOSED never comes. All three show paths
now bind an ERROR listener at show time (`__showing` on the ad; the request-time
ERROR handler skips its no-fill / breaker bookkeeping for a shown ad): drop the
`showing` latch, drop the shared visible flag, discard the ad, refill, and log
`ad_show_failed { path, placement }`. Before this the US ladder refused every
opportunity for the rest of the day after one refusal, the Android engine until its
day reset, and the simple path let the 45 s failsafe own the screen (prompts
refused, the launch replay holding, a hot start misattributed). A LOAD error still
leaves the flag alone — another unit's ad may genuinely be up.
`__tests__/adShowRefused.test.ts` pins both engines.

### Hot start must actually find an ad (2026-09-16)

Owner report: "the ad on the loading page often never opens". Two causes, both
fixed, both rules now:
- **Every ad path drops what AdMob would refuse and re-requests on
  foreground.** `adsOnForeground()` (ads.ts) runs first thing in adFrequency's
  'active' handler: the Android engine evicts (50-min margin under AdMob's ~1h
  expiry) and pumps immediately instead of on its next ticker beat; the
  non-US simple path now stamps `loadedAt` and replaces an ad older than 50
  min (its `loaded` flag used to stay true forever after a long background,
  and a show that never opens never fires CLOSED, so it never reloaded); the
  US controller already evicts on its own tickers.
- **The hot-start opportunity may wait for its fill.** After a long time away
  the cache is empty by construction and no load ran while the app slept, so
  `app_open` used to die on an empty cache while the fill it had just
  requested landed 1–5 s later. `maybeShowInterstitial('app_open', { waitForFillMs:
  HOTSTART_FILL_WAIT_MS })` (5 s) parks one pending opportunity in the engine /
  simple path; the first LOADED inside the window re-runs the opportunity
  (foreground check + interval floor still apply). Natural breaks (Amen, plan
  day, quiz) never wait — she has moved on by the time a late fill lands.
  `__tests__/adEngineHotStartWait.test.ts` pins both behaviours.

### The ≥15-min return replays the launch screen, ad on it (2026-09-16)

Owner: "when she has not looked at the app for 15 minutes, coming back starts
from the very first loading screen again — and that loading screen must show
an ad. The ad meets her at the door, before she is in the middle of anything."
Rules, all pinned by `__tests__/launchReplay.test.ts` (15 cases) and
`__tests__/adFrequencyReplayAd.test.ts` (6):
- **One decision point: `services/launchReplay.ts`.** One AppState listener,
  the pure `shouldReplayLaunch()` (≥ `REPLAY_AWAY_MS` = 15 min from the FIRST
  'inactive'/'background' of the episode), one flag `isLaunchReplayUp()`.
  App.tsx registers the handler that remounts `LoadingOverlay` (fresh `key`,
  `mode='resume'`); the flag never rises without a handler.
- **Same exemptions as the hot-start ad and the cover splash, plus one**: an
  episode our own interstitial caused, an overlay-card entry (15 s grace), a
  return while the cold-start overlay (or a replay) is still up, and a return
  INTO a listening session (`services/narrationState` — BibleScreen's status
  bridge stamps it; she locked the phone with the narration running and never
  really left, review 2026-09-17). A notification / deep-link tap is delivered
  AFTER 'active', so the overlay itself bails out one beat later
  (`REPLAY_BAIL_BEAT_MS` 600 ms, reading `resumeSplashSuppressed()`, the PRAY
  stash, then the suppression AGAIN — DeepLinkHandler stamps it only after its
  own AsyncStorage round trip) with a 220 ms fade — no replay ad, no pitch,
  `launchReplayEnded(true)`. A cancelled replay hands its episode BACK to the
  classic decision (`adFrequency.watchReplayEnd`): a plan or widget tap after
  15 min away keeps the `app_open` it would have had after 20 s, a prayer-bound
  tap is still refused by the suppress flag, and the flag is consumed either way.
- **The replay is the cold-start overlay, not a sibling.** Every resume-only
  branch in `LoadingOverlay` is guarded by `mode === 'resume'`; the launch
  timeline is byte-for-byte the same. Resume differences: `pointerEvents='auto'`
  until the fade begins (the app underneath is LIVE — the swallow that was a
  bug on the cold start is the feature here), hardware BACK swallowed, no
  first-run progress bar, `advanceRotation()` still burns (she sees the next
  line/photo), and the dismiss is owned by the ad effect.
- **The ad, on the verse scene.** `adsOnForeground()` still requests fills at
  'active'. At +600 ms `decideHotStart` sees the flag, stores the episode in
  `replayEpisode` and returns. The overlay asks at stage-2 + `RISE_MS`
  (~2.75 s): `requestReplayAd()` re-applies the vetoes on that episode
  (stash, overlay grace, store-review suppression via the shared
  `hotStartVerdict()`), calls `maybeShowInterstitial('app_open', { waitForFillMs:
  REPLAY_FILL_WAIT_MS })` (4 s since 2026-09-24, was 2.5 s) and resolves
  `'shown'` on the visibility flip or `'skipped'` after the window + 600 ms
  slack. Shown → the overlay holds under the ad, settles 500 ms after CLOSED,
  fades. Skipped → leaves at the normal stage-2 dwell (`CONTENT_HOLD_MS`
  4.4 s since 2026-09-24 — owner: "I had not finished reading the verse";
  the window ends inside it, so a no-inventory return costs nothing extra).
  The resume safety cap (10 s) re-arms while an ad is visible and through the
  post-ad settle — never hide out from under the ad; the cold-start cap
  (11 s) does the same now that a cold start can carry an ad (`cold_start`,
  Triggers above — one effect owns both exits, keyed on `adOwnsExit`).
- **3–15 min is unchanged**: `ResumeRitualHost` still shows the ~1.9 s cover
  splash. For a replay-owned return it computes the SAME pure rule on the same
  inputs (so listener order can't make the two disagree), skips the cover, and
  queues the reminders pitch on `onLaunchReplayEnd` (not after a cancelled one).
- **15 s – 15 min is unchanged**: the settled `app_open` at +600 ms over the
  home screen. iOS-US (`usOnShowOpportunity(placement, waitForFillMs)`)
  rides the next fill inside the window too (`pendingShow`, adEngine's twin,
  consumed in `onFill`; 2026-09-24 — until then its replay and cold-start
  asks found the cache empty by definition: evicted overnight, never filled
  at init) — so all three paths honour `waitForFillMs`, and all three drop
  the pending wait on `ads.cancelPendingFillWait()`.
- Analytics: `resume_replay { ad: shown|skipped|cancelled, away_s }`.

### Consent (UMP / GDPR) — what the code guarantees (2026-09-17)

Audit 2026-09-18: a held iOS ad stack (`adsHeldForConsent`) is released by
`releaseConsentHold()` from TWO places — the foreground retry (which now runs
for a held stack even when the info update had succeeded) and a continuation
on the UNBOUNDED form promise, so a form answered after its 90 s bound starts
ads without waiting for a foreground. Before that, a slow reader on a long EEA
form meant zero iOS ads for the session.

Owner, from the EEA: "the GDPR sheet felt skipped by code", plus "iOS ads
crash the app before they finish". Crashlytics (iOS, 90 days, all event
types) shows NO crash on 1.6.2 (32) — 100% crash-free sessions — so the ad
deaths are jetsam / watchdog terminations Crashlytics cannot see. Rules now:
- **Order on iOS is unchanged and load-bearing**: UMP info update → consent
  form if required → ATT → SDK init (two App Review rejections behind it,
  see the comments in App.tsx / ads.ts).
- **A failed / timed-out info update is not "no consent needed."**
  `umpInfoFailed` is set and `retryUmpConsentIfNeeded()` runs on EVERY
  foreground (from `adsOnForeground`): info update again, form if owed.
  Before, a slow first launch (15 s bound) skipped the form for the whole
  session and showed it on a later launch AFTER ATT — the "skipped by code"
  optics.
- **iOS requests no ads until `canRequestAds`** (`consentAllowsAds()`):
  initAds stops before `initialize()` (`adsHeldForConsent`,
  `ads_held_for_consent` event) and the retry starts `startAdStack()` once
  consent allows. Outside consent regions the first successful info update
  says NOT_REQUIRED and nothing changes. **Android keeps the owner's
  parallel-UMP trade-off** (ad-request spec v1.0) — no gate there.
- `ump_consent { status, can_request, privacy_options, info_failed }` is
  logged after every info update, so the real-world consent picture is in
  Firebase, not guessed.
- **Privacy options entry** (Google's EU consent policy): Profile → Account
  shows "Privacy options" (`profile.account.privacyOptions`) only while the
  SDK reports `privacyOptionsRequirementStatus === 'REQUIRED'`; it reopens
  the consent form (`showPrivacyOptionsForm`).
- **Ad watchdog** (`services/adWatchdog.ts`, `__tests__/adWatchdog.test.ts`):
  `setInterstitialVisible(true, placement)` — every show site passes its
  placement — stamps `ads:interstitialUp:v1` to disk and the Crashlytics key
  `ad_up`; close clears both. `checkAdDeathOnLaunch()` (initAds, before any
  ad can show) turns a stamp found at launch into `ad_show_died { placement,
  age_s, platform }` + a Crashlytics non-fatal. That is the instrument for
  the owner's iOS report; a force-quit under an ad counts too (its age tells).
- Permissions at first run, for the record: iOS UMP → ATT at app root as
  soon as the UI is interactive; notifications at onboarding step `notify`
  (`requestPermissionAndEnableDefaults`); photos on demand. There is no
  "Wi-Fi" permission on iOS outside mainland China, where the system shows
  its own Wireless Data dialog on the first request.
Read `age_s` before reading the count: an Android `app_open` that backgrounds
the app pauses JS timers, so the 45 s failsafe does not run and an OS kill
hours later still reports `ad_show_died` with a large age — that is not a
process dying under an ad.

### Settled — do not re-open
- The `app_open` hot-start interstitial **stays**. Audits will keep flagging it under
  Play's Disruptive Ads policy. The risk is understood and accepted.
- `quiz_retry` is **uncapped**. More wrong answers is *meant* to mean more impressions.
  No per-visit, no per-day cap.
- The 400 ms delay before `quiz_retry` is **not** a frequency control — it stops a
  double-tap landing on the creative (invalid-traffic risk to the AdMob account).
  Its timer is cancelled on unmount AND in `goHome` / `goCollection` (review
  2026-09-24): the route is a fullScreenModal that stays mounted through its
  320 ms slide-away, so a retry then X / BACK inside 400 ms presented from a
  dismissing modal (iOS: a phantom impression and a burned 60 s slot; Android:
  an ad over the home screen with no tap behind it).
- **Live ad units ship in dev builds too.** Debug devices must be registered as AdMob
  test devices instead. Do not add a `__DEV__` gate.

### Android engine (spec v1.0)
3 regions × 2 user layers, 78 unit ids verified byte-for-byte against the spec appendix:
US `splash_2…25` ($40–500 step 20), T2 `splash_27…50` ($15–130 step 5), WW `ww_2…25`
($8–54 step 2). A resident 1 s pump keeps a 2-slot cache warm; show priority is by
floor, no-floor last.
- Floors are **eCPM**; per-impression revenue is stored as **raw USD** and multiplied by
  1000 at compare time.
- T2 nets are asymmetric on purpose: new-user net = `splash_0`, ladder no-floor = `ww_0`.
- Per-unit cadence + per-day breakers; **network errors never strike** a unit.
- `ad_impression_custom` logs value only when the `paid` callback delivers it. The value
  arrives as a **number** on both platforms (Android `1e-6 * getValueMicros()`).
- **First-ad value exclusion (owner 2026-08-13).** The install's first-ever SHOWN
  interstitial fires `ad_impression_custom` **without** value/currency/precision
  (`value_omitted: 'first_open_ad'` instead) — this is the buy-side event Google Ads
  tracks, and day-0 first-ad revenue must contribute zero to value bidding. Only this
  event is affected: the reserved `ad_impression`, `Total_Ads_Revenue_001`, the AdLTV
  tiers and the ladder's own bookkeeping all still see the real money. The latch
  (`adEngine:firstAd:v1`) burns at SHOW time so a lost PAID can never shift the
  suppression onto a later ad. Full rationale at FIRST-AD VALUE EXCLUSION in
  `adEngine.ts`.
- Never parse a localised number string — decimal separators differ by region (pt-BR).
- iOS is untouched by this engine.

**v1.1 — the explore layer + price comparison (owner 2026-10-02: "高价值广告上探只有一次和一层… 去往更高一层的 ecpm 上探，然后做好比价逻辑").**
v1.0 explored upward only through the primary (lowest tier ≥ avg(last 2) × 1.3,
30 s, 6 strikes → out for the day) and, for new users, one fixed probe unit
(20 s, 3 strikes → out for the day). Now a ladder user also requests the
**explore tier = one rung above the primary** (`adLadders.pickExplore`: same
ladder; T2/WW at their cap borrow the US ladder upward; US stops at splash_25)
on the probe cadence (20 s). Three real no-fills **cool it down** (5 → 15 → 45
→ 60 min for the day's 1st/2nd/3rd/later strike-outs, reset at midnight) — never
the day, so the rung above is asked again later. **比价**: an explore fill is
shown first (priority by floor, unchanged), and the explore tier is **promoted
to primary** by `planLayers` once `adTierStats` (per-unit window of the last 10
real outcomes, session memory, reset at midnight; network errors are not
outcomes) shows ≥ 4 outcomes with a fill rate ≥ 50 % — one rung per plan, so a
steady filler climbs one tier per ~80 s and one lucky impression moves nothing;
when the tier stops filling the plan falls back to the formula primary on the
next cycle, and the 6-strike day breaker still guards the primary. The
secondary, the nets and the new-user layers are untouched. Events: `ad_request`
gains kind `explore`, `ad_breaker` kind `explore` carries `cooldown_min`, and
`ad_tier_promote { from, to, floor, rate, n }` fires once per promotion. Tests:
`__tests__/adLadders.test.ts` (explore + promotion), `__tests__/adTierStats.test.ts`.

Three more owner rules the same day ("eCPM 第一天展示多了会衰减，第二天恢复一些…
保底的广告单元也需要同时请求比价… 不可以按顺序连续请求三层"):
- **Day-start anchor.** `adValueStore` now keeps `dayYmd` / `dayValues` /
  `prevDayPeak` (the best impression of the last completed day with impressions;
  an idle day never zeroes it). At the local day roll the engine arms a 30-min
  window in which the explore tier is `pickExploreAt(region, primary, prevDayPeak
  × 1000 × DAY_START_MULT)` — `DAY_START_MULT` 1.5, the top of the owner's
  1.3–1.5 — i.e. the lowest tier at or above that anchor (local ladder, then the
  US ladder above the cap), several rungs above the primary when yesterday's
  peak says so. The PRIMARY keeps the ×1.3 formula (locked v1.0 decision) so a
  day never starts with the primary dead. The anchor settles on the first fate
  of that unit — `ad_day_anchor { unit, result: fill | cooldown | promoted |
  expired }` — and exploration returns to the rung above the primary.
- **The net is always in the comparison.** The ladder's no-floor unit is now
  requested whenever it is not cached (it was cache-0 only): it sits in the
  2-slot cache as the floor of the price comparison and any floored fill evicts
  it (priority by floor, unchanged). New-user nets were always-on already.
- **Anti-waterfall order.** A clean 100 → 80 → 60 sequence reads as a multi-call
  waterfall to Google and gets throttled: every layer's gap is jittered ±25 %
  (`GAP_JITTER`), the due requests of a cycle go out in RANDOM order, and the
  secondary follows the primary's first send by a random 3–6 s (the ≥ 3 s rule
  stands; only the fixed 3 is gone). Breakers, strike counts and cadences are
  otherwise unchanged.

### Order of operations
Per-platform in `App.tsx`, and the iOS order is load-bearing — TWO App Review
rejections define it:

- **iOS: UMP (GDPR form) → ATT → initAds**, all at app root.
  5.1.1(iv) (2026-08-26, reviewed 1.4.2(28)) rejected the previous
  ATT-then-GDPR order — a user who tapped "Ask App Not to Track" then saw the
  UMP sheet as "asking to track again"; Apple: GDPR-before-ATT needs no wording
  change. And 5.1.2(i) (2026-07-17) rejected ATT being buried inside initAds'
  lazy path — so ATT stays at root, sequenced behind ONLY the bounded UMP
  one-shot (`ensureUmpConsentGathered`, form bound 90s — human-scale, because a
  network-scale bound would pop ATT OVER a slow reader's GDPR form and recreate
  the violation). Do not reorder either way.
- **Android: `ensureAttRequested()` no-ops** → the cold-start/day-0 stagger
  timers → initAds; UMP runs in parallel inside initAds (ad-request spec v1.0).

The US floor ladder is gated `region === 'US' && !__DEV__`.

### Nothing heavy and native runs during the cold start
Play ANR on 1.2.0 (realme Note 70 / Android 15, *Input dispatching timed out — no
focused window*): `initIap()` at launch made **expo-iap build its native
OpenIapModule synchronously on the MAIN THREAD** (`SynchronizedLazyImpl.getValue` →
`OpenIapModule.<init>` under `Handler.handleCallback`), standing up the Play
BillingClient and binding to the Play Store service. On a slow device that blew the
5 s input-dispatch budget before the first frame had focus.

- **`InteractionManager.runAfterInteractions` is not protection.** It waits for JS
  interaction handles; a native module that hops to the main thread afterwards is
  entirely outside it. Everything in that block at startup — ads, IAP, anything
  new — has to be judged on what it does natively, not on where it sits in JS.
- IAP now initializes **10 s after the launch overlay dismisses**, which also clears
  the onboarding questionnaire (a first-run user is tapping through it right after
  the overlay, and a Billing bind under her finger is the same ANR with focus).
- The launch pass could not simply be deleted: it drains purchases completed while
  the app was dead and `finishTransaction()`s them, and **Play refunds an
  unacknowledged purchase after 3 days**. It also re-grants the entitlement when
  AsyncStorage was cleared. Nothing at startup needs it — the ad-free flag comes
  from AsyncStorage, and both paywalls call the idempotent `initIap()` themselves.

---

## 6. Quiz

**Analytics never fire inside a state updater (review 2026-09-24).** An updater
may be replayed (StrictMode, a rebase) and a `logEvent` in it double-counts. The
four that still did (`quiz_set_start`, `quiz_retry_round`,
`quiz_session_dropped_bank_drift`, `quiz_draw_earned`) now stage by KEY into
`stagedEvents` (idempotent — a replay overwrites the same entry) and a drain
effect keyed on `[session, cards]` sends each once the state it describes has
committed; `card_collect` / `card_like` log outside their updaters.

**Files** — `src/screens/QuizChallengeScreen.tsx` (the full screen),
`src/components/home/QuizChallengeCard.tsx` (the preview card),
`src/components/quiz/*` (shared pieces), `src/state/QuizContext.tsx` +
`quizSession.ts` / `quizProgress.ts` / `quizHistory.ts` / `quizLifecycle.ts`,
`src/services/quizSets.ts`. Bank: `quiz.everlandapps.com/v1/quiz-<lang>.json`.

### Rules
- **iOS: never present an interstitial from a screen you are about to
  dismiss (2026-09-24).** react-native-google-mobile-ads presents from the
  TOPMOST presented view controller, and every `presentation:
  'fullScreenModal'` screen (PrayerFlow, GospelPsalm, Quiz, PuzzleCollection,
  CardCollection, RemoveAds, AddWidget, PlanDayDone) is one. Dismissing it
  (popToTop / goBack / replace) takes the ad down with it — the gospel_end
  ad opened and died in the same instant, which is exactly the "ad not
  fully shown" pattern AdMob polices. A call site that leaves a screen uses
  `showInterstitialAfterNavigation` (navigate first, present ~500 ms later,
  after the 320 ms slide; immediate on Android). `prayer_end` and
  `quiz_retry` stay immediate because their screen stays put under the ad.
  `show()` rejections now clear the visible flag (`settleShow`) instead of
  leaving the launch replay waiting on the 45 s failsafe.
- **`logEvent` never inside a state updater** (the `finish` rule, applied to
  `drawCard` / `likeCard` 2026-09-24): a rebase or StrictMode replay double-counts.
  Decide from the render's state, log once, then set — the updater keeps only its
  own guard. `open` / `retry` / `reconcileSession` / the draw grant still log
  inside theirs.
- `SET_SIZE = 5` questions per set, `DAILY_SET_LIMIT = 10` sets per day (owner
  2026-08-14, was 3: play volume outranks pacing — a maxed-out user now burns the
  130-set bank in 13 days instead of 43 and earns up to 3⅓ card draws a day; the
  trade-off table lives at the constant's declaration). A live session always beats
  the cap — refusing it would strand her on a half-answered screen.
- `TILES_PER_PAINTING = 4`; a mystery card every `MYSTERY_EVERY = 3` sets.
- **Never reveal the correct answer after a wrong pick** (owner). Tinting it green
  handed her the answer before the retry round could ask again. Only the picked option
  is coloured; `tried` beats every other state so an option ruled out in an earlier
  round stays greyed.
- **No "Next question" button.** `useAutoAdvance` holds the reveal
  `REVEAL_HOLD_MS = 2000` and moves on by itself.
- The home card is a **preview, not a second quiz** (owner 2026-08-09): any option tap
  calls `startAndPick(i)` — one update, because `open()` then `pick()` answers into a
  session that does not exist yet and the tap is swallowed — and then hands off to the
  full screen, which owns the reveal, the verdict, the remaining questions, the summary,
  the retry round, the puzzle tile and the mystery draw.
- The card renders **nothing** until the bank has landed (a device that has never been
  online genuinely has no questions), and retires itself when every question has been
  served — except while a mystery draw is owed, since the full screen is the only route
  to that overlay.
- The card owns its own outer spacing, so "hidden" really means zero height.
- **Puzzle art never gives up on one fetch** (owner 2026-09-13: the painting sat
  blank on the phone while the same file saved fine). All 33 paintings live at
  `quiz.everlandapps.com/v1/art/{full,thumb}/<id>.jpg` — probed 66/66 present,
  no user-agent or bot rules in the way; what fails is the single request RN's
  `<Image>` makes on a cold proxy/edge miss, and `PuzzleBoard`'s `failed` then
  stuck until the next painting. `components/shared/ResilientImage` (board probe
  + board art, collection thumbs + detail) retries 1.2 s / 3.5 s / 8 s, once more
  on foreground, cache-busting `?retry=` from the third try; `failed` now means
  every attempt was spent. And `PrefetchManager` wave C warms the painting in
  progress + the next one (full + thumb, ~200 KB each) 2.6 s after the secondary
  wave and again whenever a painting is finished, so the reward board is
  normally served from cache. Ads are not the yardstick: the ad SDK retries and
  caches on its own; our images had neither until now.

### Puzzle paintings are files on disk, not <Image> fetches (2026-09-16)

- Owner report (twice): the painting stays blank in the app while the very same
  file saves fine. RN's Android image pipeline is a black box we cannot retry
  into; expo-file-system downloads (loading photos, prayer backgrounds) work on
  the same phone. So `services/puzzleArtCache.ts` mirrors each painting into
  `Paths.cache/puzzle-art/<full|thumb>/<id>.jpg` with the verified download
  (`services/verifiedDownload.ts` — `.part` → byte count → move, shared with
  the backgrounds), and every painting surface reads through
  `hooks/useArtSource(art, kind)`: bundled first painting → cached file:// →
  CDN URL only while the download is still landing (then the source flips to
  the file; PuzzleBoard resets its failed/loaded flags on that flip, keyed on
  the source, not just the painting). `PrefetchManager` wave C warms both
  sizes of the painting in progress + the next one ~2.6 s after the home
  screen is up; `components/quiz/ArtThumbImage` is the list-row form. Nothing
  is pruned (33 × ~230 KB). `ResilientImage` stays as the CDN-path retry.
  RN `Image.prefetch` is no longer used for paintings.

### The mystery-earn ceremony (owner 2026-08-14)
The set that fills the bar no longer jumps to the "unlocked" pill. Sequence, ≈3 s felt:
the bar animates its LAST step (2/3 → full, the same 0.9 s fill the other sets show;
`justEarned` + un-incremented `completedSets` on `MysteryRewardBar`) → the fill's
completion edge stops the gift's shake (`onFillDone`, reanimated callback +
watchdog) → `MysteryGiftBurst` swells a centre-screen copy to **half the screen
width** with a 12-wedge GOLD ray burst and burns out (~1.5 s) → the pill lands in the
bar's place. The burst layer is `pointerEvents: none` — Continue stays tappable the
whole time, so the ceremony is skippable by simply moving on. Reduce-motion collapses
to the old instant pill. The four cards still arrive after Continue (the draw grant
lands in `finish()`; opening the spread before the commit would break pendingDraw's
force-quit recovery).

### Current styling
- **Home card geometry −30% (owner 2026-09-29: "太占上下屏幕空间")**: card padding
  25/26 → 14/14, bar 7.2 → 6 with marginTop 14 → 10, status 14 → 13 with
  marginTop 10 → 6, question 15.5/23 → 15/21 with margins 16/18 → 10/10, and the
  options in `QuizOptionButton compact` — 40-pt rows (8 + 24 + 8) 8 pt apart
  instead of 58-pt rows 11 apart, label 16.5/24. A two-line question runs ≈338 pt
  instead of ≈470 (−28%); nothing was removed, every option is still a
  full-width tap target. The full screen never passes `compact`.
- Question **19 / lineHeight 30** on the full screen, **17.1 / 27** on the card (owner
  −10 % there, 2026-08-09), +3 px left inset on both.
- Options carry a **1 px `INK_10` hairline and NO shadow** (reversed 2026-08-09: the
  shadow was too faint to read as an edge on the white card, so the options looked like
  floating text). The answered states paint the border with their fill so no seam shows,
  and `tried` clears it rather than clearing a shadow. `tried`'s *disabling* belongs to
  the CALLER, not to `QuizOptionButton` — the card passes `disabled={false}` so every
  option can hand off, and folding `tried` in from the inside made a greyed option on a
  retry round a tap that did nothing at all.
- Options slide in from the right, 0.1 s stagger, 0.5 s total, mount-keyed
  `round:position` so a retry replays it. Shared values with a handback (§3).
- Segment bar directly under the title, height **7.2** on the card (+20 %, owner
  2026-08-09), 6 elsewhere. Never give the track a `width: '100%'`.
- The compact "See results" state is **a plain View card with two SIBLING targets** — a
  `Pressable` on the header row and another on the CTA — never one card-wide touchable.
  The owner reported that a card-wide target did nothing; the small-header shape is the
  one configuration he demonstrated working. A first fix blamed nesting a
  TouchableOpacity's legacy Animated view inside TabSection's Reanimated one; that theory
  is wrong (`useTabFocusEntrance` hands the view back to plain RN on BLUR, and there is
  no `freezeOnBlur`, so the compact layout commits un-owned), and it is recorded here so
  nobody re-derives it.
- Verdict: +20 % bold, floats up 30 px over 0.4 s, rendered **below** the options so the
  card grows downward and nothing she is looking at moves.
- Results screen: no level title, no top bar, no medal ring, no score line, no
  "Level N complete". Keeps "PUZZLE PIECE UNLOCKED", the board at 15 dp side margins
  with **dashed** seams (`strokeDasharray="7 7"`), locked quarters showing the art
  through a wash plus a solid lock, the mystery bar with an in-fill count, and a single
  "Next Level" button.

---

## 6b. Explore search (Plan tab)

**Files** — `src/services/planSearch.ts` (pure, unit-tested),
`src/components/plan/PlanSearchField.tsx`, `src/components/plan/PlanSearchResults.tsx`,
wired in `src/screens/PlanScreen.tsx`. Tests: `__tests__/planSearch.test.ts`.

### Shape (owner 2026-08-09)
A **persistent field** at the top of the Explore segment — not a magnifier, not an
overlay. Field unfocused and empty → the normal browse layout. **Focused and empty** →
the 12 suggestion chips + all 5 categories. **Query** → results. The field scrolls with
the page, because this screen pins nothing (restructuring it would move the plan guide's
spotlight anchors).

### What it is for, and what it refuses
Search serves two jobs: finding a plan by name, and finding a topic. The mood row covers
9 emotions (31 plans); **the other 82 have no keyword entry point at all** — that is the
feature's real value. It deliberately has **no duration or length filter**: 107 of 113
plans are 3–7 days and `minutes` is only ever 7 or 8, so a length filter returns either
almost everything or the 6 outliers. That is a content-shape fact, not a UI gap.

### Matching
Five weighted fields: `title 6`, `topic 4` (the app's own localized section + sub-tab
label), `chip 3` (the localized onboarding topics a plan answers to, via the inverted
`TOPIC_TAGS`), `desc 2`, `slug 1`. Score desc, ties by the personalized curation order.
- `foldText` = NFD + strip combining marks + lowercase. `oracion` ≡ `oración`.
- **CJK is not tokenized** — substring, and `minQueryLen` is **1** for CJK/Kana/Hangul.
  `bibleService.ts`'s blanket `q.length < 2` is the bug not to repeat.
- **Latin queries of ≤ 3 chars must match at a word start.** German "Ehe" (marriage) as a
  raw substring matched 37 of 113 plans (it hides inside *geschehen*, *verstehen*,
  *Beziehungen*) — our own chip was promising a topic and delivering spelling accidents.
  At 4+ chars mid-word matching is an asset (it is how "Angst" finds *Zukunftsangst*).
- The `chip` field is why a word the catalog never uses still works: nothing says
  "sleep", but `TOPIC_TAGS.sleep` points at anxiety-fear / weariness-burnout / soul-care.
- `isSearchable()` is the ONE predicate the view and the analytics both use, so a single
  Latin letter neither flashes "no results" nor logs a failed search.
- Deliberately **not** indexed: `primaryLabel` / `secondaryLabel` (drifted CDN strings —
  17 distinct primary labels for 5 sections), `id`, `duration`, `minutes`.
- No fuzzy matching in v1. Measured: the real failure mode is *vocabulary*, not spelling,
  and the chip field fixes that properly. `plan_search_no_results` will say whether typos
  matter before we spend anything on them.

### Two screen-specific hazards (both handled — do not undo)
1. **`plan` IS in `TAB_ROUTES`** (`promptSurface.ts`), so a nudge can paint over a live
   search field with the keyboard up. PlanScreen holds `useSheetSurface(searchActive)`.
2. **The plan guide burns its once-ever flag on display**, and its step-3 anchor is the
   mood row — which results would unmount. While `guide.stage !== 'idle'` the field is
   disabled and any query is cleared.
Also: the page `ScrollView` needs `keyboardShouldPersistTaps="handled"`, or the first tap
on a chip is swallowed as a keyboard dismissal and the blur unmounts what she was
reaching for.

### The keyboard rules (all three exist because of a real failure mode)
`sheetDepth` in `promptSurface.ts` is a **global counter**, and PlanScreen — unlike every
other `useSheetSurface` caller — **never unmounts**. So the hold must be bounded by an
actual keyboard session:
1. Gate on **`searchFocused && useIsFocused()`**, never on "has text". Leaving a word in
   the field or switching tabs while focused would otherwise hold the count for the rest
   of the session and silence *every* blocking prompt in the app.
2. Every exit goes through **one `blurSearch()`**: `blur()` **before**
   `Keyboard.dismiss()`. A bare `Keyboard.dismiss()` hides the keyboard on Android while
   the input keeps focus, so `onBlur` never fires and the flag stops matching reality.
3. **Switching segments unmounts the field**, and React Native does not reliably fire
   `onBlur` for a TextInput unmounted while focused — so the tab change calls
   `blurSearch()` explicitly.
Android hardware back leaves search before it leaves the screen (`BackHandler`, armed only
while searching). Note `edgeToEdgeEnabled: true`: the window does not resize for the
keyboard, so the field is at the TOP of the body on purpose and the results scroll under
the keyboard. No `KeyboardAvoidingView` — this repo has found it unreliable on Android.

### Behaviour details
180 ms debounce (not for the main thread — 113 bundled objects is sub-millisecond — but
to stop the list flickering mid-word). Results capped at 30 rows + "show all N", because
each row mounts a `PlanCover` that hits the CDN. The query **survives a re-focus** on
purpose: search → open a plan → back should not lose it. A result tap dismisses the
keyboard and warms `loadPlan(slug)` so the detail screen renders from cache.
No-results shows the chips and categories, so a dead end becomes a way to browse.

### Analytics (owner chose full funnel with the search term)
`plan_search_open` · `search` (`search_term` truncated to 100, `content_type`, `lang`,
`result_count`) · **`plan_search_no_results`** — the only channel through which "she keeps
looking for X and we don't have it" reaches us · `select_item` (with `rank`, so clustered
low ranks mean the weights are wrong) · `plan_search_suggestion_tap`. One event per
*settled* query, deduped — never per keystroke.

---

## 7. Guides & spotlight tours

**Files** — `src/components/shared/SpotlightCoach.tsx` (the shared overlay),
`src/state/FirstRunTourContext.tsx` (+ `measureRefInWindow`),
`streakGuide.ts` / `StreakGuideContext.tsx` / `StreakGuideHost.tsx` / `…Trigger.tsx`,
`planGuide.ts` / `PlanGuideContext.tsx` / `PlanGuideHost.tsx` / `…Trigger.tsx` /
`PlanGuideSelfTrigger.tsx`,
`bibleGuide.ts` / `BibleGuideContext.tsx` / `BibleGuideHost.tsx` / `BibleGuideTrigger.tsx`,
`lexiconGuide.ts` / `LexiconGuideContext.tsx` / `LexiconGuideHost.tsx` / `LexiconGuideTrigger.tsx`.

### SpotlightCoach — the pattern every guide uses
No `Modal`. Shared values, not `entering`. Own-root normalisation for the measure
(§2). A **confirming re-measure at 650 ms plus a snap**, because the anchor can still be
laying out. Children render only once `target != null`. `BackHandler` bound only while
visible. A **30 s watchdog** that bypasses the leaving latch, and an **exactly-once**
exit. Tunables live at the top of the file (`SCRIM_ALPHA 0.72`, `TIP_MAX_W 300`, …).

### Stage machines
Both guides keep a **synchronous `stageRef` mirror** and flip the stage *before*
navigating — the focus-loss dismissal only fires on the step it belongs to, so the
guide can never kill its own hand-off. Both **burn their once-flag on display**, so a
crash mid-guide cannot loop it, and both re-check that flag inside `begin()` because a
trigger can remount while the slot is still granted.

### Rookie streak guide (2 steps)
Fires when a user who has **never** lit a full day (`totalComplete === 0`) has completed
**exactly one** of today's prayers. At most once per calendar day; retires for good the
day she completes both. Final CTA follows `streakScenario()`:
`nightLater` → "Come back tonight" (before 18:00), `startNight` / `startMorning` →
start that prayer.

### Plan-discovery guide (once ever)
- `home` entry — never opened the Plan tab, the prayer CTA has gone quiet (`ctaQuiet`),
  tour behind her. **3 steps**: Plan tab icon → Explore pill → the how-are-you-feeling
  row, CTA "Start Exploring".
- `self` entry — she found the Plan tab herself: **2 steps** from the Explore pill.
- Each step renders only over its own focused screen. Four parties are wired together
  (PrayerScreen, TabBar, PlanScreen, host) — see the header comment in
  `PlanGuideContext.tsx` before changing any of them.

### Bible-reader guide (once ever, 5 steps) — owner 2026-08-09
Fires on her **first ever visit to the Bible tab**, whenever that is: day 0 or day 30.
Deliberately **no day or engagement gate** — a woman who finds the reader on day 3 needs
it more, not less. Gated only on the once-flag and on the chapter having verses, because
four of the five anchors live in or below the verse list and step 5's CTA is not rendered
at all without them; starting against a spinner would bail out through `onUnmeasurable`
and burn the once-flag on a tour she never saw.

Steps, in screen order: header tools (search / bookmark / **T**) → book menu → narration
FAB → the real verse toolbar → Mark-as-Complete.

Three things here are new machinery, not just new copy:

- **`interactiveHole` on SpotlightCoach.** The books step invites her to tap the button
  it highlights, so the single full-screen shield becomes **four bands around the hole**.
  Highlighting a control that then swallows her tap is the dead-tap failure in §2, and it
  is worse inside a tutorial. The bands come from the settled `target`, not the animated
  shared values, so during the close-in the touch hole is *smaller* than the visible one —
  erring that way is deliberate. Any step that turns this on **must** own what the exposed
  control opens: it will paint over the overlay.
- **The drawer closing IS the books step succeeding.** She used the control; re-explaining
  it would be insulting. `bibleGuideAfterDrawer()` returns the next step for `books` and
  `null` for every other stage — the audio player's queue button opens the same drawer, and
  she can open it before the tour ever starts. The transition runs **outside** the
  `setState` updater against a ref mirror; inside it, a double-invoked updater would log
  twice and re-enter the step.
- **Two screen effects the guide drives.** Step 4 opens the *real* toolbar on verse 1
  rather than describing it — `openVerseToolbar()` was split out of `handleVerseTap` for
  this, because tapping an already-selected verse would *close* it. It scrolls to the top
  first and selects only after that settles: `onReaderScroll` clears the selection on any
  scroll, so selecting first would wipe the toolbar in the same beat. Step 5 rides the
  chapter down with `scrollToEnd`. Both wait (≤1.2 s) for verses first, since step 2 may
  have left the reader re-fetching a book she just switched to.

Step 5's hole is **not** interactive on purpose: its anchor marks the chapter read, and a
tour that teaches a button must not press it for her.

Copy rule: **every bolded span names a real control, and each language must reuse that
control's own label character for character** (`verseToolbar.*`, `bibleReader.markComplete`),
with **T** kept as the Latin letter everywhere — it is what is printed on the button. The
translator notes in `sourceCatalog.ts` say so; a guide that calls a button something the
button doesn't say is worse than no guide.

Spotlight alignment is the thing the owner checks first. Measure the anchor, not a
guess; re-measure after any scroll or segment switch the guide itself triggers.
Four rules hard-won on 2026-08-14 (PT screenshots: a hole a status-bar height below
the header icons; a bubble ridden off the top of the screen; and the worst — a fully
armed scrim with hole AND bubble both off-screen, an unescapable black screen):
- **SpotlightCoach settles FIRST, arms SECOND.** The hole does not exist until two
  consecutive samples (280 ms apart) agree within 1 px — screens measure mid-motion
  constantly (TabSection entrances, guide-driven scrolls). Until then the root has no
  children and every touch goes to the ordinary app. ~14 samples, then
  `onUnmeasurable` — never a trap.
- **An off-viewport anchor is treated exactly like an unmeasurable one.** The Bible
  guide's final step measures a button mid-`scrollToEnd`; accepting its
  below-the-screen rect armed the shield with nothing visible to tap. In-viewport is
  part of the acceptance test, in acquisition AND in the drift sampler.
- **After arming, drift is corrected by settling, not by clock** (covers reflows and
  foreground returns): re-measure every 300 ms, snap once when two samples agree,
  10-sample quiet cap. Never snap onto a moving anchor — that is the "bubble jitters
  in place" bug.
- **The bubble picks the side that FITS and is clamped into the safe viewport** —
  `Pular`/skip must be reachable on every language length and every anchor position.
  Reachable-but-overlapping beats perfectly-spaced-but-off-screen.

**A reveal that scrolls an anchor into place must VERIFY the arrival** (measure →
scroll the remaining delta → wait for the animated scroll to land → re-check, only
returning in-band), not fire one scroll and resolve on faith — clamps, late mounts
and language-length reflows all leave a single blind scroll short. `revealMood` in
PlanScreen is the reference implementation.

### Lexicon guide (popup → spotlight, three reminders; sheet callout twice) — owner 2026-09-18 / 2026-10-02
The long-press behind the KJV word study (§11c) is invisible until someone
says so — one reader in 1,209 opened it in the week of 2026-09-25. Rules in
`state/lexiconGuide.ts`; the stage machine is `LexiconGuideContext`, the slot
`LexiconGuideTrigger` (hosted by BibleScreen, `surfaceRoutes: ['bible']`,
`ignoresBudget`, priority 41), the overlay `LexiconGuideHost` (root-mounted:
the popup, then the spotlight), and the sheet callout lives in `LexiconSheet`.

- **Step 0 — the popup** (owner 2026-10-02): a `PromoCard` (the open-book
  art, eyebrow "Word study", "Every word has a story", **Show me** / Not now)
  on the reader. **Cadence** (`lexiconGuideDue`, jest): offered to anyone who
  has never opened the word study — the first eligible visit, again the NEXT
  CALENDAR DAY if she still has not long-pressed on her own, again seven days
  after that; three in all, then silence. `shows[]` holds the display stamps;
  the show burns when the card paints (`notePopupShown`), which is also the
  guide's `lexicon_guide_start`; Not now / back end it (`lexicon_guide_end
  {how, at_step}` — only a started guide ends with an event). A pre-cadence
  record (`wordShown`) counts as that many shows long ago. "Show me" →

- **Step 1 — the spotlight** (`lexicon_guide_step {step:'word'}`). SpotlightCoach with an **interactive hole over
  the first verse**; the word it names is marked in rose inside the verse
  (`TaggedVerseText highlightIndex` — colour + underline only, no weight
  change, so the measured row never reflows). `pickGuideWord` takes the first
  content word (not H853 / G3588) of three or more letters in the first tagged
  verse among the top three rows; a phrase like "In the beginning" is the
  fallback. One button, "Got it". The spotlight costs nothing extra — the
  popup already burned the show; `begin()` spends only the session's one
  attempt. An anchor that never settles bails through `onUnmeasurable` (the
  old hint toast as the fallback); after arming, the 30 s watchdog is
  reported as `timeout`, not as unmeasurable (no fallback toast).
  **The long-press IS the step succeeding**:
  `onWordLongPress` calls `noteSheetOpened()`, which ends the step and records
  `longPressed` — and the sheet (a Modal) paints over the overlay anyway. A
  plain tap in the hole opens the verse toolbar UNDER the scrim, so BibleScreen
  ends the step on `selVerse`, and likewise on the drawer, the player, the
  search overlay, the font menu, narration starting, a one-shot focus, a
  chapter change, a scroll of more than 6 px (a drag inside the hole scrolls
  the chapter) or leaving the tab. `onUnmeasurable` before arming → the old
  hint toast (`lexicon.hint`) as the fallback.
- **Step 2 — the sheet callout.** A rose-wash box above the word card, counted
  once per opening and only once the card is on screen; latched per opening so
  reaching the cap does not remove a callout she is reading. "Got it" →
  `acknowledged` and the whole guide retires.
- **Gating.** The popup needs: a target word, the reader tour idle AND already
  seen (never both tours in one visit — the trigger also remembers the reader
  tour running this session), at most one ATTEMPT per app session (module-level
  flag, survives a provider remount), nothing up on the reader (`blocked` =
  drawer / player / search / font menu / verse toolbar / sheet / narration
  playing / a one-shot focus — the last two scroll the first verse away),
  1.5 s of settle after the tagged chapter lands, and the cadence above
  (`lexiconGuideWordEligible(persisted, ctx, Date.now())`).
  Storage writes wait for hydration (a long-press in the first few hundred
  milliseconds must not persist the "fully seen" placeholder). It never shows to a user who has already
  long-pressed on her own. Step 2 needs `sheetShown < 2` and not acknowledged.
  Counters burn on display; an unreadable record behaves as fully seen.
- `begin()` returns false when its own re-check refuses; the trigger hands the
  slot back at once, and likewise when a grant lands on a frame where the
  reader has just stopped being eligible (a granted slot with nothing on screen
  is the dead-code failure BibleGuideTrigger's comment describes).

### Prayer-journal guide (1 step, once ever) — owner 2026-09-28
The home tab's **"My Prayers" card** (`components/home/PrayerJournalCard`,
right under Today's mood — the same 90-pt row anatomy, her most recently
touched prayer or the invitation, never a count) gets one spotlight. Rules in
`state/prayerJournalGuide.ts`, the stage machine `PrayerJournalGuideContext`,
the slot `PrayerJournalGuideTrigger` (hosted by PrayerScreen, `ignoresBudget`,
priority 42), the overlay `PrayerJournalGuideHost` (root-mounted).

- **When.** One rule for both audiences: `!done && everPrayed`
  (`PrayerContext.everPrayed`). A NEW user therefore meets it the first time
  she is back on the home screen after her **first completed prayer flow** —
  never inside the day-one flood (owner: "否则新用户的引导太多了"); a user
  updating into this build has prayed before, so it fires on her **first home
  visit**. The trigger waits `PRAYER_JOURNAL_GUIDE_SETTLE_MS` (900 ms) after
  focus, so the TabSection entrances have landed and the ask is never on the
  heels of the flow's own exit. The streak guide the same first prayer lights
  is ranked above it (35 vs 42) — it teaches first, this one takes the next
  opening.
- **Reveal, then arm.** `begin()` runs PrayerScreen's scroll-into-view (the
  `revealMood` loop: measure → scroll the remaining delta → wait → re-check,
  parking the card's top at `PRAYER_JOURNAL_GUIDE_REVEAL_Y`; a clamp at the
  ceiling ends the loop after one scroll). The lifetime flag burns when the
  overlay ARMS (`onArmed` → `noteArmed`), not at `begin()` — an anchor that
  never settles costs nothing; one attempt per app session (module flag)
  keeps an unmeasurable card from looping the request. `begin()` returns
  false on its own re-check and the trigger hands the slot straight back.
- **The hole is interactive.** The card it frames opens the journal; a tap
  through the hole ends the step first (`card_tap`, so the scrim is gone
  before the push) and navigates with `from: 'home'`. The bubble's CTA
  ("Take a look") opens the journal with `from: 'guide'` after the exit; the
  quiet link is "Got it". Leaving home for any other reason ends it
  (`left_home`); the 30 s watchdog after arming is reported as `timeout`.
- **Copy.** The body bolds the card's own label through `{name}` =
  `prayerJournal.title`, so every language reuses it character for
  character. The handoff's §1 rules and §9.3 banned words apply to the card
  and the guide alike (asserted by the string-writing script).

---

## 8. Prayer flow & the weekly screen

**Files** — `src/screens/PrayerFlow.tsx`, `src/components/WeeklyProgressView.tsx`,
`src/screens/PrayerScreen.tsx` (home).

- **Straight from the questionnaire into the first prayer** (owner 2026-10-02:
  53 % of new users skipped the home tour that used to come first).
  `OnboardingContext.finish()` arms `consumeFirstPrayer()`; the home consumes
  it once on its first focus and opens `PrayerFlow { kind: prayerKindAt() }`
  after 400 ms — or, when the install's first interstitial is still up, 500 ms
  after it closes (`onInterstitialVisibility`; a modal route must never
  present under an ad, rule V). The home tour and the morning sheet wait on
  the surface gate until she is back on the home; a process death in between
  simply lands her on the home.
- **The flow's funnel**: `prayer_start {slot, is_redo, is_makeup, is_replay}`
  on mount, `prayer_page_view {page, idx}` per swipe, `prayer_complete` at
  Amen (2026-10-02 — until then only completions were visible).
- The flow is a `fullScreenModal` route; the weekly screen is an absolute-fill overlay
  *inside* it (`showWeekly`), not a route. So: no `entering`-only animations you can't
  fall back from, and anything that navigates away must decide between `navigate` and
  `replace` deliberately.
- **A programmatic pager flip can steal an in-flight tap** (shipped incident,
  2026-08-14): narration auto-advance flips page 2 → 3 with no user input, pages 2/3
  share one skeleton (caption → body → one terminal button), so a finger descending on
  "Write reflection" landed on **Amen** — which synchronously fires the `prayer_end`
  interstitial and whose effect marks the day done. Exactly the user's report: tap
  reflection → instant ad → settlement. Rules now in `PrayerFlow`:
  `advanceNarration()` is the ONE place the pager moves programmatically and it arms
  `autoFlipAtRef`; `handleAmen` ignores presses within `AUTO_FLIP_TAP_GUARD_MS` (700 ms)
  of it — Amen is the flow's only irreversible tap, so only Amen is guarded. A clip
  finishing while the reflection sheet is open **parks** the advance
  (`pendingAdvanceRef`) and flushes it on sheet close (still narrating only; toggling
  Listen off cancels it) — otherwise the next clip narrates over her typing and the
  flush recreates the same tap-steal against the sheet's bottom buttons. If you add
  another programmatic `setPage`, route it through `advanceNarration` or arm the guard
  yourself.
- Morning vs evening drives everything: palette, hero Lottie (first prayer of the day =
  growing sapling, both done = looping streak fire — the fire's end frame is empty, so
  it must loop or it looks like it vanished), headline tier, banner photo.
- "Days prayed this week" counts **days, not sessions**: morning + evening on one
  calendar day is one day.
- `showNext` (today's Gospel & Psalm outstanding) is **frozen at mount** — the screen is
  a snapshot of the session just finished, and a midnight rollover while she lingers
  used to morph Back into a NEXT card for the new day. Since 2026-09-13 it only picks
  the way-out's form (quiet "Maybe later" link vs the Back pill).
- Current layout, top to bottom (owner 2026-09-13): headline → white card (Lottie,
  "Your Nth day of prayer" line, the weekday row, the reminder CTA when reminders are
  off) → **the home screen's Gospel & Psalm section verbatim** (`GospelPsalmCards`:
  plan title over the two silk cards, either slot tappable → `replace('GospelPsalm')`)
  → **one reading plan** (`components/NextPlanCard.tsx`: her most recently read
  active plan as "Continue · Day N of M", else the top `recommendPlans` suggestion —
  same `buildReadingPlansCard` model as the home card, same silk-card family,
  `navigate('FeaturedPlanDetail')`) → **quiz card** → the way out. The 100-pt photo
  banner that used to stand in for Gospel & Psalm is gone: two styles for one plan
  on two screens drifted every time one was touched.
- Day cells are **squares** (38×38, radius 11 — at radius 13 a 38×38 box reads as a
  circle) with **bold** letters. A prayed day gets a yellow fill; a fully complete day
  shows the fire glyph, a partial day the praying hands; today additionally gets an
  accent ring.
- The quiz card here is the home card verbatim, and taps `navigate('Quiz')` — **not**
  `replace`, so backing out of the quiz returns her to the banner instead of dumping her
  home with the reading silently skipped. The Gospel & Psalm banner *does* `replace`,
  because the prayer flow is finished at that point.
- The Gospel & Psalm reader re-locks Amen on a passage swap (the midnight tick,
  the round reset): `setAtBottom(false)` + the two measurement refs sit beside
  `setSections(null)` in the fetch effect — the unlock belonged to the reading she
  had finished, and one tap credited the next day unread (review 2026-09-24).
- Home screen: the prayer CTA breathes while the slot is actionable and goes quiet
  once prayed / locked. The Daily Rhythm bar was REMOVED 2026-08-22 (code in
  `backup/2026-08-22-daily-rhythm-bar/`, never bundled); its slot is the
  **week fire strip** (`components/home/WeekFireStrip.tsx`): the current
  Sun–Sat week as date numbers — sapling final-frame (LottieView progress=1,
  static, per owner) for one prayer, flame for both, rose dashed ring for an
  untouched today. No progress animation, no tour step (the first-run tour is
  2 steps now: streak → verse). The wrapper ref in PrayerScreen doubles as the
  streak-star flight origin; QuizPromoHost's afternoon `inGap` is now
  `mDone && !eDone && hour ∈ [12,18)` — slightly wider than the old waitEvening
  (readings no longer gate it).
- **Prayer windows** (owner 2026-09-13): morning prayer is startable from
  **00:00** and stays startable all day (`inWindow = morning || hr >= 18` in
  PrayerScreen); evening opens at 18:00. The 06:00 gate and its "see past days"
  dead-zone prompt are gone — See Past Days lives only in the verse card's
  ⋯ menu now. The boundary lives ONCE in `state/prayerClock`
  (`EVENING_STARTS_HOUR` 18, `prayerKindAt`): `PrayerContext`'s initial tab,
  the widget / deep-link entry and the notification router all read it.
- **Notification taps** (`navigation/notifRoute`, pure + unit-tested, owner
  2026-10-01): the user's two reminders and the 10:00 / 21:00 verse banners
  carry `data.slot` morning | night and `data.fire` ("HH:MM"); a tap opens the
  prayer they are about FOR THE DAY THEY WERE DELIVERED — today's when
  delivered today, otherwise a make-up of that day (`PrayerFlow { kind, day,
  makeupYmd }`, within the week, slot not done, verse available; else the
  home). The delivery day is expo's response stamp when present, else `fire`:
  a reminder tapped before its own fire time today is yesterday's. The HOURLY
  verse banner carries `data.slot` 'verse' — a verse, not a prayer — and
  opens the prayer the CLOCK says (`prayerKindAt`), or the home when that one
  is already done; it never credits the evening before 18:00 and never hands
  out a second credit. Before this the hourly banners carried morning/night
  split at 15:00, so a 15:30 tap opened and credited the EVENING prayer three
  hours before the home allows it, and the day lit the flame on half a
  devotion. The Activity list marks a completion that landed on an earlier day
  as a make-up (`madeUp`, `activity.prayerMakeupSub`) instead of posing as
  that day's prayer.
- **Make-up prayers** (owner 2026-09-13): the PAST days of the current week on the
  strip are tappable (a past day with a gap keeps a faint rose ring) and open
  `components/home/MakeupPrayerSheet.tsx` — the date as title, one row per slot:
  green check + Done, or a rose "Pray now" pill. A missed row navigates to
  `PrayerFlow` with `{ kind, day, makeupYmd }`: `day` is that date's day-of-cycle
  (today's minus the calendar distance — `getVerse` cycles negative values) so the
  verse matches the day, and `makeupYmd` makes `markDone(kind, ymd)` write THAT
  date's record (streak/totals recompute from the records, so a filled gap heals
  the streak). Everything else runs as for today's prayer: `prayer_end` ad,
  `prayer_complete` with `is_makeup: true`, the weekly celebration (whose
  day-complete hero reads the made-up day via `prayedYmd`). Not offered: today
  (the hero card), future days, and last week ("too far away" — owner). Distinct
  from See Past Days, which is the read-only replay (`day` without `makeupYmd`,
  `isReplay` → nothing recorded, no ad).
- **Weekly Recap** (`components/recap/`, `services/weeklyRecap.ts`, 2026-09-05):
  Sunday-start weeks; the recap seen during week W covers all of W-1 — pure,
  jest-covered calendar/aggregation/persona logic in the service. Prompt
  gating: <3-day accounts exempt; the unlock sheet shows ONCE per recap week
  (owner 2026-09-13 — the original 1/day-3/week cadence re-showed a closed
  sheet on the next two days and read as "it keeps showing"), on her first
  eligible open of the week whichever day that is; shown, opened or rolled =
  gone forever (no archive). Nudge priority 8 (`weeklyRecap`, ignoresBudget) — the
  highest after the once-ever first-run tour. Data is REAL: prayer DayRecords,
  activity dates, quiz history, and ReadChapters' NEW `dailyCounts` (ymd →
  chapters completed, rolling 35 days — counts only accrue from the build that
  ships this, so the first recap honestly under-reports reading). Zero-weeks
  still recap (quietSojourner, kindness-only copy). Persona copy: 8 ids under
  `recap.persona.*`; ⚠️ non-EN strings are TEMPORARY English placeholders
  until the owner signs off the EN copy — translate then. Backgrounds are
  bundled `assets/recap/bg-*.jpg` (owner's art, AI badge cropped, ~340KB
  total); every text block sits on a white card by rule.
- **Share promo card** (`components/home/SharePromoCard.tsx`, 2026-08-22): the
  very last card of the home stack. One big square image (CDN
  `v1/share-promo/ShareHerBible-<EN|ES|DE|FR|PT>.webp`, ~160KB each; zh → EN
  per owner); tap anywhere → `Share.share` with the localized
  `sharePromo.message` + store link (Android: Play URL inline in the message —
  RN drops the `url` field on Android; iOS: numeric id resolved once via the
  iTunes lookup, same as RatePromptSheet). Layout is constant by construction
  (`aspectRatio: 1`, fallback gradient renders inside the same box) — that is
  the defense against the frozen-touch-region bug; keep it if you restyle.
- **Verse-card studio** (`components/ShareVerseSheet.tsx`, owner 2026-10-02,
  after a competitor's "Share Verse" page): the sheet the verse page's Share
  action, the home verse card and PlanDayWalk open is now ONE live preview of
  the chosen size + a 4×2 background grid + the share row. Tiles: **her own
  photo** first (a dashed plus tile; `expo-image-picker`, the permissionless
  system picker — READ_MEDIA_* stay blocked, no iOS prompt; Android gets the
  one-Continue informational note once per process, the ProfileScreen
  pattern; `suppressNextHotStart()` before launching, because the picker is
  another activity and a long browse would earn the hot-start ad on the way
  back), then **today's prayer photo** (`bgSource`, when the caller has one),
  then the six bundled scenes in `constants/shareBackgrounds.ts` — the two
  `follow_him` heroes and four weekly-recap paintings, i.e. zero new bytes.
  Sizes are chips (1:1 / 2:3 / 9:16); the preview box keeps one height
  (`fitCard`, jest-covered) so switching never reflows the sheet, and the
  sheet is sized from the window so it never scrolls (SE ≈ 140 pt preview).
  ONE off-screen canvas, remounted per size × background (three permanent
  ones were three full decodes of a 12 MP photo); `captureCard` waits (≤ 3 s)
  for its backdrop's `onLoadEnd` so a tap right after a change never ships a
  blank card; the canvas `<Image>` uses `resizeMethod="resize"` so Android
  decodes a photo down to 1080 px. Her photo URI is sheet-local state, never
  persisted (Pattern W). Events: `share {… format, bg}` (bg = today | photo |
  art id), `share_card_save`, `share_bg_photo`. The prayer flow's verse page
  also carries a **"Create image" pill** (`makeImageBtn`, slot tint) on the
  page-dot baseline just left of the dot column — the owner's bottom-right
  entry; it opens the same sheet as the Share action.

---

## 8b. Prayer audio — background music and the narration

**Files** — `src/state/PrayerBackgroundsContext.tsx` (music), `src/screens/PrayerFlow.tsx`
(both players + the coach mark), `src/state/listenGuide.ts` (pure guide rules),
`__tests__/listenGuide.test.ts`.

Two players run at once and always have: background music at volume 0.8 and the
narration on top. The audio session DEFAULTS app-wide to MIX, not duck — the
one exception is the Bible chapter-listening session (doNotMix; see "Bible
narration goes places" below), which restores MIX when it ends.

**`UIBackgroundModes: audio` (app.json) is legitimate — never remove it.** App
Review 2.5.4 (2026-08-26, reviewed 1.4.2(28)) flagged it as unused because the
reviewer didn't find the feature; the feature is chapter listening surviving
Home/lock (`shouldPlayInBackground: true` in audioSession.ts). The correct
response is Apple's own offered path: a physical-device screen recording of
chapter audio continuing on the Home Screen, linked in App Review Information →
Notes. Removing the key would mute the audio Bible at screen-lock.

### Background music
- **The manifest is hand-maintained and the bucket is not** (owner report
  2026-09-12: the verse hero rendered only its veil): two morning photos the
  manifest lists — `pexels-ahmetyuksek-33747010.webp` (rotation index 1) and
  `pexels-eberhardgross-29356642.webp` (index 9) — are gone from R2 (404) and
  exist nowhere locally, so every 31st day per slot went blank. Since main
  `state/backgroundPick.ts` the picker steps past a dead file (HEAD 404/410
  in the disk-cache effect, or any consumer's `ImageBackground onError` →
  `reportImageFailure(slot)`), at most `MAX_BROKEN_SKIPS` steps before the
  bundled photo, in-memory only. The manifest was re-published without the
  two names on 2026-09-13 (owner's nod; morning list 31 → 29, read back
  sha256-identical) — shipped builds pick it up on the next launch.
- CDN: `https://covers.everlandapps.com/backgrounds/manifest.json`, files at
  `…/backgrounds/audio/<morning|evening>/<file>.m4a`. Adding a track means adding a
  filename to that manifest — **no app change**.
- **Rotation is SEQUENTIAL**, one track per calendar day in list order, wrapping
  (`pickSequential`). The hash pickers were deleted on 2026-08-09: a hash on a
  3–5 item list repeats some tracks before others are ever heard, and `audioFor`
  was hashing while the prefetch was already sequential, so the pick usually
  missed its own cache and fell back to "any leftover file".
- `audioFor` NEVER returns a remote URL — cached file, then any cached file for the
  slot, then the other slot's, then the bundled asset. Silence is not an option;
  the prefetch pulls today's and tomorrow's pick in the background.
- Any new `.m4a` must be `ffmpeg -movflags +faststart` or expo-audio fails silently.
- **Pool since 2026-09-05: 7 morning + 7 evening** (owner-licensed batch of eight added
  to the original six). The client prefetches the WHOLE slot list, so every added track
  costs each user one ~450KB download — grow the list deliberately, not casually.
- **Standard recipe for a new track** (what the 2026-09-05 batch used — keep it):
  `ffmpeg -t 90 -i in.mp3 -vn -af "afade=t=out:st=80:d=10" -c:a aac_at -profile:a 4
  -b:a 40k -movflags +faststart -map_metadata -1 out.m4a` → 90s cut, last 10s fade to
  silence, HE-AAC 40kbps ≈ 449KB. Three traps baked into those flags: `-vn` because
  embedded MP3 cover art is a "video" stream the ipod muxer rejects; `-profile:a 4`
  because the `aac_he` constant isn't registered for `aac_at` (numeric works); and
  plain `-b:a 36k` without the HE profile gets silently clamped to 64k LC. Verify the
  fade with volumedetect (tail segment ~10dB+ under the mid segment), then byte-verify
  the CDN copy with a full `curl` + `cmp` — a 206 on a range probe only proves the
  object exists, not that it's yours.

### Narration ("Listen")
- **It does not auto-play** (owner 2026-08-09). Entering a prayer gives her music
  and nothing else; the top-chrome Listen button is the only way in. Do not
  reintroduce an auto-start — the coach mark below exists *because* of this choice.
- Shown only where narration exists for the UI language and that verse
  (`isDailyVerseAudioAvailable`), and disabled until the clips resolve.
- **Coach mark**: one `SpotlightCoach` step on the button, one "Got it" button (no
  counter, no skip — `SpotlightCoach` renders neither when omitted). Offered on her
  **first-ever flow**, or after **four completed flows** with no narration, **twice
  in a lifetime**, and retired for good the moment she plays it. The show is burned
  on DISPLAY so a force-quit cannot hand out the same one twice. It only raises once
  `listenOk && readUris` — spotlighting an absent or disabled button would frame
  empty chrome. The measurer sits on the button itself (a touch responder is never
  view-flattened on Android, which a wrapper View would be).
- Counting **completed** flows, not opens: backing out immediately says nothing
  about whether she wanted narration.

### Analytics
| Signal | Meaning |
|---|---|
| `prayer_audio_play` | narration actually started. Once per flow, not per resume. Params `slot`, `lang`, `step`, `source`. |
| **user property `prayer_audio_user = 'yes'`** | she has listened at least once, ever. This is how "how many users use narration" is answered — a segment, not a distinct-count on an event. |
| `listen_guide_shown` / `listen_guide_ack` | the coach mark, with `reason` (`first_flow` / `four_flows`) and `slot`. The pair measures whether the guide converts. |
`bible_audio_play` is the Bible reader's own, unrelated event — do not conflate them.

### Bible narration goes places (background + lock screen, owner 2026-08-24)

**Files** — `services/audioSession.ts` (the ONLY two audio modes),
`screens/BibleScreen.tsx` (session start + lock-screen assert),
`state/AudioMiniContext.tsx` (`stopNarration`), `components/AudioMiniHost.tsx`
(pill X), `screens/PrayerFlow.tsx` and `screens/GospelPsalmReader.tsx` (session
end on entry). `services/adAudio.ts` pauses every registered player for an
interstitial and resumes it after (§5, 2026-09-29).

- **Two global modes, nobody hand-rolls options** (expo-audio's mode is sticky
  and a partial set REPLACES it — the inline PrayerFlow call once silently
  dropped `shouldPlayInBackground` for the whole process): `applyMixAudioMode`
  (default; §8b's two simultaneous prayer players depend on it) and
  `applyNarrationAudioMode` (doNotMix + background) for the Bible
  chapter-listening session only.
- **Session lifecycle**: the FAB tap starts playback, but the doNotMix focus
  grab AND the lock-screen assert key on `audioPlaying` flipping TRUE — real
  playback, never the tap. Four of seven languages have no human voice yet
  and a missing chapter 404s silently; keying on real playback means a
  silent play button never kills her music for nothing and never posts a
  dead notification. (One accepted edge, swarm F3: a transport crossing
  INTO a missing chapter — EN/ES/PT catalog gaps — can briefly assert over
  the 404 source via the stale coarse flag; it self-heals on any next
  action and only paused controls linger.) `stopNarration()` (pill X, the
  PrayerFlow mount, or the Gospel & Psalm reader's mount — review 2026-09-24:
  the MIX mode let its ambient music start over a live chapter narration — two
  narrations at once is never right) pauses, clears the lock-screen
  controls, restores MIX; `openPlayer` clears the per-instance assert guard
  so a session restart on the same chapter puts the controls back up.
  Pausing does NOT end the session — the media notification stays so she
  can resume from the lock screen.
- **ONE persistent player per screen, sources swapped with `replace()`**
  (2026-09-16, for autoplay). `useAudioPlayer(null)` once; the source-sync
  effect in BibleScreen pauses, `replace(audioSrc)`s, and `play()`s only
  when `resumeOnChapterLoadRef` was set (transport prev/next, autoplay
  advance). Why not a player per chapter any more: each `setActiveForLockScreen`
  on iOS adds six remote-command CLOSURE targets that `disableRemoteCommands`'
  `removeTarget(self)` cannot remove (expo-audio 1.1.1 MediaController), so a
  crossing-per-chapter design leaked a set per chapter and one lock-screen
  +10 s tap would seek N×10 s after N chapters; and on Android a release ran
  clearSession → stopForeground and the re-assert had to re-promote the
  service from the background. Now the assert is once per SESSION (guard reset
  by `openPlayer` for a restart after the pill's X), a crossing calls
  `updateLockScreenMetadata` (Android `notify()`, iOS Now Playing refresh —
  no service start, native no-op while the controls are down), and the
  Android MediaSessionService stays foregrounded across the swap (media3
  keeps it up while paused). The explicit `play()` after `replace()` is
  load-bearing on iOS: `replaceCurrentSource` leaves the end-of-item
  observer bound to the OLD item and `play(at:)` re-registers it — never
  rely on replace's own "resume if it was playing". Every call is
  try/caught: no controls beats a crash.
- **Focus behavior** (the owner's ask) — and the trap that nearly shipped
  (swarm F1): Android requests focus ONLY inside `play()`, and skips the
  request under MIX — which is the mode when a session's first play starts
  (the doNotMix flip waits for real sound). Writing the mode grabs nothing.
  So the rising-edge effect SEQUENCES: once the doNotMix write has landed it
  re-issues `play()` on the still-playing instance — idempotent for
  playback, but it runs the native focus request under the new mode. Her
  music therefore pauses a beat after our sound starts, and from then on
  another app starting audio pauses US (`AUDIOFOCUS_LOSS` on Android,
  AVAudioSession interruption on iOS — handled inside expo-audio). The same
  compensation heals lock-screen resumes, which drive the raw player
  through the media session and never request focus themselves.
- **Instance release** (screen unmount / tree remount only, now) tears the
  media session down natively on BOTH platforms (`sharedObjectDidRelease →
  clearSession` on Android, `sharedObjectWillRelease → setActivePlayer(nil)`
  on iOS). A manual chapter turn or translation switch while listening still
  reads as an implicit stop — the source-sync effect pauses before the swap;
  paused controls linger, playback returns on the next real play. The
  transport's own prev/next crossing auto-resumes (pre-existing flag).
- **Autoplay at chapter end** (user request 2026-09-16, `services/bibleAutoplay.ts`,
  `__tests__/bibleAutoplay.test.ts`): the status bridge reports
  `didJustFinish` edge-triggered (iOS sends it once; Android reports the
  ended state on every update until the next source loads); BibleScreen's
  `onChapterFinished` runs the pure `decideAtChapterEnd`: mode `next`
  (DEFAULT) → the next chapter in canonical order across books
  (`nextChapterPos`; Revelation 22 stops), skipping up to `MAX_MISSING_SKIP`
  (3) chapters the catalog lacks via `hasAudio` HEAD probes, then
  `resumeOnChapterLoadRef = true; goToChapter(...)` (last-read follows —
  she listened through it); mode `repeat` → the player's native `loop`
  (gapless, no JS); mode `off` → the old behaviour. The reader on the
  Bible tab follows along (next chapter, karaoke from verse 1); on another
  tab the pill blinks once at the crossing (playing false → true). Mode is
  persisted (`bible:autoplay:v1`) and chosen in the player sheet's chip row
  — Off / Next chapter / Repeat chapter, explicit on purpose (owner: the
  loop-vs-sequential choice must be clear).
- **Sleep timer** (same request): Off / 10 / 20 / 30 / 40 / 50 / 60 min chips
  in the player sheet, remaining minutes beside the label. A wall-clock
  deadline (`SleepTimer { until, minutes }`, per session, not persisted)
  enforced by TWO clocks (review 2026-09-17): a `setTimeout` for the
  foreground and iOS, and the status bridge's `onTick` (every ~500 ms while
  playing, native-event driven) for a locked Android phone — **RN Android
  stops dispatching JS timers while the host activity is paused**
  (`JavaTimerManager.onHostPause`), so a `setTimeout` alone would have fired
  only when she unlocked. `fireSleep` is idempotent; a chapter end past the
  deadline never advances. The same fact makes the advance's 1.5 s probe
  time-box inert on a locked Android phone (the HEAD itself still resolves).
  Analytics: `bible_autoplay_mode`, `bible_autoplay_next`, `bible_sleep_timer`,
  `bible_sleep_fired`.
- **Repeat is native on Android, JS on iOS** (review 2026-09-17): iOS's
  native loop restarts with `AVPlayer.play()` at 1.0× and drops the chosen
  speed (`AudioPlayer.swift` loop branch), so `player.loop` is set on Android
  only and iOS repeats from the `didJustFinish` edge (`seekTo(0)` + `play()`,
  `decideAtChapterEnd` → `'repeat'`).
- **An advance that was mid-probe when she moved on stands down**: it
  snapshots the position and `narrationStopGen()` (bumped by the pill's X via
  `AudioMiniContext.stopNarration`) before the HEAD probe and bails if either
  changed — otherwise a manual turn or an explicit stop during the probe was
  overridden, or the resume flag leaked into her next manual turn.
- **Player sheet sizes to its content** (`maxHeight: SCREEN_H − 90`, body
  in a `ScrollView`): a fixed height put the last sleep chips below the
  screen on an SE / a 360-pt Android once the option rows wrapped in
  ES/PT/FR/DE.
- **Accepted, owner-visible**: every autoplay crossing releases and re-takes
  audio focus (Android) / the audio session (iOS), so a music app playing
  underneath blips between chapters. iOS's constructor-only
  `keepAudioSessionActive` would suppress it but also stop a manual pause
  from handing the session back — not taken.
- The karaoke status bridge keeps ticking (~250 ms) while backgrounded —
  battery cost accepted while a session is live; it dies with the player.
- **Content gap, not code**: human voice exists for EN/ES/PT only
  (`bibleAudioCdn.ts` allowlist); zh-Hans/zh-Hant/de/fr fall to the legacy
  path, where ONLY zh-Hans has files (the full TTS set + timestamps under
  `audio/zh-Hans/`, verified 2026-09-22) — zh-Hant/de/fr 404. Filling the
  bucket is a content task; the allowlist grows one line per language when
  files land, and `constants/editions.ts` `audio` must flip with it.
- Play declaration: `FOREGROUND_SERVICE_MEDIA_PLAYBACK` (from expo-audio's
  manifest) is now genuinely used — declaration + demo-video script in the
  release runbook §5.
- **Upstream watch (expo-audio 1.1.1, swarm 2026-08-24)**: (a) iOS
  `MediaController.enableRemoteCommands` adds 6 CLOSURE targets per assert
  and `removeTarget(self)` cannot remove closures. Since 2026-09-16 the
  assert is once per SESSION (persistent player, see above), so the leak
  is one set per session start instead of per chapter; if MPRemoteCommandCenter
  dispatches to all targets, one lock-screen +10s tap seeks N×10s after N
  sessions. DEVICE TEST: start 3+ sessions (pill X between them), tap +10s
  once — a ~30s jump confirms it; then patch-package MediaController to
  store and remove the returned targets (do NOT patch blind before a
  failing device test — the Swift compiles only on EAS). (b) Android keeps the mediaPlayback FGS foregrounded while
  PAUSED until the X (upstream media3 default) — battery-attribution
  optics, no policy violation. Both recorded, neither app-fixable cleanly
  today.

---

## 9. Paywall / IAP / remove-ads

**Files** — `src/services/iap.ts`, `src/screens/RemoveAdsScreen.tsx`,
`src/state/removeAdsPrompt.ts`, `src/components/RemoveAdsPromptHost.tsx`,
onboarding's paywall step in `OnboardingFlow`.

- One "ad-free" entitlement, granted by any of three products (same ids on both
  stores): `herbible_remove_ads_lifetime` (non-consumable),
  `herbible_premium_annual` (P1Y), `herbible_premium_monthly` (P1M). No backend — trust
  the store client.
- Proactive pitch cadence (owner 2026-08-08): ask #1 is onboarding's paywall step;
  **ask #2 on her second _active_ day, straight after the first interstitial she watches
  that day**; then every `REMOVE_ADS_REPEAT_DAYS = 7` days on the same trigger. Active
  days, not calendar days — install Monday, return Friday → Friday is day 2.
- Each ask runs day one's two-stage rhythm: full paywall → if she closes it, the
  **7-day-free-trial sheet** (same geometry as onboarding's, swipe-down dismissible).
- The host yields to `nudgeActive()` — it navigates to a full-screen route, which would
  otherwise land on top of (Android) or underneath (iOS `fullScreenModal`) a live sheet.
- Declining still **spends the day's ad slot**, so she is asked once, not on every ad.
- A payer is never pitched again (`adsRemoved` short-circuits everything).
- `restorePurchases` (review 2026-09-24): owned = `isOwnedPurchase` — one of our
  SKUs in the `'purchased'` state only (expo-iap 4's `PurchaseState` is
  `pending | purchased | unknown`; Play lists a PENDING purchase too, and
  `!== 'unknown'` granted ad-free before the money arrived). A restored lifetime
  writes `GRANT_SKU_KEY` like a fresh purchase does — the never-revoke-lifetime
  guard had nothing to read, and a launch where StoreKit resolved `[]` revoked a
  paying user. `resolveGrantSku` (2026-11-28) makes `GRANT_SKU_KEY` monotonic so
  a later subscription SKU can never overwrite a persisted lifetime unlock
  (`__tests__/iapOwnership.test.ts`).

---

**Revenue in Firebase (2026-09-06)** — Firebase's revenue reports read only
the reserved `purchase` / `in_app_purchase` / `ad_impression` events with
value + currency. `iap_purchase` (product_id only) feeds funnels, not revenue.
`services/iapAnalytics.ts → purchaseEventFor` builds the reserved `purchase`
event from the store product's numeric `price` + ISO `currency` (expo-iap
`fetchProducts`; a cold purchase fetches its product first, bounded 8 s) and
`iap.ts` logs it through RNFB's typed `logPurchase` — **iOS only**: expo-iap
buys via StoreKit 2, which Firebase's automatic `in_app_purchase` (StoreKit 1
payment queue) never sees, while Android's Play Billing purchases ARE
auto-collected and a second event would double every sale. No usable price →
`iap_purchase_unpriced`, never a zero-value purchase. Renewals happen on the
store's servers and are invisible here — App Store Connect / Play Console are
the source of truth for subscription revenue. Ads: the AdMob↔Firebase link is
ON for BOTH platforms since 2026-09-06 (owner), so `ad-config.json`'s
`manualAdImpression` is `{ios:false, android:false}` — the native SDK emits
`ad_impression`; flipping a link without flipping the flag double-counts or
zeroes that platform (config TTL 24 h).

## 10. Notifications, reminders, widget

**Files** — `src/state/NotificationsContext.tsx`, `notifeeReminders.ts`,
`reminderContent.ts`, `ReminderInterstitialContext.tsx` (the Follow-Him pre-tab gate),
`SetReminderTimeContext.tsx` + `SetReminderTimeHost.tsx`, `WidgetInstallHost.tsx`,
`widgets/*`.

- The notification ask is **aggressive on purpose** (owner 2026-08-09, after showing a
  competitor's flow — the polite version was "太 mild"). `SetReminderTimeHost` fires the
  **real OS dialog with nothing of ours on screen first**; only a refusal gets an in-app
  card, and that card leads to `PermissionCoachOverlay` → `openNotificationSettings()`.
  We cannot query "would the OS grant this?" — only whether it already is granted, which
  is what `permissionGranted` means.
- **We DO draw over the Settings app now** — `modules/expo-settings-coach`, an Expo
  module that adds a `TYPE_APPLICATION_OVERLAY` window with our icon, our name and the
  switch label. This reverses what this section said until 2026-08-09 (owner asked for it
  twice; the earlier text argued against it). What is worth keeping from that argument:
  - It needs `SYSTEM_ALERT_WINDOW`, which is why that permission moved out of
    `blockedPermissions` into `permissions`. **A permission must be in exactly one of
    those two lists** — `withBlockedPermissions` runs first and strips matches out of
    `permissions`, so leaving it in both silently drops it from the manifest.
  - It is an **enhancement, never the path**. Without the permission the flow is the
    in-app card + deep link, which works on every device and every OS version. The CTA
    never diverts to asking for the overlay permission.
  - **It may simply not appear.** From Android 12 an app can call
    `Window#setHideOverlayWindows(true)`, and Settings does that on some permission
    screens to block overlay tapjacking. Where it does, the OS hides our card. That is
    not a bug to chase.
  - The card is **NOT_FOCUSABLE and NOT_TOUCHABLE**: pure decoration. With only
    NOT_FOCUSABLE, taps inside its rect were delivered to our window and dropped by
    non-clickable views — a dead strip at the bottom of Settings, and the exact shape
    the tapjacking mitigations exist to stop. Never add a tappable control to it.
  - A window that outlives our Activity needs three ways down: the native 25 s timer,
    `hide()` on our own foreground, and `hide()` on the host's **unmount** (the tab tree
    really does get swapped out mid-session here). And never clear the view reference
    before a removal that succeeded — a failed removal with no reference left is a
    window nothing in the process can take down.
  - `openNotificationSettings()` still deep-links to the app's notification page, whose
    first row IS the master switch — so there is no long list to hunt through, which is
    why we never needed the competitor's flashing-row trick (that highlight is Android's
    own, from the package extra; no app can touch another app's UI).
  - **Unresolved and the owner's call, not a code question:** whether Play treats
    `SYSTEM_ALERT_WINDOW` as needing a declaration form. Nothing in this repo documents
    it either way, and an audit could not verify it. Do not assert it in either
    direction from memory.
- Reminder re-ask: **daily** (see §4), not an escalating gap — but it stops for good
  once she picks a time. `SetReminderTimeContext.markConfigured()` is what stops it;
  it shipped unwired for months, so every prayer re-offered a time she had already
  set. Anything that lets her choose a schedule must call it.
- **"Has she scheduled a reminder" and "did the OS grant permission" are two
  different questions.** Gate the *set a time* ask on the schedule only; a denied
  permission must not make the app ask her to set a time she already set. When
  `enableReminderAt` returns false, escalate to the notification rationale — that is
  the screen that knows how to handle both a fresh OS dialog and a permanently
  denied one (system Settings), and it preserves the time she picked.
- Follow-Him is a **pre-tab full-screen gate** for notifications-off users, re-derived
  on every foreground. It replaces the tab tree, which unmounts every home-hosted
  trigger — hence the coordinator's safety valve. It must not silence the coordinator
  beyond its own lifetime (owner: "it can't be allowed to kill the coordinator").
- Widget: `react-native-android-widget`; `WidgetSync` mirrors the hero verse + bg;
  ~1 MB RemoteViews limit; locked 4×2. `WIDGET_PRESENT_KEY` is written by the task
  handler when a host actually renders an instance — that is the only reliable
  "she has one" signal.

### Reminder delivery on Android — the lock-screen facts (2026-09-16)

Owner report: "locked phone, no reminder; the big card should be there whenever
she picks the phone up." Diagnosis and the rules that came out of it:
- **Exact alarms are a user grant from Android 14** (`SCHEDULE_EXACT_ALARM`,
  declared; pre-granted below 14, denied by default from 14, targetSdk 36).
  Notifee REFUSES to create a timestamp trigger that names `alarmManager`
  without it — and every trigger did, so on Android 14+ the whole set (two
  reminders, two extras, eight verse banners) was silently empty; the failures
  vanished into `catch {}`. Now `state/notifTrigger.ts` shapes every trigger
  from `exactAlarmAllowed()` (Notifee `getNotificationSettings().android.alarm`):
  exact AlarmManager with the grant, WorkManager (inexact, but it exists)
  without. A refused schedule stamps the Crashlytics key `notif_schedule_fail`.
  The Notifications screen shows a banner → `openAlarmPermissionSettings()` while
  the grant is missing; the foreground re-sync re-arms everything exactly once
  it lands. expo-notifications (win-back) already fell back to inexact on its own.
- **The lock screen itself can only show notifications.** A
  `TYPE_APPLICATION_OVERLAY` window never draws above the keyguard; the overlay
  card appears at UNLOCK (service below). Putting a card ON the lock screen would
  take a full-screen-intent activity (`USE_FULL_SCREEN_INTENT`, alarm/call apps
  only from Android 14, Play-reviewed) — not pursued.
- **"Always something there when she picks it up" = two halves.** Notification
  half: the HOURLY verse banner (15/day, 08:30–22:30 at :30, each expiring just
  before the next — `HOURLY_TIMEOUT_MS` 55 min; it was two-hourly from
  2026-07-13 until the owner's 2026-09-23 "改为每 1 小时" — the duplicate-verse
  problem that drove the cut is gone, so density is his call alone), so the
  tray is never empty for long even though
  the two fixed reminders time out after 3 h (`FIXED_TIMEOUT_MS`, kept: they must
  not pile up). Overlay half: the unlock-driven card.
- **Keep the unlock listener alive** (it is a foreground service OEM battery
  savers kill): `OverlayCardWatchdog` — a 15-min WorkManager periodic job that
  calls `OverlayCardService.ensure()` (survives process death / reboot / update,
  runs in Doze maintenance windows; cancels itself when the feature is off or
  SAW is gone) — plus `OverlayCardPackageReplacedReceiver` (MY_PACKAGE_REPLACED:
  re-arm alarms + ensure, like boot) plus a heartbeat from the Notifee background
  handler on `EventType.DELIVERED` (`ensureOverlayService()`), plus two new rows
  in the overlay sheet: "Battery: no restrictions" (readable via
  `isIgnoringBatteryOptimizations`, opens the Play-safe system LIST) and, on
  Xiaomi, "Autostart" (unreadable → "Check", opens MIUI's autostart page).
  Owner 2026-09-16: every permission in the manifest has passed Play's
  declaration forms — use them without hedging.
- **Hourly banners follow her answers (2026-09-24).** `bannerVerseForSlot`
  tries `personalBannerVerse` (`services/personalBanners`) between the holiday
  override and the shared daily-verse walk: her stored onboarding answers
  (`onboarding:answers:v1`) → `seasonPool` (the TouchPoints map in
  `constants/lifeSeasons`) → every mood-verse pool entry (§4) whose `topic` is
  in it, strongest topic first and `core` first, topped up with the whole
  pools of the moods her chips map to (`SEASON_MOODS`) when under 30 and
  dropped altogether when still under 30 (a goal or age alone with thin
  topics) → the walk's own `(elapsed + slot × 7) % n` pick, on the same
  install-anchored day index → the text from the READER'S CHAPTER CACHE ONLY
  (`resolveCardTextCached` → `readCachedChapter`: never a fetch, never a throw
  — the bake also runs in the headless re-bake) in the edition she reads
  (`bible:current-translation:v1` when it is of the UI language, else her
  per-language pick, else the language default), reference via
  `formatMoodRef`. Any miss — no answers, chapter not on disk, any error —
  falls through to the shared walk unchanged, so a reader without answers is
  byte-identical to before. Only the 15 hourly banners change: the morning /
  night reminders and the 10:00 / 21:00 extras keep the day's verse (they must
  match the home card). PrefetchManager **wave H** (9 s, gated like wave F)
  runs `warmPersonalBanners(lang)`: the distinct entries of today's and
  tomorrow's 15 slots (`personalBannerPlan`, ≤ 30) through `resolveCardText`
  (cache hits after day one, stops after six straight failures); triggers armed
  before that warm carry the walk until the next sync (foreground or the
  headless daily re-bake). Tests: `__tests__/personalBanners.test.ts`.

### Local reminders 2.0 (owner 2026-09-23: "系统的 notification 弹窗还是不够猛烈…开机根本看不到提醒")

Four pieces, all local, all policy-safe except where marked:
- **Hourly verse banner** — 15/day (see above).
- **Full-screen reminder** (`FullScreenReminderActivity`, native, in the
  overlay-cards module): the two prayer reminders + the 10:00 / 21:00 verses
  carry `android.fullScreenAction` → on a LOCKED or idle phone Android
  launches the Activity over the keyguard with the screen turned on (call
  style); in use, the OS shows the heads-up banner instead. Content = the
  overlay verse card when she has "Appear on top", else the boot-greeting
  mirror (`BootGreeting.cardFor`) that every reminders-on reader has — the
  Activity finishes silently only when neither exists yet; tap → deep link
  through `requestDismissKeyguard`; ✕ / 45 s / leaving the screen → finish.
  `USE_FULL_SCREEN_INTENT` is declared in the module manifest. **Android 14+
  honours it only after the user's own "Full-screen notifications" toggle**
  (`canUseFullScreenIntent` / `openFullScreenIntentSettings`; the
  Notifications screen banner leads there). **Play: the full-screen-intent
  declaration form is the owner's** — he chose this knowing (2026-09-23).
  Never put it on the hourly stream. `previewFullScreenReminder(slot)` demos it.
- **Boot greeting** (`BootGreeting.kt`): `BOOT_COMPLETED` / `MY_PACKAGE_REPLACED`
  post today's verse natively (big picture when the art is cached, 3 h
  timeout, `herbible://verse-of-day?src=boot`). Content comes from
  `setBootGreeting` (OverlayCardsSync, whenever a reminder is on + permission
  granted; cleared otherwise) — independent of the overlay-card switch. It
  needs POST_NOTIFICATIONS at fire time and simply does nothing without it,
  and stays quiet before 07:00 (a 03:00 restart must not buzz).
  Notifee re-arms only FUTURE triggers after a reboot; anything due while the
  phone was off is gone — this is what fills that gap.
- **Delivery health** (`state/notifDelivery.ts`): every Notifee DELIVERED
  event (foreground handler + headless handler in `index.ts`) stamps
  `notif:lastDeliveredAt:v1`. After **30 h** of silence with reminders on, the
  Notifications screen's reliability card turns rose, leads with the hour
  count and adds the Samsung (Sleeping apps) or Xiaomi (Autostart) steps
  (`Platform.constants.Manufacturer`). No stamp yet = no verdict.
- **Headless re-bake** (`state/notifRebake.ts`): the first delivery of each
  local day re-runs `syncRichReminders` from the persisted settings + UI
  language, so a reader who never opens the app still gets a new verse
  daily. The handler AWAITS the sync (Notifee's 60 s headless budget keeps
  the process alive only while the promise is pending — the chain cancels
  triggers before re-creating them) and writes the day stamp AFTER it, so a
  run cut short is retried by the next delivery; one in-flight run is shared
  by deliveries that land together.
- **Review fixes 2026-09-24** (read-only review of this section's files):
  - Content is baked for the day a trigger will FIRE. `forDate` = the slot's
    next occurrence, threaded through `todayVerseForNotif` /
    `bannerVerseForSlot` / `todayBgPictureUri` / `pickDailyVariant`: a 21:00
    sync arms tomorrow 08:00 with TOMORROW's verse and photo. It baked today's,
    so every morning showed yesterday's card, and the headless re-bake made
    that permanent. Tomorrow's photo is normally pre-cached; if it never landed,
    today's stands in (a day-stale photo beats the bundled frame).
  - The 30 h stale verdict needs the OS permission ON (with it off, the
    bell-off banner is the story), and a denied → granted flip forgets the
    delivery stamp (`clearDelivered`, via `notePermission` in the provider) —
    the silence was the OS's, not a battery saver's.
  - The PRAY/PRESS stash is `{ slot, at }` and dies after 2 min
    (`PENDING_ROUTE_MAX_AGE_MS`, `parsePendingRoute`; `peekPendingRoute`
    removes a stale one on sight). An undrained stash routed a plain cold open
    days later into PrayerFlow and skipped that open's launch ad and ritual.
  - `Linking.getInitialURL()` is consumed once per process (`initialUrlHandled`,
    the Notifee cold-start latch's twin): RN replays the launch intent on every
    re-run of the deep-link effect (language switch, treeEpoch remount).
  - A fixed extra (10:00 / 21:00) stands down while an ENABLED user reminder
    sits in its exact minute — same verse, same photo, twice. A near miss
    (10:05) still fires both.
  - The complete-streak nudge is **20:45** (20:30 was the hourly banner's minute).
  - A `getPermissionsAsync` that THROWS skips the Notifee sync
    (`syncRichReminders` resolves false) and leaves the re-bake day unstamped —
    it read as denied, cancelled every trigger, and stamped the day. Mirrors
    `syncExtraNotifications`.
  - A magic link opened on a phone that never asked for it (`NO_PENDING_EMAIL`)
    says so — `auth.emailLink.otherDevice.*` — instead of landing on home silently.
The owner's test phone is a Samsung Ultra on Android 16: no autostart gate
(boot receivers run), but "Sleeping apps" can still silence us — the
reliability card's Samsung line is the route.

### Overlay cards (Android) — `modules/expo-overlay-cards`
**The foreground service answers EVERY start (2026-09-29).** `ensure()` is
called from the alarm receiver, the 15-minute watchdog, `configure` on every
foreground and the Notifee handler; each `startForegroundService()` the OS
sees must be followed by `startForeground()`, also when the service is already
running — `onStartCommand` re-posts the notification every time, and
`ensure()` skips a running service. Before this, the second start into a live
service ran the OS's 10 s timer out: `ForegroundServiceDidNotStartInTimeException`,
fatal and uncatchable (13 events / 3 users in 30 days, §12 ledger 2026-09-29).
The module also hosts the app's **mount-race guard** (`MountRaceGuard.kt`,
`OverlayCardsPackage.kt`) — see the same ledger entry.
Daily popups drawn OVER the launcher / other apps, styled after the competitor
screenshots the owner supplied (owner verified the policy question himself,
2026-08-16 — do not re-open it). **Five cards under a budget + rotation
engine** (owner 2026-08-21):
- `morning` — **morning verse card** (verse over the morning art, Amen pill).
  Eligible 00:00–16:00 and **silenced the moment the morning prayer is done**
  (JS stamps `prayedAmYmd` into the payload on completion).
- `evening` — **evening verse card** (evening verse + evening art). Eligible
  16:00–24:00, silenced by the evening prayer. Both verse cards keep their
  reminder-toggle pairing and their alarm anchors at her reminder times.
- `quiz` — ✦ badge, question, 2 stacked / 4 in a 2×2 grid (the bank has both
  shapes, never assume one). **Roams the whole day, max 2 successful shows a
  day**, rotation-only (no alarm of its own).
- `sleep` — 21:58 fixed reflect card ("Before You Sleep", five rotating examen
  questions, No→evening prayer / Yes→today's verse). Own lane: **exempt from
  the period budgets** so a busy evening can't starve the ritual.
- `plan` — "Continue with Your Bible Plan" over the most recently started
  in-progress plan's title (parchment panel, rose Continue pill →
  `herbible://plan` → the Plans tab). Rotation-only; exists only while an
  in-progress plan exists.
**Budgets & rotation**: successful shows are capped per half-day — 00:00–16:00
and 16:00–24:00, `PERIOD_CAP_AM`/`PERIOD_CAP_PM` = 3/3. ⚠️ The owner's message
gave 3 for the night period; the MORNING number was garbled in transit and is
mirrored at 3 until he corrects it. Each attempt (alarm anchor or unlock)
picks the **least-shown eligible card** (oldest-shown breaks ties) — the
owner's "even out the chances". A 3-min global gap sits between any two
shows; per-card engagement (tap or X) still ends that card's day absolutely,
and the 8/slot sanity cap survives underneath. Alarm anchors: morning
reminder (1001), night reminder → `evening` (1002, cleanly replacing the
pre-rotation night-quiz alarm), 21:58 (1003).

The physics, because every piece follows from them:
- **The process may be dead at fire time.** AlarmManager → BroadcastReceiver →
  pure-native window. Nothing on that path may touch React/expo machinery;
  content (pre-localized strings, verse, question, a LOCAL image path) is
  mirrored ahead of time by `OverlayCardsSync` — WidgetSync's twin — into
  SharedPreferences. `imageFor('morning')` is only useful when it returns the
  disk-cache `file://`; the CDN fallback URL is worthless to a cold process,
  so no cache yet → native gradient.
- **Permission is a settings TOGGLE** (`SYSTEM_ALERT_WINDOW`, "Appear on top"),
  not a runtime dialog. `OverlayCardsPromptHost` (nudge 62) explains and jumps;
  the grant is detected on the next foreground by `OverlayCardsSync`, which
  also drains the receiver's queued analytics (`overlay_card_shown/tap/dismiss`
  — logged natively into prefs because the cold path has no Firebase JS).
- **Unlock-driven since 2026-08-21 (owner Option A, costs accepted).** The
  timed alarms alone were a lottery: locked at slot time + no pickup inside
  the 40-min retry window = no card that day. `OverlayCardService` — a
  foreground service whose ONLY job is holding a dynamic
  `ACTION_USER_PRESENT`/`ACTION_SCREEN_ON` receiver (no polling, no wake
  locks) — shows the day's due card at the unlock moment, exactly like the
  competitor. **Semantics: the card RE-SHOWS on every unlock until she
  ENGAGES it** (tap-through or X) — ignoring it (30-min self-destruct,
  screen off) leaves it eligible, matching the reference screenshots (same
  card at 12:31 and 12:46). Guardrails in `OverlayCardGate`, shared by BOTH
  triggers so they can never disagree: engagement ends the slot's day
  absolutely (the honoured X is load-bearing for review defense), cap 8
  re-shows/slot/day, ≥3-min gap, never over a still-visible card, never over
  our own foreground app. The rotation (least-shown eligible card) decides
  what shows; one card per unlock.
- **Service lifecycle**: started by `configure()` (Sync re-runs each
  foreground, so a permission granted late is picked up), by boot, and
  re-ensured on every alarm fire (daily heartbeat vs OEM kills;
  START_STICKY). Stops itself when SAW is revoked or no cards are configured;
  master switch OFF → `cancelAll()` stops it. Background-start legality on
  12+: holding SYSTEM_ALERT_WINDOW is a documented FGS-from-background
  exemption. The persistent notification (IMPORTANCE_MIN, localized copy fed
  by JS via `serviceTitle`/`serviceText` in the configure payload) is the
  OS-required anchor. **Play Console: the `specialUse` foregroundServiceType
  requires a declaration at submission** — see the release runbook.
- **Receiver guard order** (alarm path, unchanged in spirit): re-arm tomorrow
  FIRST (a crash may not kill the schedule) + ensure the service; then
  permission / `OverlayCardGate.mayShow`; screen off or keyguard up or our
  own app foreground → retry +8 min, max 5 — now just the belt for the
  window where the service was killed and its heartbeat hasn't landed.
- The window survives only as long as the process (a visible overlay bumps us
  to perceptible priority — usually enough, not guaranteed; the failure mode is
  a vanished card, which is fine). 30-min self-destruct, settings-coach removal
  discipline (clear refs only after a removeView that didn't throw).
- `FLAG_NOT_FOCUSABLE` only — the card IS touchable (unlike the settings
  coach), and back-key can't dismiss it: the X is the only way out, per spec.
- Taps open `herbible://verse-of-day` / `herbible://quiz` (+`&opt=N` on a quiz
  answer) — plain VIEW intents; SAW grants the background-activity-launch
  exemption. `DeepLinkHandler.routeForUrl` owns the mapping.
- OEM notes: MIUI additionally needs "后台弹出界面" for reliable display
  (owner 2026-08-16: ask for it) — `openMiuiPermissionEditor()` opens MIUI's
  per-app editor (two known activity names, app-details fallback) and
  `miuiBackgroundPopupAllowed()` best-effort reads AppOps op 10021 by
  reflection (1/0/-1; -1 = unknowable → treat as "show the step"). Samsung
  needs only the standard toggle. Android 12+ lets individual apps block
  overlays over their own windows (`setHideOverlayWindows`) — over the
  launcher, which is the normal case, this doesn't apply.
- Surfaces: the nudge (62) sells + jumps; on MIUI it shows ONE follow-up card
  after the grant. The Settings row ("Cards on your screen", rose "Not on yet"
  while off — its main job is inviting users who never enabled it, owner
  2026-08-16; moved from Profile's Account card into Settings 2026-08-22,
  sheet extracted to `components/OverlayCardsSheet.tsx`) opens a sheet with
  the master switch + per-step status rows
  (SAW for everyone, MIUI row on Xiaomi only), statuses re-read on every
  foreground. The master switch lives in `state/overlayCardsPrefs.ts`
  (module store, default ON); OFF → OverlayCardsSync tears the alarms down
  via cancelOverlayCards() and the nudge goes silent. Notification + popup
  double-fire at the same slot time is ACCEPTED (owner 2026-08-16) — do not
  add suppression.
- Kotlin traps already paid for: `const val` rejects `.toInt()` (use `val`);
  the card's width must live on the WINDOW LayoutParams and the verse body's
  height on the `addView` lp — `addView(lp)` silently replaces whatever the
  child set on itself.
- **RED LINE — no ads in overlay windows, ever.** Play's Ads policy (checked
  against the live text, 2026-08-16): *"Ads may only be displayed inside of
  the app serving them… This includes overlays."* The cards are compliant
  precisely BECAUSE they carry only content (verse, quiz) — the moment any ad,
  paywall promo, or third-party anything rides in an overlay, this feature
  becomes the thing that clause bans. Relatedly: a tap-through entry suppresses
  the hot-start interstitial (`overlayEntry` veto in `shouldFireHotStart`, fed
  by a native tap stamp written before the app opens) — she tapped a devotional
  card; the ad on arrival would be the Better-Ads "unexpected, user chose
  something else" shape. This is an entry-path veto only; the settled `app_open`
  decision is untouched.

---

## 10b. Profile — Activity journey

**Files** — `src/state/journeyLog.ts` (module store, key `journey:v1`),
`src/components/profile/JourneySection.tsx`, mounted in ProfileScreen directly
above the Account block; merger in `services/progressMerge.ts`; tests
`__tests__/journeyLog.test.ts` + journey cases in `progressMerge.test.ts`.

- **Exactly three kinds** (owner 2026-08-22): badge earned/re-earned
  (AchievementsContext, keyed off `newAwards` ONLY — never earned-diffing, the
  cold-start hydration race would duplicate), plan started
  (PlanCompletionContext — the record's birth in `markDayComplete`; there is no
  explicit start-write in this app, the Start CTA only navigates), puzzle piece
  collected (QuizContext drain effect via `rewardPreview`; `freshTile === null`
  past the shipped art → nothing recorded). Daily devotions are deliberately
  NOT recorded. Gospels & Psalms is not a "plan started" either.
- **Ids encode the milestone** — `badge:<id>:<count>`, `plan:<slug>`,
  `puzzle:<setOrdinal>` — so re-fired awards dedupe in the store and the backup
  merger collapses the same milestone from two devices into one row.
- **Entries store ids only** (badge id / plan slug / painting index); names and
  art resolve at render through `localizedAchievementName`, `getSummary`,
  `artworkAt`+`artThumbSource`. An id the build no longer ships drops its row
  silently. Never store titles or URLs in the log.
- **Store contract**: `hydrateJourney()` is a disk-UNION and deliberately
  re-runnable (cloud restore writes disk + remounts → next Profile mount
  absorbs it); records run on ONE serialized write chain, each re-reading disk
  immediately before its write — an event fired before Profile ever mounted
  can't clobber history, and the restore-vs-record race is a microtask-sized
  window instead of a collectLocal round-trip (swarm F1). A no-change absorb
  keeps the old snapshot reference and stays silent (useSyncExternalStore
  contract). Cap 100, newest first. `journey:v1` is in MERGERS (union by id,
  at-desc, cap; kind/at deliberately NOT validated there — a newer build's
  rows must survive the merge).
- **Record-forward**: pre-feature milestones have no trustworthy dates — never
  backfill. Empty log (or all-stale ids) hides title and card together.
- Row: 54pt fixed thumb box (BadgeIcon `shine={false}` — ten standing sheen
  loops on an always-mounted tab is GPU spent on a record, not a reward /
  PlanCover `noTransform` / painting thumb on `INK_06`), Lora 600 title, small
  kind label, date top-right via
  `toLocaleDateString(localeFor(lang), { month:'short', day:'numeric' })`.
  Shows the 10 newest.

---

**Activity timeline (Profile → "See all", 2026-09-06)** — `state/activityTimeline.ts`
is a PURE builder (tested): prayer records (+ the flame row when both halves
are done), mood check-ins, chapters marked as read (`readChapters:dailyChapters:v1`,
a rolling 35-day ymd → keys map beside the counts, merged per-day-union in
cloud backup), plan days (only those with a recorded `dayDates`), quiz days
and the milestone `journeyLog` → days newest first, items by time. One hook,
`useActivityTimeline`, feeds both readers: Profile's `JourneySection` shows
the newest THREE rows + "See all"; `ActivityLogScreen` lists every day as one
card with a date header. Rows render through `components/profile/ActivityRow`
(fixed 54-px art box: badge / cover / painting / mood face / rose-disc glyph).
Days without an honest date are left out — never invented. `PrayerContext`
now exposes its `records` read-only for this.

## 10c. Profile — Notes & Reflections detail card (2026-09-24)

Tapping a row in Profile → Notes or → Reflections used to drop her straight
into the editor. Now it opens `components/NoteDetailSheet` first — a photo card
(the prayer background of the slot she wrote in: `noteSlot(savedAt)`, before
15:00 = morning — the note card's own threshold; the hourly banners split at
18:00 like the rest of the app since 2026-10-01; flat black veil
0.4 + bottom fade, exactly `StoryCard`'s backdrop) with the kind eyebrow, the
long date, the verse reference and the verse text (Lora 600, ≤ 8 lines) on
it; her own words below under a "Your note / Your reflection" label; then a
rose **Edit** button and a **Delete** text link (confirm alert). Edit opens the
unchanged `VerseNoteSheet` ON TOP (zIndex 200 over the card's 120 over the
list sheets' 50); the card is keyed by note id and reads the live note, so a
save shows on it at once and the shared "Saved" pill confirms it; deleting
unmounts it by itself. Notes without a verse (a reflection on a verse-less
day) put the date where the verse would be. Swipe-down via `useSheetPan`,
`SheetBackdrop`, `useSheetSurface(true)`; the sheet is `maxHeight` 88 % so a
short note gives a short sheet. The row's trash icon stays as the fast path.
`NotesContext.editNote` no longer rewrites `savedAt` (it stamps `editedAt`):
the card and the list present that date as the day she wrote it, and the
card's photo slot hangs off it — an edit used to jump both to "today".

## 10e. Topics → verse: the chapter sheet first (2026-09-24)

A verse tapped on a topic page or a question page used to land in the Bible
tab with a focus — and the tab has no way back to the topic but the home tab
(owner: "she can't get out"). Now `components/bible/ChapterPreviewSheet`
opens over the topic screen: the whole chapter in the edition she reads
(`fetchChapter` through the reader's cache; `adjustFocus(edition.code, …)`
converts the canonical numbering exactly as the reader does), the passage
washed rose and scrolled into view, and a rose **Enter Bible** at the foot
that closes the sheet and does the old navigation. Swipe-down / backdrop /
X close it; `useSheetSurface`; pads the bottom inset itself. Events:
`topic_verse_open` (the tap, as before) and `topic_verse_enter` (the button).

### Immersive reading gives the text the whole screen (2026-09-24)

The Bible tab's `TabBar` no longer keeps its layout box while slid away: 260 ms
after the slide it collapses to height 0 (`setTabBarCollapsed` in
`state/immersiveReading` — border off too, or Yoga reports 1 px and that
becomes the slide distance), and on the way back the space returns first,
then the bar slides in. The reader's bottom is then the bare window edge, so
`BibleScreen` lifts its content tail and the three floating buttons by
`insets.bottom` while `useTabBarCollapsed()` is true (`immersiveLift`) —
keyed on the collapse, not the slide, so the buttons move once, in the same
commit as the box. The bar measures its travel only while open. Tab screens
other than the reader never hide the bar. `fetchChapter` now rejects a body
that is not `{ verses: [] }` (and drops such a cached copy) — every consumer
maps `verses` in render.

## 10d. Cloud backup — what syncs (audit 2026-09-24)

**Account switch asks her (owner 2026-09-24).** `restoreDecision(latchedUid, uid)`:
same uid → upload; never restored here → first sign-in merges this phone into the
account (unchanged); a DIFFERENT uid → the sign-in is parked (`pendingSwitch`):
no restore, no upload (`backupNow` also re-reads the latch every run so a
backgrounding cannot race the sign-in's storage read), and `AccountSwitchHost`
(app root, native Alert, waits out the launch overlay) asks "Add to this
account" (`restoreAndMerge`, the old behaviour) or "Use this account's copy"
(`restoreReplace`: every BACKUP_KEY becomes the remote value or is removed —
`onboarding:done:v1` stays, it is about this phone — remount, then upload).
Offline → the switch stays parked, `accountSwitch.offline`, and the next auth
replay (every launch) asks again. `signOut` flushes a last `backupNow(true)`
(3 s cap) first, so either answer starts from a complete copy of the previous
account. Events: `cloud_restore_switch`, `cloud_restore_switch_resolved {mode}`.

`services/progressMerge.MERGERS` is the whole list; `cloudBackup` restores
+ merges once per uid per device at sign-in (then remounts the tree) and
uploads on every backgrounding. Content: notes/reflections (union by id, the
copy edited LAST wins — `editedAt`, else `savedAt`; ties keep local), saved
verses, highlights, bookmarks, prayer records, plan completion (plans, Her
Story, the False Friends deck), Gospel & Psalm progress, read chapters
(four keys), activity dates, achievements (three), quiz (four), journey,
mood entries (with the verse she saw), shares, first-launch date, story
start, False Friends progress + deck latch, onboarding answers/done, UI
language, edition choices, reader settings, autoplay, notifications, last
read, signed-up, email profile. Device-local on purpose: the avatar file
name, mood decks, verse-comment likes (regenerated daily), guide/nudge/
rate-prompt state, the reading-minutes-per-day ledger (the day it earns is
in `activity:dates`), ad state. Known limit: a note deleted on one phone
comes back from the other's copy — unions carry no tombstones.

Sign-out uploads the last session to the signing-out uid FIRST
(`AuthContext.signOut`: `backupNow(true)` chained ahead of `firebaseSignOut`,
bounded 3 s). An install that restored uid A and signs in as B logs
`cloud_restore_switch` before the merge folds A's local progress into B's
document — whether a switch should MERGE or start B from B's own copy is the
OWNER'S OPEN DECISION (review 2026-09-24); the event measures how often it happens.

## 11. Content & data pipeline

- Static content (verses, plans, book lists) lives in `src/constants/`; shared
  primitives in `src/components/shared/`.
- **Four R2 buckets, on purpose** (the full list is in CLAUDE.md): `herbible-plans-7languages` →
  `covers.everlandapps.com` (plan covers, badge art, prayer audio, legal pages),
  `herbible-quiz` → `quiz.everlandapps.com` (`/v1/quiz-<lang>.json`),
  `herbible-verses-7languages` → `verses.everlandapps.com` (daily verses, corpus mirror,
  editions, topics, lexicon) and `herbible-audio-7languages` → `audio.everlandapps.com`.
- Both are **path-versioned**. A custom domain puts Cloudflare's cache in front, so
  re-cut content under the same key can serve stale for a long time — **bump the `/v1/`
  segment, never purge, never per-file SHAs**.
- R2 uploads use `wrangler`. If `CLOUDFLARE_API_TOKEN` / `CF_API_TOKEN` /
  `CLOUDFLARE_API_KEY` is set in the shell, wrangler ignores `wrangler login` and a
  stale token 401s forever.
- Cost matters: R2 direct (zero egress). Do not add billable Cloudflare image
  transforms where the original is already cached (`PlanCover` `noTransform`).
- The Cloudflare Access service token (`herbible-app`) is **non-expiring by design** —
  it is inlined into the shipped binary, so rotating it means a release plus waiting for
  users to update. Its `Last Seen` column answers "can live users still reach the plans
  Worker".
- Audio: R2 prayer-bg `m4a`/`mp4` must be `ffmpeg -movflags +faststart` or expo-audio
  silently fails.
- Commentary corpus, per-language style contracts and the `CORPUS_COMMIT` bump workflow
  are covered by the memory notes and `docs/plan-subsystem-handoff.md` — run
  `node scripts/verify_alignment.mjs` after any content change (its section 3 is a
  HARD gate over the authoring batch dir — non-zero exit on any failure; keep its
  `COMMIT` pin in lockstep with `constants/corpus.ts`, it drifted once).

### Bible editions — one language, several texts (2026-09-14)

- **Model**: `constants/editions.ts`. `Edition.code` is the LANGUAGE (book
  names, versification, labels, commentary, narration folder, highlights);
  `Edition.id` is the TEXT (chapter cache keys, download state, CDN path). The
  seven classic editions keep `id === code`, so the value persisted under
  `bible:current-translation:v1` before editions existed is still a valid id —
  an existing reader keeps her text; only a fresh install lands on a language's
  default (`defaultEditionFor`: the modern text where one exists — the
  readability-drives-retention bet). Her pick per language is remembered in
  `bible:edition-by-lang:v1` (`chooseEdition` / `editionForLanguage` in
  TranslationsContext); the UI-language coupling waits for BOTH keys to hydrate
  before it runs, or it would march her off the stored edition.
- **Texts** (all zero-cost; licences in pd-text-corpus README "Modern free
  editions" and in About → Acknowledgments, which is where the CC BY
  attribution obligation is met — keep the two in step): `en-bsb` Berean
  Standard Bible (public domain), `es-pddpt` Palabra de Dios para ti (CC BY 4.0,
  ADAPTED: divine names → el SEÑOR / Dios / Señor / el Altísimo, and the
  passages it brackets out are supplied from BES and marked `"from": "es-bes"`),
  `es-bes` La Biblia en Español Sencillo (CC BY 4.0, two typo fixes),
  `pt-blivre` Bíblia Livre (CC BY). Built by `pd-text-corpus/scripts/
  build-editions.mjs`, which prints the verse alignment against `bibles/en`;
  every edition follows KJV numbering except its own omissions/merges (BSB
  drops the 15 critical-text verses, 2 Cor 13:14 merged in PDDPT, Ps 46:2–3
  merged in Bíblia Livre, Rev 12:18 / 3 John 15 extras — the Spanish/Portuguese
  convention).
- **CDN**: `verses.everlandapps.com/editions/v1/<id>/…`
  (`scripts/upload_editions_r2.sh`, ~1,256 files / ~4.6 MB per edition), a
  path-versioned family INDEPENDENT of `CORPUS_COMMIT` — adding a text never
  forces a full corpus re-mirror; re-cutting one = `/v2/`. jsDelivr fallback per
  request at `EDITIONS_COMMIT` (bibleService `FALLBACK_ROOTS`).
- **Narration**: `Edition.audio` — only the texts the recordings were read from
  (KJV, RV1909, Almeida, and 和合本 simplified via the legacy TTS set). It is the
  ONLY switch for the headphones button and therefore for the floating mini
  player: 1.6.4 set zh-Hans to false ("no human-read set" is not "no
  narration") and every Simplified-Chinese reader lost Listen until 1.7.1 —
  before flipping a text to false, HEAD its legacy URL first
  (`__tests__/editions.test.ts` pins the table). For a modern edition the reader passes a null source
  to `useAudioPlayer` and hides the headphones button; the reader guide skips
  its audio step when that ref is empty and its "n of total" counter shrinks
  to match (`bibleGuideCounter(step, skip)`). Free recordings exist for BSB
  (openbible.com/audio — Souer OT 4.5 GB + NT 1 GB, Hays 4 GB, public domain)
  and BES (audiobiblia.org — 0.73 + 0.23 GB, CC BY); none for PDDPT or Bíblia
  Livre. Ingesting them means the per-verse `.timestamps.json` pipeline plus a
  storage decision (R2 free tier is 10 GB) — owner's call, not started.
- **Picker**: `components/LanguageBibleSheet.tsx` lists `editionsFor(uiLang)`
  under the language chips — modern first with a rose "Modern" chip, one-line
  `edition.<id>.desc`, download state, tap-to-switch (no confirm: the UI stays
  readable and it is one tap to undo).

### Daily-verse batches (batch 2 integration, 2026-08-30)

- **The verses bucket (`verses.everlandapps.com`) is its own animal**: shipped
  builds re-fetch it on EVERY cold start (`DailyVersesContext` language effect),
  so a content-breaking batch must NEVER overwrite the keys an old build reads —
  batch 2 would have blanked live users' verse pages (empty `modern.text` +
  the old `slim()` accepting it). Every breaking batch gets its own key prefix
  (`DAILY_VERSES_PATH`, now `v2/`), bumped in LOCKSTEP with the upload script's
  `VERSION` and `DAILY_VERSES_VERSION` (the AsyncStorage cache tag). Same-key
  overwrite + ETag remains fine only for shape-compatible fixes within a batch.
- **modern vs traditional (owner plan C)**: the modern editions (NIV/CCB/…) are
  in copyright and ship EMPTY until licensed; `slim()` (service + bundled gen,
  kept mirror-identical) prefers `modern.text` when non-empty, else falls back
  to the public-domain `traditional` — byte-identical to the in-app chapter.
  Backfill is per-entry and needs no client change. An entry with no usable
  text now DROPS instead of rendering blank.
- **Narration audio is OFF for batch 2** (`AVAILABLE_DAILY_VERSE_AUDIO_LANGS`
  emptied): the audio manifest maps by BARE verseId and batch 2 reuses batch 1's
  ids for different verses — re-enabling without regenerating the manifest from
  batch-2 recordings would voice the WRONG verse. Listen button, prefetch and
  the listen coach all die from that one set; re-add langs only after
  `gen_dailyverse_audio_manifest.mjs` + a full-coverage probe — and when you
  do, re-check the ⓘ-dialog/listen-coach stacking (dialog z60, coaches z90;
  both are one-shots so a collision is rare, but the choreography has never
  been exercised live).
- **Gospels & Psalms hero art** (2026-09-05): 241 per-chapter pieces at
  `covers.everlandapps.com/backgrounds/gp/v1/` (89 gospel chapters + 150
  psalms + Psalm-18's two range pieces), mapped by NAME in
  `constants/gpHeroImages.ts` — morning hero = gospel piece, evening hero =
  evening psalm's, morning psalm's piece sits above its own section. Split
  psalms without range art (105/106/119) fall back to the whole-psalm piece.
  The prayer background stays layered underneath as placeholder + offline
  fallback; art failures degrade, never blank. The HOME section
  (`GospelPsalmCards`) is, since the owner's second 2026-09-06 review, one
  family with TouchPoints: the plan title ("89-Day Gospel & Psalm Reading Plan",
  `gp.planTitle` with `{n}` = `GOSPELS_PSALMS_TOTAL_DAYS`, owner 2026-09-12 — it
  must read as a PLAN; `gp.section` stays the short name for the weekly view) as
  a 20 Lora 600 title ABOVE two
  compact silk cards (`home/SilkGround`, shared with TouchPoints) — 60 px
  rounded art thumbnail on the left, rose caps eyebrow MORNING / EVENING over
  the reading (18 Lora), a rose chevron pill on the right (green check + a
  green "done for today" suffix once the slot is read; "all 89 done" when the
  series is). The full-bleed painting banners with scrims are gone. Home
  order (2026-09-29): verse hero → Today's mood → My Prayers → G&P / My Reading
  Plans (whichever she used last leads) → TouchPoints → Quiz → Her Story (§11d) →
  False Friends (en) → Continue Reading → Share. Convert+upload:
  `scripts/upload_gp_heroes.sh` (sips 1280px q72 JPEG from the owner's PNG
  set). Re-cut art bumps /v1/ → /v2/ in BOTH the script and gpHeroImages.ts —
  never same-name overwrites.
- **Batch numbering is globally continuous from batch 3 on** (owner 2026-09-05):
  batch N covers days (N−1)·60+1 … N·60 (batch 3 = 61–120), id ≡ m_/e_ + day
  padded to three. Batch 2's restart-at-1 was per the old handoff spec — the
  bare-id collision it caused with the audio manifest is WHY the scheme
  changed. Integration publishes the CONCATENATION (v3 = batch 2 ⊕ batch 3,
  240 entries): `coverageDays` is data-driven (max day), so the cycle grows to
  120 days with zero client change — but days 1–60 must stay in the file, or
  half of every user's cycle goes blank. verify_alignment's batch gate now
  enforces id↔day/segment and day-run contiguity, and prints the range.
- **Holiday narration has its OWN availability set** (2026-09-05):
  `isHolidayVerseAudioAvailable` used to read the regular set above, so the
  batch-2 kill switch silently disabled holiday Listen too — decoupled into
  `AVAILABLE_HOLIDAY_VERSE_AUDIO_LANGS`. That set is ALSO empty, for a
  different reason: **the 80 holiday clips are gone from R2**. Commit b5faae4
  verified `…_7languages_holidays/EN|ES|PT/` live on 2026-07-08; the same URLs
  404 as of 2026-09-05 while regular narration in the same bucket still 200s,
  and no local copy exists on the dev machine. Builds ≤35 still offer holiday
  Listen and will 404 on Thanksgiving (2026-11-26) — dead button, no crash.
  To restore: re-upload (or re-TTS) the 80 mp3s + their `.json` timing
  siblings under the exact layout `holidayVerseAudioUrl()` builds (UPPERCASE
  lang folders), probe coverage, then re-add en/es/pt to the holiday set —
  one line, independent of the batch-2 switch. Holiday TEXT overrides are
  unaffected (covers.everlandapps.com/v1/holiday-verses/, probed 200 ×7).
- **`verse_local`** (schema 3.2): Segond/Luther count long psalm titles as v1 —
  shifted psalm entries carry a local number, shown when the ACTIVE Bible is
  fr/de (PrayerFlow `refSource`). **9 entries since batch-2 r2** (was 5): Ps
  62/59/34/20/4/56/46/38/42 — the r2 verse replacements added four more.
  Known accepted edge: an en-UI user reading a de Bible sees the KJV number on
  those (the en file carries no verse_local).
- **Batch-2 r2 (2026-09-05)**: 21 verses duplicated live batch 1 (the content
  agent couldn't see batch-1's list and didn't say so — owner ordered the
  replacement). Only reference + scripture text + prose + exegesis (+
  verse_local fr/de) changed; day/id/segment/structure untouched. mood_tags
  DID follow the new verses on all 21 — contrary to the delivery note, but
  authoring-side only (gen_cdn strips them; the client never reads them).
  Deployed as **/v4/** with the bundled subset unchanged (days 1–3 contain no
  replaced entry). ⚠️ **/v3/ is dead — never reuse it**: the upload script
  used to ignore its dir argument and shipped a stale `_cdn_ready` leftover to
  v3/, and the verification curls cached those bytes at the edge. The script
  now honors `$1`; always spot-check a CHANGED entry after any upload.
- **Batch 3 (2026-09-06)**: days 61–120, `m_061`–`e_120`, delivered under
  `docs/daily-verse-batch3/deliver/` (drafts beside it). Integrated as the
  documented CONCATENATION — batch-2 r2 (120) ⊕ batch 3 (120) = 240 entries,
  `coverage_days` 120 — and published IN PLACE on `/v4/`: the shape is
  unchanged, days 1–60 are byte-identical to what was live, and old builds
  simply grow their cycle to 120 on the next cold start. Gate: batch 3 passed
  `verify_alignment.mjs` (id↔day, contiguity, no empty text) and a zero-overlap
  check against batch 2; fr 7 / de 8 `verse_local` entries; every entry
  carries a `context_note`. Bundled subset (days 1–3) untouched. Next batch:
  merge into the same 7 files (`python`-concatenate authoring files → 
  `gen_cdn_verses.mjs` → `upload_daily_verses_r2.sh <dir>`), keep the
  numbering continuous (batch 4 = days 121–180), and stay on /v4/ as long
  as the shape does not change.
- **Batch 1 re-enters as days 121–180 (owner 2026-09-12: "只要 batch 1 还会显示
  出来就没问题")**. It had been retired when 1.6.0 moved the app from the
  bucket-root files to `/v4/` (batch 2 took days 1–60). The published file is
  now batch 2 r2 ⊕ batch 3 ⊕ batch 1 = 360 entries, `coverage_days` 180, still
  on `/v4/` in place (shape unchanged; days 1–120 byte-identical to what was
  live, proven by regenerating them from the authoring files and diffing) —
  so every build since 1.6.0 grows its cycle 120 → 180 on the next cold start
  and nobody's current day moves (`todayDay = elapsed mod coverage + 1`). Batch
  1 sits LAST so users mid-cycle keep walking forward instead of re-seeing
  batch 2. Numbering: batch 4 = days 181–240. Batch 1's authoring files
  (schema 2, May 2026, previously only in the gitignored `_incoming_verses/`)
  are archived in `docs/daily-verse-batch1/`; they carry no `context_note`
  (four-page prayer flow on those days), three-paragraph meditations, no
  psalms, and the in-copyright modern text (NIV/CCB/…) that 1.4.x showed —
  the merge BLANKS that text so batch 1 ships under plan C like every other
  batch (KJV/和合本/Luther/Segond/RV1909/Almeida). One `verse_local` is
  derived for de (m_131 Joel 2:28 → "Joel 3:1"). `scripts/merge_daily_verse_batches.mjs`
  <out> <batch dirs in day order> [--legacy <dir>] replaces the ad-hoc
  python concatenation (a batch may be numbered locally 1–60 or already
  globally, as batch 3 was delivered; ids ≡ m_/e_ + global day); then
  `gen_cdn_verses.mjs` → `verify_alignment.mjs <merged dir> --legacy-days 121-180`
  (the flag waives only the schema-3.2 context_note and paragraph-shape
  rules for those days) → `upload_daily_verses_r2.sh <dir>`.
- **`context_note`** (schema 3.2): per-language background note, rendered as
  its OWN prayer-flow page right after the verse (owner 2026-09-05 — the
  earlier ⓘ dialog + one-shot SpotlightCoach are retired; the burned
  `guide:contextNote:v1` flag is orphaned and harmless). Days with a note run
  4 pages (verse → context → reflection → prayer), days without stay 3; the
  deep-page indices (`medIdx/prayIdx`) shift accordingly. **The "Today's
  Practice" page is gone** (owner 2026-09-24, "流程太长…全部砍掉"): its
  "Write a Reflection" button now closes the Reflection page and the writing
  feature is untouched (note sheet → 'reflection' journal entry; Save shows
  the shared "Saved" pill (`verseNote.toast.saved` — NOT `common.saved`,
  which is the "bookmarked verse" label, 已收藏), only when non-blank text was kept — `addNote`
  drops blanks, so a blank save just closes without claiming anything). The
  narration clips on the CDN are still cut with the practice step, so
  `screens/prayerFlowSteps.ts` maps pages ↔ clips (verse 0, reflection 1,
  prayer 3 — clip 2 is skipped; the context page maps to the verse clip).
  Narration and the context page are still mutually exclusive today.
  Re-audit receipts (same day): the edge hand-off's forward bound was a stale
  `PAGE_COUNT = 4` — on 5-page days the action page couldn't swipe to prayer
  (3 < 3); now the dynamic `pageCount`. And `hasCtxPage` is LATCHED per flow
  entry so the bundled→cache→CDN identity swap can never add/remove a
  PagerView child mid-swipe.
- **Upstream corpus defects** found by content-side: de ×2 (Ps 119:105
  `meine→meines`, Isa 25:1 `dein→deine`) + es/pt ×7 from batch 1 — fix in
  pd-text-corpus then bump `CORPUS_COMMIT` AND the verify script's pin;
  content deliberately quotes the corpus verbatim, so the app text follows
  the fix automatically.

---

## 11f. Prayer journal — "My Prayers" + "God's Faithfulness" (2026-09-24)

Spec: `docs/handoff-prayer-journal.md` (the pastoral rules in its §1 are
acceptance criteria — no "unanswered" anywhere, no counts of open prayers, no
badges/streak/recap, "In His hands" as honoured as "God answered", prayer text
never in analytics/notifications/widget/logs). Code: `services/prayerJournal.ts`
(types + pure reducers + check-in cadence + sanitising; `prayerJournal.test`),
`state/PrayersContext.tsx` (own key `prayers:v1`, `setItemCritical`, persists in
an effect after hydration, tombstone deletes, collision-safe ids, every write
stamps `editedAt`), `progressMerge` `'prayers:v1': unionByIdNewestEdit()`.
Surfaces: `screens/PrayerJournalScreen` (three segments, no counts, one check-in
card, privacy footer, EXCLUDED from the nav interstitial), `components/prayer/*`
(compose / detail / resolve sheets — the resolve date is a pure-JS day stepper,
no native picker), `components/profile/FaithfulnessCard` (latest answered, never
a number), entries in PrayerFlow (link above Amen, no verse pre-fill, prayer_end
unchanged) and MoodCheckInSheet (heavy moods → request, light moods → a
thanksgiving born answered; the verse is pre-filled), and since 2026-09-28 the
home tab's `components/home/PrayerJournalCard` under Today's mood (her most
recently touched prayer — `latestActivity` — or the invitation; its once-ever
spotlight is §7's prayer-journal guide). Cloud: `backupNow` now
carries keys THIS build does not know from the remote document (§5.2 — an older
build's whole-payload upload wiped every newer key) and reports a payload past
700 K chars once per session (§5.3). Phase 2 (not built): the check-in nudge,
"a year ago today" for answered only, the journey row, the verse-page entry.

## 11b. TouchPoints — topic pages (added 2026-09-05)

**For your season (2026-09-24).** The home card's chips come from her
onboarding answers when she gave any: `constants/lifeSeasons.ts` maps each
questionnaire chip (12), goal (5) and age band (5) to guided topic ids —
strongest first — and `seasonTopicIds(answers, dayNumber)` deals nine from
HER pool, sliding two places a day, topped up from the shared deal when the
pool is short; no answers → `featuredTopicIds`, unchanged. The card then shows
the "For your season" eyebrow + a one-line note (`touchpoints.season*`), and
`touchpoints_topic` carries `season: 1`. Every mapped id is asserted to exist
and be guided (`lifeSeasons.test`). Plans were already answer-driven
(`planRecommendations`); the hourly verse banners are NOT (owner to decide).

The home card "I'm wondering about…" → a topic page (meaning, the five
questions people ask, the verses the tag library gathered) → a question page
(passages with the edition's own notes, answer, takeaway). Data contract of
record: `docs/handoff-topic-tags-engineering.md` (161 frozen topic ids —
ALL guided since batches 4–6 landed on 2026-09-16: 800 questions, 4–5 per
topic, identical question ids and KJV refs in all 7 languages, `refs_local`
per language; versification map for de/fr/es/pt). Guides live in
`pd-text-corpus-work/_work/topic-tags/touchpoints/bundle/` (earlier batches
kept beside it as `bundle-batch1-2` and `bundle-batch3`); a new batch = copy
the 7 `topics-<lang>.json` + manifest there, rebuild with the NEXT
`--version`, upload under the new prefix, bump `TOPICS_CDN_BASE` +
`TOPIC_PAGE_VERSION` together, commit the regenerated index. Shipped prefixes
are never overwritten (Cloudflare caches by key): `topics/v1` serves
1.6.2–1.6.4, `topics/v2` (the 2026-09-16 cut) serves 1.7.0+. Only ONE
language's set stays on disk — the sweep drops the other languages' pages
(each set is ~4 MB of Android's 50 MB AsyncStorage; see §12 "Storage budget").

**Files**: `constants/topicsIndex.ts` (GENERATED — 161 × 7 names, bundled),
`constants/topics.ts` (CDN url, types, `featuredTopicIds`, `formatRef`,
search/sort), `services/topicsService.ts` (one fetch per page, cached forever
under the path version), `components/home/TouchPointsCard.tsx`,
`screens/Topics*.tsx`, `scripts/build_topics.mjs` + `scripts/upload_topics_r2.sh`.
Tests: `__tests__/topics.test.ts`.

**Build → upload**: `node scripts/build_topics.mjs --guides <7 topics-*.json>
--corpus <corpus mirror> --out <dir> --version N` writes the index AND
`<dir>/topics/vN/<lang>/<topic>.json` (v2: 1,127 files, ≈28.6 MB, avg 25 KB,
max 47 KB; `noText` must be 0 — every guide ref resolved in every language)
with verse TEXT inlined — a topic page is one request, never a chapter fetch.
Then `PREFIX=topics/vN scripts/upload_topics_r2.sh <dir>` →
`herbible-verses-7languages/topics/vN/` (resumable, done-list per prefix).
The pages quote the CLASSIC editions (KJV / RVR1909 / Almeida / Luther 1912 /
Segond 1910 / CUV) — a reader on a modern edition (§11) sees the classic text
on topic pages; a per-edition re-cut is a follow-up, not a bug.

**Rules**
- Verse text comes from the corpus mirror at BUILD time, per language, with
  KJV → edition coordinates resolved by `scripts/lib/local_ref.mjs` (`MISSING`
  skipped). The topic-tags versification map is SPARSE — it only lists the
  verses the tags touch — so the resolver applies the de/fr Psalm
  verse-count rule (the same one `constants/versification.ts` uses) and fills
  chapter-boundary holes from mapped neighbours instead of falling back to
  identity, which quotes the wrong verse in a shifted chapter. The tag list is
  relevance-selected (primary tag first) to `MAX_VERSES` 150, shown in
  canonical order, adjacent verses merged into one card.
- References are formatted on the client with the reader's book names
  (`formatRef` → `localizeBookName`), never baked into the payload.
- **Prefetch (owner 2026-09-16: the page must be there before the tap).**
  `services/topicsService`: `prefetchTopicPages(lang, ids)` warms a short
  list (skips stored pages, foreground only, storage-only — the session map
  is for the pages she is reading); `prefetchAllTopics(lang)` sweeps the
  WHOLE language (161 × ~25 KB ≈ 4 MB, two at a time, foreground only,
  de-duplicated per language) and stamps `topics:prefetched:v<N>:<lang>`
  after a clean pass, so later launches cost one read; a pass cut short
  resumes on the next foreground / launch from `getAllKeys` (once), and the
  first sweep of a new version drops pages cached under the old one. A dead
  link stops a sweep after 3 consecutive fetch failures and holds off for
  10 min (`SWEEP_RETRY_MS`) — never 161 hanging requests per foreground; a
  backgrounding interruption is not a failure and retries at once.
  `PrefetchManager` wave D: today's + tomorrow's chips 3.4 s after the app
  is ready, the sweep at 12 s; `TopicGuideScreen` warms a page's `related`
  as soon as the page lands. Its related chips (and the False Friends chips)
  refuse the `push` once `navigation.isFocused()` is false — focus flips
  synchronously on the first dispatch, so a double tap opens one screen and asks
  for one ad, not two (review 2026-09-24). Android AsyncStorage is 50 MB
  (`plugins/withAsyncStorageMaxSize.js`), so the sweep fits with room.
  Tests: `__tests__/topicsPrefetch.test.ts`.
- Home chips = 9 GUIDED topics, the window slides 3 a day
  (`featuredTopicIds(dayNumber)`) — a chip must open a page with something
  to say. Topic ids are frozen; never rename. The card's "N topics, M
  questions" line sums the index's per-topic `questions` counts (4–5), never
  a constant.
- The card ground is the silk (owner: pink/peach/cream) — `home/SilkGround`,
  three stacked LinearGradients, dark copy, white chips — shared with the
  Gospel & Psalm cards since 2026-09-06; the section sits below the pair
  Gospel & Psalm / My Reading Plans. **That pair is ordered per reader**
  (owner 2026-09-24, `services/homeOrder.plansBeforeGospel`): plans lead when
  a plan is in progress and she never opened the 89-day plan, otherwise
  whichever she used more recently (latest completed day, local YMD) leads;
  ties and a reader with nothing in progress keep Gospel & Psalm first. The
  two `TabSection`s carry stable keys so a swap never remounts them.
  Everything else follows §1 (20 Lora '600' titles, 14 Lato meta, radius 14).
- Opening a verse in the Bible passes the UI language's numbering as the
  focus; a reader whose Bible edition language differs from the UI language
  may land one verse off in de/fr — accepted for v1.
- Sensitive-topic answers mention "talk to a doctor / counsellor" but carry
  NO phone numbers (spec §7) — if hotlines are ever added they are a
  region-configured component, not copy.
- Page bodies drift in (owner 2026-09-12: "文本渐入"): the topics list, the
  topic page and the question page wrap their body in
  `components/shared/ContentFadeIn` — 320 ms opacity + 10 px rise on shared
  values, one-shot with a settle/watchdog that hands the view back to plain
  RN, reduce-motion aware, replayed for a new page via `key`. Never
  `entering` here (layout animation = the Android crash family); the native
  stack keeps its 240 ms slide.

### iOS type scale (owner 2026-09-17: every text size +5%)

`utils/iosTypeScale.ts`, imported in `index.ts` right after the Intl polyfill
(before App, so before any module-scope stylesheet), wraps `StyleSheet.create`
on iOS and multiplies every numeric `fontSize` and `lineHeight` by
`IOS_TYPE_SCALE` (1.05). ~760 of the app's ~790 text sizes live in
stylesheets and need nothing; the INLINE ones — the Bible / plan readers'
user-chosen size (`readerFont = scaleFont(fontSize)`, the settings sheet still
shows the chosen number), a few `style={{ fontSize }}` — call `scaleFont()`.
Share-card art (VerseCardArt, BadgeCardArt, MysteryCardArt, PaintingShareArt,
WidgetPreview — Android-only, so moot) is pixel-tuned imagery and stays unscaled. Third-party
stylesheets are scaled too. **Never hand-scale a stylesheet size to "match
iOS" — change the factor.** Android is untouched. Test: `__tests__/iosTypeScale.test.ts`.

## 11c. Original-language lexicon — KJV word study (added 2026-09-17)

Owner: "one-tap original-language dictionary like Literal Word / Accordance";
the card must stay readable — 50–100 words — not a lexicon dump. English KJV
only: the tagging describes that edition's words, and no other edition we
ship has word-level Strong's alignment.

**Sources (all free, all attributed in About → Acknowledgments)**: CrossWire
KJV module 3.1 (`kjv.osis.xml`, word-level Strong's + morphology; "general
public license to use this text for any purpose"); STEP Bible TBESH / TBESG
brief lexicons (abridged BDB / corrected Abbott-Smith, CC BY 4.0, keyed by
Strong's — the full Greek article IS the TBESG text); Open Scriptures
`BrownDriverBriggs.xml` + `LexicalIndex.xml` (full BDB, CC BY 4.0 markup,
public-domain text); the Strong's Hebrew parsing numbers 8675–8809
(`constants/hebrewTenseCodes.ts`). Sources live in
`pd-text-corpus-work/_work/lexicon/sources/`. Open Scriptures' Strong's
JSON is CC BY-SA and is NOT used; the KJV renderings are counted from the
tags instead.

**Build → upload**: `node scripts/build_lexicon.mjs --sources <dir> --corpus
<corpus> --out <dir> --version N` (lib: `scripts/lib/osis_kjv.mjs`). It
checks every verse's tagged text against the app's own KJV chapter files —
31,102 of 31,102 match (17 end-of-epistle subscriptions are appended as plain
text); a verse that ever fails gets `w: null` and renders plain. Output
`lexicon/vN/`: `kjv/<slug>/<n>.json` (1,189 chapters, ~12.5 MB),
`entry/<id>.json` (14,023 cards, ~20 MB: lemma, transliteration, POS, gloss,
≤ 4 senses / ≤ 60 words, KJV count + OT/NT + top renderings, first 40 refs
with snippets), `full/<id>.json` (BDB / Abbott-Smith in a tiny markup: `<b>`,
`<i>`, `<ref r="john 13:35">`), `refs/<id>.json` (every verse with a
snippet, capped at 1,500 — 1,129 words need one), `index.json` (~0.9 MB,
the key-number search), `report.json`. v1: 30,364 objects, 61.7 MB. Upload:
`scripts/upload_lexicon_r2.sh <out> N` (the topics uploader with
`PREFIX=lexicon/vN`; resumable). A re-cut = `--version N+1` + bump
`LEXICON_CDN_BASE` and `LEXICON_VERSION` together; never overwrite shipped keys.

**Client**: `constants/lexicon.ts` (URLs, types, `primaryStrongs` — the last
number in a phrase that is not the article G3588 / object marker H853),
`services/lexiconService.ts` (fetch + AsyncStorage cache under the path
version; `searchLexiconIndex`), `services/lexiconMorph.ts` (Robinson + Strong
parsing codes → "noun, nominative, singular, masculine" / "verb, Qal
Perfect"), `components/bible/TaggedVerseText` (nested `<Text>` spans: tap →
verse toolbar as before, long-press → the sheet), `LexiconSheet`
(useSheetPan, Modal), `LexiconEntryCard` (the six blocks; "Full entry"
streams the article in on demand), `screens/LexiconEntryScreen` (card +
every occurrence, tap → reader focus), `screens/LexiconSearchScreen`
(number / transliteration / lemma / gloss / rendering). BibleScreen loads a
chapter's tags only for `translation.id === 'en'`, keys them by verse, and
runs the two-step lexicon guide (§7); the hint toast (`lexicon.hint`) is now
only its fallback for an unmeasurable first verse. `LexiconSheet` registers
`useSheetSurface` and mounts its Modal only while open (§2 rules 1, 4, 5).
Tests: `__tests__/lexicon.test.ts`, `__tests__/lexiconGuide.test.ts`,
`__tests__/storageBudget.test.ts`.

**Storage**: the durable cache is bounded — `LEXICON_CACHE_BUDGET` (8 MB) via
the LRU ledger in `services/storageBudget.ts` (see §12 "Storage budget"); the
session maps stay at `MEMORY_MAX`. `entry.pos` can be a raw STEP code in v1
(`p`, `t`, `relp` …) — `humanizePos` decodes it at render; the next cut maps
them in `build_lexicon.mjs`.

**Rules**
- The card is the six blocks in that order and nothing more; the full
  article is behind the toggle. Do not add fields to the card without
  re-checking the word budget.
- Lemmas render with NO custom fontFamily — the Latin-subset UI faces have
  no Hebrew / Greek glyphs; the system font does.
- Renderings are counted from the KJV tags with function words stripped
  from both ends and phrases of four or more words left out; a pure
  function word (G2532 "and") therefore shows only its rarer renderings —
  known, accepted.
- Homonyms: STEP splits some numbers (H1254a "create" / H1254b "fatten");
  the KJV tags carry the plain number, so the card shows the first homonym.

## 11d. Her Story — a story every three days (added 2026-09-19)

Owner: "an article every 3 days, a 300–350 pt photo card under the daily
verse, a Read button, text reading, an end button that is not Amen, and a
finished read counts as a completed plan for the badges and the Activity
list." Planned by a content strategist pass (name, cadence, anatomy, copy);
the pieces are the email team's first-person devotionals re-delivered in-app.
**Position changed 2026-09-29** (owner: "一眼 AI 的…放到 quiz 板块下面"): the
card — and False Friends, which follows it — now sits UNDER the quiz block on
the home tab (`TabSection delay={70}` / `{72}`), not under the verse hero. Do
not move it back up without him. He is also still unhappy with the article
TEXT; a rewrite is owed on the content side.

**Identity**: "Her Story" (`story.eyebrow`, uppercased on the card and the
reader header). Not called "devotional" anywhere in code — that word is the
daily prayer flow. Voice: second person, gentle, no author persona.

**Cadence — per device** (`services/storySchedule.ts`, pure, tested):
`story:start-ymd:v1` = the local date the feature first ran on this install
(StoriesContext writes it once through `setItemCritical`; `progressMerge`
merges it by `minYmd`, so a cloud restore may jump forward — correct).
`elapsed = max(0, daysBetweenYmd(start, today))`, `n = floor(elapsed / 3) + 1`,
`current = min(n, count)`, `daysLeft = 3 − elapsed % 3`. Ymd string arithmetic
only — never Date millis (DST). Everyone starts at story 1: an install after
thirty stories still meets the first. Days 1–3 of a story look identical; a
finished story stays on the card (green pill + "Next story in n days" /
"tomorrow" / "More stories coming soon" — the caption never promises a story
the catalogue does not hold); no early unlock. Catalogue exhausted → the last
story stays up, never a hidden or dead card. The archive
(`StoryArchiveScreen`) lists only OPEN stories, newest first.

**Progress = one PlanCompletion record under the reserved slug
`story:<id>`** (`markDayComplete(storySlug(id), 1, 1)`): `completedPlans` and
`completedPlanFinishedDates` grow, so every `planCount` / `planInWindow`
badge counts it with no evaluator change; `planRepeated` cannot fire (totals
come from plan summaries). Counted once — `markDayComplete` early-returns on
a repeated day. Inside `markDayComplete` a `story:` slug skips the journey
"Started a new plan" milestone, the email soft-ask flag and the plan
analytics (StoriesContext logs `story_complete`). `buildActivityTimeline`
emits ONE `planFinished` row for a story (never a day-1 row) and
`ActivityRow` renders it with the story photo + localized title +
`story.activity.sub`. Home "My Reading Plans" ignores story records (they
are finished); the email Worker's `planStarted` filters `story:`
(`workers/herbible-email/src/backup.ts` — deploy with the release).
`PlanCompletionContext` now exposes `hydrated`; the Complete button and the
card's pill wait for it (a write before hydration is dropped by design).

**Card** (`components/home/StoryCard`): its own `<TabSection delay={40}>`
right under the hero; two FIXED heights (the frozen-touch-region rule of §8).
UNREAD = 272 pt (320 until 1.7.1, owner −15 % 2026-09-22): loading-set photo
(`storyPhotoUrl`, bundled `follow_him_day.webp` on error — never a grey box),
flat BLACK veil 0.40 + bottom 45 % gradient, eyebrow top-left, intro (14 Lato,
left, ≤ 2 lines) 20 pt above the centred title (22/27 Lora 600, ≤ 2 lines —
three would reach the foot), Read pill (rose, 47 pt) at the foot. READ = the
card folds to 136 pt (owner 2026-09-22, "a finished story must not own the
home screen"): one row — eyebrow, title 17/22 left-aligned, caption + "All
stories ›" on the left, a 44 pt GREEN_DONE circle with a white tick on the
right; the whole card still opens the story. The fold waits for
`PlanCompletionContext.hydrated` like the pill did. No `entering=`, no
shadow, iOS +5 % through `StyleSheet.create` only.

**Reader** (`screens/StoryScreen`): title 28/36 Lora, "Story n · m min
read" 15, paragraphs 18.5/30 Lato, verse 19.5/31, reference 14, source 13.5
(every content size +8 % on the owner's 2026-09-22 call; the title stays 28/36),
the scripture block after `verseAfter`
(`INK_06`, reference in rose caps — tap opens the Bible at the KJV
coordinate — verse in Merriweather, source line), `ContentFadeIn`, then
**Complete** (rose, 52 pt; green static "Completed" once read; disabled until
hydrated). Complete → `StoryDoneSheet` (in-screen, `useSheetPan` +
`useSheetSurface`, mounted only while open) → on dismiss
`maybeShowInterstitial('plan_end')` → back. The verse text is the app's own
edition, never the pack's: the writers' clause ships only when it sits inside
the corpus verse (`excerpt: true`), otherwise the full verse.

**Content pipeline**: `node scripts/build_stories.mjs --batch <pack.json>
--meta <meta.json> --out <dir> --version 2 --bundle src/constants/storiesBundled.ts`
(pack = the email team's `devotional-weekly-v1` / `-v2-bold` JSON — the
`-bold` packs mark the insight with `**…**`, which the reader renders through
`parseMarkdownLite` (bold = Lato 700; the pipeline passes the asterisks
through untouched); meta = per-piece
`intro` ×7 + `photo` until packs carry them; verse text via
`scripts/lib/local_ref.mjs` from the corpus, `--published <previous
index.json>` for an append-only batch). Validation is hard: id shape and
uniqueness, paragraph ids 1…N (10–16), `verse_after` ∈ ids, all seven
languages with title + intro + every paragraph, the verse resolving in every
language (a MISSING one needs an approved `verse_override`), `photo` ∈
`LOADING_IMAGE_FILES`; warnings for lengths, photo repeats within six and
pack-vs-corpus verse differences. Output `stories/v<N>/index.json` (the one
mutable key — purge after upload) + `stories/v<N>/<lang>/<id>.json`
(immutable; a correction is a NEW id). Upload:
`scripts/upload_stories_r2.sh <out> <N>` (articles resume, the index always
re-uploads). **Versions live**: `v1` = the plain text 1.7.0 reads (its
reader prints `p.text` raw, so it must NEVER receive `**` — that is why the
bold re-cut went to `v2` instead of overwriting), `v2` = the bold text 1.7.1
reads (`STORIES_CDN_BASE` / `STORIES_VERSION`, which also re-keys the
AsyncStorage cache). Delete `v1` only once no 1.7.0 client is left; until
then both are served. The verse rule stands on every re-cut: the corpus has
no Elberfelder / Ostervald, so DE Psalm 68:7 and FR Genesis 16:13 ship
Luther 1912 / Segond 1910 and the German paragraph 11 stays anchored on
Luther's "gibt" (owner 2026-09-23, "对一下比我说了算可靠"). The bundled floor (`storiesBundled.ts`, the first three pieces
×7 ≈ 76 KB) is the offline first paint; `storiesService` layers stored copy
→ CDN over it, refreshes the index once per local day (grow-only: a shorter
index never removes stories), caches articles under a 2 MB `storageBudget`,
and falls back to English (`story_lang_fallback`) when a language is missing.
PrefetchManager wave E (+5 s) warms the current story and, on the eve, the
next. Runway is the owner's constraint: batch 1 is 3 pieces = 9 days.

**Open on the owner**: French Genesis 16:13 (piece 3) ships Segond's full
verse ("Atta-El-roï…"); the pack recommends Ostervald ("Tu es le Dieu qui
voit") via `verse_override` + `approved: true` — his call. No push
notification for a new story (12 a day already).

## 11e. KJV False Friends — the word deck (added 2026-09-19)

Owner: "a plan on the home screen in the same form (as Her Story): the KJV has
many false-friend words; the first batch is 100." The content team's handoff
spec (`~/Downloads/KJV-False-Friends-Handoff-Spec.md`, v1.1) is the
product contract; this section records how the app meets it and where it
deliberately differs.

**What it is**: 100 cards, one KJV word each that modern readers silently
misread. Conflict before correction: the anchor verse with the word marked →
a two-option quiz she must commit to → the verdict (BOTH options resolve in
the same frame; answers are final; a wrong answer says "Not quite", never
"Wrong") → the explanation (no heading) → "What it meant in 1611" (3–5
bullets, ⚠️/🔗/🪤/📌 markers are content). Forward only, single screen,
each reveal scrolls to the TOP of the new block; the action button is inline,
never pinned. English-only content, bundled, no network in the flow.

**Files**: `scripts/data/kjv-false-friends-100.json` (the delivery — never
hand-edited; the team's `build_deck.py`/`validate_deck.py` generate it
from their markdown), `scripts/build_false_friends.mjs` (re-validates every
anchor against the APP's KJV, resolves the reference to the reader's slug,
emits `constants/falseFriendsDeck.ts`; a psalm superscription the deck
folds into the verse is dropped in favour of the reader's text), `constants/
falseFriends.ts` (types, `FALSE_FRIENDS_PLAN_SLUG`, the photo), `services/
falseFriends.ts` (pure: FNV-1a option order, markdown-lite parser with
Hebrew bidi isolates, script splitter, highlight slicer, resume rules,
progress bookkeeping, backup merge — tested), `services/remoteFlags.ts`
(the kill switch), `state/FalseFriendsContext.tsx`, `components/
falseFriends/LiteText`, `components/home/FalseFriendsCard`, screens
`FalseFriendsIndexScreen` / `FalseFriendsCardScreen` /
`FalseFriendsDoneScreen`, `constants/planSlugs.ts` (shared with Her Story).

**Rules the code enforces (spec §2–§5)**
- `card_id` is the identity for progress, analytics and links — never
  `rank`. Option order is DERIVED: `(fnv1a32(installId + ':' + cardId) & 1)
  === 0` → 1611 first; the install id (`falseFriends:install:v1`, a UUID from
  expo-crypto, not backed up) is minted on first use. Tested to land in 40–60 %.
- Highlights use the precomputed `[start, end)` offsets into `display`;
  a bad range renders the verse unmarked and records a non-fatal — never a
  throw, never a runtime string match. "Show whole verse" exists only when
  `display !== full` (67 cards show the full verse).
- Resume: a finished card opens in review (all blocks, quiz read-only, the
  original order and answer); an answered-but-unfinished card fast-forwards to
  S2 with the stored answer — never re-askable; a stored answer under an
  older `content_rev` is discarded, completion kept. Backgrounding keeps the
  state; `ms_to_answer` / `total_ms` exclude backgrounded time.
- Progress (`falseFriends:progress:v1`, per card: answered / rev /
  completed / at) is written once per (card, rev) — the `quiz_answered`
  idempotency key; backup merge keeps completion sticky and the EARLIER
  answer. Nothing is gated; Continue = the lowest unfinished rank.
- The whole deck = ONE PlanCompletion record `deck:kjv-false-friends`
  (badges + Activity row with the deck photo), fired once
  (`falseFriends:deck-done:v1`). Side-plan guards live in
  `constants/planSlugs.ts` for both Her Story and the deck.
- Events (spec §9): `card_view`, `quiz_answered` (chose_modern,
  ms_to_answer, content_rev), `explanation_opened`, `deep_note_opened`,
  `card_completed`, `card_abandoned`, `deck_progress`, `deck_completed`,
  all with `deck_version` + `install_id`; plus `verse_opened`.
- Home card: English UI only (the content is English), `TabSection
  delay={72}` right under Her Story (both below the quiz block since
  2026-09-29), the remote flag `falseFriends` hides it
  (`config/flags.json` on the covers domain — the file does not exist until
  the owner needs it; fail-open; the cached copy is read at hydration and the
  fetch waits 9 s; it is a non-versioned key, so purge it after every edit and
  allow the 12 h TTL: a kill takes up to half a day to reach every device).
  A second flag, `falseFriendsModernQuotes: false`, drops the sentences that
  name ESV / NIV / CSB / NASB in the six explanations (spec §10.2 fallback)
  without hiding the cards.

**Deliberate differences from the spec**: Hebrew/Greek glyphs come from the
system font (the lexicon precedent, §11c) — no bundled fonts; the verdict
amber is the theme `GOLD`; the "modern-version quotation" licence pass and
the UK Crown-copyright question are the owner's (spec §10), and the per-card
`chose_modern` dashboard is a Firebase/BigQuery job, not app code.

**2026-09-24 (owner)**: every non-Merriweather size on the three screens is
+8 % (`FalseFriendsIndex/Card/DoneScreen` — scripture stays 18/29 and
15.5/25; the rank disc keeps its 34 pt box). Entrances, all `ContentFadeIn`
(320 ms, 10 px, shared values, reduce-motion aware — never `entering=`): the
index's header and its first 14 rows drift in 28 ms apart (rows further
down render plain, so a scroll never replays one); on the card each block
drifts in as it is revealed and a review opens as a 70 ms cascade
(`ContentFadeIn` forwards `onLayout`, so the scroll-to-block still measures
against the scroll content); the action button re-enters per stage; the
done screen's lines land 90 ms apart under the Lottie. Page transitions
(RootNavigator): the index slides in from the right (280 ms); a card is
DEALT — `slide_from_bottom` 380 ms, and Next word `replace`s it with the
next card rising the same way (`animationTypeForReplace: 'push'`), back
lays it down; the done screen `fade_from_bottom` 360 ms. The interstitial
`false_friend` fires on Next word / Finish deck after a card she just
completed (§5 Triggers). `falseFriends:deck-done:v1` is in the cloud backup
(sticky), so a restored phone does not record the deck plan a second time.

**Deck II (2026-09-24, addendum A: `docs/handoff-false-friends-deck2-addendum.md`)**
— 89 more cards on the same card component. Files: `scripts/data/
kjv-false-friends-100.json` (Deck I, REGENERATED: `version "2.0"`,
`schema_version 2`, `deck_title`, `related_other_deck: []`; two cards'
copy fixed → their `content_rev` changed, so a stored answer on *suffer* /
*charger* is discarded and completion kept — the resume rule), `scripts/data/
kjv-false-friends-deck2.json` (Deck II), the authored markdown beside them and
the writers' `build_deck.py`. `scripts/build_false_friends.mjs` reads BOTH
(Deck I first — the links resolve against it), asserts `schema_version 2`,
`card_id` unique across decks (189), same-deck `related` inside the deck and
`related_other_deck` in the other, and emits `FALSE_FRIENDS_DECKS` +
`FALSE_FRIENDS_CARDS` (all, Deck I then II; 300 KB). Phrase-highlight
allowlist gained *wise* / *wit* / *person*.
- **One sequence, two chapters** (§A3 defaults, the owner can overrule
  without touching data): the index lists Deck I, a divider (`ff.divider`,
  with Deck II's own count), Deck II; nothing is gated; Continue = the lowest
  unfinished rank of Deck I, then of Deck II (`nextCardId` over the
  concatenated list). Progress is PER DECK: the card header reads
  `Deck II · 7 / 89` (`ff.deckHeader`), the home card shows the current
  deck's count ("II · 7 / 89" once she is on Deck II) and "Completed" only
  when both are done; Next word stays inside the deck; the last card of a
  deck → its completion screen (`FalseFriendsDone { deck }`), and Deck I's
  screen carries `Start False Friends II →` / `Continue …` (hidden once Deck
  II is complete). Cross-deck links: rose-washed chips `Deck I · carriage`
  (`ff.crossChip` — the deck plus the word, never the rank) beneath the 1611
  bullets, `push` with `entry: 'cross_link'`; a retired target does not render.
  Both chip kinds go through `pushCard`, which refuses once `isFocused()` is
  false (a double tap stacked two identical cards, review 2026-09-24).
- **Progress**: one table keyed on `card_id` (unchanged); one plan record per
  deck (`deck:kjv-false-friends`, `deck:kjv-false-friends-2`; `constants/
  planSlugs` side-plan guards; `isFalseFriendsPlanSlug` for the Activity
  row, which titles the second "KJV False Friends II") and one latch per
  deck (`falseFriends:deck-done:v1`, `…:v1:kjv-false-friends-2`, both sticky
  in the cloud backup).
- **Analytics** (§A5): `deck` on every event (`deck_version` is a content
  version both decks share); `card_view` gets `entry` — `sequence` |
  `index` | `cross_link` | `related` (same-deck chip, our addition) |
  `review` (a completed card reopened; it used not to fire at all);
  `deck_progress` / `deck_completed` per deck.
- **Legal (§A9) — the owner's call, not engineering**: the remote flag
  `falseFriendsModernQuotes` strips only the six Deck I cards that NAME a
  modern version; 166 unattributed "Modern versions read '…'" phrases across
  both decks are not covered by any flag. Spec §13's sign-off stays open
  until he decides (content pass vs. paraphrase everything).

## 12. Release

Full procedure in `docs/release-build-runbook.md`. The parts that get forgotten:

- **Always build BOTH platforms** — `npm run build:all`. Never hand over an
  Android-only command.
- `eas-cli` is installed nowhere; every EAS command goes through
  `npx --yes eas-cli@latest` (which the `build:*` / `submit:*` scripts already do).
- **Propose the version number and edit it in the same pass** — semver against what
  shipped (new user-facing feature → minor, fixes only → patch). Version lives in
  `app.json` and nowhere else; the Profile footer reads
  `Constants.expoConfig?.version`. `versionCode` / `buildNumber` are remote +
  autoIncrement — never edit by hand.
- `android/` is CNG-gitignored; everything Android-native is a config plugin
  (notifee maven, KGP pin, fbsdk placeholders — the app crashes without those).
- `play-service-account.json` is only needed for `eas submit -p android`.

### Play's "recommended actions" — what we deliberately do NOT do
Checked 2026-08-09 against v1.2.0. Three of the four are noise or product decisions;
re-deriving this costs an hour, so it is written down.

| Play says | Verdict |
|---|---|
| **Deprecated edge-to-edge APIs** (`Window.get/setStatusBarColor`, `setNavigationBarColor`) | **Nothing of ours to change.** Every named call site is inside React Native — `StatusBarModule$b.runGuarded`, `StatusBarModule.getTypedExportedConstants`, `WindowUtilKt.enableEdgeToEdge`. Verified: `app.json` sets no `androidStatusBar` / `androidNavigationBar`, and the app's only StatusBar usage is `<StatusBar style="dark" />` (content style, not a colour). Deprecated ≠ broken: under edge-to-edge on Android 15 those setters are already no-ops, which is *why* RN calls `enableEdgeToEdge`. Goes away when RN does. |
| **Remove orientation/resizability restrictions for large screens** | Real, but a **product decision**, not a checkbox. `orientation: "portrait"` + `ios.supportsTablet: false` is the design, and every layout rule here assumes portrait phone widths. From Android 16 large screens ignore the restriction, so the consequence is that our layouts must merely *survive* landscape on a tablet/foldable — phones still honour portrait. Making the app genuinely landscape-capable is a project; do not start it inside a release. |
| **Bitmap image optimization** | **Already satisfied.** The puzzle collection grid uses the 420 px `thumb/` variant (`artThumbSource`); the 1200 px `full/` is only the detail view, the board and the share card. Glide *and* Fresco both appear because RN uses Fresco and a native dependency (widget / notifee) bundles Glide. Generic advice. |
| **R8 optimization** | "Optimization isn't enabled" means R8 **full mode** (Expo's default is compat); we already set `enableProguardInReleaseBuilds` + `enableShrinkResourcesInReleaseBuilds`. Full mode can strip what reflection-based libs need (Firebase, Reanimated, Notifee, Play Billing) and is only provable by building and exercising the app on a device. AGP 9.0 is not available on Expo SDK 54 either. **Never inside a release window** — its own build + test pass, or not at all. |

### Reading ANRs
Play's issue clusters only cover the ANRs it could collect a trace for. On v1.2.0 the
CSV export (Android vitals → the metric's ⋮ → Download CSV) showed **12** user-perceived
ANRs while the issue list showed **2**. Always export the CSV for the real volume, and go
to **Firebase Crashlytics** for the traces — it captures Android ANRs automatically via
`ApplicationExitInfo` on API 30+, and `@react-native-firebase/crashlytics` is already
wired with collection enabled.

### Stability playbook — why our crashes & ANRs happened, and the rules for every new feature
Written 2026-08-18 at the owner's direction after the ANR (~1% vs 0.47% cap) and
user-perceived-crash (cap 1.09%) crises. Both metrics gate Google Ads delivery
and Play ranking. **Read this before building ANY new feature.** The ledgers
below record what happened; this section is why, and what to do instead.

**Why they actually happened — three mechanisms, all receipted below:**
1. **Main-thread lock convoys at cold start (the ANRs).** Heavy SDK inits
   (GMA, UMP) plus an *invisible* dependency chain — RN wires a WebView-backed
   cookie jar into every `fetch`, so the first network call did first-touch
   WebView init on an OkHttp thread while holding process-wide locks
   (DisplayManagerGlobal) that main needs for layout. Nobody "added a bug";
   four legitimate initializations convoyed on hidden global locks, and slow
   devices stretched the window past the 5s input budget.
2. **Async animation vs. tree ownership races (the crashes).** reanimated
   layout animations schedule native mutations across threads; on a stalled
   UI thread the view can be deleted before the scheduled work runs, and the
   zombie work then mutates a dead tree (`Unable to find viewState`). Any
   library that touches native views asynchronously can lose this race, and
   low-end devices widen every window.
3. **Hidden library contracts (the near-misses that reviews caught).** A
   shared provider's swap crashed because *other* consumers cast unchecked
   (Pattern S); a faithful backport carried the upstream bug its own
   follow-up had to fix (Pattern T). Compile success proves nothing about
   runtime casts, JNI name lookups, or ProGuard survival.

**The rules — apply to every feature, no exceptions:**
- **Main-thread budget is ~zero.** No disk I/O (SharedPreferences first
  load, file reads), no bitmap decode, no synchronous binder-heavy calls on
  main or in BroadcastReceivers. Anything that can take >1ms goes to a
  background thread; only view building and `addView` stay on main. (The
  overlay-cards module violated this on day one — decode at the unlock
  moment — and was caught by review, not by testing.)
- **Nothing new in the cold-start window.** No SDK init, warmup, or fetch
  added to `Application.onCreate` / first frames without explicit deferral
  reasoning written down. The 6s Android ads deferral and the cookie-inert
  client exist to EMPTY that window — do not refill it.
- **New dependency = check its Android vitals record first.** Before adopting
  any native-code library: search its issue tracker for "ANR", "viewState",
  "deadlock"; read how it initializes; know which threads it touches. Pin
  exact versions via the lockfile. Upgrades only with receipts — tarball-diff
  the classes in your crash stacks (never upgrade-theater).
- **Layout animations (`entering`/`exiting`) are the #1 crash source on
  low-end Android.** Keep them off unbounded lists; prefer shared values for
  sheets (already the design rule); when the reanimated patch or version
  changes, re-walk its upstream fix history (Pattern T).
- **Shared providers/factories/registries: close the safety argument over
  ALL consumers** — grep node_modules, not just the file you read (Pattern S).
- **Runtime claims need runtime receipts.** JNI by-name lookups, ProGuard/R8
  survival (check consumer rules AND the shipped AAR's proguard.txt),
  unchecked casts, feature flags — verify each against source; a green local
  compile is table stakes, not proof.
- **Native/plugin changes verify locally before EAS**: node-simulate config
  plugins against the real generated files; `compileDebugKotlin` /
  NDK-compile the touched module; both platforms build together.
- **After every release**: read Play vitals **split by app version** ~3 days
  post-rollout (never the blended 28-day number), export the CSV for real
  volumes, and sweep Crashlytics for new issue signatures. A regression
  caught in week one is a patch; caught in week four it is a 28-day-window
  penalty.
- **When a crash/ANR batch lands**: traces first, families second, receipts
  third — no fix without a named mechanism, and every claimed fix states how
  it will be verified (which metric, which version, which date). Record the
  verdicts in the ledgers below so the next batch starts warm.
- **Storage budget (audit 2026-09-18).** Android's AsyncStorage is ONE SQLite
  file capped at 50 MB (`plugins/withAsyncStorageMaxSize.js`); when it is full
  every `setItem` rejects, and the progress writers all `.catch(() => {})` —
  the streak, read chapters, badges, plan days and quiz then silently roll
  back on the next cold start (cloud backup snapshots the same stale rows).
  Rules: (1) every RE-FETCHABLE cache is bounded — the lexicon by the LRU
  ledger in `services/storageBudget.ts` (`createCacheBudget`), topic pages by
  keeping one language on disk; (2) every progress write goes through
  `setItemCritical` (same file): on rejection it drops the re-fetchable
  prefixes (`RE_FETCHABLE_PREFIXES`), retries once and records
  `storage_write_failed` + a Crashlytics non-fatal once per session. A new
  cache = a new budget; a new progress key = `setItemCritical`. Downloaded
  Bible editions (`bible:ch:`) are deliberately NOT droppable — she chose them.
  Rows under a SUPERSEDED corpus tag are another matter: every `CORPUS_COMMIT`
  bump re-keyed `bible:ch/idx/dl/commentary` and abandoned the old rows (5–8 MB
  per downloaded edition, for good). `bibleService.purgeStaleBibleCache` sweeps
  them — once per process, ≤100 keys per `multiRemove`, `PrefetchManager` wave G
  at 13 s under Wave F's overlay/foreground gate, `bible_cache_purged {rows}`
  when it found any (review 2026-09-24; test `bibleServicePurge.test.ts`). The
  download-state write is best-effort like the chapter writes: a full disk no
  longer rejects out of `downloadFullTranslation`.

### Two safety nets under every JS error (2026-09-16, owner: "no more of this")

- **`components/RootErrorBoundary`** wraps the whole provider tree (outside the
  `treeEpoch` fragment in App.tsx). A render error anywhere below used to have
  no boundary above it, so RN reported it as fatal and the process died. Now it
  is recorded to Crashlytics (non-fatal, full component stack, key
  `js_boundary`) and a calm branded page offers one button that remounts the
  tree — every context re-hydrates from storage, nothing is lost. The fallback
  depends on nothing that could have failed: no contexts, no hooks, plain RN,
  `lookupString` with the device language.
- **JS-fatal recovery** in `services/crashDiagnostics.ts`: an error that
  escapes every try/catch (event handler, timer, a commit-time loop like the
  update-depth one) reaches RN's global handler as FATAL. The handler now
  records it (non-fatal, key `js_fatal_recovered`), remounts the tree
  (`setFatalRecovery` ← App's `treeEpoch`) and returns — the process lives.
  It steps aside and lets RN crash when recovery cannot work: `__DEV__` (red
  box), no recovery registered, two recoveries already inside a minute (a boot
  loop must fail loudly), or the remounted tree never renders within 4 s
  (`RecoveryAck` inside the keyed fragment calls `ackRecovery`; React itself
  may be wedged, and a frozen app is worse than an honest crash). Both nets are
  visible in Crashlytics as non-fatals — a rising `js_fatal_recovered` count
  is a bug to fix, not a success.
- **`removeClippedSubviews` is off** on `PlanCategoryScreen` (the only user):
  clip-culling detaches rows natively behind React's back and was the
  catalogued in-app suspect for the viewState / null-child-slot family. Do not
  add it to any list; the lists here are short.
- The chapter cache self-heals: a corrupt `bible:ch:*` entry is dropped and
  refetched instead of throwing on every open; a corrupt download-state entry
  reads as "none".

### Crash triage ledger (Crashlytics batch 2026-08-13, 6 issues / 17 events)
Verdicts recorded so the next report starts here instead of from scratch. Method for
"can a dependency patch fix it": **download the patch tarball and diff the exact class
in the stack** — RN 0.81.6 and worklets 0.5.2 were both checked this way and neither
touches the crashing classes, so no upgrade theater.

### User-perceived crash 2026-08-18 (`RetryableMountingLayerException: Unable to find viewState for tag`)
NOT the ANR problem — this is a hard crash: RN Fabric's `addViewAt` inserts into a
parent whose viewState is gone, the exception is not in `ReactIgnorableMountingException`'s
allowlist, and the process dies. `com.facebook.*` frames mean React Native itself
(Meta authored RN — every RN app's stacks look like this), NOT the Meta ads SDK.
Receipts chain, so the next reader can re-verify in minutes:
- Two Play samples, one via React's own frame callback, one via
  **reanimated's UI flush** (`worklets AnimationFrameQueue → NativeProxy.performOperations
  → scheduleMountItem` draining the mount queue synchronously). Real low-end
  devices (Redmi, moto g15), 1.3.0/1.4.0/1.4.1 all affected — NOT the emulator farm.
- All three shipped releases pinned reanimated **4.1.7** (verified via
  `git show <tag>:package-lock.json`), and 4.1.7's release notes carry none of the
  upstream fixes for this family.
- Upstream: software-mansion/react-native-reanimated#7493 is the canonical issue
  (Android + Fabric + entering/exiting animations; the start lambda is scheduled
  to the UI thread, the view can be deleted before it runs). Fix lineage:
  #7798 (Jul 2025, merged before the 4.1 branch cut → presumed in 4.1.x),
  **#8083** (Sep 2025, "check if view is mounted before each animation-frame
  update" via `FabricUIManager.resolveView`), **#9660** (Jun 2026, don't resurrect
  cancelled animations — the final fix that closed #7493).
- What we ship: **patches/react-native-reanimated+4.1.7.patch = a backport of
  #8083 PLUS the #9649 guard, PLUS (2026-09-13) the NodesManager draw-pass
  policy on the event path, PLUS (2026-09-16) the idle fast path in
  `pullTransaction`** (11 files, all Android behavior `#ifdef
  ANDROID`-gated; positional struct init orders verified against 4.1.7;
  `resolveView` exists in RN 0.81.5 FabricUIManager.java:1018; `jsInvoker_`
  inherited from TurboModule). Applied by patch-package via the `postinstall`
  script — EAS runs it on `npm install`, and a non-applying patch FAILS the
  EAS build loudly (patch-package's ci-info knows EAS_BUILD).
  ⚠️ The #9649 guard is NOT optional: bare #8083's `preserveMountedTags`
  crashes with `IllegalViewOperationException` when a tag is registered but
  its view is mid-preallocation and a third-party ViewManager dispatches an
  event synchronously from createView — **lottie-react-native does exactly
  that**, and we ship it. Upstream issue #9636; the fix was emergency
  cherry-picked into BOTH maintained stables (#9827/#9758). Caught by the
  round-2 swarm review BEFORE any build carried the bare backport.
  Inherited-and-accepted (upstream-identical, do NOT hand-fix): a JS-thread
  pull skips updates but still cleans finished animations (upstream PR #8852,
  open) — only bites duration-0 animations, which src/ has none of; and the
  unmerged teardown guard PR #9449. Re-evaluate both when upstream merges.
  #9660 is NOT backportable: it targets the Legacy/Experimental proxy split that
  4.1.7 predates, ±300 lines of concurrency C++ — that's the fork-the-bridge risk
  class. Residual: the resurrection path #9660 fixes can still fire; expect
  reduced-not-zero. Watch the 4.1-stable branch for cherry-pick releases (4.1.8+)
  and DROP our patch when one carries #8083/#9660.
- reanimated 4.5.x requires RN 0.83–0.86 + worklets 0.10+ → a line upgrade is an
  RN/SDK upgrade, not a crash fix. Do not "just bump".

### ANR batch 2026-08-17 (Play rate ~1%, threshold 0.47% — 5 traces, 3 families)
The rate is a **28-day trailing window**: it falls only as fixed builds take over
the fleet, never overnight. Families, each with its receipt:
- **B — cold-start lock convoy (traces 1, 4; the bulk).** Four parties convoy on
  the WebView/Display global locks at launch on slow devices: the WebView
  provider load (held for SECONDS on old hardware, entered via the first
  fetch's `ForwardingCookieHandler → CookieManager.getInstance`), GMA
  `MobileAds.initialize` (Blocked on DisplayManagerGlobal, on mqt_native), UMP's
  `WebSettings.getDefaultUserAgent` (Blocked on WebViewFactory), and main's own
  layout `getDisplayInfo` → 5s input budget gone. The traces show pre-1.4.1
  sessions (getInstance on an OkHttp request thread; no warmup thread) — but
  **that proves only their age, NOT that 1.4.1 works** (owner correction
  2026-08-17: Play vitals lag ~3 days and 1.4.1 had just shipped, so old
  sessions are all the data COULD contain; fix efficacy stays unproven until
  per-version vitals land). Hence 1.4.2 stops betting on timing and removes the
  trigger class outright, three layers:
  1. A **cookie-inert jar that implements `CookieJarContainer`** injected as
     the OkHttp factory in MainApplication (withCookieWarmup.js layer 1) —
     `loadForRequest` returns empty without ever touching
     `ForwardingCookieHandler`, and `setCookieJar` discards the WebView-backed
     jar every consumer tries to wire in. So the CookieManager hop is gone
     from RN fetch AND Fresco image requests, on any device, at any time.
     ⚠️ **NOT `CookieJar.NO_COOKIES`** — the first cut used that, and it was
     a guaranteed cold-start ClassCastException caught by the 2026-08-17
     swarm review before any build carried it: the factory client feeds EVERY
     `OkHttpClientProvider` consumer, and two of them cast the jar UNCHECKED
     at startup (`FrescoModule.kt:161`, eager-init; `ExpoFetchModule.kt:31/47`,
     registered by every Expo app). Only NetworkingModule type-checks. The
     "NetworkingModule is safe" audit was true and insufficient — a safety
     argument must close over ALL consumers of a shared provider. Audited
     cookie-free: CDN public, CF Access header-based, Firebase native
     networking, no WebSockets, no clearCookies callers.
  2. The warmup thread stays for the remaining WebView consumers (UMP's
     consent form is a WebView).
  3. Android ads init (GMA + UMP) deferred 6s past interactions-settled
     (`ADS_INIT_COLD_START_DELAY_MS`, App.tsx). **Install day was fully
     exempt** (swarm finding): onboarding_first must land before onboarding
     ends, and the fresh install is the slowest init path; the ANR cohort is
     existing users' daily cold starts. A hot-start return whose excursion
     fits inside the init window is dropped — known, rare, fail-safe. iOS
     untouched. **Amended 2026-09-05 (owner: stability first)**: the full
     exemption made day-0 initAds land on top of RN's first-frame burst —
     the last unstaggered heavyweight in the day-0 window and the prime
     suspect for 1.4.2's residual ANR trickle (7 events/17d, CSV; sporadic,
     no burst → residual class, not a new pathology). Day-0 now staggers
     initAds by `DAY0_ADS_INIT_STAGGER_MS` (2.5s) and the first-open gate's
     pending watchdog grew 12s→15s to keep the ad's fill window whole; the
     loading overlay already shows verse-on-photo + the ads notice, so the
     wait is dressed. Verify via Crashlytics ANR (filter day-0 cohort) on
     the release that ships this.
  **Swarm-review hardening of the hot-start beat (same batch)**: the suppress
  flag is consumed only when it actually decided the outcome (an iOS
  control-center flap during the ~4s TestFlight fallback fetch was burning
  the store-review protection); and the decision no longer bets on the
  PRAY-action drain landing inside 600 ms — it reads the pending-route stash
  itself (`peekPendingRoute`; `src/services/pendingNotifRoute.ts` owns the
  key for index.ts + DeepLinkHandler + adFrequency). Overlay-cards module:
  verse art now decodes off-main before the window posts, and `remove()`
  clears refs on "already detached" instead of pinning a bitmap-sized tree in
  a cached process.
  **Verification plan, not assumption**: Play Console → Android vitals → ANR
  rate split BY APP VERSION, first readable ~3 days after 1.4.1/1.4.2 reach
  users. Judge each version's own rate; never read the blended 28-day number
  as a fix signal.
- **A — worklets serialization burst on main (trace 2; the Play-titled issue).**
  Main runs a deep recursive `SerializableWorklet/SerializableObject::toJSValue`
  chain (each worklet evaluated onto the UI runtime, hermes memset = source
  copy) on an armeabi-v7a device while mqt_v_js is also Runnable — a big
  worklet tree being installed on a weak 32-bit phone, through the
  mutex-guarded `RetainingSerializable` (the AroundLock/ReentrancyCheck frames).
  **Upstream receipt (checked 2026-08-17)**: reanimated PR #10264 is a complete
  rewrite of exactly this class — lock-free per-runtime cache for
  `RetainingSerializable`, "major performance gains where 2+ runtimes use the
  serializable" — merged 2026-08-14 into a FEATURE BRANCH, in no release yet
  (worklets latest 0.11.4 predates it). Watch for the release that carries it;
  upgrading before then is the exact upgrade-theater this ledger bans. If B's
  elimination alone doesn't pull the rate under 0.47%, the interim lever is
  reducing first-paint worklet volume — profile on a real armeabi-v7a device
  first.
- **C — HardwareRenderer.setStopped future-wait while backgrounding (traces 3,
  5).** Main waits for the render thread during window stop; trace 3's RT is
  mid-draw calling the Java frame-complete callback and stalled in an art
  transition; trace 5's RT is already idle (snapshot after the fact). AOSP
  stop-handshake stall on loaded devices — no app-side lock of ours in any
  frame; expected to shrink as A and B shrink the load spikes. Watch, don't
  chase.
**Emulator-farm / analysis-sandbox noise. ZERO real users. No code change — and none
possible.** Read the four receipts before ever re-panicking over this bucket:
1. **Every trace runs as x86_64 while claiming to be "OnePlus8Pro"** (`Native lib dir:
   …/lib/x86_64`). A real OnePlus 8 Pro is a Snapdragon 865 — arm64 — and physically
   cannot run an x86_64 process. Device mix on the issue: 78% "OnePlus", 19% "Google"
   (the stock AVD reports as a Pixel), and **3% literally "Qemu"**. 97% proximity-on,
   3% rooted, 50% background — all emulator defaults.
2. **Our AAB ships the library they can't find.** Verified in the 1.4.0 artifact:
   `base/lib/x86_64/libreactnative.so` present (all 4 ABIs). Any install SERVED BY
   PLAY has working libs on any ABI — a Chromebook user does not crash. The crashing
   installs' SO-source lists lack the libs entirely (arm-only sideloads/repacks on x86
   images; one trace even hunts `x86_64` INSIDE `split_config.arm64_v8a.apk`).
3. **`com.mojito.*` / `org.mojitoaspectj` frames woven into system classes**
   (MessageDigest, Locale, SharedPreferences, getPackageInfo) and an
   `InMemoryDexClassLoader` hook that DUMPS Meta's in-memory ads DEX to disk. That is
   an AspectJ instrumentation sandbox — analysis/repack tooling, present on no real
   user's phone.
4. **Cadence is a machine's**: 15 of 17 exported traces landed 06:19–06:31 on one day,
   with TWO different install hashes inside those 12 minutes (uninstall→reinstall
   loop), and the crash exists identically on 1.3.0 / 1.4.0 / 1.4.1 → not a
   regression from anything we shipped. Absolute volume: ~32 events over 6 days
   against the whole live install base; 1.4.1 shows exactly 1.
**Standing rule**: this bucket is only worth reopening if a trace shows an arm64
`Native lib dir` + real Play split paths for arm64 + a device model whose hardware
matches its ABI. Otherwise it is farm traffic scanning the APK. Do not "fix" it by
catching the SoLoader throw in onCreate — an app without its native library has
nothing to fall back to, and the only population served would be sandboxes.

| Issue | Verdict |
|---|---|
| `SurfaceMountingManager.getViewState` — "Unable to find viewState for tag" (7 users, 1.3.0–1.4.0) | **RN Fabric internal race — verified against the FULL trace** (owner exported issue `4f8a216f…`, session `6A7DA281…`, read 2026-08-13; the first verdict predated the export and said so). Hard facts from it: the fatal op is `addViewAt` → **parent** tag's viewState already gone, `Surface stopped: false`; the throw escalates because `dispatchMountItems` only soft-logs `ReactIgnorableMountingException` and RETHROWS everything else (MountItemDispatcher.kt:238); **all 179 threads carry zero app frames** and `mqt_v_js` was idle-polling at crash time, so the batch was not a JS-side commit; device was MIUI, session had live audio streams + AdWorkers + a WebView. Unchanged in 0.81.6 (tarball diffed). Two in-app suspects CATALOGUED, not accused: `PlanCategoryScreen`'s FlatList runs `removeClippedSubviews` (clip-culling is the classic parent-gone-mid-batch source), and 6 `exiting=` layout animations (BibleScreen ×3, PlanDayWalk ×2, ProfileScreen ×1 — exit animations delay removal on Fabric). **Decision rule:** when `last_screen` data arrives, if crashes cluster on one of those screens → drop `removeClippedSubviews` / convert that screen's `exiting=` to shared-value fades. No blind mutation before attribution. 2026-08-28 batch: one more session (`6A914DDB…`, still **1.4.2 (32)** — pre-patch) via the plain Fabric frame callback, and one on **1.4.0 (26)** (`5385729e…`) surfaced through `reanimated NativeProxy.performOperations` — squarely the class the 1.4.3 patch (#8083+#9649) claims. Every sighting to date is a pre-33 build; the fix's verdict still rides on 33+ vitals |
| `MainApplication.onCreate` — SoLoader "couldn't find DSO: libreactnative.so" (2 users, 6 events, 1.4.0) | **Install integrity, not code.** The ABI split is missing → sideload / backup-restore of the base APK alone. Play's installer-check protection is already ON; the old `play:core` MissingSplits reinstall dialog has no equivalent in the modern Play libraries (verified in the local gradle cache). JS never runs, so nothing in this repo can catch it. Watch whether it spreads past sideloaders. 2026-08-28: sibling signature on **1.5.0 (35)** (`266d1822…`) — `libc++_shared.so` missing, and the SoSource dump shows the install's own lib dir as **x86_64** while every split is **arm64-v8a**: an ABI-mismatched install (backup-restore onto different silicon / cloner / x86 emulator image). Same verdict: install integrity, zero app frames, not app-fixable |
| `AndroidUIScheduler.triggerUI` (worklets) → RetryableMountingLayerException (1 event) | Same Fabric race surfaced through a worklet callback. worklets 0.5.2 doesn't touch the class. Monitor |
| `HsdpShimActivity` — targetPackageName null (1 event, **1.2.0 only**) | Google's own Play-delivered shim (`com.google.android.play:hsdp`), Google-internal IllegalStateException, zero frames of ours possible. n=1, so "gone since 1.3.0" would be an overclaim — one event just never repeated. **Close** (not mute): Crashlytics auto-reopens a closed issue on recurrence and fires a regression alert, so closing costs nothing and keeps the Open list meaning something |
| `NativeAnimatedNodesManager.connectAnimatedNodes` — "child [1114] does not exist" (1 event, 1.4.0) | **Full trace read** (owner export `bb42a75e…`, 2026-08-13). The connect flushes in `didDispatchMountItems` against an already-dropped child node — a native-DRIVER RN Animated op racing an unmount. Investigation, recorded because the first two steps were wrong turns: (1) "we only use Reanimated" was FALSE — `WideSwitch` imports RN core Animated; (2) but WideSwitch is `useNativeDriver: false` (JS driver never enqueues connect ops), so it is CLEARED; (3) the ubiquitous native-driver producer is **RN's own TouchableOpacity press feedback** (`TouchableOpacity.js:242`, `useNativeDriver: true`) — a tap whose press animation races the navigation-unmount it triggers, reachable from any screen. RN-internal; the only app lever is a wholesale Pressable migration, unjustified at n=1. Monitor with `last_screen` |
| `Preconditions.checkState` (Fresco, 1 event, 1.3.0, Android 11) | **Full trace read** (owner export `ed6a19cf…`): fatal is pure Fresco — `PipelineDraweeController.getImageInfo` checkState on a closed image ref during `reportSuccess`, i.e. the result arrived after the drawee was torn down. Zero app frames in 1,730 lines; the only our-side activity was an expo-file-system download coroutine (prefetch). Fresco is RN's Android `<Image>` backend — library-internal. Monitor |
| `ViewGroup.dispatchVisibilityChanged` NPE (1 event, 1 user, **1.4.2 (32)**, Motorola, Android 12, backgrounded) | **Full trace read** (owner export `bacaba93…`, 2026-08-22). Fatal is 100% framework: `handleStopActivity` → `setVisibility` walks 8 levels down and hits a **null slot in a ViewGroup child array** — the corruption happened EARLIER; backgrounding only tripped over it. All 148 threads carry zero app/RN frames at crash time (JS + mounting idle; live prayer-audio sockets in the dump = she backgrounded while listening). Same unmount/detach-bookkeeping family as the `getViewState` row above (clip-culling / delayed removals are the classic null-slot sources), but a DIFFERENT signature — the 1.4.3+ reanimated patch does not claim it. Pre-fix build: **monitor whether it ever appears on build 33+**; if it clusters, attribute via `last_screen` before touching anything. 2026-08-28: second event (`6A8DF741…`, 2026-08-25), still 1.4.2 (32), different Android build (ViewGroup.java:1612) — n=2, both pre-fix, still nothing on 33+ |

### ANR batch 2026-08-14 (Play console, 1.4.0 (26)) — all four traces read
Four issues, 4 events, 4 users; threshold breach is small-denominator arithmetic, but
one class had a real app-side trigger and it is now FIXED. All four are `Input
dispatching timed out (No focused window)`. Verdicts, each from its exported trace:
| Wait site | Trace verdict |
|---|---|
| `ForwardingCookieHandler.getCookies` (Android 11) | **CONFIRMED + FIXED (`plugins/withCookieWarmup.js`).** Holder identified: our own ad-config fetch thread (`OkHttp everlandapps.com`) doing FIRST-TOUCH WebView init through RN's cookie jar — `CookieManager.getInstance → WebViewFactory → createApplicationContext → DisplayManagerGlobal.getDisplayInfo` (takes the process-wide DMG lock) → a binder `IDisplayManager.getDisplayInfo` that hung >5s. Main thread blocked on the same lock in ReactRootView's layout-time orientation check. The plugin pre-warms `CookieManager.getInstance()` on a background thread in `Application.onCreate`, so the first touch happens before React's layout listener exists and never again on a request path. Residual: a >5s system_server stall can still hurt anything display-locked; our standing trigger is gone |
| `libhwui setStopped` (Redmi Note 12, Android 15) | Main thread waits in `HardwareRenderer.nSetStopped` (window STOPPING — activity transition) for the render thread, which is itself blocked calling BACK into Java (`setFrameCompleteCallback` JNI). System/RN-internal suspension tangle; no app frames, no lever. Watch with `last_screen` |
| `libart WaitHoldingLocks` (OnePlus N100, Android 11) | Same `nSetStopped` wait — but the RenderThread was IDLE (`waitForWork`): the stop request was lost/never picked up. hwui/driver bug on that device class; no lever |
| `libworklets jsi::WithRuntime` (Galaxy A10s, armv7) | Main thread >5s inside `SerializableWorklet::toJSValue` + Hermes on a weak 32-bit device — reanimated serializing worklets on the UI thread. worklets 0.5.2 is native-identical (verified), no upgrade fix. If it recurs with `last_screen`, the lever is reducing simultaneous worklet mounts on that screen |

**`last_screen`**: every navigation stamps a Crashlytics attribute + breadcrumb
(`setCrashScreen` in services/firebase.ts, fed from App.tsx's nav hook). RN-internal
crashes carry no app frames — this key is the only attribution the next occurrence
will have. Filter by it in Crashlytics before theorizing.

### Crash 2026-08-31 (1.4.2 (32)) — `IllegalStateException: targetPackageName is null`, HsdpShimActivity
Google's Play `hsdp` library (transitive dep of `play-services-ads` — we never
reference it) ships `HsdpShimActivity`, which validates
`intent.getStringExtra("target_package_name")` only in `onAttachedToWindow` and
throws when it's missing → process death. **No upgrade exit** (receipts
2026-09-05): GMA 25.4.0 (latest; what RNGMA 16.4.0 pins) still declares hsdp
2.0.1 in `play-services-ads-api`'s POM, and a javap diff of hsdp 2.0.1 vs 2.1.0
(latest) shows the identical unguarded throw; the launch-intent construction
lives outside our APK (Play/GMA side). FIXED app-side:
`plugins/withHsdpCrashGuard.js` registers ActivityLifecycleCallbacks in
MainApplication and `finish()`es exactly the doomed configuration (shim created
with the extra null) in `onActivityCreated`, before the window can attach —
launches carrying the extra are untouched. Verify: issue 80e49a5e stays at zero
events on builds ≥36. Drop the guard only when a future hsdp's shim handles the
null itself (re-run the javap check on upgrade).

### Crash 2026-09-04 (1.4.2 (32)) — `OutOfMemoryError` in `RNWidget.drawViewToBitmap`
`react-native-android-widget` 0.20.3 renders the home-screen widget by drawing
its view tree into an ARGB_8888 bitmap; the `Bitmap.createBitmap` at
RNWidget.java:137 is unguarded, and the module entry points catch only
`Exception` — an OOM (an `Error`) escapes and kills the process. Trigger is
heap-pressure timing, not payload: our widget bg is server-cropped to 384×192
(`widgetBgUrlFor`), tiny; the redraw just landed while the app's heap was full
(images/ads). FIXED via `patches/react-native-android-widget+0.20.3.patch`
(patch-package, applied by the existing `postinstall`): (1) `drawViewToBitmap`
catches OOM and retries at half resolution (¼ memory; launcher upscales), then
converts a second OOM into a checked Exception; (2) all three
`AndroidWidgetModule` entry points catch `Throwable`, so the worst case is a
skipped widget refresh (stale content until the next sync), never a crash.
`:react-native-android-widget:compileDebugJavaWithJavac` green 2026-09-05. On
any library upgrade, re-verify the patch still applies (patch-package fails the
EAS build loudly if not — re-cut it against the new sources, or drop it if
upstream guards the draw path).

### Crash batch 2026-09-29 (Play vitals vc46 / 28 d + Crashlytics 30 d) — owner: "每天都有这么多的崩溃"
Read in the owner's Chrome (Play cluster pages and Crashlytics issue pages only
yield their text through `javascript_tool` innerText; Crashlytics rows open on
coordinate clicks, not ref clicks). Play vc46: 15 events / 10 clusters.
Crashlytics, all versions, 30 d: 108 crashes / 85 users. **Production was still
1.7.0 (46)** — the 1.7.1 and 1.7.2 AABs were never uploaded, so nothing built
after 09-19 had reached a user.

| Cluster | Verdict |
|---|---|
| `SurfaceMountingManager.addViewAt` → `RetryableMountingLayerException: Unable to find viewState for tag N` — Play 7 users on vc46; Crashlytics 45 events / 45 users, 1.3.0–1.7.0 | **The reanimated idle fast path (09-16) did not end it → RN Fabric's own race, in a prebuilt AAR we cannot patch.** Crashlytics keys: `last_screen` prayer 78 %, Streak 11 %, `ad_up` 0; every 1.7.0 event is a brand-new user inside the FIRST-RUN HOME TOUR (`onboarding_complete` → `tour_home_start` → dead at `tour_home_step 2` or seconds after start) on a low-end phone (Infinix, TCL, ZTE, moto g; Android 13–16). **Fix: the mount-race guard** — `modules/expo-overlay-cards/…/MountRaceGuard.kt`, registered through `OverlayCardsPackage.kt` (autolinking links every `*Package.kt` that imports `expo.modules.core.interfaces.Package`) as a `ReactNativeHostHandler`. Expo's `ExpoReactHostFactory.handleInstanceException` calls every handler BEFORE `ReactHostImpl` destroys the host, and with no handler it rethrows — that rethrow was the crash. The guard takes exactly this family (cause chain: `RetryableMountingLayerException` or the message), records it to Crashlytics as a NON-FATAL with key `mount_race_recovered`, counts it (JS reports `mount_race_recovered {n}` at the next boot via `crashDiagnostics.reportNativeRecoveries`), and relaunches the launch activity (`NEW_TASK|CLEAR_TASK`; the fresh surface's start waits on the destroy — `waitThenCallGetOrCreateReactInstanceTaskWithRetries`). Budget 2 per 10 min, then the crash stands (a loop must fail honestly). `ReactHost.reload()` was NOT an option: destroy clears `attachedSurfaces`, a reload after it renders nothing. Fabric's SOFT exceptions now reach Crashlytics' log stream too (reflection — `ReactSoftExceptionLogger` is `internal` in 0.81), so the next fatal carries the missing-view breadcrumbs that precede it. Verify with `cd android && ./gradlew :expo-overlay-cards:compileReleaseKotlin --offline` (seconds; the prebuild folder is on this machine) |
| `OverlayCardService$Companion.ensure` — `ForegroundServiceDidNotStartInTimeException` (Crashlytics 13 events / 3 users, 11 on 1.7.0, Android 13, 77 % background; callers: the alarm receiver, `configure`/`ensureService` from JS, the WorkManager watchdog) | **Ours, fixed.** `ensure()` fired `startForegroundService()` into a service that was already up, and only `onCreate` answered with `startForeground()` — the OS demands an answer for EVERY start, and ran its 10 s timer out (fatal, uncatchable, delivered on main). Now `onStartCommand` re-posts the notification through `startInForeground()` on every start, and `ensure()` skips a running service (`@Volatile running`, set in onCreate/onDestroy). Rule: a foreground service answers every start; never `startForegroundService()` a service you know is up |
| WebView `TouchDevice.availablePointerAndHoverTypes` ANR; `libwebviewchromium` SIGTRAP `Non owned context lost` (Galaxy A04e) | The ad SDK's WebView / Chromium GPU on low-end devices. Nothing in app code presents or renders that WebView; no action |
| `libhwui` `ThreadBase::waitForWork` / `RenderThread::threadLoop` ANRs ("unresponsive GPU, native lock contention", Infinix/Tecno) | GPU driver stalls on Mali low-end phones. Nothing to change blindly; if they grow, the first in-app suspect is `TabSection`'s `renderToHardwareTextureAndroid` during entrances (one texture per block per focus) |
| `FabricUIManager$DispatchUIFrameCallback.doFrameGuarded` ANR "no focused window" (Oppo A57s) | Main thread inside a mount batch during a cold start on a weak phone — the §12 cold-start rules already own this; no new work |
| `operator new` SIGABRT — Scudo `internal map failure (Out of memory)` in `libjsi` copying a `folly::dynamic` map (Galaxy S26 Ultra, Android 16) | Native heap exhausted while copying a bridge payload; one event, flagship device. Watch; if it recurs, look for an oversized object crossing to native (widget tree, a chapter, a mood pool) |
| `SurfaceControl.checkNotReleased` NPE in `syncTransferSplashscreenViewTransaction` (Galaxy A03 Core, Android 13) | Android 13 framework bug in the splash-screen transfer; not reachable from app code |
| `ExceptionsManagerModule.reportException` — `PlayingProbe` "cannot be cast to AudioPlayer" (15 / 10, ≤1.6.3); `RNWidget.drawViewToBitmap` OOM (1.4.2); `ViewGroup.dispatchVisibilityChanged` NPE (≤1.6.2); SoLoader x86_64 | Already gone in unreleased builds (the widget one by `patches/react-native-android-widget+0.20.3.patch`); the SoLoader one is farm traffic (see the note above this table's predecessor) |

**1.7.3 vc51 (2026-09-29) crashed on every launch — never rolled out.** Play's
pre-launch report (Google Medium Phone 16 K emulator) showed `RuntimeException:
Unable to instantiate application … NullPointerException` at
`OverlayCardsPackage.createReactNativeHostHandlers`: Expo constructs every
autolinked `Package`'s host handlers INSIDE `MainApplication.<init>`, before
`attachBaseContext`, so `context.applicationContext` dereferenced a base context
that did not exist yet — 100 % of launches. The 16 KB banner on the same page
was a red herring (every `.so` in the AAB is 0x4000-aligned). Fix: the package
hands the Application itself to `MountRaceGuard`, whose constructor stores it
and touches nothing; every Context call happens inside a callback. Receipt: the
local release APK on the Pixel 7 API 34 emulator launches to the home (consent
form up), no FATAL in logcat. Rule: code that runs during Application
construction gets a device receipt (local release build, launch, logcat) BEFORE
any store build — a pre-launch report is too late.

**iOS 2026-09-28: every user died once — `-[__NSDictionaryM setObject:forKeyedSubscript:]: key cannot be nil`, and no report names a library.**
Crashlytics: 20 crashes / 20 users in 7 days (one issue of 18 plus two other
groupings of the same exception), 1.7.1 (42) and 1.6.2 (32) alike, every
timestamp inside 5:56–7:47 PM PDT on the 28th, then nothing. The crashed
thread is a serial dispatch queue draining a heap block whose whole body is
that one store; the block's own frame is elided by the tail call into
objc_msgSend, so the report shows only CoreFoundation → libobjc → libdispatch
(iOS 15.7 through 27.2, same shape). Breadcrumbs: cold start (or a warm return
after 23 h) → home → UMP NOT_REQUIRED → `ads_adapters` ok → `ads_route preload`
→ crash 7–10 s later with nothing else logged — the interstitial load-response
window. AdMob change history: nothing in 7 days. Android the same evening:
nothing. Nothing this app writes runs on a serial queue of its own; the store
belongs to a binary SDK the process hosts (Google Mobile Ads 13.5.0 + Liftoff
7.7.4, FBSDKCoreKit 18.1.0 — Facebook Login —, Firebase Analytics 12.10) fed by
a server response during that window. **Fix: the nil-key guard** —
`modules/nil-key-guard/ios/HBNilKeyGuard.m`, an ObjC `+load` that runs at image
load, before `main()`. It resolves the concrete mutable classes from real
instances (never by name — no private symbol lands in the binary) and guards
`setObject:forKeyedSubscript:`, `setObject:forKey:` and `removeObjectForKey:` on
`__NSDictionaryM`, `__NSCFDictionary` and `NSMutableDictionary`. A legal call
reaches the original untouched; an illegal one (nil key, or a nil object for
`setObject:forKey:`) is skipped and recorded as a Crashlytics NON-FATAL (domain
`HBNilKeyGuard`, custom key `nil_key_queue`) carrying the dispatch-queue LABEL,
the thread and the stack — the label is what names the SDK next time. First
five per process reach Crashlytics; every one is NSLogged. Crashlytics is
reached by reflection, so the pod (`HBNilKeyGuard`, autolinked from `modules/`)
depends on nothing. Receipts: `modules/nil-key-guard/ios/__tests__/harness.m`
against macOS Foundation (the same concrete classes exist there) — built
without the guard it aborts with the production message, built with it all six
illegal calls (including the serial-queue block shape) survive and the legal
ones behave; `xcrun -sdk iphoneos clang -c` of the .m shows `+[HBNilKeyGuard
load]` in `__objc_nlclslist`; `-ObjC` is on the app's link line
(`Pods-HerBible.release.xcconfig`); `pod install` integrates the pod. A full
local Xcode build was NOT possible — this Mac's Xcode 26.4 has no iOS platform
component installed. The simple ad path now writes `ad_loaded` /
`ad_load_failed` breadcrumbs so the next report shows whether the response had
arrived. Ships with the next iOS build (build 44 in ASC does not have it).
Rule: a crash whose report names no owner still gets fixed — make the family
non-fatal at the Foundation boundary and make the report carry the queue label;
do not guess an SDK bump.

**Attribution pass (read-only expert agent, 2026-09-30):** a brace-matched scan of
every `dispatch_*` block whose LAST statement is a dictionary store, over every
source pod, every `node_modules/**/ios`, RN core and our modules, found ONE site
of the crash's shape — GoogleUtilities 8.1.2 `GULMutableDictionary.m:88`
(`dispatch_async(_queue, ^{ self->_objects[key] = obj; })`, serial queue
"GULMutableDictionary") — and every caller of its subscript form is nil-guarded
(`GULNetwork`, `GULNetworkURLSession`, the delegate swizzlers), while the only
binary that links it (GoogleAppMeasurement) never uses that selector. **Google
Mobile Ads 13.5.0 is excluded as the owner of the block by disassembly**: 466
branches to `setObject:forKeyedSubscript:` in its static archive, 465 are `bl`
(the frame would be on the stack), the one tail `b` is
`_GADMutableDictionarySetObjectForKey`, which `cbz`-checks both arguments.
VungleAds 7.7.4, FBAudienceNetwork 6.21.1, both adapters, UMP 3.1.0,
GoogleAppMeasurement, FirebaseAnalytics, hermes: zero uses of the selector.
RNGMA, RNFB, notifee, expo-notifications: no such block. FBSDKCoreKit 18.1.0
could not be scanned (the local pods hold empty xcframework shells); it runs
only for Facebook sign-in (placeholder app id, auto-init off). Best fit for ALL
the evidence: a block in an Apple framework driven by the interstitial creative
between fill and present (WebKit / JavaScriptCore / AVFoundation — the
`JavaScriptCore libpas scavenger` thread was alive). The guard's `nil_key_queue`
label decides: `GULMutableDictionary` → GoogleUtilities via Analytics (bump +
report); `com.google.admob.n.*` → a GMA queue running someone else's block;
`com.apple.*` / WebKit / AVFoundation → the creative path; `com.facebook.*` →
FBSDK; blank → an unlabeled queue. Two side findings: the Meta adapter is
`enabled: true` in `plugins/withAdMobMediation.js` (since 2026-07-26 — the
head-of-file grep on 09-29 that called it disabled was wrong), yet iOS
`ads_adapters` reports `total 1` (GADMobileAds only) — whether the Liftoff and
Meta adapter classes are linked into the iOS binary at all needs a receipt from
the next IPA (`strings` for `GADMediationAdapterVungle` /
`GADMediationAdapterFacebook`), and the same IPA check proves the guard
(`HBNilKeyGuard`) is linked — a link test with the iOS SDK shows the class is
dropped WITHOUT `-ObjC` and kept with it, so the receipt is the binary, not the
xcconfig. Also: `logEvent` takes a computed name at `FalseFriendsContext:147`,
`QuizContext:565`, `OverlayCardsSync:60` (Analytics validates; not this crash).

### Crash 2026-09-16 (1.6.2 (37) + 1.6.3 (43), Android) — `RetryableMountingLayerException: Unable to find viewState for tag N` in `SurfaceMountingManager.addViewAt` — 18 users / 7 days, Play "bad behaviour"
The same family as the 2026-08-18 entry above, back at scale: two stack variants,
the sampled one is `addViewAt` → `getViewState(tag)` on the **child** tag
(SurfaceMountingManager.java:354) from React's own frame callback
(`MountItemDispatcher.dispatchMountItems`). A batch mount instruction asked to
insert a view whose Android ViewState was already deleted; the exception is
not `ReactIgnorableMountingException`, so the dispatcher rethrows and the
process dies. Tags in the samples are low (1056, 1164) → early in the session:
onboarding / the home screen's hosts. Devices: Motorola, Samsung, OnePlus,
Tecno; 39 % Android 15.
- **Why**: reanimated implements `entering=` on Fabric Android by rewriting the
  mount transaction (`LayoutAnimationsProxy::handleUpdatesAndEnterings`: insert,
  then an Update to opacity 0, then UI-runtime driven updates while React may
  already be removing the view — upstream #7493 lineage; the proxy is installed
  UNCONDITIONALLY in `initializeFabric`, so it rewrites every transaction, but
  only registered animations exercise its animation paths). `exiting=` was
  removed for this crash on 2026-09-12; 83 `entering=` sites in 23 files were
  still live, 15 of them the onboarding steps swapping keyed views on every tap.
  The root `<LayoutAnimationConfig skipExiting>` does NOT disable descendants'
  animations — per reanimated's source it only skips exiting when the wrapper
  itself unmounts (and `skipEntering` only on its own mount).
- **Fix**: `utils/safeEntering(anim)` returns `undefined` on Android, the
  animation elsewhere; every `entering={…}` in `src/` now goes through it (the
  rewrite was mechanical; `__tests__` pins the platform split). On Android no
  component registers a layout animation any more, so the proxy never enters
  `startEnteringAnimation` / opacity restore / ongoing-update paths. iOS keeps
  its entrances. Visible cost: Android entrances appear instantly — re-add the
  ones that matter with shared values (ContentFadeIn is the template).
- **Second variant (owner's second export, same day)**: identical exception
  via **reanimated's UI flush** — `worklets AnimationFrameQueue →
  NativeProxy.maybeFlushUIUpdatesQueue → NodesManager.performOperations →
  FabricUIManager.scheduleMountItem` draining React's pending batch
  synchronously — on a brand-new Spanish user, 1 s after `tour_home_step 2`
  (the first-run tour moving its spotlight from the streak to the verse card;
  SpotlightCoach animates layout props through shared values, which is what
  makes reanimated commit and flush). Same root cause: the batch it drained
  had been rewritten.
- **Second layer, in the reanimated patch**: `LayoutAnimationsProxy::
  pullTransaction` now has an Android-only IDLE FAST PATH — no entering/
  exiting/layout config registered on any tag (`LayoutAnimationsManager::
  hasAnyLayoutAnimation`, new), no ongoing animation, no held removal
  (`nodeForTag_` holds only childless plain nodes), no dead nodes, empty
  update map → React's transaction is returned untouched (window dimensions
  still tracked). The proxy is installed unconditionally and otherwise
  re-synthesises every Remove/Delete from its own tree model even with zero
  animations; with `safeEntering` the app never registers one on Android, so
  the proxy now never rewrites anything there. Compiled locally with the NDK
  (`:react-native-reanimated:externalNativeBuildRelease`, arm64) before commit.
- **Rule (adds to §3/§12)**: `entering=` and `exiting=` are never passed
  directly. Entrances are shared values; if a builder is used, it goes through
  `safeEntering`. Watch reanimated 4.2+ (needs worklets 0.7–0.8, beyond Expo
  54's pins) for #9660 before ever lifting this — and drop the idle fast path
  only together with the rest of the patch.
- Still to confirm from Crashlytics (owner): the Keys tab's `last_screen` on
  the 1.6.3 events of the first variant.

### Crash 2026-09-09 (1.6.2 (37), Android 10) — `NullPointerException` in `ViewGroup.dispatchVisibilityChanged` at activity stop
Main thread, `ActivityThread.handleStopActivity → updateVisibility → DecorView.setVisibility(INVISIBLE)`,
eight nested `ViewGroup.dispatchVisibilityChanged` frames, then `children[i]` is null.
`ViewGroup`'s own bookkeeping cannot leave a null inside `mChildrenCount` — the
walk captures `count` up front, so the only way to hit a null is a child being
REMOVED from the group while the walk is inside it (re-entrancy), and the walk
only calls `onVisibilityChanged`. Receipts: every RN-ecosystem Android source in
node_modules plus the cached AARs (react-android, fresco, lottie, viewpager2,
recyclerview, material, appcompat — `javap -p` on the hits) were scanned for
visibility overrides; the only one in our tree is Fresco's `DraweeView`, which
merely forwards `Drawable.setVisible` (RN enables its legacy handling). The
re-entrant mutator is therefore reanimated: `NodesManager.onEventDispatch` runs
`performOperations()` synchronously on the UI thread for EVERY RN event, and a
full performOperations flushes layout-animation requests (`notifyDelegatesOfUpdates`
→ mounts every pending React mutation) and commits layout props. An event that
fires inside the walk — `TextView.onVisibilityChanged → stopTextActionMode →
Selection.setSelection → ReactEditText.onSelectionChanged → topSelectionChange`
while a text selection is active (the session had a `magnifier pixel copy` thread,
i.e. she had been dragging a selection handle) — is enough. Same upstream family
as reanimated #8422 (exiting prop → null child in `dispatchGetDisplayList`),
#8907 (dup), #8459 (4.2.0: skip the flush requests when performOperations is
event-triggered) and #9072/#9124 (4.3.0 / 4.1.7: detect the draw pass and defer
layout updates to the next frame). 4.1.7 ships the draw-pass half only.
FIXED (1.6.3) two ways: every `exiting` prop is gone and the root carries
`<LayoutAnimationConfig skipExiting>` (the canonical #8422 trigger), and
`patches/react-native-reanimated+4.1.7.patch` now also rewrites
`NodesManager.onEventDispatch` to apply the draw-pass policy on the event path —
`performNonLayoutOperations()` (transform/opacity/colours stay synchronous, so
gestures keep their responsiveness) + `startUpdatingOnAnimationFrame()`, so
layout props and layout-animation flushes run on the next Choreographer frame,
which never executes inside a traversal. Java-only, built from primitives 4.1.7
already has; `:react-native-reanimated:compileReleaseJavaWithJavac` green locally
2026-09-12. Drop the hunk when a reanimated we can ship carries #8459 or a
stronger guard. Verification: no `dispatchVisibilityChanged` /
`dispatchGetDisplayList` / `dispatchAttachedToWindow` NPE on 1.6.3+ in Crashlytics.

### Crash 2026-09-11 (1.6.2 (37), Android) — JS `Maximum update depth exceeded` thrown from RN Animated's completion callback
Symbolicated exactly (method below), all eight frames: React `getRootForUpdatedFiber
← enqueueConcurrentHookUpdate ← dispatchReducerAction ← createAnimatedPropsHook.js:144
(scheduleUpdate "to synchronise Fiber and Shadow tree") ← AnimatedProps.update ←
Animation.js:166 (the native-driver `startAnimatingNode` completion callback)`. That
is RN's own `TouchableOpacity` press fade (or the tab bar's hide/show) finishing —
the only native-driven `Animated` in the app — and it is the MESSENGER, not the
loop: React's guard throws from whichever dispatch comes next once fifty
consecutive commits have each ended with another update already pending. In the
shipped React 19.1 that counter only climbs across a cascade that yields between
iterations (a render-phase update to another component during a default-lane
render, or a layout-effect ⇄ passive-effect ping-pong); a plain effect loop never
trips it and a synchronous layout-effect loop throws from inside itself. Two AST
passes over all 295 source files (direct render bodies; then useMemo/useState
initialisers, array callbacks, IIFEs, render props and helpers invoked from
render) found no render-phase state update and no layout-effect / componentDidUpdate
setState in src; the 190 functions called during render are all selectors and
formatters. So the storm's owner is still unnamed — the crash report carries no
stack for it. SHIPPED (1.6.3): `services/renderStorm.ts` tallies renders of the
heavy screens and every audio leaf, and `services/crashDiagnostics.ts` wraps RN's
global handler so the next occurrence stamps `render_storm_3s` (busiest components
in the last three seconds) on the Crashlytics report next to `last_screen`. The
session's JS thread was inside `expo-audio`'s `AudioPlayer` constructor with
ExoPlayer streaming from `audio.everlandapps.com` — she was in narration, mid
chapter/verse change — so the first suspects are BibleScreen, BibleAudioPlayer,
AudioStatusBridge, AudioMiniHost/PlayingProbe and PrayerFlow's NarratedBody; all
are instrumented. Do NOT paper over it with a global-handler swallow: the loop
would keep spinning the JS thread. Symbolication method (works because Hermes
stack offsets are virtual bytecode offsets, independent of string contents):
`git worktree add <dir> <release commit>`, symlink node_modules, copy `.env.local`,
`expo export:embed --platform android --dev false --minify false`, `hermesc -w
-emit-binary -O -output-source-map`, `compose-source-maps.js`, then
`metro-symbolicate` over lines rewritten as `at fn (index.android.bundle:1:<col>)`.
A 1.6.2 (37) rebuild mapped every frame on the first try.

---

## 12b. Email Worker — `workers/herbible-email/` (started 2026-09-05)

The email system is SERVER-SIDE: a Cloudflare Worker + D1 + Brevo. The app only
(a) syncs the data the Worker reads and (b) offers a preference-centre link.
Spec of record: the content team's pack (`HANDOFF.md`, `01-integration-spec.md`,
local folder `studio-assets/icon/Claude outputs/`, formerly `Desktop/Her Bible/icon/Claude outputs/`) — plus the owner's
2026-09-05 decisions below, which override it where they differ.

**Files**: `src/render.ts` (email_id + locale + vars → subject/preheader/html/text/
headers), `src/layout.ts` (the base-template blocks as functions, styles already
inline), `src/policy.ts` (§5 arbitration as a pure `dispatch`), `src/schedule.ts`
(local-time slots, quiet hours), `src/copy/` (7 JSON packs bundled in),
`schema.sql` (D1), `wrangler.toml`. Tests: `__tests__/email*.test.ts` — 22 × 7
render matrix + every §5 branch + the M6 acceptance list; they run in the
App's root `npm test`, and the Worker type-checks under the root `tsc` (no
workers-types — the D1/Env shapes we use are declared in `src/types.ts`).

**Owner decisions (2026-09-05) that shape the code**
- **Zero paid services.** Brevo free (300 sends/UTC day → `DAILY_SEND_BUDGET`,
  transactional reserve in `policy.ts`), Workers/D1/Cron free plan (10 ms CPU per
  invocation → the cron runs every 5 min on SMALL batches), Firestore Spark
  (50k reads/day → the scan is incremental on the backup doc's `updatedAt`,
  never a full-table read). Exceeding any of these throttles; none bills.
- **Data path "C"**: the Worker reads the cloud-backup doc `users/{uid}`
  (`payload` JSON: uilang, activity dates, achievements, plan completion, last
  read…) — no `/events` endpoint, no BigQuery. `updatedAt` already exists.
- **Sending identity**: the owner authenticated the ROOT domain in Brevo
  (DKIM `brevo1/2._domainkey.everlandapps.com`) and `mail.everlandapps.com`
  became Brevo's return-path (MX + SPF) — a From on the subdomain is rejected
  as "sender not valid" (2026-09-06). So From: `hello@everlandapps.com`
  (DKIM strictly aligned, bounces still isolated on `mail.`), Reply-To
  `support@everlandapps.com`. Unsub/prefs pages on the Worker's custom domain
  `email.everlandapps.com`. The spec's tx/marketing subdomain split is
  deferred until volume justifies it.
- **Sender/brand identity**: es → Biblia para Ella, pt → Bíblia para Ela, every
  other locale → "Her Bible" + the EN icon (the copy pack's translated sender
  names for fr/de/zh were overridden — she must see the name on her home screen).
- `tx_verify_email` / `tx_password_reset` are dead: no passwords, the magic
  link is Firebase's own mail. Welcome ×3 is the transactional set.
- Frequency: 1/day, **`WEEKLY_CAP=2`** (spec says 3; conservative on a new
  domain), quiet 22:00–06:00 local → deferred to 07:00.
- Badges: milestone badges mail on the day; the rest go to Monday's digest.
  Badge art = the app's CDN PNGs; no Satori rendering.
- Devotional hero art: 30 watercolours from the owner's team →
  `covers.everlandapps.com/email/hero/v1/NN.jpg`; the issue's `hero` number
  picks the file once `HERO_READY=1`. Brand icons/fonts → `…/email/brand/`,
  `…/email/fonts/` (uploaded 2026-09-05, 176 KB, immutable cache-control).
- Legal footer: "Everland Technology Limited"; the postal address is filled
  in `copy/*.json → brand.company_address` when the owner supplies it (empty
  = the footer prints the name alone; never a TODO string).

**Type system (owner review 2026-09-06)** — `layout.ts` has ONE table `T`:
two families (Playfair/Georgia serif for the title, the opening quote, stat
numbers and scripture text; system sans for everything else) and TWO sizes —
26px for title / opening quote / stat numbers, 17px for every other line
(body, aside, closing line, labels, button, hint, cards, footer); weights
400/600 sans, 500/600 serif. Voice is told apart by family and colour, never
by size (the aside is muted grey, the closing line ink). Every block ends with
`GAP_TEXT` (22) after running text or `GAP_PANEL` (28) after a panel/button/
card row; the opening quote gets double air (44 above, 56 below). Masthead:
icon 34, "HER BIBLE" 25px — his one requested exception. Every primary button
carries `common.cta_opens_app` under it and the live buttons are sentences
("Open the app to start your plan / read more"). New blocks pick from `T`;
never a size of their own.

**Renderer rules that the tests pin**
- Copy text AND variables are HTML-escaped; the text/plain body is the same
  blocks unescaped (`unescapeHtml`), so there is one source of truth.
- Missing REQUIRED variable → `{ok:false, reason:'missing_var'}` (log as a
  suppression, never mail a `{{placeholder}}`). The §6 conditional keys just
  drop their block. The preheader is tolerant (a 1-plan week keeps sending).
- No first name: the name and its comma are dropped from every string
  ("Welcome." / "Here's what 2026 looked like."); the bare greeting takes
  `common.greeting_no_name`.
- Subject A/B: FNV-1a of `uid:email_id` picks among the variants whose
  variables exist; stable per reader.
- Plan cards: a `card_eyebrow` key = ONE recommended plan (tx_welcome_1),
  otherwise up to three `plan_N_title` cards — decided by the copy, not by
  which variables happen to be present.
- ts-jest runs with `strict:false`, so narrow `RenderResult` with
  `r.ok === true`, never `!r.ok` (the union does not narrow without
  strictNullChecks). JSON fixtures need `as unknown as …`.

**Milestone 2 — the live loop** (`src/cron.ts`, `firestore.ts`, `brevo.ts`,
`store.ts`, `candidates.ts`, `routes.ts`, `pages.ts`, `idtoken.ts`)
- Cron `*/5`: ESP allowance → incremental scan (`updatedAt > scan:since`,
  `SCAN_LIMIT` docs) → profile upsert (+ welcome #1 for a NEW reader) → the
  09:00-local slot (welcome #2 on day 2 unless a plan was started, #3 on day
  5). `MAX_SENDS_PER_RUN` bounds a run. A reader whose first launch is older
  than `WELCOME_WINDOW_DAYS` (14) never gets the series — launching the Worker
  must not welcome the whole install base.
- Firestore/Auth over REST with a service-account JWT (RS256 via WebCrypto),
  never the Admin SDK. Email comes from the 1.6.2 backup hint or, for older
  builds, `accounts:lookup`; an Auth failure stops the batch WITHOUT moving the
  cursor.
- Every decision is a `email_send_log` row: sent / suppressed(reason) /
  error. `hasDecided(uid, email, key)` is the replay guard for the welcome
  series (suppressed rows count as decided; error rows carry no key so the
  next run retries).
- Store interface: `D1Store` (prod) / `MemoryStore` (tests + wrangler dev) —
  cron and routes never see SQL.
- Routes: `/go` (whitelisted deep-link bounce → `herbible://…`, store
  fallback), `/email/prefs` GET/POST, `/email/unsubscribe` GET + One-Click
  POST (RFC 8058), `/webhooks/brevo?k=WEBHOOK_SECRET`, and
  `/email/prefs/open?t=<Firebase ID token>&l=&tz=` for the app (verifies
  against Google's JWKS, creates the profile on first sight, 302s to her
  tokenised page). Apple-relay bounces never set `hard_bounced`.
- Preference-centre copy lives in `copy/*.json → prefs` (7 languages, key
  parity enforced) — the "no user-facing copy in code" rule holds for pages too.
- `data/plans.json` + `data/badges.json` are GENERATED from the app's
  constants by `scripts/build_email_data.ts` (`npx --yes tsx …`); re-run
  when plans or achievements change. Welcome plan = `WELCOME_PLAN_SLUG`
  (must exist in all 7 locales — `welcomePlanSlug` falls back otherwise).

**Milestone 3 — the app half (1.6.2)** — `services/emailProfile.ts` owns ONE
backup key `email:profile:v1` = `{email, timezone, country, consent{…, at,
source, textVersion}}`; merger in `progressMerge.ts` (device facts local-first,
newest consent wins). Written by: `AuthContext` (address + device facts, 4s
after auth, off the cold-start window), `SignInSheet` (strict-region checkbox
→ `signup_form`; elsewhere a disclosure line → `signup_disclosure`),
`EmailSoftAskHost` (once, after the first plan day — flag set in
`PlanCompletionContext`; nudge `emailSoftAsk` 45). Profile → account card →
"Email preferences" opens the Worker page via `getIdToken()` in
expo-web-browser (guarded require; `Linking` fallback). No new native module.
Bump `CONSENT_TEXT_VERSION` whenever the consent wording changes.

**Milestone 4 — the weekly devotional** (`src/devotionals.ts`, `candidates.ts →
buildDevotionalJobs`, `scripts/build_devotionals.ts`, `data/devotionals.json`)
- Content is BUNDLED, never fetched: `npx --yes tsx workers/herbible-email/
  scripts/build_devotionals.ts --content <pack/content> --corpus <mirror>
  --vmap <topic-tags/versification-map.json>` merges the EN master + six i18n
  packs, takes verse TEXT from the corpus by KJV coordinate through
  `scripts/lib/local_ref.mjs` (never from the pack — the translators' `verse_text`
  is empty on purpose), rewrites `ref_display`'s numbers to corpus numbering
  (fr packs count psalm titles as verse 1; the Segond corpus does not), takes
  plan cards from `data/plans.json`, and fails loudly on an empty slot, an
  unknown plan slug or a `ref_key` that differs from the master.
- Schedule is calendar-synchronised: `DEVOTIONAL_START_YMD` (wrangler.toml)
  → W01 on the first Wednesday on/after it, 12:00–20:59 local; Thursday, same
  hours, is the catch-up; then one issue a week; past the last issue the
  series pauses without error. Category `content`, priority 8, needs
  `consent_marketing = granted` — strict-region readers get it only after
  opting in.
- Idempotency: the SENT row carries `uid:devotional:W01`; a SUPPRESSED row
  carries the day-scoped `suppressKey` `uid:devotional:W01:YYYY-MM-DD`, so a
  budget/cap suppression on Wednesday retries Thursday and nothing ever sends
  twice. `profilesInTimezones(zones, limit, notDecided)` pages past readers
  already served or tried today (`NOT EXISTS` on the unique idempotency
  index) — a big zone drains across the window's runs instead of re-reading
  the same forty rows.
- Renderer: `greeting` / `author_note` / `invitation` / `sign_off` +
  `author_name` are layout kinds (greeting line, serif aside, soft panel,
  signature); `common.footer_easy_out` prints on every non-transactional
  mail. The devotional body has NO title (owner 2026-09-06: the subject
  carries it) — the opening quote is the lead, 26px with doubled air — and
  NO signature: the sign-off / author-name keys were removed from the packs
  (owner: "还不如没有灵修作者的好"); the `author_note` aside stays. The greeting var is expanded by the BUILDER (`Hi {{first_name}},` →
  the name, or `common.greeting_no_name`) — the renderer never re-expands a
  variable's value.
- Hero art: `HERO_READY=1` + the issue's `hero` number → `ASSET_BASE/hero/v1/
  NN.jpg`; until then the mail is text-first. Missing secrets: `runScheduled`
  returns `not_configured` and touches nothing, so deploying ahead of the
  owner's `wrangler secret put` is safe.

- Launch gate: `SEND_ALLOWLIST` (wrangler.toml, comma-separated addresses)
  — while set, `sendJobs` returns before dispatch for anyone else: no send,
  no log row, so the welcome series catches up at the next 09:00 slot once
  the gate is cleared to `""`. Owner smoke: `POST /admin/test-send?k=
  WEBHOOK_SECRET&to=&email=tx_welcome_1|content_weekly_devotional&l=&name=`
  renders for a throwaway MemoryStore reader and sends through Brevo without
  touching D1 (503 `not_configured` until BREVO_API_KEY exists).

- **Links open the app directly (2026-09-06)**: every mail link is
  `https://email.everlandapps.com/go?to=<target>&l=<lang>`. On an installed
  app that URL is a Universal Link (`ios.associatedDomains` +
  `/.well-known/apple-app-site-association` served by the Worker) / App Link
  (`android.intentFilters` autoVerify + `/.well-known/assetlinks.json`, which
  404s until `ANDROID_CERT_SHA256` — the Play App Signing cert — is set in
  wrangler.toml); otherwise the `/go` bounce page redirects to
  `herbible://<target>` and offers the stores. Both paths feed
  `navigation/deepLinkRoutes.ts` (pure, tested): `plan/<slug>` opens
  FeaturedPlanDetail when the bundled summaries know the slug (an unknown slug
  would crash the detail page on its null summary → Explore tab instead),
  `plans` → Explore tab, `badges` → Achievement, `verse-of-day`/`home` → Tabs,
  `prayer` → PrayerFlow by time of day. The Worker's `deepLinkFor` keeps the
  slug (it used to drop it — every plan card landed on the Plans tab, the
  owner's complaint). Ships in 1.6.3.

**Deployed 2026-09-06**: `https://email.everlandapps.com` (custom domain;
`workers_dev = false`), D1 `herbible-email` with the schema applied,
`WEBHOOK_SECRET` set. `SEND_ALLOWLIST` was the owner's Gmail during review
and is `""` since his sign-off the same evening — welcome ×3 and the
Wednesday devotional are live for everyone. DNS verified the
same day: Brevo DKIM CNAMEs (`brevo1/2._domainkey`) + `brevo-code` sit on the
ROOT domain, `mail.` carries the return-path MX/SPF; Firebase custom sender
domain verified; `_dmarc` had TWO records (ours + Brevo's) — one must go. **Still on the owner** (his folder "老板操作清单-邮件系统.md"):
Brevo DKIM for `mail.everlandapps.com` → DMARC + `dmarc@` routing → Firebase
custom sender domain → Apple private-relay registration → service-account
JSON → `wrangler secret put BREVO_API_KEY` / `FIREBASE_SERVICE_ACCOUNT_JSON` →
the Brevo webhook URL (`?k=WEBHOOK_SECRET`) → the 30 hero files. Then: first
send to the owner's own address, mail-tester ≥ 9/10. `wrangler.toml` trap:
anything written below a `[table]` header belongs to that table — `routes`
sat under `[triggers]` once and the custom domain silently never attached.

## 13. Mistakes ledger

One line each, with the lesson. Read before declaring a change done.

| What happened | Lesson |
|---|---|
| Rate prompt's "Yes" did nothing — three separate causes: a swallowed rejection into a dead `storeUrl()` fallback; `markYes()` firing *before* the handoff, permanently silencing the prompt; and Play's `launchReviewFlow` resolving **without showing anything** | Never mark a one-shot flag before the thing succeeds. Play offers no API to ask whether the sheet appeared — infer it (`AppState` probe + elapsed time) and verify the API is really in the AAB (`launchReviewFlow` in `classes3.dex`) |
| Quiz progress bar ran off the right edge | `width: '100%'` measures against the parent, not the space left after margins |
| Mood calendar header said July over an August grid | Hermes Android `toLocaleDateString` rendered a local-midnight `Date` in UTC — anchor at noon |
| Loading backdrop showed a sharp strip over grey | A truncated JPEG was left under the final cache name — `.part` + validate + rename |
| I added an emulator ad gate the owner had never asked for | Live units in dev is a **settled decision**. Don't "protect" the owner from his own spec |
| The whole prompt system only worked by luck | `setPromptRoute` was fed from `onStateChange` alone, which RN Navigation skips on first mount. Seed from `onReady` too |
| A regex inserted `dismissRef.current = dismiss;` **inside** the dismiss body — valid JS, tsc green, hardware back silently dead | Never patch code with a regex you haven't proven on the real text. Read the file back |
| Two NEW nudge hosts (WeeklyRecapHost, EmailSoftAskHost) keyed their slot effect on `[eligible, coord]` — the coordinator's value is memoized on `activeId`, so the grant itself changed `coord`, the cleanup released the slot one frame later, the sheet never appeared, the daily flag burned, every other nudge starved (pre-launch sweep 2026-09-05) | Capture `coord.requestSlot` / `coord.releaseSlot` (stable useCallbacks), never `coord`; `useSheetSurface` around any Modal the coordinator cannot see. The pattern is spelled out in WidgetInstallHost and `__tests__/nudgeHostHandshake.test.ts` — read them before writing a host |
| Topic pages and the daily-verse card passed the EDITION's verse numbers as the Bible `focus`; BibleScreen converts canonical → edition itself, so de/fr psalms landed one verse off | `focus` is KJV-canonical, always. Edition numbering is for text and display only (`constants/versification.ts` header) |

**Pre-launch sweep 2026-09-05 (paid UA)** — four read-only reviewers over `bcca349..HEAD`
(crash / UI+i18n / data+CDN / ads+consent+nudge) + the fixes above, plus: commentary fetch now
inherits the 12s timeout + mirror→jsDelivr failover; book index re-fetches on Try-again; a
partial offline full-download stays `in-progress` (was marked complete → offline reading
empty forever); cache writes are best-effort; `readChapters:dailyCounts:v1` joined the backup
mergers; `markRead` reads the clock at call time; recap age rounded across DST; topic pages
carry canonical `kjv` coords; onboarding login records email consent like SignInSheet;
SignInSheet holds the prompt surface; iOS UMP info bound 6s→15s so a slow EEA network cannot
push the GDPR form to the launch after ATT; the ATT wait in App.tsx is bounded; the
preference centre link is a POST-then-code hop (no ID token in a URL); home "Continue
reading" row finally uses `prayer.continueReading.line`.
| `notifyDismissed` not deleting the request → instant re-grant; deleting it then broke the multi-badge queue | Fix the root cause, then re-check every consumer of the thing you changed |
| Three hooks landed below an early return while fixing the above | Scan for it explicitly; a conditional hook throws the moment the condition flips |
| A python heredoc with non-ASCII inside a `b"""` literal; a non-greedy `[\s\S]*?;` matching the first `;` inside a function body; a single-line import regex missing multi-line import blocks | Assert before writing, and assert on a **unique** match. A patch script that fails an assertion and writes nothing is the good outcome |
| Claimed a card had been edited when the patch script had aborted | Verify the write, not the intent |
| The email Worker's custom domain never attached: `routes` was written under `[triggers]`, TOML made it `triggers.routes`, wrangler only *warned* "unexpected field" | Read wrangler's warnings as errors; in TOML, top-level keys go ABOVE the first `[table]` header |
| A German devotional quoted the same verse twice: the topic-tags versification map is sparse (only tagged verses), and identity fallback inside a shifted chapter returns the wrong verse | A lookup table built for one consumer is not a general one — check its coverage before reusing it (`scripts/lib/local_ref.mjs` now fills the holes by rule) |
| Declared the Android build "completed (exit 0)" from the wrapper's exit code while gradle had printed `BUILD FAILED` (disk full mid-build) | Grep the log for the build system's own verdict; a wrapper's exit code is not the build's |
| 1.6.2 shipped seven `exiting={FadeOut…}` toasts/popups; five users in three days died in Fabric's `SurfaceMountingManager.addViewAt` ("Unable to find viewState for tag") — Reanimated keeps an exiting view alive by re-inserting it into a parent that is unmounting in the same commit (back out of a screen while a toast is up) | **No `exiting=` layout animation, ever.** Fade a mounted view with a shared value and unmount after, or let it vanish. `<LayoutAnimationConfig skipExiting>` at the app root (App.tsx) enforces it for libraries too; the crash reads `com.facebook.react…` because React Native is Meta's — it is not the Facebook SDK |
| `<QuizSegmentBar … />   {/* note */}` — three spaces before a same-line JSX comment are a TEXT child (JSX only trims whitespace that contains a newline) → "Text strings must be rendered within a <Text>" on the home card | Never put a `{/* */}` after an element on the same line; the grep `(/>|</\w+>)[ \t]+\{/\*` finds the pattern |
| Chased a "fixed" bug for an hour on the emulator: Metro's file watcher had died (disk-full aftermath) AND the dev client caches lazily-split modules on device (`files/app_bridgeless_dev_js_split_bundles`), so cold starts ran stale code while HMR showed the fix | When a fix "doesn't take", prove which code runs (a `console.warn` marker) before touching the source again; restart Metro `--clear` and `adb shell run-as <pkg> rm -rf files/app_bridgeless_dev_js_split_bundles` |
| `useAudioPlayerStatus(player)` reads a native getter during render; a player expo had already released threw through `PlayingProbe` into its boundary on every Bible-tab entry | Native reads belong in effects behind try/catch; a dead handle is a callback, not an exception |
| 1.6.4 hid the Bible Listen button — and with it the floating mini player — for every Simplified-Chinese reader: the new editions table set `audio: false` for zh-Hans because it has no *human-read* set, while the full legacy TTS set was live under `audio/zh-Hans/` | A flag that switches a feature off per text must be derived from what is actually on the CDN (HEAD one URL per text) and pinned by a test (`__tests__/editions.test.ts`), not from which content pipeline produced it |
| iOS 1.7.0 (39) crashed with `NSInternalInconsistencyException` inside `UIPageViewController` when the prayer-flow pager unmounted on Amen while the last swipe was still settling — `react-native-pager-view` 6.9.1 repositions (`setViewControllers:`) synchronously from `unmountChildComponentView:` (Crashlytics 5644a0ad) | Patched via `patches/react-native-pager-view+6.9.1.patch` (skip the reposition while the queuing scroll view is dragging/decelerating, bounds-check the index, `@try` the UIKit call). Keep the patch through upgrades until upstream guards it; never unmount a pager mid-gesture in app code either |
| iOS interstitials died the instant they opened at the end of a Gospel & Psalm reading: the ad was presented from the reader's fullScreenModal controller and `popToTop()` ran in the same tick, dismissing the reader and the ad with it (owner report 2026-09-24) | On iOS an ad rides the topmost presented controller — navigate away FIRST and present after the transition settles (`showInterstitialAfterNavigation`); never `show()` then dismiss in one tick. Read the presenter rule before adding any placement |
| The first clay mood-face cut (assets/mood, sliced from a tile sheet) clipped the art — steam, halo, clouds and sparkles were cut at the tile edges, and each file was cropped to its own bounds so faces came out different sizes (owner 2026-09-24: "裁切的有一点点不成样子") | Art assets that carry decorations are cut by `scripts/build_mood_art.py`: one square canvas sized to the widest decoration of the whole set, the FACE measured (inscribed circle) and scaled to one diameter, centred, background removed by border flood fill only. The UI draws the file larger than the ring (`MOOD_ART_FACE_FRACTION`) with overflow visible instead of clipping. Never hand-crop a set; never assume a file's bounds are the face |
| The self-chosen profile photo kept going blank at the next launch: the override stored the picker's ABSOLUTE cache path (`Library/Caches/…/ImagePicker/x.jpg`), which iOS purges under storage pressure and which every update / reinstall invalidates (the container UUID changes) — and a `<Image>` whose file is gone renders an empty circle (owner 2026-09-24) | Never persist an absolute sandbox path. `services/avatarStore` copies the pick into `Documents/avatar/`, stores only the FILE NAME, rebuilds the URI from `Paths.document` at read time, validates/migrates on every launch, and `components/shared/AvatarImage` falls back to the initials on load error. The key is `localOnly` in the cloud merge — a file name means nothing on another device |
| Clock times on Android rendered in UTC (the mood card said 4:14 PM for a 09:14 check-in): the FormatJS DateTimeFormat polyfill defaults to UTC and also replaces `Date#toLocaleTimeString`; the date screens had only hidden it with noon anchors (review 2026-09-24) | `i18n/nativeTimeZone` reads the device zone (expo-localization, then native Intl) BEFORE the polyfill import and `intlPolyfill` calls `__setDefaultTimeZone` with it. Any new locale formatting of a TIME must go through the polyfilled Intl, never hand-built from UTC fields |
| 1.7.3 vc51 crashed on every launch (Play pre-launch report, 2026-09-29): `OverlayCardsPackage.createReactNativeHostHandlers` read `context.applicationContext` — Expo constructs the handlers inside `MainApplication.<init>`, before `attachBaseContext`, so the Application had no base context yet | Anything that runs during Application construction stores the Context and touches nothing until a callback. Native code on the process-start path gets a device receipt (local release build, launch, logcat) BEFORE a store build |
| iOS interstitial videos froze halfway and "played muted" while the chapter narration ran under them (owner 2026-09-29): one `AVAudioSession` per process — expo-audio deactivates it 100 ms after any pause/clip end of ours and rewrites it on every mode write, under the ad's own player; the SDK's Ambient/SoloAmbient categories obey the silent switch our Playback session ignores | The app's own sound steps aside for an ad: every player registers `useAdAudioPause` (`services/adAudio`), `audioSession.ts` defers mode writes to the CLOSED flip. The Meta adapter is compiled in (`enabled: true` since 2026-07-26 — the head-of-file grep that called it disabled was wrong); the freeze is adapter-independent. §5 |
| The mood check-in completion headline ("You've completed **9** check-ins this month") clipped the top of the 36 px count: the parent `<Text>` had `lineHeight: 32` for its 24 px words and the inline count inherited it — a fixed line height is anchored at the DESCENDER on both platforms (iOS TextKit `maximumLineHeight`, Android `CustomLineHeightSpan`), so a taller glyph overflows at the top, and on the first line the view bounds cut it (owner 2026-09-30) | An inline run that is larger than its paragraph needs the PARENT's `lineHeight` ≥ glyph top + descent of the big run (Lora digits: 0.716 em + 0.274 em → 36 px needs ≥ 35.7; now 40). Never give the inline run its own `lineHeight`: Android applies whichever span runs last on the line, iOS reads the paragraph style at the paragraph start. Compute from the font tables, not by eye |
| iOS 2026-09-28: every user crashed once with `-[__NSDictionaryM setObject:forKeyedSubscript:]: key cannot be nil` from a serial-queue block that tail-calls the store — no app or SDK frame in any of the 20 reports; 7–10 s after the interstitial load request, two app versions, a two-hour burst, no AdMob change, nothing on Android | A crash that names no owner is made non-fatal at the Foundation boundary: `modules/nil-key-guard` (+load guard on the mutable-dictionary setters, concrete classes resolved from instances) refuses the illegal call and records a Crashlytics non-fatal with the DISPATCH QUEUE LABEL. Never leave a whole-population crash to "wait for the SDK", never spell a private class name — resolve it from an instance, and take the macOS Foundation harness as the receipt when the iOS platform is not installed |
| The non-US iOS interstitial path made ONE request per session: a failed load set `loaded = false` and returned, and every re-request ran only when the ad OBJECT was missing — the first no-fill / network blip / EEA post-consent miss ended ads for the session, from the first interstitial (2026-06-04) until the owner in Greece saw "一个广告都刷不出来" (2026-10-07) | Every error branch of a request path re-requests or schedules a retry (backoff + jitter, one in flight, foreground and opportunities ask at once). When a single device sees "no ads at all", read the path's ERROR branch before the console: a stuck state beats a config |
| The hourly verse banners carried a PRAYER slot by the hour (morning before 15:00, night after) while the app's own evening starts at 18:00: a 15:30 banner tap opened the evening prayer, credited it at 15:32, and the day lit the flame on half a devotion; a reminder tapped the morning after counted as TODAY's (owner 2026-10-01) | One clock boundary (`state/prayerClock`), one pure router (`navigation/notifRoute`): a verse banner opens the prayer the clock says or the home, a reminder opens the prayer for the day it was DELIVERED (a make-up when that was an earlier day). A notification that can be tapped at any hour must never carry the decision about WHICH day's prayer it is |
| 1.7.x crashed 100% of users into `RootErrorBoundary` ("Something went wrong") on tapping Start Morning/Evening Prayer on Thanksgiving (2026-11-26) and Advent First Sunday (2026-11-29): `PrayerFlow.tsx` passed `{hasCtxPage && <View key="context" />}` directly inside `<PagerView>`, and EVERY holiday verse lacks `contextNote`. In React 19, `react-native-pager-view`'s `Children.map` still receives `null` for `false` and crashes synchronously reading `element.props` | **Never pass conditional `{cond && <View />}` directly as children of `<PagerView>`.** Always filter through `compactPagerPages([...])` (`src/screens/prayerFlowSteps.ts`), pinned by `__tests__/prayerFlowPagerChildren.test.ts` |

### v1.8.0 feature map (2026-11-29)
- **P0 holiday PrayerFlow fix**: `compactPagerPages` in `src/screens/prayerFlowSteps.ts` + `src/screens/PrayerFlow.tsx`, tested in `__tests__/prayerFlowPagerChildren.test.ts`.
- **A1.2 Words of Jesus in Red (free)**: `src/constants/redLetterData.ts`, `src/services/redLetter.ts`, `redLetter` contrast tokens (`>= 4.5:1` WCAG AA) in `src/constants/readerThemes.ts`, synced state in `src/state/ReaderThemeContext.tsx`, toggles in `BibleScreen.tsx` (`ReaderSheet`) and `SettingsScreen.tsx`, KJV word-study compatibility in `TaggedVerseText.tsx`.
- **A1.1 Parallel / Compare Versions (Premium + 1-chapter free preview)**: `src/constants/versification.ts` (`toCanonicalVerse` / `fromCanonicalVerse`), `src/services/parallelVerses.ts`, `src/state/parallelPrefs.ts`, `ParallelCompareSheet` & verse-by-verse dual rendering in `BibleScreen.tsx`, feature chip in `RemoveAdsScreen.tsx`.
- **A1.3 66-Book Bible Reading Map (free)**: `src/services/bibleReadingMap.ts`, `src/screens/BibleReadingMapScreen.tsx`, entry banner at top of `BookDrawer` (`BibleScreen.tsx`) and progress card on `ProfileScreen.tsx`, clean chapter jump via `TabParamList['bible'].jump`.
- **A2 Scripture Memory + Interactive Slot Switch**: curated 7-language bank `src/constants/memoryVerses.ts`, Latin + CJK 3-step engine `src/services/scriptureMemory.ts`, persisted context `src/state/ScriptureMemoryContext.tsx` (merged in `progressMerge.ts`), UI `src/screens/ScriptureMemoryScreen.tsx` + home `ScriptureMemoryCard.tsx` + `memory_end` interstitial placement (`adPacing.ts`, `adFrequency.ts`), and shared `src/state/interactiveSlotPrefs.ts` (default `'memory'`, toggleable to `'quiz'`) wired to both `NotificationsContext` / `NotificationsScreen` (`notifRoute.ts` `slot: 'memory' | 'quiz'`) and Android `OverlayCardsSync` / `OverlayCardsSheet` (`herbible://memory?src=overlay`).

### v2.0.0 feature map (2026-11-30 — REA benchmark & Premium milestone pass)
- **Phase 0 Widget & Achievement fixes**: `src/services/badgeImageService.ts` (8 s HEAD timeout, `<100 B` corrupt-file rejection, session-cached CF Image Transform probe), `src/state/BadgesContext.tsx` (6-worker concurrent prefetch pool + resumable failure retry), `src/screens/AchievementScreen.tsx` (exact 3-column `flex-start` grid without 2-item row gap), `src/screens/ProfileScreen.tsx` (always-visible Faith Achievement preview + iOS Widget entry un-gated), `src/screens/AddWidgetScreen.tsx` + `src/components/WidgetInstallHost.tsx` (`bg` URL synced; iOS skips Android-only pin modal), `widgets/ios/HerBibleVerseWidget.swift` (improved `.systemSmall`/`.systemMedium`/`.accessoryRectangular` line limits & scale floor).
- **Prayer Journal Rituals & 6 Milestones**: `src/services/prayerMilestones.ts` (6 faithfulness milestones; zero open-prayer nagging counts) + `src/components/prayer/PrayerRitualSheet.tsx` (4 celebration modes: `lifted`, `answered`, `entrusted`, `milestone`; privacy-safe 4:5 `ViewShot` share card excluding private prayer body) wired into `src/screens/PrayerJournalScreen.tsx`.
- **Her Bible Premium V2 & 24h Taste Pass**: `src/services/premium.ts` + `src/state/PremiumContext.tsx` (unified `hasPremium` = paid IAP or earned 24 h Taste Pass after 7-day streak; 2/mo Grace Reconnect quota), `src/services/ads.ts` (`setTempAdFreeUntil` / `isAdFreeNow` suppresses interstitials during Taste Pass without mutating paid IAP `areAdsRemoved`), `src/screens/RemoveAdsScreen.tsx` (context-aware hero pill by `source`, 4 Premium pillars, transparent 7-day Trial Timeline, Taste Pass claim/status), `src/screens/ProfileScreen.tsx` & `src/screens/BibleScreen.tsx` (`usePremium().hasPremium`).
- **Comfort Text, Custom Chimes, Lock-Screen Wallpaper & Edge `/geo`**: `src/state/DisplayScaleContext.tsx` (1.0× / 1.18× Comfort Text toggle in `SettingsScreen.tsx` + hero/reader surfaces); Mixkit royalty-free chimes in `assets/sounds/` (`docs/audio-licenses.md`, `plugins/withNotificationSounds.js`, `src/constants/notificationSounds.ts`, `src/components/NotificationSoundSheet.tsx`, per-sound Android channels in `src/state/notifeeReminders.ts`); `'wallpaper'` (`1080×2340`, 9:19.5 clock safe zone) in `shareBackgrounds.ts` / `VerseCardArt.tsx` / `ShareVerseSheet.tsx`; `GET /geo` in `workers/herbible-email/src/routes.ts` + 7-day cached `hydrateServerRegion()` in `src/services/deviceRegion.ts`.
- **Night Sanctuary, Daily Affirmations & Grace Reconnect**: `src/constants/nightSanctuary.ts` + `src/screens/NightSanctuaryScreen.tsx` (binary evening reflection, bundled Peaceful Piano + 4 Mixkit R2 ambient tracks staged via `scripts/upload_night_audio_r2.sh`, 15–60 min sleep timer with 15 s linear fade-out, `useAdAudioPause`, Bedtime Psalm shortcut, wired from `PrayerScreen.tsx` & `BedtimePsalmHost.tsx`); `src/constants/affirmations.ts` + `src/screens/AffirmationsScreen.tsx` (12 original 7-language vertical-paging affirmations); `src/components/GraceReconnectSheet.tsx` wired on `src/screens/StreakScreen.tsx`. Both `NightSanctuary` and `Affirmations` are in `adFrequency.ts` `EXCLUDED`.

Longer-standing patterns (CDN/slug curl-verify, layout container traces, shared-value
reset at OPEN, real-data audits, audit-before-fix, never touching the owner's tree,
hash-keyed caches, multi-method audits) live in the memory note
`mistakes_to_never_repeat.md` — that list and this table are meant to be read together.
