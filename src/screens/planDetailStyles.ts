import { StyleSheet } from 'react-native';
import {
  BG,
  CARD_RADIUS,
  FONTS,
  P,
  ROSE,
  ROSE_WASH,
  SERIF_BODY,
  TXT,
  TXTSUB,
} from '../constants/theme';

// Single source of truth for the Plan Detail screen (`FeaturedPlanDetail.tsx`).
// Palette & surface rules (owner-approved visual spec):
//   • Screen ground = BG (#FBF7F6 warm blush ivory)
//   • All cards / tiles = pure crisp #FFFFFF (zero grey shadows, zero grey borders,
//     zero horizontal divider lines)
//   • Luminous brand ROSE (#E63F69) + sage GREEN_DONE (#7DB87D)
//   • Bundled fonts: FONTS.loraBold (MUST pair with fontWeight '600' on Android),
//     FONTS.serif + SERIF_BODY (Source Serif 4 opsz 35 / wght 400 at +10% body size),
//     FONTS.lato / FONTS.latoBold.
export const detailStyles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: BG,
  },
  scrollContent: {
    paddingBottom: 64,
  },

  // ── Full-bleed Cloud-Feather Hero & Pinned Collapsed Mist Header ──────────
  heroZone: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: '#BFE2F8',
  },
  heroCloudWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 112,
  },
  collapsedHeader: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
    backgroundColor: BG,
    zIndex: 10,
  },
  collapsedCloudWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -1,
    height: 62,
  },

  // ── Floating Bold Frosted-White Nav Buttons (Back & Share) ────────────────
  floatingNav: {
    position: 'absolute',
    left: P,
    right: P,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.98)',
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Main Editorial Body Stack (Zero divider lines, generous whitespace) ──
  body: {
    paddingHorizontal: P,
    paddingTop: 6,
    gap: 22,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 25,
    fontWeight: '600', // loraBold MUST pair with 600 (700 drops Lora on Android)
    fontFamily: FONTS.loraBold,
    color: TXT,
    lineHeight: 31,
  },
  categorySub: {
    fontSize: 14.5,
    fontFamily: FONTS.lato,
    color: TXTSUB,
    marginTop: 4,
    letterSpacing: 0.2,
  },

  // Signature Bright Rose-Pink Circular Play CTA — crisp flat, zero glow shadow
  playCtaShadow: {
    width: 52,
    height: 52,
    borderRadius: 26,
    flexShrink: 0,
  },
  playCtaGrad: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Pure Crisp White 3-Column Editorial Stat Card (Zero grey shadows) ────
  statCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
    paddingVertical: 15,
    paddingHorizontal: 16,
    gap: 10,
  },
  statCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  statVal: {
    fontSize: 17.5,
    fontWeight: '700',
    fontFamily: FONTS.latoBold,
    color: TXT,
    fontVariant: ['tabular-nums'],
  },
  statValRose: {
    color: ROSE,
  },
  statLabel: {
    fontSize: 14,
    fontFamily: FONTS.lato,
    color: TXTSUB,
  },

  // ── Plan Description (+10% comfortable Source Serif 4 body prose) ────────
  subtitle: {
    fontSize: 18.5,
    fontWeight: '600',
    fontFamily: FONTS.loraBold,
    color: TXT,
    lineHeight: 26,
    marginBottom: 6,
  },
  goal: {
    fontSize: 18.5,
    fontFamily: FONTS.serif,
    fontVariationSettings: SERIF_BODY,
    color: 'rgba(30,27,46,0.74)',
    lineHeight: 29,
  },

  // ── Daily Plan — Enlarged 5-Column × 3-Row Grid ──────────────────────────
  sectionBlock: {
    gap: 12,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '600', // loraBold pairs with 600
    fontFamily: FONTS.loraBold,
    color: TXT,
    lineHeight: 26,
  },
  sectionMeta: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: FONTS.latoBold,
    color: ROSE,
    fontVariant: ['tabular-nums'],
  },
  gridPagerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: -4,
  },
  gridPagerBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridPagerLabel: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: FONTS.latoBold,
    color: TXTSUB,
    fontVariant: ['tabular-nums'],
  },
  dayGrid: {
    gap: 10,
  },
  dayGridRow: {
    flexDirection: 'row',
    gap: 10,
  },
  dayCell: {
    flex: 1,
    minHeight: 50,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellSpacer: {
    flex: 1,
  },
  dayCellText: {
    fontSize: 16.5,
    fontWeight: '700',
    fontFamily: FONTS.latoBold,
    color: 'rgba(30,27,46,0.74)',
    fontVariant: ['tabular-nums'],
  },

  // ── Daily Reading Block (Day N of Total + ~M min + 3D Icon Pure Cards) ───
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  timeBadge: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    backgroundColor: ROSE_WASH,
  },
  timeBadgeText: {
    fontSize: 14.5,
    fontWeight: '700',
    fontFamily: FONTS.latoBold,
    color: ROSE,
    letterSpacing: 0.3,
    fontVariant: ['tabular-nums'],
  },
  walkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
  },
  walkIconSlot: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  walk3dIcon: {
    width: 50,
    height: 50,
  },
  walkMeta: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  walkCaption: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: FONTS.latoBold,
    color: ROSE,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  walkTitle: {
    fontSize: 18.5,
    fontWeight: '600', // loraBold pairs with 600
    fontFamily: FONTS.loraBold,
    color: TXT,
    lineHeight: 24,
  },
  verseList: {
    gap: 10,
  },
  verseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
  },
  verseIconSlot: {
    width: 50,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  verse3dIcon: {
    width: 42,
    height: 42,
  },
  verseName: {
    flex: 1,
    fontSize: 18.5,
    fontFamily: FONTS.serif,
    fontVariationSettings: SERIF_BODY,
    color: TXT,
    lineHeight: 25,
  },

  // ── Loading / Error Cards (Pure white on #FBF7F6) ─────────────────────────
  loading: {
    paddingVertical: 32,
    borderRadius: CARD_RADIUS,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
    backgroundColor: '#FFFFFF',
    borderRadius: CARD_RADIUS,
  },
  errorText: {
    flex: 1,
    fontSize: 14.5,
    fontFamily: FONTS.lato,
    letterSpacing: 0.3,
    color: TXTSUB,
    lineHeight: 21,
  },

  // ── "Not today's reading" confirm dialog (No left, Yes right) ─────────────
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(20,16,28,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 44,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingTop: 26,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 8,
  },
  dialogBody: {
    fontSize: 18,
    fontWeight: '600',
    fontFamily: FONTS.loraBold,
    color: TXT,
    textAlign: 'center',
    lineHeight: 25,
    paddingHorizontal: 24,
    marginBottom: 22,
  },
  dialogDivider: { height: 1, backgroundColor: 'rgba(30,27,46,0.12)' },
  dialogActions: { flexDirection: 'row' },
  dialogBtn: { flex: 1, paddingVertical: 15, alignItems: 'center', justifyContent: 'center' },
  dialogVDivider: { width: 1, backgroundColor: 'rgba(30,27,46,0.12)' },
  dialogBtnNo: { fontSize: 17, fontWeight: '600', color: TXTSUB, fontFamily: FONTS.lato, letterSpacing: 0.4 },
  dialogBtnYes: { fontSize: 17, fontWeight: '700', color: ROSE, fontFamily: FONTS.latoBold, letterSpacing: 0.4 },
});
